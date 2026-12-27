/**
 * M7.5.75 (27/12/2026): o titular vê, na própria conta, quem mudou o cadastro, quando e quais campos, sem nenhum valor.
 * Aqui ficam as peças puras e as falhas do registro; perfis, políticas e rotinas reais estão em
 * `supabase/tests/db/registro-edicoes-cadastro.db.test.ts`. Dados sintéticos.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sanitizeActivityDiff, sanitizeActivitySummary, summaryWithFields, changedFieldsDiff } from "../activity-log";
import { captureEditAfter, captureEditBefore, recordEditActivity, EDIT_SNAPSHOT_DEADLINE_MS, type EditCapture } from "../property-edit-activity.server";
import { sanitizeArgs } from "../audit-fn-labels.server";
import { EDIT_LISTS, PROPERTY_FIELD_LABELS, apiEditTarget, changedFieldNames, dossierRowName, propertyEditScope, type PropertySnapshot } from "../property-edit-scope";

// API: identidade e alcance da chave têm testes próprios; aqui interessa o registro da edição.
vi.mock("../public-api/auth.server", async (orig) => ({
  ...(await orig<typeof import("../public-api/auth.server")>()),
  authenticateApiRequest: async () => ({ ok: true, caller: { keyId: P2, ownerId: OWNER, scopes: ["access:write"], propertyIds: null } }),
}));
vi.mock("../public-api/read.server", async (orig) => ({ ...(await orig<typeof import("../public-api/read.server")>()), visiblePropertyIds: async () => [P1] }));

type Row = Record<string, unknown>;
const OWNER = "11111111-1111-4111-8111-111111111111";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const SECRET = "SEGREDO-4590";
const snap = (over: Partial<PropertySnapshot> = {}): PropertySnapshot => ({ ownerId: OWNER, columns: {}, lists: {}, entries: {}, listing: {}, ...over });
const source = readFileSync("src/lib/properties.functions.ts", "utf8");
const keysOf = (name: string) => {
  const body = source.slice(source.indexOf(`const ${name} = z.object({`)).split(/\n\}\)/)[0]!;
  return [...body.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]!);
};

describe("o que cada rotina pode mudar", () => {
  it("toda coluna que a tela e a edição em massa gravam tem nome para a pessoa", () => {
    for (const schema of ["PropertyInput", "BulkPatch"]) {
      const keys = keysOf(schema);
      expect(keys.length, schema).toBeGreaterThan(20);
      expect(keys.filter((k) => !PROPERTY_FIELD_LABELS[k]), schema).toEqual([]);
    }
  });
  it("as colunas comparadas existem no banco", () => {
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const row = (t: string) => types.slice(types.indexOf(`\n      ${t}: {`)).split("Insert: {")[0]!;
    for (const [table, { columns }] of Object.entries(EDIT_LISTS)) for (const c of columns) expect(row(table), `${table}.${c}`).toMatch(new RegExp(`\\b${c}: `));
    for (const c of Object.keys(PROPERTY_FIELD_LABELS)) expect(row("properties"), c).toMatch(new RegExp(`\\b${c}: `));
  });
  it("simulação, consulta e rotina de fora do cadastro não fotografam nada", () => {
    expect(propertyEditScope("pushListingSettingsFn", { propertyId: P1, dryRun: true })).toBeNull();
    expect(propertyEditScope("saveStakeholder", { propertyId: P1 })).toBeNull();
    expect(propertyEditScope("upsertProperty", { property: { name: "x" } })).toBeNull(); // imóvel novo: não há antes
  });
  it("no anúncio entram só os campos enviados", () => {
    const patch = { fees: [{ fee_type: "PASS_THROUGH_PET_FEE", charge_type: "PER_PET" }, { fee_type: "PASS_THROUGH_NEW_FEE", amount: 1 }], availability: { default_min_nights: 2 }, dynamic: [{ block: "booking", key: "novo_campo", value: "x" }], checkin_time: "15:00" };
    expect(propertyEditScope("pushListingSettingsFn", { propertyId: P1, patch })).toMatchObject({
      columns: ["checkin_time"],
      listingRows: ["f:estadia_minima", "f:taxa_pet_base", "f:anuncio_taxa__pass_through_new_fee", "f:anuncio_campo__booking__novo_campo"],
    });
    expect(propertyEditScope("savePlaybookRow", { propertyId: P1, rowId: "f:checklist_de_saida_anuncio", value: "x" })?.listingRows).toEqual(["f:checklist_de_saida_anuncio"]);
  });
  it("cada pedido compara só o que ele faz com a linha", () => {
    const f = (fn: string, extra = {}) => propertyEditScope(fn, { propertyId: P1, rowId: "f:codigo_da_porta", ...extra });
    expect(f("savePlaybookNote")).toMatchObject({ columns: [], aspects: ["note"] });
    expect(f("savePlaybookAudience")).toMatchObject({ columns: [], aspects: ["audience"] });
    expect(f("savePlaybookRow")).toMatchObject({ columns: ["lock_code"], aspects: ["value"] });
    expect(propertyEditScope("savePropertyAccess", { propertyId: P1, wifiPassword: "x", lockCode: " " })?.columns).toEqual(["wifi_password"]);
  });
  it("a API usa a mesma régua", () => {
    expect(apiEditTarget("PATCH", "/properties/{id}/access", { id: P1 }, { field: "codigo_da_porta" })).toEqual({ name: "savePlaybookRow", payload: { propertyId: P1, rowId: "f:codigo_da_porta" } });
    expect(apiEditTarget("DELETE", "/properties/{id}/fields", { id: P1 }, { field: "custom:x" })?.name).toBe("deletePlaybookRow");
    expect(apiEditTarget("PATCH", "/tasks/{id}", { id: P1 }, {})).toBeNull();
  });
});

describe("só os nomes do que mudou de verdade", () => {
  it("igual, nulo e vazio não são mudança; o diferente aparece pelo nome", () => {
    const names = changedFieldNames(
      snap({ columns: { city: "Foz", tagline: null, lock_code: "antigo" }, lists: { property_faqs: [{ question: "a", answer: "b" }] } }),
      snap({ columns: { city: "Foz", tagline: "", lock_code: SECRET }, lists: { property_faqs: [{ question: "a", answer: SECRET }] } }),
    );
    expect(names).toEqual(["Código da porta", "Perguntas frequentes"]);
  });
  it("valor, nota, público, linha nova e linha excluída são distinguidos", () => {
    const e = (over = {}) => ({ value: "a", note: null, audience: "I", label: "Lavanderia", ...over });
    expect(changedFieldNames(snap({ entries: { "custom:a": e(), "custom:b": e() } }), snap({ entries: { "custom:a": e({ value: SECRET, note: "n", audience: "G" }), "custom:c": e() } }), ["value", "note", "audience", "created", "deleted"])).toEqual([
      "Lavanderia", "Lavanderia (nota)", "Lavanderia (quem vê)", "Lavanderia (linha excluída)", "Lavanderia (linha nova)",
    ]);
  });
  it("gravar o público que já valia por padrão não é mudança", () => {
    const e = (audience: string | null) => ({ value: null, note: null, audience, label: null });
    const k = "f:horario_de_check_out";
    expect(changedFieldNames(snap(), snap({ entries: { [k]: e("G") } }), ["audience"])).toEqual([]);
    expect(changedFieldNames(snap(), snap({ entries: { [k]: e("I") } }), ["audience"])).toEqual(["Horário de check-out (quem vê)"]);
  });
  it("linha digitada pela pessoa nunca leva acesso nem número no nome", () => {
    expect(dossierRowName("custom:x", "Senha do cofre")).toBe("Linha de acesso");
    expect(dossierRowName("custom:cred:x", "Depósito")).toBe("Linha de acesso");
    expect(dossierRowName("custom:x", "Depósito 4590")).toBe("Linha personalizada");
  });
});

describe("frase e lista de campos", () => {
  it("os nomes saem inteiros, com o restante contado", () => {
    expect(summaryWithFields("Editou o cadastro", ["Endereço", "Cidade", "País", "Andar", "Estado", "Elevador"])).toBe("Editou o cadastro: Endereço, Cidade, País, Andar e mais 2");
    expect(sanitizeActivityDiff(changedFieldsDiff(["Código da porta"]))).toEqual({ "Código da porta": { after: "alterado" } });
  });
  it("o nome do campo não é cortado pela máscara", () => {
    for (const s of ["Atualizou o dado de acesso “Código da porta”", "Atualizou o dado de acesso “Código do portão”", "Atualizou (código da fechadura, senha do Wi-Fi)"]) expect(sanitizeActivitySummary(s)).toBe(s);
  });
  it("a máscara continua cobrindo o valor", () => {
    for (const s of ["senha: abc987", "código 5544", "código da porta 5544", "código da porta: x9y8", "senha do cofre é 99123", "código do 5544", "código da porta5544", "senha da casa abc987", "senha do Wi-Fi abc987", "senha do Wi-Fi: abc987", "pin 4590"])
      expect(sanitizeActivitySummary(s), s).toMatch(/\[RESTRITO\]$/);
  });
});

/** Banco em memória: `props` muda entre as fotografias; `fail` escolhe o que recusa. */
function fakeDb(props: Row[], fail: { insert?: string; read?: boolean; hang?: boolean } = {}, listing: Row[] = []) {
  const rows: Record<string, Row[]> = {};
  const db = {
    from(table: string) {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "like", "order", "limit"]) q[m] = () => q;
      q["range"] = () => (fail.hang ? new Promise(() => undefined) : Promise.resolve(fail.read ? { data: null, error: { message: SECRET } } : { data: (table === "properties" ? props : table === "property_listing_raw_data" ? listing : []).map((p) => ({ ...p })), error: null }));
      q["maybeSingle"] = async () => ({ data: null, error: null });
      q["insert"] = (r: Row | Row[]) => {
        const error = table === "account_user_activities" && fail.insert ? { message: fail.insert } : null;
        if (!error) (rows[table] ??= []).push(...(Array.isArray(r) ? r : [r]));
        return Object.assign(Promise.resolve({ error, data: null }), { select: () => q });
      };
      return q;
    },
  };
  return { db, rows, fail };
}
const actor = { userId: null, userName: "Pessoa", userEmail: "pessoa@exemplo.com", origin: "web" as const };
const what = { eventType: "update" as const, area: "imoveis" as const, action: "editou_imoveis_em_massa", summary: "Editou em massa", listFields: true };
const registrar = async (db: ReturnType<typeof fakeDb>["db"], cap: EditCapture) => recordEditActivity(db, await captureEditAfter(db, cap, "x", null), what, actor, false);
const SEM_CONFIRMAR = { summary: "Pedido de edição enviado; não foi possível confirmar se houve mudança", diff: { confirmado: { after: "não" } }, entity_id: P1 };
const bulk = { ids: [P1, P2], patch: { city: "x", lock_code: SECRET } };
const two = () => [{ id: P1, owner_id: OWNER, city: "a", lock_code: "1" }, { id: P2, owner_id: OWNER, city: "nova", lock_code: SECRET }] as Row[];
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("o registro", () => {
  it("uma linha por imóvel que mudou, na conta do titular, sem valor", async () => {
    const props = two();
    const f = fakeDb(props);
    const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", bulk))!;
    Object.assign(props[0]!, { city: "nova", lock_code: SECRET });
    expect(await registrar(f.db, cap)).toBe(true);
    const saved = f.rows["account_user_activities"]!;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ account_owner_id: OWNER, property_id: P1, summary: "Editou em massa: Cidade, Código da porta", diff: { Cidade: { after: "alterado" }, "Código da porta": { after: "alterado" } } });
    expect(JSON.stringify(f.rows)).not.toContain(SECRET);
  });
  it("nada mudou: nenhuma linha e nenhum aviso", async () => {
    const f = fakeDb(two());
    const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", bulk))!;
    expect(await registrar(f.db, cap)).toBe(false);
    expect(f.rows).toEqual({});
  });
  it("gravação recusada: não lança e deixa um evento de erro sem campo nem valor", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const props = two();
    const f = fakeDb(props, { insert: "recusado" });
    const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", bulk))!;
    props[0]!["lock_code"] = SECRET;
    expect(await registrar(f.db, cap)).toBe(false);
    const events = Object.values(f.rows).flat();
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).toContain("property_edit_record_failed");
    expect(JSON.stringify([events, err.mock.calls, warn.mock.calls])).not.toContain(SECRET);
    expect(JSON.stringify(events)).not.toContain("Código");
    expect(err).toHaveBeenCalled();
  });
  it("banco lento antes da edição: ela segue no prazo e a linha não afirma mudança", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = fakeDb(two(), { hang: true });
    const pending = captureEditBefore(f.db, "bulkUpdateProperties", { ...bulk, ids: [P1] });
    await vi.advanceTimersByTimeAsync(EDIT_SNAPSHOT_DEADLINE_MS);
    const cap = (await pending)!;
    expect(cap.before).toBeNull();
    f.fail.hang = false;
    expect(await registrar(f.db, cap)).toBe(true);
    expect(f.rows["account_user_activities"]![0]).toMatchObject(SEM_CONFIRMAR);
  });
  it("banco lento depois da edição: o pedido segue no prazo e a linha não afirma mudança", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = fakeDb(two());
    const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", { ...bulk, ids: [P1] }))!;
    f.fail.hang = true;
    const pending = captureEditAfter(f.db, cap, "x", null);
    await vi.advanceTimersByTimeAsync(EDIT_SNAPSHOT_DEADLINE_MS);
    expect(await recordEditActivity(f.db, await pending, what, actor, false)).toBe(true);
    expect(f.rows["account_user_activities"]![0]).toMatchObject(SEM_CONFIRMAR);
  });
  it("em massa, só parte mudou: com as duas leituras aparece só quem mudou; sem a de depois, cada imóvel do pedido, sem afirmar", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const leu of [true, false]) {
      const props = two();
      const f = fakeDb(props);
      const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", bulk))!;
      props[0]!["lock_code"] = SECRET; // P2 já tinha o valor
      f.fail.read = !leu;
      const after = await captureEditAfter(f.db, cap, "x", null);
      f.fail.read = false;
      expect(await recordEditActivity(f.db, after, what, actor, false)).toBe(true);
      const saved = f.rows["account_user_activities"]!;
      expect(saved.map((r) => r["property_id"])).toEqual(leu ? [P1] : [P1, P2]);
      if (leu) expect(saved[0]!["diff"]).toEqual({ "Código da porta": { after: "alterado" } });
      else for (const r of saved) expect(r).toMatchObject({ summary: SEM_CONFIRMAR.summary, diff: SEM_CONFIRMAR.diff });
      expect(JSON.stringify(saved)).not.toContain(SECRET);
      if (!leu) expect(JSON.stringify(saved)).not.toMatch(/Código|Cidade|Editou/);
    }
  });
  it("anúncio: a taxa enviada aparece e a que outra pessoa mudou junto não", async () => {
    const taxas = (limpeza: number, resort: number) => ({ pricing_setting: { standard_fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: limpeza }, { fee_type: "PASS_THROUGH_RESORT_FEE", amount: resort }] } });
    const anuncio: Row[] = [{ property_id: P1, raw_settings: taxas(100, 10) }];
    const f = fakeDb(two(), {}, anuncio);
    const cap = (await captureEditBefore(f.db, "pushListingSettingsFn", { propertyId: P1, patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 120 }] } }))!;
    anuncio[0]!["raw_settings"] = taxas(120, 99);
    await registrar(f.db, cap);
    expect(f.rows["account_user_activities"]).toMatchObject([{ diff: { "Taxa de limpeza": { after: "alterado" } } }]);
    expect(Object.keys(f.rows["account_user_activities"]![0]!["diff"] as Row)).toHaveLength(1);
  });
  it("sem nenhuma leitura: evento de erro, nunca silêncio nem exceção", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = fakeDb(two(), { read: true });
    const cap = (await captureEditBefore(f.db, "bulkUpdateProperties", bulk))!;
    expect(await registrar(f.db, cap)).toBe(false);
    expect(JSON.stringify(f.rows)).toContain("property_edit_record_failed");
    expect(JSON.stringify(f.rows)).not.toContain(SECRET);
  });
});

describe("edição pela API", () => {
  const chamar = async (db: unknown, id: string, run: () => void) => {
    const { apiHandlers } = await import("../public-api/handler.server");
    const { PATCH } = apiHandlers({ PATCH: { scope: "access:write", run: async () => (run(), { ok: true }) } as never }, async () => db as never);
    const request = new Request(`https://x/api/public/v1/properties/${id}/access`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field: "codigo_da_porta", value: SECRET }) });
    return PATCH({ request, params: { id } });
  };
  it("grava os nomes, a origem e a chave, sem valor; também quando salvou só uma parte", async () => {
    for (const falha of [false, true]) {
      const props = two();
      const f = fakeDb(props);
      const call = chamar(f.db, P1, () => {
        props[0]!["lock_code"] = SECRET;
        if (falha) throw new Error("caiu no meio");
      });
      if (falha) await call.catch(() => undefined);
      else expect((await call).status).toBe(200);
      expect(f.rows["account_user_activities"]).toMatchObject([{ account_owner_id: OWNER, property_id: P1, origin: "api", api_key_id: P2, diff: { "Código da porta": { after: "alterado" } } }]);
      expect(JSON.stringify(f.rows)).not.toContain(SECRET);
    }
  });
});

it("o pedido guardado na trilha geral não leva acesso nem texto livre das listas", () => {
  const access = ["lock_code", "gate_code", "pin_code", "access_codes_pin", "wifi_password", "lock_instructions", "gate_instructions", "checkin_instructions"];
  const values = Object.fromEntries(access.map((c) => [c, SECRET]));
  const pedidos = [
    { id: P1, property: values, manual: [{ title: "Cofre", body: SECRET }], faqs: [{ question: "Como abre?", answer: SECRET }] },
    { ids: [P1], patch: values, lists: { faqs: [{ question: "Como abre?", answer: SECRET }], property_details: [{ title: "Cofre", content: SECRET }] } },
    { propertyId: P1, lockCode: SECRET, wifiPassword: SECRET, lockInstructions: SECRET },
    { propertyId: P1, rowId: "f:codigo_da_porta", value: SECRET },
  ];
  for (const p of pedidos) expect(JSON.stringify(sanitizeArgs(p))).not.toContain(SECRET);
});
