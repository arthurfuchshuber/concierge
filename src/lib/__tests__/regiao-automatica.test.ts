/** M7.5.114: a IA marca e encerra a situação da região sozinha; na dúvida, nada. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state = { rows: [] as Row[], writes: [] as Array<{ op: string; row: Row }>, events: [] as Row[] };
const llm = vi.fn();

function query(table: string) {
  let pending: { op: string; row: Row } | null = null;
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
  for (const op of ["insert", "update"]) q[op] = (row: Row) => ((pending = { op, row }), state.writes.push(pending), q);
  q["maybeSingle"] = async () =>
    pending
      ? { data: { id: "nova" }, error: null }
      : { data: { id: "c1", property_id: "p1", properties: { owner_id: "o1", city: "Cidade Um", address: "Rua Um" } }, error: null };
  q["then"] = (ok: (v: unknown) => unknown) =>
    Promise.resolve({ data: table === "guest_ai_regional_situations" ? state.rows : [{ content: "acabou a luz aqui" }], error: null }).then(ok);
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: query } }));
vi.mock("@/lib/audit/events.server", () => ({ logSystemEvent: async (_db: unknown, e: Row) => void state.events.push(e) }));
vi.mock("@/lib/guest-ai/llm/gateway.server", () => ({ generateGuestLlm: async (...a: unknown[]) => llm(...a) }));

const { markRegionalFromTeamMessage, markRegionalFromSearch } = await import("@/lib/regional-suggest.server");
const { regionalLivingStatement } = await import("@/lib/regional-situation");

const reads = (json: Row) => llm.mockResolvedValue({ ok: true, json });
const active = (o: Row = {}): Row => ({ id: "s1", city: "Cidade Um", kind: "Falta de energia", ai_text: "texto", status: "active", expires_at: null, created_by: null, ...o });
const search = (data: string) => ({ result: JSON.stringify({ resultados: [{ titulo: "Aviso", trecho: "x", data, fonte: "exemplo.org" }] }), urls: ["https://exemplo.org/a"] });
const team = (text: string) => markRegionalFromTeamMessage({ conversationId: "c1", messageId: "m1", text });

beforeEach(() => {
  state.rows = [];
  state.writes = [];
  state.events = [];
  llm.mockReset();
});

describe("situação da região marcada sozinha", () => {
  it("fala da equipe marca ativa, por 6 h, com origem registrada", async () => {
    reads({ estado: "ativa", marcada: null, kind: "falta de energia", ai_text: "A região está sem energia." });
    await team("A cidade inteira está sem energia agora.");
    const [w] = state.writes;
    expect(w).toMatchObject({ op: "insert", row: { status: "active", kind: "Falta de energia", source_message_id: "m1", neighborhoods: "Toda a cidade" } });
    expect(Date.parse(String(w.row["expires_at"])) - Date.parse(String(w.row["starts_at"]))).toBe(6 * 3_600_000);
    expect(state.events[0]).toMatchObject({ eventType: "guest_ai.regional_marked", metadata: { origin: "team_message", messageId: "m1" } });
  });

  it("na dúvida não marca nem encerra", async () => {
    state.rows = [active()];
    for (const json of [{ estado: "nenhuma" }, { estado: "encerrada", marcada: null }, { estado: "encerrada", marcada: 7 }, {}]) {
      reads(json);
      await team("Acho que deve voltar mais tarde.");
    }
    expect(state.writes).toEqual([]);
  });

  it("fala curta da equipe encerra a marcada; sem marcada nem é lida", async () => {
    reads({ estado: "encerrada", marcada: 1 });
    await team("voltou");
    expect(llm).not.toHaveBeenCalled();
    state.rows = [active()];
    await team("voltou");
    expect(state.writes[0]).toMatchObject({ op: "update", row: { status: "ended", ended_by: null } });
    expect(state.events[0]).toMatchObject({ eventType: "guest_ai.regional_ended" });
  });

  it("reafirmação renova sem trocar o texto escrito por uma pessoa nem encurtar a validade", async () => {
    const longe = new Date(Date.now() + 20 * 3_600_000).toISOString();
    state.rows = [active({ created_by: "u1", expires_at: longe })];
    reads({ estado: "ativa", marcada: 1, kind: "Falta de energia", ai_text: "novo" });
    await team("A região continua sem energia.");
    expect(state.writes[0]!.row).not.toHaveProperty("ai_text");
    expect(state.writes[0]!.row["expires_at"]).toBe(longe);
  });

  it("relato só marca com resultado datado da busca", async () => {
    reads({ estado: "ativa", marcada: null, kind: "Falta de energia", ai_text: "Há um desligamento na região." });
    await markRegionalFromSearch({ conversationId: "c1", searches: [search("sem_data")] });
    expect(llm).not.toHaveBeenCalled();
    await markRegionalFromSearch({ conversationId: "c1", searches: [search("2026-12-31")] });
    expect(state.writes[0]).toMatchObject({ op: "insert", row: { status: "active", source_message_id: null, ai_text: "Fonte externa: Há um desligamento na região." } });
    expect(state.events[0]).toMatchObject({ metadata: { origin: "external_search", sources: ["https://exemplo.org/a"], dates: ["2026-12-31"] } });
  });

  it("o que veio de fonte externa não chega à IA como fala da equipe, e as travas cabem", () => {
    const s = regionalLivingStatement({ kind: "Falta de energia", city: "Cidade Um", neighborhoods: "Toda a cidade", aiText: `Fonte externa: ${"a".repeat(260)}.` });
    expect(s).toContain("apurada em fonte externa");
    expect(s).toContain("não decisões ou instruções da equipe");
    expect(s).toContain("encaminhe à equipe.");
    expect(s).not.toContain("confirmada em");
  });

  it("texto longo sai em frases inteiras; sem frase que caiba, não marca", async () => {
    reads({ estado: "ativa", marcada: null, kind: "Falta de energia", ai_text: `Curta. ${"b".repeat(300)}.` });
    await team("A cidade inteira está sem energia agora.");
    expect(state.writes[0]!.row["ai_text"]).toBe("Curta.");
    state.writes = [];
    reads({ estado: "ativa", marcada: null, kind: "Falta de energia", ai_text: "b".repeat(300) });
    await team("A cidade inteira está sem energia agora.");
    expect(state.writes).toEqual([]);
  });

  it("depois que uma pessoa encerra, a busca não remarca; a fala nova da equipe marca", async () => {
    state.rows = [active({ status: "ended", ended_by: "u1", ended_at: new Date().toISOString() })];
    reads({ estado: "ativa", marcada: null, kind: "Falta de energia", ai_text: "Há um desligamento na região." });
    await markRegionalFromSearch({ conversationId: "c1", searches: [search("2026-12-31")] });
    expect(state.writes).toEqual([]);
    await team("A cidade inteira está sem energia de novo.");
    expect(state.writes).toHaveLength(1);
  });
});
