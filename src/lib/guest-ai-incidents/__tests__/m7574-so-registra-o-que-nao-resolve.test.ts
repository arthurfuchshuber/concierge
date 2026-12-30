/**
 * M7.5.74 (26/12/2026, titular): a IA tenta resolver antes de registrar; o que ela resolve não vira ocorrência.
 * MONTAGEM REAL: a resposta e o leitor rodam sem nenhuma dependência injetada. Só o banco e o provedor do modelo são falsos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "@/lib/guest-ai/__tests__/helpers/montagem-real";
import { v6 } from "@/lib/guest-ai/__tests__/helpers/b23-chain";
import type { ReplyVerdict } from "../contracts";

const edge = vi.hoisted(() => ({ client: null as unknown, reply: null as unknown, reader: null as unknown, push: [] as unknown[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return edge.client;
  },
}));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: { messages: Array<{ content: unknown }> }) => {
      const reader = String(r.messages[0]!.content).startsWith("Você acompanha a conversa central");
      return { kind: "ok", text: JSON.stringify(reader ? edge.reader : edge.reply), finishReason: "stop", usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 }, requestId: "r" };
    },
  }),
}));
vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: async () => ["u1"],
  sendHandoffPush: async (_db: unknown, o: unknown) => (edge.push.push(o), { sent: 1, failed: 0 }),
}));
import { requestGuestAiReply, type SlotDeps } from "@/lib/guest-ai/slot.server";
import { runDeadTurnResume } from "@/lib/dead-turn-resume.server";
import { INCIDENT_READING_EVENT, runIncidentDetector } from "../detector.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), MSG = id("e"), PROP = id("b"), OWNER = id("a"), RES = id("d");
const guest = (over: Row = {}): Row => ({
  id: MSG, conversation_id: CONV, role: "user", sender_type: "guest", channel: "airbnb", content: "O controle da TV não funciona",
  is_internal_note: false, created_at: "2026-12-27T20:59:00.000Z", ...over,
});
const incident = (over: Row = {}): Row => ({
  id: "i1", property_id: PROP, conversation_id: CONV, reservation_id: RES, status: "resolved", severity: "normal", category: "tv", summary: "Controle da TV",
  opened_at: "2026-12-27T10:00:00.000Z", resolved_at: "2026-12-27T12:00:00.000Z", reopened_count: 0, ...over,
});
let t: Tables;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T21:00:00.000Z") });
  vi.stubEnv("GUEST_AI_AUTONOMOUS", "on");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  edge.push.length = 0;
  t = {
    properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkout_time: "11:00" }],
    property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: "airbnb:t1", guest_name: "Pessoa Teste", status: "ai", properties: { owner_id: OWNER } }],
    property_chat_messages: [guest()],
    property_reservations: [{ id: RES, property_id: PROP, source: "airbnb", status: "confirmed", checkin_date: "2026-12-26", checkout_date: "2026-12-30" }],
    guest_ai_incidents: [],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const conducts = v6({ reply: "Tente ligar a TV pelo botão que fica embaixo do aparelho. Ela acendeu?", intents: ["problem_report"], groundedOn: [], strategy: "clarify" });
const transfers = (urgency = "normal") =>
  v6({ reply: "", strategy: "handoff", shouldReply: true, intents: ["problem_report"], groundedOn: [], handoff: { needed: true, question: "O controle da TV parou e a TV não liga pelo botão.", urgency } });
const opens = (over: Row = {}) => ({ action: "open", summary: "Controle da TV não funciona", severity: "normal", category: "tv", needsPerson: "proven", ...over });

/** Uma fala do hóspede atendida de ponta a ponta. */
async function attend(reply: unknown, reader: unknown, deps: SlotDeps = {}) {
  Object.assign(edge, { reply, reader });
  const db = assemblyDb(t, turnRpcs());
  edge.client = db.client;
  const r = await requestGuestAiReply({ surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER, longTurn: true }, deps);
  await new Promise((ok) => setTimeout(ok, 60)); // o leitor termina depois da resposta
  const readings = (t["ai_system_events"] ?? []).filter((e) => e["event_type"] === INCIDENT_READING_EVENT).map((e) => e["metadata"]);
  return { r, readings, open: t["guest_ai_incidents"]!.filter((x) => (x["status"] ?? "open") === "open"), conv: t["property_chat_conversations"]![0]! };
}

describe("a resposta decide se há o que registrar", () => {
  it("a IA segue conduzindo ⇒ nada é registrado, a conversa fica com ela, mesmo com o leitor dizendo que falta uma pessoa", async () => {
    const a = await attend(conducts, opens());
    expect(a.r).toMatchObject({ handoff: false, reply: expect.stringContaining("botão") });
    expect(a.open).toEqual([]);
    expect(a.conv["status"]).toBe("ai");
    expect(edge.push).toEqual([]);
    expect(a.readings).toEqual([{ needs_person: "proven", incident_severity: "normal", reply: "conducting", contract_version: 1 }]);
  });
  it("não conseguir entrar também: enquanto a IA orienta, nem a grave é registrada", async () => {
    const a = await attend(conducts, opens({ severity: "grave", category: "acesso" }));
    expect(a.open).toEqual([]);
    expect(a.conv["status"]).toBe("ai");
  });
  it("a IA passou o problema à equipe ⇒ registra UMA ocorrência, e o aviso é só o da transferência", async () => {
    const a = await attend(transfers(), opens());
    expect(a.r).toMatchObject({ handoff: true });
    expect(a.open).toMatchObject([{ summary: "Controle da TV não funciona", severity: "normal", opened_message_id: MSG }]);
    expect(edge.push).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "transferred" }]);
  });
  it.each([["normal", 1], ["high", 0]])("grave transferida com urgência %s ⇒ o leitor completa a urgência que faltou (%i aviso)", async (urgency, pushes) => {
    const a = await attend(transfers(urgency), opens({ severity: "grave" }));
    expect(a.open).toHaveLength(1);
    expect(edge.push).toHaveLength(pushes);
    if (pushes) expect(a.conv["handoff_urgency"]).toBe("high");
  });
  it("risco a alguém não espera: registra e avisa mesmo com a IA conduzindo", async () => {
    const a = await attend(conducts, opens({ summary: "Cheiro de gás", needsPerson: "risk" }));
    expect(a.open).toMatchObject([{ severity: "grave" }]);
    expect(a.conv).toMatchObject({ status: "needs_human", handoff_urgency: "high" });
  });
  it("transferência por outro motivo, sem problema declarado, não vira ocorrência", async () => {
    const a = await attend({ ...transfers(), intents: ["informational_query"] }, opens());
    expect(a.r).toMatchObject({ handoff: true });
    expect(a.open).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "handed_off" }]); // M7.5.107: passou à equipe, não conduziu
  });
  it("uma pessoa já atende ⇒ a IA se cala e nada é registrado", async () => {
    Object.assign(t["property_chat_conversations"]![0]!, { status: "assigned", assigned_to: id("f"), ai_paused: true });
    const a = await attend(conducts, opens());
    expect(a.r).toMatchObject({ reply: "", handoff: false });
    expect(a.open).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "conducting" }]);
  });
  it("a resposta falhou ⇒ o leitor não registra; a releitura da falha é que olha a grave", async () => {
    const a = await attend({ qualquer: "coisa" }, opens());
    expect(a.r).toMatchObject({ replyFailed: true });
    expect(a.open).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "failed" }]);
  });
  it("não deu para saber quem atende ⇒ é falha, não condução", async () => {
    Object.assign(t["property_chat_conversations"]![0]!, { status: "assigned", assigned_to: null, ai_paused: true, paused_until: "ilegível" });
    const a = await attend(conducts, opens());
    expect(a.r).toMatchObject({ reply: "", handoff: true, replyFailed: true, handoffReason: expect.stringContaining("quem está atendendo") });
    expect(a.open).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "failed" }]);
  });
  it("o turno quebra depois de a IA avaliar a fala ⇒ é falha, não condução", async () => {
    // a saída tardia recusada na própria resposta não abre cartão (M7.5.71); a entrada antecipada sempre abre
    const asks = { ...conducts, formalChangeRequests: ["early_checkin"], intents: ["formal_change_request"] };
    const a = await attend(asks, opens(), { openDecision: () => Promise.reject(new Error("quebrou")) });
    expect(a.r).toMatchObject({ reply: "", handoff: true, replyFailed: true });
    expect(a.open).toEqual([]);
    expect(a.readings).toMatchObject([{ reply: "failed" }]);
  });
  it("problema encerrado que volta: enquanto a IA conduz não reabre; quando ela transfere, reabre", async () => {
    t["guest_ai_incidents"] = [incident()];
    const back = { action: "reopen", incidentId: "i1", reason: "parou de novo" };
    expect((await attend(conducts, back)).open).toEqual([]);
    expect((await attend(transfers(), back)).open).toMatchObject([{ id: "i1", reopened_count: 1 }]);
  });
});

describe("a espera pela resposta", () => {
  const read = (reply: Promise<ReplyVerdict>, ...answers: unknown[]) => {
    const db = assemblyDb(t, turnRpcs()).client as never;
    const llm = vi.fn(async () => ({ ok: true, text: JSON.stringify(answers.length > 1 ? answers.shift() : answers[0]), finishReason: "stop" }) as never);
    return runIncidentDetector({ conversationId: CONV, trigger: "guest", messageId: MSG, reply }, { db, llm, enabled: true });
  };
  it("nada é gravado antes de a resposta sair, e o hóspede que resolveu nesse meio-tempo não deixa registro", async () => {
    let settle!: (v: ReplyVerdict) => void;
    const done = read(new Promise((ok) => (settle = ok)), opens(), { action: "none" });
    await new Promise((ok) => setTimeout(ok, 20));
    expect(t["guest_ai_incidents"]).toEqual([]);
    t["property_chat_messages"]!.push(guest({ id: id("e", 2), content: "Era a pilha, já resolvi", created_at: "2026-12-27T21:00:30.000Z" }));
    settle({ kind: "transferred", urgent: false });
    expect(await done).toEqual({ status: "skipped", reason: "superseded" });
    expect(t["guest_ai_incidents"]).toEqual([]);
  });
  it("sem resposta, a grave encerrada que volta reabre e avisa; a normal não", async () => {
    const back = { action: "reopen", incidentId: "i1", reason: "de novo" };
    t["guest_ai_incidents"] = [incident()];
    expect(await read(Promise.resolve({ kind: "failed" }), back)).toEqual({ status: "skipped", reason: "reply_failed" });
    t["guest_ai_incidents"] = [incident({ severity: "grave" })];
    expect(await read(Promise.resolve({ kind: "failed" }), back)).toMatchObject({ status: "applied", action: "reopen" });
    expect(edge.push).toHaveLength(1);
  });
});

describe("o processo morreu antes de a resposta sair (o leitor morre junto)", () => {
  const dead = (over: Row = {}): Row => ({ id: "g1", conversation_id: CONV, trigger_message_id: MSG, property_id: PROP, surface: "airbnb", state: "generation_failed", outcome_code: "generation_timeout", created_at: "2026-12-27T20:59:05.000Z", ...over });
  /** A varredura real, no minuto dado; o turno refeito roda aqui mesmo, sem nada injetado. */
  async function sweep(at: string, reply: unknown, reader: unknown) {
    vi.setSystemTime(new Date(at));
    Object.assign(edge, { reply, reader });
    const db = assemblyDb(t, turnRpcs({ guest_ai_release_unsent_turn: () => (t["guest_ai_turns"]!.splice(0), true) }));
    edge.client = db.client;
    const res = await runDeadTurnResume();
    await new Promise((ok) => setTimeout(ok, 60));
    return { res, open: t["guest_ai_incidents"]!.filter((x) => (x["status"] ?? "open") === "open"), events: (t["ai_system_events"] ?? []).map((e) => e["event_type"]) };
  }
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.stubEnv("GUEST_AI_TURN_DISPATCH", "off");
    Object.assign(t["property_chat_conversations"]![0]!, { ai_paused: false, last_message_at: "2026-12-27T20:59:00.000Z" });
    t["property_listing_raw_data"] = [{ property_id: PROP, airbnb_ai_enabled: true, airbnb_ai_toggled_at: "2026-12-01T00:00:00.000Z" }];
    t["guest_ai_turns"] = [dead()];
  });
  it("a nova vez refaz a leitura inteira: o problema que a IA passa à equipe é registrado", async () => {
    const a = await sweep("2026-12-27T21:04:00.000Z", transfers(), opens());
    expect(a.res).toMatchObject({ resumed: 1, failed: 0 });
    expect(a.events).toContain(INCIDENT_READING_EVENT);
    expect(a.open).toMatchObject([{ opened_message_id: MSG }]);
  });
  it("a nova vez também falha ⇒ a releitura da falha registra e avisa a grave", async () => {
    const a = await sweep("2026-12-27T21:04:00.000Z", { qualquer: "coisa" }, opens({ severity: "grave" }));
    expect(a.res).toMatchObject({ resumed: 1 });
    expect(a.open).toMatchObject([{ severity: "grave", opened_message_id: MSG }]);
    expect(t["property_chat_conversations"]![0]).toMatchObject({ status: "needs_human", handoff_urgency: "high" });
  });
  it.each([["grave", 1], ["normal", 0]])("morreu de novo ⇒ com o aviso à equipe, a releitura olha a %s (%i registro)", async (severity, records) => {
    const { eventIdOf } = await import("@/lib/audit/events.server");
    t["ai_system_events"] = [{ id: eventIdOf("guest_ai.dead_turn_resume", MSG), event_type: "guest_ai.dead_turn_resume", created_at: "2026-12-27T21:04:00.000Z" }];
    t["guest_ai_turns"] = [dead({ created_at: "2026-12-27T21:04:05.000Z" })];
    const a = await sweep("2026-12-27T21:10:00.000Z", conducts, opens({ severity }));
    expect(a.res).toMatchObject({ alerted: 1 });
    expect(a.open).toHaveLength(records);
    expect(a.events.filter((e) => e === "guest_ai.incident_reread")).toHaveLength(1);
  });
});
