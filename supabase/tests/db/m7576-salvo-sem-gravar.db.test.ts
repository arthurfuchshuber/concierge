import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MIGRATIONS_DIR, as, psql, splitSql, startDb, stopDb } from "./harness";

/**
 * M7.5.76 (26/12/2026) · "salvo" sem gravar.
 *
 * A RLS de `properties` só deixa titular e admin alterarem; membro só lê. Um UPDATE barrado por ela não devolve erro,
 * devolve zero linhas. Aqui as rotinas REAIS do Dossiê, das credenciais rápidas e do vínculo de proprietário rodam com
 * as políticas REAIS das migrations em Postgres efêmero: ou o dado mudou, ou a pessoa recebe o erro. Dados sintéticos.
 */
const h = vi.hoisted(() => ({ audit: vi.fn(async (..._a: unknown[]) => undefined) }));
vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (v: (i: unknown) => unknown) => ((b.validator = v), b);
    b.handler = (fn: (a: unknown) => unknown) => async (input: { data: unknown }) =>
      fn({ data: (b.validator as (i: unknown) => unknown)(input.data), context: ctxNow });
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: h.audit }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/account-scope.server", () => ({
  resolveAuthorizedAccountOwnerId: async () => OWNER,
}));
vi.mock("@/lib/tenant-scope.server", () => ({
  tenantScopeFromContext: async () => ({}),
  assertPropertiesWritable: async () => undefined,
}));
vi.mock("@/lib/permissions/permission.repository.server", () => ({
  recordAudit: async () => undefined,
}));

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = U(1);
const MEMBER = U(2);
const P1 = U(101);
const P2 = U(102);
const FAQ = U(301);
const CONTACT = U(401);

const TABLES = [
  "properties",
  "property_faqs",
  "property_checkout_items",
  "property_emergency_contacts",
  "property_playbook_entries",
];
const TABLES_SQL = `
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF NOT EXISTS lock_code text, ADD COLUMN IF NOT EXISTS lock_label text,
  ADD COLUMN IF NOT EXISTS access_mode text, ADD COLUMN IF NOT EXISTS wifi_ssid text, ADD COLUMN IF NOT EXISTS wifi_password text,
  ADD COLUMN IF NOT EXISTS lock_instructions text, ADD COLUMN IF NOT EXISTS host_phone text, ADD COLUMN IF NOT EXISTS checkin_time text,
  ADD COLUMN IF NOT EXISTS checkin_time_max text, ADD COLUMN IF NOT EXISTS airbnb_cancellation_category text,
  ADD COLUMN IF NOT EXISTS airbnb_instant_booking boolean, ADD COLUMN IF NOT EXISTS vehicles_max integer, ADD COLUMN IF NOT EXISTS owner_contact_id uuid;
CREATE TABLE IF NOT EXISTS public.property_faqs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, question text, answer text);
CREATE TABLE IF NOT EXISTS public.property_checkout_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, label text, position integer);
CREATE TABLE IF NOT EXISTS public.property_emergency_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, label text, number text, position integer);
CREATE TABLE IF NOT EXISTS public.property_playbook_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, field_key text, value text, note text,
  custom_label text, custom_audience text, section_num integer, created_by uuid, UNIQUE (property_id, field_key));
CREATE TABLE IF NOT EXISTS public.property_owners (id uuid PRIMARY KEY, name text, account_owner_id uuid);
CREATE TABLE IF NOT EXISTS public.stakeholder_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid, stakeholder_type text,
  stakeholder_id uuid, kind text, message text, created_by uuid);
${[...TABLES, "property_owners", "stakeholder_events"].map((t) => `GRANT ALL ON public.${t} TO authenticated, service_role;`).join("\n")}
`;
const SEED = `
INSERT INTO auth.users (id) VALUES ('${OWNER}'),('${MEMBER}');
INSERT INTO public.properties (id, owner_id) VALUES ('${P1}','${OWNER}'),('${P2}','${OWNER}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES ('${OWNER}','${MEMBER}','active','agent',true);
`;
const RESET = `
DELETE FROM public.property_faqs; DELETE FROM public.property_checkout_items; DELETE FROM public.property_playbook_entries;
DELETE FROM public.property_emergency_contacts; DELETE FROM public.stakeholder_events; DELETE FROM public.property_owners;
UPDATE public.properties SET name='Casa', lock_code='antigo', wifi_ssid='RedeAntiga', host_phone='tel', vehicles_max=1, checkin_time='15:00', owner_contact_id=NULL, access_mode='public';
UPDATE public.properties SET wifi_ssid='RedeOrigem' WHERE id='${P2}';
INSERT INTO public.property_faqs (id, property_id, question, answer) VALUES ('${FAQ}','${P1}','Tem garagem?','antiga');
INSERT INTO public.property_checkout_items (property_id, label, position) VALUES ('${P1}','Apague as luzes',0);
INSERT INTO public.property_playbook_entries (property_id, field_key, custom_audience) VALUES ('${P1}','faq:${FAQ}','G');
INSERT INTO public.property_owners VALUES ('${CONTACT}','Proprietario','${OWNER}');
`;

/** Políticas das tabelas do cadastro, na ordem das migrations, sem reescrever nenhuma. */
function applyPolicies() {
  const re = new RegExp(
    `^(create|drop)\\s+policy\\b[\\s\\S]*?\\bon\\s+public\\.(${TABLES.join("|")})\\b`,
    "i",
  );
  let n = 0;
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    for (const raw of splitSql(readFileSync(join(MIGRATIONS_DIR, file), "utf8"))) {
      const s = raw.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, "");
      if (re.test(s)) {
        psql(`${s};`);
        n += 1;
      }
    }
  for (const t of TABLES) psql(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`);
  return n;
}

const lit = (v: unknown): string =>
  v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`;
/** Cliente mínimo do PostgREST sobre `as()`: sem `.select()`, um UPDATE/DELETE não conta o que mudou, como o de verdade. */
function client(uid: string) {
  const exec = (sql: string) => {
    const r = as({ kind: "user", uid }, `${sql.replace(/;$/, "")}; COMMIT; BEGIN`);
    if (!r.ok)
      return {
        data: null,
        error: { message: r.error, code: /ERROR:\s+(\w{5})/.exec(r.error)?.[1] },
      };
    const line = r.out.split("\n").filter(Boolean).pop();
    return { data: line ? (JSON.parse(line) as unknown[]) : [], error: null };
  };
  const from = (table: string) => {
    let op = "select";
    let body: unknown = null;
    let returning = false;
    let conflict = "";
    const w: string[] = [];
    const run = () => {
      const t = `public.${table}`;
      const where = w.length ? ` WHERE ${w.join(" AND ")}` : "";
      if (op === "select")
        return exec(
          `SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]')::text FROM (SELECT * FROM ${t}${where}) t`,
        );
      let dml = "";
      if (op === "update")
        dml = `UPDATE ${t} SET ${Object.entries(body as object)
          .map(([k, v]) => `${k}=${lit(v)}`)
          .join(",")}${where}`;
      if (op === "delete") dml = `DELETE FROM ${t}${where}`;
      if (op === "insert" || op === "upsert") {
        const rows = (Array.isArray(body) ? body : [body]) as Array<Record<string, unknown>>;
        const cols = Object.keys(rows[0]!);
        dml = `INSERT INTO ${t} (${cols.join(",")}) VALUES ${rows.map((r) => `(${cols.map((c) => lit(r[c])).join(",")})`).join(",")}`;
        if (op === "upsert")
          dml += ` ON CONFLICT (${conflict}) DO UPDATE SET ${cols.map((c) => `${c}=EXCLUDED.${c}`).join(",")}`;
      }
      if (!returning) return { ...exec(dml), data: null };
      return exec(
        `WITH x AS (${dml} RETURNING *) SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]')::text FROM x`,
      );
    };
    const b: Record<string, unknown> = {
      select: () => ((returning = op !== "select"), b),
      eq: (c: string, v: unknown) => (w.push(`${c}=${lit(v)}`), b),
      in: (c: string, v: unknown[]) => (
        w.push(v.length ? `${c} IN (${v.map(lit).join(",")})` : "false"),
        b
      ),
      like: (c: string, v: string) => (w.push(`${c} LIKE ${lit(v)}`), b),
      order: () => b,
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(ok, no),
    };
    for (const m of ["update", "insert", "delete", "upsert"])
      b[m] = (v?: unknown, o?: { onConflict?: string }) => (
        (op = m),
        (body = v),
        (conflict = o?.onConflict ?? ""),
        b
      );
    return b;
  };
  const rpc = async (fn: string, a: Record<string, unknown>) => {
    const args = Object.entries(a)
      .map(([k, v]) => `${k} => ${lit(v)}`)
      .join(", ");
    const r = exec(`SELECT jsonb_build_array(public.${fn}(${args}))::text`);
    return { data: r.data?.[0] ?? null, error: r.error };
  };
  return { from, rpc };
}
let ctxNow: { userId: string; supabase: unknown };
const ctx = (uid: string) => (ctxNow = { userId: uid, supabase: client(uid) });
const val = (sql: string) => psql(sql).split("\n").pop()!.trim();
const col = (c: string, p = P1) =>
  val(`SELECT coalesce(${c}::text,'<nulo>') FROM public.properties WHERE id='${p}'`);
const SEM_PERMISSAO = /Não foi possível salvar: você não tem permissão para alterar este imóvel\./;

beforeAll(() => {
  startDb(SEED);
  psql(TABLES_SQL);
  expect(applyPolicies()).toBeGreaterThanOrEqual(10);
}, 120_000);
afterAll(() => stopDb());
beforeEach(() => {
  psql(RESET);
  h.audit.mockClear();
});

describe("a regra do banco", () => {
  it("membro enxerga o imóvel, e o UPDATE dele muda zero linhas sem erro", async () => {
    const sb = client(MEMBER);
    const r = (await (
      sb.from("properties").select as () => Record<string, (...a: unknown[]) => unknown>
    )().eq("id", P1)) as { data: unknown[] };
    expect(r.data).toHaveLength(1);
    const u = (await (
      client(MEMBER).from("properties") as never as {
        update: (v: object) => { eq: (c: string, v: string) => unknown };
      }
    )
      .update({ lock_code: "novo" })
      .eq("id", P1)) as { error: unknown };
    expect(u.error).toBeNull();
    expect(col("lock_code")).toBe("antigo");
  });
});

type Case = {
  nome: string;
  run: () => Promise<unknown>;
  estado: () => string;
  depois: string;
  erro?: RegExp;
};
const pb = () => import("@/lib/playbook.functions");
const CASES: Case[] = [
  {
    nome: "Dossiê, campo simples",
    run: async () =>
      (await pb()).runSavePlaybookRow(
        { propertyId: P1, rowId: "f:codigo_da_porta", value: "novo" },
        ctxNow,
      ),
    estado: () => col("lock_code"),
    depois: "novo",
  },
  {
    nome: "Dossiê, campo com público junto",
    run: async () =>
      (await pb()).runSavePlaybookRow(
        { propertyId: P1, rowId: "f:maximo_de_veiculos", value: "3", audience: "G" },
        ctxNow,
      ),
    estado: () =>
      `${col("vehicles_max")}|${val(`SELECT count(*) FROM public.property_playbook_entries WHERE field_key='f:maximo_de_veiculos'`)}`,
    depois: "3|1",
  },
  {
    nome: "Dossiê, limpar campo",
    run: async () =>
      (await pb()).runDeletePlaybookRow(
        { propertyId: P1, rowId: "f:telefone_do_anfitriao" },
        ctxNow,
      ),
    estado: () => col("host_phone"),
    depois: "<nulo>",
  },
  {
    nome: "Dossiê, editar pergunta frequente",
    run: async () =>
      (await pb()).runSavePlaybookRow(
        { propertyId: P1, rowId: `faq:${FAQ}`, value: "nova" },
        ctxNow,
      ),
    estado: () => val(`SELECT answer FROM public.property_faqs`),
    depois: "nova",
    erro: /pergunta não existe mais ou você não tem permissão/,
  },
  {
    nome: "Dossiê, excluir pergunta frequente",
    run: async () =>
      (await pb()).runDeletePlaybookRow({ propertyId: P1, rowId: `faq:${FAQ}` }, ctxNow),
    estado: () =>
      val(
        `SELECT (SELECT count(*) FROM public.property_faqs) || '|' || (SELECT count(*) FROM public.property_playbook_entries)`,
      ),
    depois: "0|0",
    erro: /pergunta não existe mais ou você não tem permissão/,
  },
  {
    nome: "Dossiê, limpar a lista de saída",
    run: async () =>
      (await pb()).runSavePlaybookRow(
        { propertyId: P1, rowId: "f:checklist_de_saida", value: "" },
        ctxNow,
      ),
    estado: () => val(`SELECT count(*) FROM public.property_checkout_items`),
    depois: "0",
  },
  {
    nome: "Dossiê, trocar a lista de saída",
    run: async () =>
      (await pb()).runSavePlaybookRow(
        { propertyId: P1, rowId: "f:checklist_de_saida", value: "Feche tudo" },
        ctxNow,
      ),
    estado: () => val(`SELECT string_agg(label,',') FROM public.property_checkout_items`),
    depois: "Feche tudo",
  },
  {
    nome: "credenciais rápidas",
    run: async () =>
      (await import("@/lib/property-credentials.functions")).savePropertyAccess({
        data: { propertyId: P1, lockCode: "novo" },
      } as never),
    estado: () => `${col("lock_code")}|${h.audit.mock.calls.length}`,
    depois: "novo|1",
  },
  {
    nome: "vincular proprietário",
    run: async () =>
      (await import("@/lib/stakeholders.functions")).runLinkPropertyToOwner(
        { propertyId: P1, ownerId: CONTACT, link: true } as never,
        ctxNow as never,
      ),
    estado: () =>
      `${col("owner_contact_id")}|${val(`SELECT count(*) FROM public.stakeholder_events`)}`,
    depois: `${CONTACT}|1`,
  },
  {
    nome: "edição em massa, só onde está vazio",
    run: async () => (
      psql(`UPDATE public.properties SET wifi_ssid=NULL WHERE id='${P1}'`),
      (await import("@/lib/properties.functions")).runBulkUpdateProperties(
        { ids: [P1], patch: { wifi_ssid: "Nova" }, mode: "fill-empty" } as never,
        ctxNow as never,
      )
    ),
    estado: () => col("wifi_ssid").replace("RedeAntiga", "<nulo>"),
    depois: "Nova",
  },
  {
    nome: "edição em massa, esvaziar lista",
    run: async () =>
      (await import("@/lib/properties.functions")).runBulkUpdateProperties(
        { ids: [P1], patch: {}, lists: { checkout: [] }, mode: "overwrite" } as never,
        ctxNow as never,
      ),
    estado: () => val(`SELECT count(*) FROM public.property_checkout_items`),
    depois: "0",
  },
];

describe("ou grava, ou avisa que não gravou", () => {
  for (const c of CASES) {
    it(`${c.nome}: titular grava`, async () => {
      ctx(OWNER);
      await c.run();
      expect(c.estado()).toBe(c.depois);
    });
    it(`${c.nome}: membro recebe o erro e nada muda`, async () => {
      ctx(MEMBER);
      const antes = c.estado();
      await expect(c.run()).rejects.toThrow(c.erro ?? SEM_PERMISSAO);
      expect(c.estado()).toBe(antes);
    });
  }

  it("campos compostos: membro recebe o erro, e o público da linha não muda sozinho", async () => {
    const { runSavePlaybookParts } = await pb();
    const { partsFor } = await import("@/lib/playbook-parts");
    const group = partsFor("horario_de_check_in")!;
    const parts = Object.fromEntries(
      JSON.stringify(group)
        .match(/checkin_time(?:_max)?/g)!
        .map((k) => [k, "16:00"]),
    );
    ctx(MEMBER);
    await expect(
      runSavePlaybookParts({ propertyId: P1, rowId: "f:horario_de_check_in", parts }, ctxNow),
    ).rejects.toThrow(SEM_PERMISSAO);
    await expect(
      runSavePlaybookParts(
        { propertyId: P1, rowId: "f:horario_de_check_in", parts, audience: "G" },
        ctxNow,
      ),
    ).rejects.toThrow(SEM_PERMISSAO);
    expect(col("checkin_time")).toBe("15:00");
    expect(
      val(
        `SELECT count(*) FROM public.property_playbook_entries WHERE field_key='f:horario_de_check_in'`,
      ),
    ).toBe("0");
  });

  describe("edição em massa com lista mista é tudo ou nada", () => {
    const P3 = U(103);
    beforeEach(() => {
      // P3 é do próprio membro (ele pode alterar); P1 é de outra conta, onde ele só lê.
      psql(
        `DELETE FROM public.properties WHERE id='${P3}'; INSERT INTO public.properties (id, owner_id, name, wifi_ssid, lock_code) VALUES ('${P3}','${MEMBER}','Casa','RedeAntiga','antigo');
         INSERT INTO public.property_checkout_items (property_id, label, position) VALUES ('${P3}','Feche a janela',0);`,
      );
      h.audit.mockClear();
      ctx(MEMBER);
    });
    afterEach(() => void psql(`DELETE FROM public.properties WHERE id='${P3}';`));
    const editar = async (ids: string[], extra: Record<string, unknown>) =>
      (await import("@/lib/properties.functions")).runBulkUpdateProperties(
        { ids, patch: {}, mode: "overwrite", ...extra } as never,
        ctxNow as never,
      );

    it("substituir: nem o imóvel permitido é gravado, nem o retrato anterior é registrado", async () => {
      await expect(editar([P3, P1], { patch: { wifi_ssid: "Nova" } })).rejects.toThrow(
        SEM_PERMISSAO,
      );
      expect([col("wifi_ssid", P3), col("wifi_ssid")]).toEqual(["RedeAntiga", "RedeAntiga"]);
      expect(h.audit).not.toHaveBeenCalled();
    });
    it("só onde está vazio: nem o imóvel permitido é gravado", async () => {
      psql(`UPDATE public.properties SET wifi_ssid=NULL WHERE id IN ('${P1}','${P3}');`);
      await expect(
        editar([P3, P1], { patch: { wifi_ssid: "Nova" }, mode: "fill-empty" }),
      ).rejects.toThrow(SEM_PERMISSAO);
      expect([col("wifi_ssid", P3), col("wifi_ssid")]).toEqual(["<nulo>", "<nulo>"]);
    });
    it("lista: a do imóvel permitido também fica como estava", async () => {
      await expect(editar([P3, P1], { lists: { checkout: [] } })).rejects.toThrow(SEM_PERMISSAO);
      expect(val(`SELECT count(*) FROM public.property_checkout_items`)).toBe("2");
    });
    it("só com imóveis que a pessoa pode alterar, grava", async () => {
      await editar([P3], { patch: { wifi_ssid: "Nova" } });
      expect(col("wifi_ssid", P3)).toBe("Nova");
    });
  });

  it("replicar para outro imóvel: titular aplica; membro vê o imóvel na lista dos que falharam", async () => {
    const { runBulkUpdatePlaybookEntries } = await pb();
    const { BULK_COLUMN_FIELDS } = await import("@/lib/playbook-bulk");
    const [key, column] = Object.entries(BULK_COLUMN_FIELDS)[0]!;
    psql(
      `ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS ${column} text; UPDATE public.properties SET ${column}='texto da origem' WHERE id='${P2}'; UPDATE public.properties SET ${column}='texto antigo' WHERE id='${P1}';`,
    );
    const input = {
      sourcePropertyId: P2,
      targetPropertyIds: [P1],
      action: "content" as const,
      source: { kind: "row" as const, rowId: `f:${key}` },
    };
    ctx(MEMBER);
    const m = (await runBulkUpdatePlaybookEntries(input, ctxNow as never)) as {
      ok: boolean;
      applied: number;
      failed: Array<{ error: string }>;
    };
    expect(m).toMatchObject({ ok: false, applied: 0 });
    expect(m.failed[0]!.error).toMatch(SEM_PERMISSAO);
    expect(col(column)).toBe("texto antigo");
    ctx(OWNER);
    expect(await runBulkUpdatePlaybookEntries(input, ctxNow as never)).toMatchObject({
      ok: true,
      applied: 1,
    });
    expect(col(column)).toBe("texto da origem");
  });

  it("o que o membro já podia gravar continua gravando", async () => {
    ctx(MEMBER);
    await (
      await pb()
    ).runSavePlaybookRow(
      { propertyId: P1, rowId: "f:voltagem_das_tomadas", value: "220V" },
      ctxNow,
    );
    expect(
      val(
        `SELECT value FROM public.property_playbook_entries WHERE field_key='f:voltagem_das_tomadas'`,
      ),
    ).toBe("220V");
  });
});
