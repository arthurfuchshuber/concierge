import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";
import {
  applyProductionAccessFunctions,
  applyPropertyPolicies,
  dbClient,
  lit,
} from "./property-tables";

/**
 * M7.5.77 · QUEM EDITA O DOSSIÊ E AS CREDENCIAIS RÁPIDAS (decisão do titular, 26/12/2026): titular, administrador como antes e
 * membro com a permissão de editar imóveis (`library_edit`) na conta dona. Rotinas REAIS, políticas REAIS das migrations,
 * Postgres efêmero, dados sintéticos.
 *
 * A migration 20261227001500 (aplicada pelo titular em 27/12/2026) entra por cima das políticas anteriores, como em
 * produção: a gravação direta nas linhas próprias segue a mesma permissão das rotinas.
 */
const MIGRATION = "supabase/migrations/20261227001500_dossie_gravacao_com_permissao.sql";
const h = vi.hoisted(() => ({
  audit: vi.fn(async (..._a: unknown[]) => true),
  envio: vi.fn(async (..._a: unknown[]) => ({ ok: true, errors: [] as string[] })),
}));
// Envio ao Airbnb: só se conta se saiu ou não.
vi.mock("@/lib/listing-writeback.server", () => ({
  pushListingSettings: h.envio,
  pushOrRestore: h.envio,
  pushCalendar: h.envio,
}));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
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
vi.mock("@/lib/permissions/permission.repository.server", () => ({
  recordAudit: async () => undefined,
}));

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const P1 = U(101);
const P2 = U(102);
const OUTRA = U(103); // imóvel de outra conta
const FAQ = U(301);
const FAQ_OUTRA = U(302);
const FAQ_ORIGEM = U(303);
const LINK = U(501);
const TITULAR = U(1);
const OUTRO_TITULAR = U(9);
const QUEM = {
  titular: TITULAR,
  "co-titular": U(2),
  "operador com a permissão": U(3),
  "operador sem registro (nasce concedida)": U(4),
  "membro administrador do sistema": U(5),
  "operador sem a permissão": U(6),
  leitor: U(7),
  prestador: U(8),
  "titular de outra conta": OUTRO_TITULAR,
  "operador que só vê outro imóvel": U(10),
  "membro desligado": U(11),
  "administrador do sistema sem vínculo com a conta": U(12),
} as const;
type Quem = keyof typeof QUEM;
const PODE: Quem[] = [
  "titular",
  "co-titular",
  "operador com a permissão",
  "operador sem registro (nasce concedida)",
  "membro administrador do sistema",
];
const NAO_PODE = (Object.keys(QUEM) as Quem[]).filter((q) => !PODE.includes(q));
/** Fase 52: o prestador não abre o Dossiê, nem para ler. Recusa própria dele, antes da permissão de editar. */
const RECUSA_PRESTADOR = /prestadores de serviço não possuem acesso ao Dossiê/;
const RECUSA = /você não tem permissão para alterar este imóvel|Você não tem acesso a este imóvel/;

const m = (q: Quem, role: string, all = true, status = "active") =>
  `('${TITULAR}','${QUEM[q]}','${status}','${role}',${all})`;
const g = (q: Quem, granted: boolean) =>
  `('${TITULAR}','${QUEM[q]}','library_edit',${granted}),('${TITULAR}','${QUEM[q]}','library_view',true)`;
const SEED = `
INSERT INTO auth.users (id) VALUES ${Object.values(QUEM)
  .map((u) => `('${u}')`)
  .join(",")};
INSERT INTO public.properties (id, owner_id) VALUES ('${P1}','${TITULAR}'),('${P2}','${TITULAR}'),('${OUTRA}','${OUTRO_TITULAR}');
INSERT INTO public.user_roles VALUES ('${QUEM["membro administrador do sistema"]}','admin'),('${QUEM["administrador do sistema sem vínculo com a conta"]}','admin');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
 ${[
   m("co-titular", "owner"),
   m("operador com a permissão", "agent"),
   m("operador sem registro (nasce concedida)", "agent"),
   m("membro administrador do sistema", "viewer"),
   m("operador sem a permissão", "agent"),
   m("leitor", "viewer"),
   m("prestador", "agent"),
   m("operador que só vê outro imóvel", "agent", false),
   m("membro desligado", "agent", true, "removed"),
 ].join(",")};
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
 ${[g("operador com a permissão", true), g("operador sem a permissão", false), g("prestador", true), g("membro desligado", true)].join(",")};
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status) VALUES ('${TITULAR}','${P2}','${QUEM["operador que só vê outro imóvel"]}','active');
`;
const RESET = `
DELETE FROM public.property_faqs; DELETE FROM public.property_checkout_items; DELETE FROM public.property_playbook_entries;
DELETE FROM public.property_emergency_contacts; DELETE FROM public.property_providers;
UPDATE public.properties SET lock_code='antigo', checkout_time='11:00', host_phone='tel', checkin_note='nota antiga';
UPDATE public.properties SET checkin_note='nota da origem' WHERE id='${P2}';
INSERT INTO public.property_faqs (id, property_id, question, answer) VALUES ('${FAQ}','${P1}','Tem garagem?','antiga'),('${FAQ_OUTRA}','${OUTRA}','Tem garagem?','da outra conta'),('${FAQ_ORIGEM}','${P2}','Tem garagem?','da origem');
INSERT INTO public.property_checkout_items (property_id, label, position) VALUES ('${P1}','Apague as luzes',0),('${P2}','Da origem',0);
INSERT INTO public.property_emergency_contacts (property_id, label, number, position) VALUES ('${P1}','Bombeiros','193',0);
INSERT INTO public.property_playbook_entries (property_id, field_key, value, custom_label, custom_audience, section_num) VALUES ('${P1}','custom:linha','valor antigo','Linha','I',4);
INSERT INTO public.property_providers (id, property_id, account_owner_id) VALUES ('${LINK}','${P1}','${TITULAR}');
`;
/** Fotografia de tudo que as rotinas podem gravar, para provar que a recusa não muda NADA. */
const foto = () =>
  psql(
    [
      "properties",
      "property_faqs",
      "property_checkout_items",
      "property_emergency_contacts",
      "property_playbook_entries",
      "property_providers",
    ]
      .map(
        (t) =>
          `SELECT '${t}', coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]')::text FROM public.${t} t;`,
      )
      .join("\n"),
  );

let ctxNow: { userId: string; supabase: unknown };
const entrar = (q: Quem) =>
  (ctxNow = { userId: QUEM[q], supabase: dbClient({ kind: "user", uid: QUEM[q] }) });
const val = (sql: string) => psql(sql).split("\n").pop()!.trim();
const pb = () => import("@/lib/playbook.functions");
const linha = (key: string, c = "value") =>
  `SELECT ${c} FROM public.property_playbook_entries WHERE property_id='${P1}' AND field_key='${key}'`;

type Acao = { nome: string; run: () => Promise<unknown>; prova: string; depois: string };
const salvar = async (rowId: string, value: string, audience?: "G" | "P" | "I") =>
  (await pb()).runSavePlaybookRow({ propertyId: P1, rowId, value, audience }, ctxNow);
const excluir = async (rowId: string) =>
  (await pb()).runDeletePlaybookRow({ propertyId: P1, rowId }, ctxNow);
const replicar = async (rowId: string) =>
  (await pb()).runBulkUpdatePlaybookEntries(
    { sourcePropertyId: P2, targetPropertyIds: [P1], action: "content", source: { kind: "row", rowId } } as never,
    ctxNow as never,
  );
const ACOES: Acao[] = [
  {
    nome: "campo do imóvel",
    run: () => salvar("f:codigo_da_porta", "novo"),
    prova: `SELECT lock_code FROM public.properties WHERE id='${P1}'`,
    depois: "novo",
  },
  {
    nome: "campo composto",
    run: async () =>
      (await pb()).runSavePlaybookParts(
        {
          propertyId: P1,
          rowId: "f:horario_de_check_out",
          parts: { checkout_time: "10:00" },
          audience: "G",
        },
        ctxNow,
      ),
    prova: `SELECT checkout_time FROM public.properties WHERE id='${P1}'`,
    depois: "10:00",
  },
  {
    nome: "lista de saída",
    run: () => salvar("f:checklist_de_saida", "Feche tudo"),
    prova: `SELECT string_agg(label,',') FROM public.property_checkout_items WHERE property_id='${P1}'`,
    depois: "Feche tudo",
  },
  {
    nome: "contatos de emergência",
    run: () => salvar("f:contatos_de_emergencia", "Portaria: 10"),
    prova: `SELECT string_agg(label||number,',') FROM public.property_emergency_contacts`,
    depois: "Portaria10",
  },
  {
    nome: "pergunta frequente",
    run: () => salvar(`faq:${FAQ}`, "nova"),
    prova: `SELECT answer FROM public.property_faqs WHERE id='${FAQ}'`,
    depois: "nova",
  },
  {
    nome: "campo sem coluna própria",
    run: () => salvar("f:voltagem_das_tomadas", "220V"),
    prova: linha("f:voltagem_das_tomadas"),
    depois: "220V",
  },
  {
    nome: "procedimento de chegada",
    run: () => salvar("f:procedimento_de_chegada", "Siga até o bloco B"),
    prova: linha("f:procedimento_de_chegada"),
    depois: "Siga até o bloco B",
  },
  {
    nome: "linha própria, valor",
    run: () => salvar("custom:linha", "valor novo"),
    prova: linha("custom:linha"),
    depois: "valor novo",
  },
  {
    nome: "linha própria, público",
    run: async () =>
      (await pb()).runSavePlaybookAudience(
        { propertyId: P1, rowId: "custom:linha", audience: "G" },
        ctxNow as never,
      ),
    prova: linha("custom:linha", "custom_audience"),
    depois: "G",
  },
  {
    nome: "nota do anfitrião",
    run: async () =>
      (await pb()).runSavePlaybookNote(
        { propertyId: P1, rowId: "custom:linha", note: "nota" },
        ctxNow as never,
      ),
    prova: linha("custom:linha", "note"),
    depois: "nota",
  },
  {
    nome: "linha nova",
    run: async () =>
      (await pb()).runAddPlaybookRow(
        { propertyId: P1, section: 4, label: "Extra", value: "x", audience: "I" },
        ctxNow,
      ),
    prova: `SELECT count(*) FROM public.property_playbook_entries WHERE custom_label='Extra'`,
    depois: "1",
  },
  {
    nome: "excluir linha própria",
    run: () => excluir("custom:linha"),
    prova: `SELECT count(*) FROM public.property_playbook_entries`,
    depois: "0",
  },
  {
    nome: "excluir pergunta",
    run: () => excluir(`faq:${FAQ}`),
    prova: `SELECT count(*) FROM public.property_faqs WHERE id='${FAQ}'`,
    depois: "0",
  },
  {
    nome: "desvincular prestador pelo Dossiê",
    run: () => excluir(`prov:${LINK}`),
    prova: `SELECT count(*) FROM public.property_providers`,
    depois: "0",
  },
  {
    nome: "replicar",
    run: async () =>
      (await pb()).runBulkUpdatePlaybookEntries(
        {
          sourcePropertyId: P2,
          targetPropertyIds: [P1],
          action: "content",
          source: { kind: "row", rowId: "f:aviso_de_check_in" },
        } as never,
        ctxNow as never,
      ),
    prova: `SELECT checkin_note FROM public.properties WHERE id='${P1}'`,
    depois: "nota da origem",
  },
  {
    nome: "replicar lista de saída",
    run: () => replicar("f:checklist_de_saida"),
    prova: `SELECT string_agg(label,',') FROM public.property_checkout_items WHERE property_id='${P1}'`,
    depois: "Da origem",
  },
  {
    nome: "replicar pergunta",
    run: () => replicar(`faq:${FAQ_ORIGEM}`),
    prova: `SELECT answer FROM public.property_faqs WHERE id='${FAQ}'`,
    depois: "da origem",
  },
  {
    nome: "credenciais rápidas",
    run: async () =>
      (await import("@/lib/property-credentials.functions")).savePropertyAccess({
        data: { propertyId: P1, lockCode: "novo" },
      } as never),
    prova: `SELECT lock_code FROM public.properties WHERE id='${P1}'`,
    depois: "novo",
  },
];

beforeAll(() => {
  startDb(SEED);
  applyPropertyPolicies();
  applyProductionAccessFunctions();
  psql(`INSERT INTO public.service_providers (member_user_id) VALUES ('${QUEM.prestador}');`);
  psql(readFileSync(MIGRATION, "utf8"));
}, 120_000);
afterAll(() => stopDb());
beforeEach(() => {
  psql(RESET);
  h.audit.mockClear();
  h.envio.mockClear();
});

describe.each(PODE)("%s grava", (q) => {
  it.each(ACOES)("$nome", async (a) => {
    entrar(q);
    await a.run();
    expect(val(a.prova)).toBe(a.depois);
  });
});

describe.each(NAO_PODE)("%s não grava, recebe o aviso e nada muda", (q) => {
  it.each(ACOES)("$nome", async (a) => {
    entrar(q);
    const antes = foto();
    await expect(a.run()).rejects.toThrow(
      q === "prestador" && a.nome !== "credenciais rápidas"
        ? RECUSA_PRESTADOR
        : a.nome.startsWith("replicar")
          ? /não tem (permissão|acesso)/i
          : RECUSA,
    );
    expect(foto()).toBe(antes);
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.envio).not.toHaveBeenCalled();
  });
});

describe("quem edita vê as listas que edita, para não salvar por cima do que não viu", () => {
  const ler = async () => {
    const { source } = await (await pb()).runGetPlaybook({ propertyId: P1 }, ctxNow as never);
    return [source.faqs.length, source.checkout.length, source.emergency.length];
  };
  beforeAll(() => {
    psql(`CREATE TABLE IF NOT EXISTS public.property_manual_items (id uuid PRIMARY KEY, property_id uuid, title text, position integer);
      CREATE TABLE IF NOT EXISTS public.property_listing_raw_data (property_id uuid, listing_meta jsonb, normalized jsonb, raw_settings jsonb, channex_channel_id text, channex_rate_plan_id text, sync_paused_at text);
      GRANT SELECT ON public.property_manual_items, public.property_listing_raw_data, public.service_providers TO authenticated, service_role;`);
  });
  it.each(PODE)("%s lê", async (q) => {
    entrar(q);
    expect(await ler()).toEqual([1, 1, 1]);
  });
  // Nada muda para quem só consulta.
  it.each(["operador sem a permissão", "leitor"] as Quem[])("%s segue como antes", async (q) => {
    entrar(q);
    expect(await ler()).toEqual([0, 0, 0]);
  });
  it("prestador não abre o Dossiê", async () => {
    entrar("prestador");
    await expect(ler()).rejects.toThrow(RECUSA_PRESTADOR);
  });
});

describe("campos do Dossiê que vão ao anúncio", () => {
  const enviar = async (dryRun = false) =>
    (await import("@/lib/listing-writeback.functions")).runPushListingSettings(
      { propertyId: P1, patch: { checkin_time: "15:00" }, dryRun },
      ctxNow,
    );
  const tarefas = () => salvar("f:checklist_de_saida_anuncio", "Apague as luzes");
  const semVinculo = "administrador do sistema sem vínculo com a conta" as const;

  // O administrador do sistema já enviava sem vínculo com a conta; isso não muda.
  it.each([...PODE, semVinculo] as Quem[])("%s envia", async (q) => {
    entrar(q);
    await enviar();
    expect(h.envio).toHaveBeenCalledTimes(1);
    expect(h.envio.mock.calls[0]![0]).toMatchObject({ propertyId: P1, userId: QUEM[q] });
  });
  it.each(NAO_PODE.filter((q) => q !== semVinculo))("%s não envia nada", async (q) => {
    entrar(q);
    for (const run of [enviar, () => enviar(true), tarefas])
      await expect(run()).rejects.toThrow(/permissão|não tem acesso|não possuem acesso ao Dossiê/);
    expect(h.envio).not.toHaveBeenCalled();
  });
  it("quem tem a permissão envia as tarefas de check-out do anúncio", async () => {
    entrar("operador com a permissão");
    await tarefas();
    expect(h.envio).toHaveBeenCalledTimes(1);
  });
  it("o calendário tem permissão própria e não muda", async () => {
    entrar("operador sem a permissão");
    await (
      await import("@/lib/listing-writeback.functions")
    ).runPushCalendarFn(
      { propertyId: P1, dateFrom: "2027-01-01", dateTo: "2027-01-02", fields: {} } as never,
      ctxNow as never,
    );
    expect(h.envio).toHaveBeenCalledTimes(1);
  });
});

describe("preso ao imóvel conferido", () => {
  it("a permissão numa conta não vale para o imóvel de outra", async () => {
    entrar("operador com a permissão");
    const antes = foto();
    await expect(
      (await pb()).runSavePlaybookRow(
        { propertyId: OUTRA, rowId: "f:codigo_da_porta", value: "x" },
        ctxNow,
      ),
    ).rejects.toThrow(RECUSA);
    expect(foto()).toBe(antes);
  });
  it("a pergunta de outro imóvel não é alterada nem excluída por um imóvel permitido", async () => {
    entrar("operador com a permissão");
    const antes = foto();
    await expect(salvar(`faq:${FAQ_OUTRA}`, "invadida")).rejects.toThrow(/não existe mais/);
    await expect(excluir(`faq:${FAQ_OUTRA}`)).rejects.toThrow(/não existe mais/);
    expect(foto()).toBe(antes);
  });
  it("replicar com um destino de outra conta não altera nenhum", async () => {
    entrar("operador com a permissão");
    const antes = foto();
    await expect(
      (await pb()).runBulkUpdatePlaybookEntries(
        {
          sourcePropertyId: P2,
          targetPropertyIds: [P1, OUTRA],
          action: "content",
          source: { kind: "row", rowId: "f:aviso_de_check_in" },
        } as never,
        ctxNow as never,
      ),
    ).rejects.toThrow(/Nada foi alterado/);
    expect(foto()).toBe(antes);
  });
});

describe("a conferência é de TODOS os imóveis pedidos, numa conta só", () => {
  const conferir = async (ids: string[]) =>
    (await import("@/lib/property-edit-access.server")).resolvePropertyEditor(ctxNow, ids);
  it("um imóvel que a pessoa não enxerga recusa o conjunto", async () => {
    entrar("operador com a permissão");
    await expect(conferir([P1, OUTRA])).rejects.toThrow(RECUSA);
    await expect(conferir([])).rejects.toThrow(RECUSA);
  });
  it("titular de uma conta que só lê a outra não ganha a escrita dela", async () => {
    psql(
      `INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES ('${OUTRO_TITULAR}','${TITULAR}','active','viewer',true);`,
    );
    try {
      entrar("titular");
      await expect(conferir([P1, OUTRA])).rejects.toThrow(RECUSA);
      await expect(conferir([OUTRA])).rejects.toThrow(RECUSA);
      await expect(conferir([P1, P2])).resolves.toBeTruthy();
    } finally {
      psql(`DELETE FROM public.account_members WHERE owner_id='${OUTRO_TITULAR}';`);
    }
  });
});

describe("quem alterou", () => {
  it("o membro fica na trilha com o nome dele, sem o valor gravado", async () => {
    entrar("operador com a permissão");
    await salvar("f:codigo_da_porta", "segredo-novo");
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit.mock.calls[0]![1]).toMatchObject({
      user_id: QUEM["operador com a permissão"],
      record_id: P1,
      metadata: { row: "f:codigo_da_porta" },
    });
    expect(JSON.stringify(h.audit.mock.calls)).not.toContain("segredo-novo");
  });
  it("a linha própria guarda o autor", async () => {
    entrar("operador com a permissão");
    await salvar("custom:linha", "v");
    expect(val(linha("custom:linha", "created_by"))).toBe(QUEM["operador com a permissão"]);
  });
  it("titular segue registrado pelo banco, sem linha repetida", async () => {
    entrar("titular");
    await salvar("f:codigo_da_porta", "novo");
    expect(h.audit).not.toHaveBeenCalled();
  });
});

describe("gravação direta nas linhas próprias", () => {
  const direto = (q: Quem, sql: string) => as({ kind: "user", uid: QUEM[q] }, sql);
  const ins = `INSERT INTO public.property_playbook_entries (property_id, field_key, value) VALUES (${lit(P1)}, 'custom:direta', 'x')`;
  const upd = `WITH x AS (UPDATE public.property_playbook_entries SET value='y' WHERE field_key='custom:linha' RETURNING 1) SELECT count(*) FROM x`;
  const del = `WITH x AS (DELETE FROM public.property_playbook_entries WHERE field_key='custom:linha' RETURNING 1) SELECT count(*) FROM x`;
  const sel = `SELECT count(*) FROM public.property_playbook_entries WHERE field_key='custom:linha'`;
  const n = (r: { ok: boolean; out?: string }) => (r as { out: string }).out.trim();

  it.each(PODE)("%s cria, altera e exclui", (q) => {
    expect(direto(q, ins).ok).toBe(true);
    expect([n(direto(q, upd)), n(direto(q, del))]).toEqual(["1", "1"]);
  });
  it.each(NAO_PODE)("%s não cria, não altera e não exclui", (q) => {
    const r = direto(q, ins);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("42501");
    expect([n(direto(q, upd)), n(direto(q, del))]).toEqual(["0", "0"]);
  });
  it("ler não muda: quem enxerga o imóvel continua lendo", () => {
    for (const q of [...PODE, "operador sem a permissão", "leitor", "prestador"] as Quem[])
      expect([q, n(direto(q, sel))]).toEqual([q, "1"]);
    for (const q of [
      "titular de outra conta",
      "operador que só vê outro imóvel",
      "membro desligado",
    ] as Quem[])
      expect([q, n(direto(q, sel))]).toEqual([q, "0"]);
  });
  it("o servidor (IA, anúncio e localização) continua gravando", () => {
    expect(as({ kind: "service_role" }, ins).ok).toBe(true);
  });
});
