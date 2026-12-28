import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { psql, startDb, stopDb } from "./harness";
import { applyPropertyPolicies, dbClient } from "./property-tables";

/**
 * M7.5.76 (26/12/2026) · "salvo" sem gravar.
 *
 * A RLS de `properties` só deixa titular e admin alterarem; membro só lê. Um UPDATE barrado por ela não devolve erro,
 * devolve zero linhas. Aqui as rotinas REAIS do Dossiê, das credenciais rápidas e do vínculo de proprietário rodam com
 * as políticas REAIS das migrations em Postgres efêmero: ou o dado mudou, ou a pessoa recebe o erro. Dados sintéticos.
 * O membro daqui NÃO tem a permissão de editar imóveis; os demais perfis estão em dossie-permissao-editar.db.test.ts.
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
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return dbClient({ kind: "service_role" });
  },
}));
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

const SEED = `
INSERT INTO auth.users (id) VALUES ('${OWNER}'),('${MEMBER}');
INSERT INTO public.properties (id, owner_id) VALUES ('${P1}','${OWNER}'),('${P2}','${OWNER}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES ('${OWNER}','${MEMBER}','active','agent',true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES ('${OWNER}','${MEMBER}','library_edit',false);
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

const client = (uid: string) => dbClient({ kind: "user", uid });
let ctxNow: { userId: string; supabase: unknown };
const ctx = (uid: string) => (ctxNow = { userId: uid, supabase: client(uid) });
const val = (sql: string) => psql(sql).split("\n").pop()!.trim();
const col = (c: string, p = P1) =>
  val(`SELECT coalesce(${c}::text,'<nulo>') FROM public.properties WHERE id='${p}'`);
const SEM_PERMISSAO = /Não foi possível salvar: você não tem permissão para alterar este imóvel\./;

beforeAll(() => {
  startDb(SEED);
  expect(applyPropertyPolicies()).toBeGreaterThanOrEqual(10);
  psql(`CREATE TABLE IF NOT EXISTS public.service_providers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_user_id uuid);
    GRANT SELECT ON public.service_providers TO service_role;`);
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
      await expect(c.run()).rejects.toThrow(SEM_PERMISSAO);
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
});
