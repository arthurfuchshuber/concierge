/** 31/12/2026: o que a equipe informou hoje sobre o prédio chega às outras unidades do MESMO prédio, sem dado pessoal. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state = { writes: [] as Row[], events: [] as Row[] };
const llm = vi.fn();

function query(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
  for (const op of ["insert", "update"]) q[op] = (row: Row) => (state.writes.push(row), q);
  q["maybeSingle"] = async () => ({ data: { id: "c1", property_id: "p1", properties: { owner_id: "o1", city: "Cidade Um", address: "Rua Um, 10" } }, error: null });
  q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "guest_ai_regional_situations" ? [] : [{ content: "oi" }], error: null }).then(ok);
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: query } }));
vi.mock("@/lib/audit/events.server", () => ({ logSystemEvent: async (_db: unknown, e: Row) => void state.events.push(e) }));
vi.mock("@/lib/guest-ai/llm/gateway.server", () => ({ generateGuestLlm: async (...a: unknown[]) => llm(...a) }));

const { markRegionalFromTeamMessage, markRegionalFromSearch } = await import("@/lib/regional-suggest.server");
const { buildingFactStatement } = await import("@/lib/guest-ai/building-facts");
const { buildingKey } = await import("@/lib/guest-ai/property-complex");

const reads = (json: Row) => llm.mockResolvedValue({ ok: true, json });
const team = (text: string) => markRegionalFromTeamMessage({ conversationId: "c1", messageId: "m1", text });
const fact = (ai_text: string) => ({ estado: "predio", contem_acesso: false, kind: "portão da garagem", ai_text });

beforeEach(() => {
  state.writes = [];
  state.events = [];
  llm.mockReset();
  delete process.env["GUEST_AI_BUILDING_FACTS"];
});

describe("fatos do dia do mesmo prédio", () => {
  it("fala da equipe sobre o prédio vira fato no registro, fora da tabela regional", async () => {
    reads(fact("O portão da garagem está aberto para manutenção."));
    await team("O portão da garagem está aberto hoje por causa da manutenção.");
    expect(state.writes).toEqual([]);
    expect(state.events).toMatchObject([{ eventType: "guest_ai.building_fact", tenantId: "o1", propertyId: "p1", metadata: { text: "O portão da garagem está aberto para manutenção." } }]);
  });

  it("código, telefone ou e-mail nunca são guardados; a chave off desliga", async () => {
    for (const t of ["A senha do portão é 4821.", "Ligue 45 99999-1234.", "Escreva para a@b.test."]) {
      reads(fact(t));
      await team("A equipe informou o dado do portão agora.");
    }
    process.env["GUEST_AI_BUILDING_FACTS"] = "off";
    reads(fact("O elevador voltou."));
    await team("O elevador voltou a funcionar agora.");
    expect(state.events).toEqual([]);
  });

  it("símbolo de teclado ou a marca de acesso do classificador descartam; sem a marca também", async () => {
    for (const json of [fact("Portão: 12*34."), fact("Portão: 123#."), { ...fact("A palavra do portão é girassol."), contem_acesso: true }, { ...fact("O elevador voltou."), contem_acesso: undefined }]) {
      reads(json);
      await team("A equipe falou do portão agora há pouco.");
    }
    expect(state.events).toEqual([]);
  });

  it("busca na web nunca cria fato do prédio", async () => {
    reads(fact("O elevador parou."));
    await markRegionalFromSearch({ conversationId: "c1", searches: [{ result: JSON.stringify({ resultados: [{ titulo: "A", data: "2026-12-31" }] }), urls: [] }] });
    expect(state.events).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("mesmo prédio exige rua, número, cidade e bloco", () => {
    const k = buildingKey("Rua Um, 10 - Studio 2", "Cidade Um");
    expect(buildingKey("Rua Um, 10, ap 5", "cidade um")).toBe(k);
    expect(buildingKey("Rua Um, 10 Bloco B", "Cidade Um")).not.toBe(k);
    expect(buildingKey("Rua Um, 12", "Cidade Um")).not.toBe(k);
    expect(buildingKey("Rua Um", "Cidade Um")).toBeNull();
  });

  it("a frase diz a idade e protege quem falou", () => {
    const s = buildingFactStatement({ kind: "Elevador", text: "Voltou a funcionar.", at: "2026-12-31T10:00:00Z" }, new Date("2026-12-31T12:00:00Z"));
    expect(s).toContain("há 2 h");
    expect(s).toContain("Nunca cite outros hóspedes ou unidades");
  });
});

describe("entrega às outras unidades", () => {
  it("só a unidade do mesmo prédio e da mesma conta entra", async () => {
    const { validateTurnScope } = await import("@/lib/guest-ai/data/scope.server");
    const { IDS, makeDb } = await import("../guest-ai/__tests__/helpers/fixtures");
    const turn = await validateTurnScope({ surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 }, { db: makeDb() });
    const { fetchLivingDocument } = await import("@/lib/guest-ai/data/living-document.server");
    const unit = (id: string, address: string, owner_id = "o1") => ({ id, owner_id, city: "Cidade Um", country: "BR", address });
    const units = [unit("v1", "Rua Um, 10 ap 2"), unit("v2", "Rua Dois, 5"), unit("v3", "Rua Um, 10", "outra")];
    const event = (id: string, property_id: string) => ({ id, property_id, created_at: new Date().toISOString(), metadata: { kind: "Elevador", text: `Fato de ${property_id}.` } });
    const db = {
      from(table: string) {
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "order", "limit", "gte", "lte", "in", "abortSignal"]) q[m] = () => q;
        q["maybeSingle"] = async () => ({ data: unit("eu", "Rua Um, 10 - Studio 1"), error: null });
        const data = table === "ai_system_events" ? [event("e1", "v1"), event("e2", "v2"), event("e3", "v3")] : table === "properties" ? units : [];
        q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
        return q;
      },
    };
    const r = await fetchLivingDocument(turn, { db: db as never });
    expect(r.status).toBe("available");
    const items = r.status === "available" ? r.items : [];
    expect(items.map((i) => i.id)).toEqual(["predio:e1"]);
    expect(items[0]!.statement).toContain("Fato de v1.");
  });
});
