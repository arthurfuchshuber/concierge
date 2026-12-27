import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";
import { applyProductionAccessFunctions, applyPropertyPolicies, dbClient } from "./property-tables";

/**
 * M7.5.75 · REGISTRO DAS EDIÇÕES DO CADASTRO, PERFIL POR PERFIL (27/12/2026). Rotinas REAIS, políticas REAIS e o gravador
 * central, no mesmo encadeamento do middleware das telas: fotografia, rotina, registro. Confere quem edita, o que fica
 * escrito, em qual conta e quem consegue ler. Dados sintéticos.
 */
const h = vi.hoisted(() => ({ ctx: null as unknown, envio: async () => ({ ok: true, errors: [] as string[] }) }));
vi.mock("@/lib/listing-writeback.server", () => ({ pushListingSettings: h.envio, pushOrRestore: h.envio, pushCalendar: h.envio }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (v: (i: unknown) => unknown) => ((b.validator = v), b);
    b.handler = (fn: (a: unknown) => unknown) => async (input: { data: unknown }) =>
      fn({ data: (b.validator as (i: unknown) => unknown)(input.data), context: h.ctx });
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
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async () => true }));
vi.mock("@/lib/permissions/permission.repository.server", () => ({ recordAudit: async () => undefined }));

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [TITULAR, COTITULAR, OPERADOR, SEM, LEITOR, OUTRO] = [U(1), U(2), U(3), U(4), U(5), U(9)] as const;
const P1 = U(101);
const P2 = U(102);
const FAQ = U(301);
const SECRET = "SEGREDO4590";

const SEED = `
INSERT INTO auth.users (id) VALUES ${[TITULAR, COTITULAR, OPERADOR, SEM, LEITOR, OUTRO].map((u) => `('${u}')`).join(",")};
INSERT INTO public.properties (id, owner_id) VALUES ('${P1}','${TITULAR}'),('${P2}','${TITULAR}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
 ('${TITULAR}','${COTITULAR}','active','owner',true),('${TITULAR}','${OPERADOR}','active','agent',true),
 ('${TITULAR}','${SEM}','active','agent',true),('${TITULAR}','${LEITOR}','active','viewer',true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
 ('${TITULAR}','${OPERADOR}','library_edit',true),('${TITULAR}','${SEM}','library_edit',false);
`;
const TABLE = `
CREATE TABLE public.account_user_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_owner_id uuid NOT NULL, user_id uuid, user_name text, user_email text,
  event_type text NOT NULL, area text NOT NULL, action text NOT NULL, property_id uuid, entity_type text, entity_id text,
  summary text NOT NULL, diff jsonb NOT NULL DEFAULT '{}', origin text NOT NULL, api_key_id uuid, ip text, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.account_user_activities ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.account_user_activities, public.account_members TO authenticated; GRANT ALL ON public.account_user_activities TO service_role;
CREATE TABLE IF NOT EXISTS public.profiles (id uuid PRIMARY KEY, full_name text); GRANT ALL ON public.profiles TO service_role;
CREATE TABLE IF NOT EXISTS public.property_listing_raw_data (property_id uuid, raw_settings jsonb); GRANT ALL ON public.property_listing_raw_data TO service_role;
`;
/** A política de leitura como está em produção (fotografia de 25/12/2026); no banco de teste, papel e situação são texto. */
const readPolicy = () =>
  /CREATE POLICY "account_user_activities_select"[^\n]*;/.exec(readFileSync("supabase/tests/db/fixtures/f10-isolamento.production-snapshot-2026-12-25.sql", "utf8"))![0].replace(/::account_member_(role|status)/g, "");
const RESET = `
DELETE FROM public.account_user_activities; DELETE FROM public.property_faqs; DELETE FROM public.property_playbook_entries;
UPDATE public.properties SET name='Casa', lock_code='antigo', wifi_password='antiga', wifi_ssid='Rede', checkout_time='11:00', checkin_note='antiga', lock_label='Porta', access_mode='public';
UPDATE public.properties SET checkin_note='da origem' WHERE id='${P2}';
INSERT INTO public.property_faqs (id, property_id, question, answer, position) VALUES ('${FAQ}','${P1}','Tem garagem?','antiga',0);
INSERT INTO public.property_playbook_entries (property_id, field_key, value, custom_label, custom_audience, section_num) VALUES ('${P1}','custom:linha','antigo','Lavanderia','I',4);
`;

const pb = () => import("@/lib/playbook.functions");
type Payload = Record<string, unknown>;
type Edicao = { nome: string; fn: string; payload: Payload; run: () => Promise<unknown>; campos: string[] };
// A rotina recebe o mesmo pedido que o registro lê.
const e = (nome: string, fn: string, payload: Payload, run: (p: never, ctx: never) => Promise<unknown>, campos: string[]): Edicao => ({ nome, fn, payload, campos, run: () => run(payload as never, h.ctx as never) });
const EDICOES: Edicao[] = [
  e("código da porta", "savePlaybookRow", { propertyId: P1, rowId: "f:codigo_da_porta", value: SECRET }, async (p, c) => (await pb()).runSavePlaybookRow(p, c), ["Código da porta"]),
  e("horário de saída", "savePlaybookParts", { propertyId: P1, rowId: "f:horario_de_check_out", parts: { checkout_time: "10:00" }, audience: "G" }, async (p, c) => (await pb()).runSavePlaybookParts(p, c), ["Horário de check-out"]),
  e("pergunta frequente", "savePlaybookRow", { propertyId: P1, rowId: `faq:${FAQ}`, value: SECRET }, async (p, c) => (await pb()).runSavePlaybookRow(p, c), ["Perguntas frequentes"]),
  e("linha própria", "savePlaybookRow", { propertyId: P1, rowId: "custom:linha", value: SECRET }, async (p, c) => (await pb()).runSavePlaybookRow(p, c), ["Lavanderia"]),
  e("nota", "savePlaybookNote", { propertyId: P1, rowId: "custom:linha", note: SECRET }, async (p, c) => (await pb()).runSavePlaybookNote(p, c), ["Lavanderia (nota)"]),
  e("quem vê", "savePlaybookAudience", { propertyId: P1, rowId: "custom:linha", audience: "G" }, async (p, c) => (await pb()).runSavePlaybookAudience(p, c), ["Lavanderia (quem vê)"]),
  e("linha nova", "addPlaybookRow", { propertyId: P1, section: 4, label: "Senha do cofre", value: SECRET, audience: "I" }, async (p, c) => (await pb()).runAddPlaybookRow(p, c), ["Linha de acesso (linha nova)"]),
  e("linha excluída", "deletePlaybookRow", { propertyId: P1, rowId: "custom:linha" }, async (p, c) => (await pb()).runDeletePlaybookRow(p, c), ["Lavanderia (linha excluída)"]),
  e("replicar", "bulkUpdatePlaybookEntries", { sourcePropertyId: P2, targetPropertyIds: [P1], action: "content", source: { kind: "row", rowId: "f:aviso_de_check_in" } }, async (p, c) => (await pb()).runBulkUpdatePlaybookEntries(p, c), ["Aviso de check-in"]),
  // Só a senha muda: o nome da rede vai igual no pedido e não pode aparecer.
  e("credenciais rápidas", "savePropertyAccess", { propertyId: P1, wifiSsid: "Rede", wifiPassword: SECRET }, async (p) => (await import("@/lib/property-credentials.functions")).savePropertyAccess({ data: p } as never), ["Senha do Wi-Fi"]),
];

/** O mesmo encadeamento de `audit-fn-middleware.ts`. */
async function editar(uid: string, ed: Edicao): Promise<unknown> {
  h.ctx = { userId: uid, supabase: dbClient({ kind: "user", uid }) };
  const { captureScreenBefore, recordScreenActivity } = await import("@/lib/activity-log.server");
  const actor = { userId: uid, email: `${uid.slice(-2)}@exemplo.com`, name: `Pessoa ${uid.slice(-2)}`, origin: "web" as const };
  const before = await captureScreenBefore(ed.fn, ed.payload);
  try {
    const result = await ed.run();
    await recordScreenActivity(ed.fn, ed.payload, result, before, actor);
    return null;
  } catch (error) {
    await recordScreenActivity(ed.fn, ed.payload, null, before, actor, true);
    return error;
  }
}
type Linha = { account_owner_id: string; user_id: string; property_id: string; summary: string; diff: Record<string, unknown>; created_at: string };
const linhas = () => JSON.parse(psql(`SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]')::text FROM public.account_user_activities a`).split("\n").pop()!) as Linha[];
const leitura = (uid: string) => as({ kind: "user", uid }, "select count(*) from public.account_user_activities");

beforeAll(() => {
  startDb(SEED);
  applyPropertyPolicies();
  applyProductionAccessFunctions();
  psql(TABLE);
  psql(readPolicy());
  psql(readFileSync("supabase/migrations/20261227001500_dossie_gravacao_com_permissao.sql", "utf8"));
}, 120_000);
afterAll(() => stopDb());
beforeEach(() => psql(RESET));

describe.each([["titular", TITULAR], ["co-titular", COTITULAR], ["operador com a permissão", OPERADOR]])("edição de %s", (_n, uid) => {
  it.each(EDICOES)("$nome: uma linha, na conta do titular, só com o nome do que mudou", async (ed) => {
    expect(await editar(uid, ed)).toBeNull();
    const rows = linhas();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ account_owner_id: TITULAR, user_id: uid, property_id: P1 });
    expect(rows[0]!.created_at).toBeTruthy();
    expect(rows[0]!.diff).toEqual(Object.fromEntries(ed.campos.map((c) => [c, { after: "alterado" }])));
    expect(JSON.stringify(rows)).not.toContain(SECRET);
    expect(rows[0]!.summary).not.toContain("RESTRITO");
  });
});

describe("quem não pode editar", () => {
  it.each([["operador sem a permissão", SEM], ["leitor", LEITOR], ["pessoa de outra conta", OUTRO]])("%s: recusa e nenhuma linha", async (_n, uid) => {
    for (const ed of EDICOES) expect(await editar(uid, ed), ed.nome).toBeInstanceOf(Error);
    expect(linhas()).toEqual([]);
  });
});

it("salvar sem mudar nada não gera linha", async () => {
  const igual = { ...EDICOES[0]!, payload: { propertyId: P1, rowId: "f:codigo_da_porta", value: "antigo" } };
  expect(await editar(OPERADOR, { ...igual, run: async () => (await pb()).runSavePlaybookRow(igual.payload as never, h.ctx as never) })).toBeNull();
  expect(linhas()).toEqual([]);
});

it("parte salva antes da falha aparece como salva em parte", async () => {
  const ed = EDICOES[0]!;
  const erro = await editar(OPERADOR, { ...ed, run: async () => { await ed.run(); throw new Error("caiu no meio"); } });
  expect((erro as Error).message).toBe("caiu no meio");
  expect(linhas()).toMatchObject([{ user_id: OPERADOR, summary: expect.stringContaining("(salvo em parte)") }]);
});

it("quem lê: titular e co-titular; operador, leitor e outra conta não", async () => {
  await editar(OPERADOR, EDICOES[0]!);
  for (const uid of [TITULAR, COTITULAR]) expect(leitura(uid)).toEqual({ ok: true, out: "1" });
  for (const uid of [OPERADOR, LEITOR, OUTRO]) expect(leitura(uid)).toEqual({ ok: true, out: "0" });
});
