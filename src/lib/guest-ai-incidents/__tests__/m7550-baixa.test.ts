/**
 * M7.5.50, etapa 2 (26/12/2026, titular): a IA dá baixa no que se resolveu sem gasto nem ida ao local, e a conversa só sai
 * da fila quando nada mais espera a equipe. Leitor, travas e banco (em memória) reais; só o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import { buildDetectorMessages, parseDetectorOutput, PLATFORM_CHANGE_REASON } from "../contracts";
import { INCIDENT_CLOSED_EVENT, runIncidentDetector } from "../detector.server";
import { memoryDb, type Fail, type Row, type Tables } from "./helpers/memory-db";

const MSGS = "property_chat_messages";
const CONVS = "property_chat_conversations";
const INC = "guest_ai_incidents";
const EVENTS = "ai_system_events";
const REASON = "Ocorrência: hóspede não consegue entrar";
const msg = (id: string, hhmm: string, who: "guest" | "ai" | "human" = "guest"): Row => ({
  id, conversation_id: "c1", role: who === "guest" ? "user" : "assistant", sender_type: who, channel: "airbnb",
  is_internal_note: false, content: `texto de ${id}`, created_at: `2026-12-26T${hhmm}:00Z`,
});
const incident = (over: Row = {}): Row => ({
  id: "i1", conversation_id: "c1", reservation_id: "r1", property_id: "p1", status: "open", severity: "normal",
  summary: "Não consegue entrar", opened_at: "2026-12-26T18:00:00Z", reopened_count: 0, ...over,
});
/** m1 = antes do chamado; m2 = orientação da IA; m3 = última fala do hóspede. */
const base = (inc: Row = {}, conv: Row = {}): Tables => ({
  [CONVS]: [{ id: "c1", property_id: "p1", reservation_id: "r1", resolved_at: null, properties: { owner_id: "t1" }, status: "needs_human", assigned_to: null, handoff_reason: REASON, handoff_at: "2026-12-26T18:00:01Z", handoff_urgency: "high", ...conv }],
  [MSGS]: [msg("a", "17:59"), msg("b", "18:05", "ai"), msg("c", "20:00")],
  [INC]: [incident(inc)],
  guest_ai_human_decisions: [],
  guest_arrival_status: [],
  [EVENTS]: [],
});
const OK = { proof: "m3", teamAction: "none", safetyRisk: false, queueReasonSettled: true };
const read = async (t: Tables, evidence: Row = {}, o: { trigger?: "guest" | "team"; during?: () => void; fail?: Fail; db?: unknown } = {}) => {
  let prompt = "";
  const outcome = await runIncidentDetector({ conversationId: "c1", trigger: o.trigger ?? "guest" }, {
    db: (o.db ?? memoryDb(t, o.fail)) as never,
    enabled: true,
    now: () => Date.parse("2026-12-26T20:01:00Z"),
    llm: async (m) => {
      prompt = m.map((x) => String(x.content)).join("\n");
      o.during?.();
      return { ok: true, finishReason: "stop", text: JSON.stringify({ action: "resolve", incidentId: "i1", reason: "x", ...OK, ...evidence }) } as never;
    },
  });
  return { outcome, prompt };
};
const closed = (t: Tables) => t[INC]![0]!["status"] === "resolved";
const conv = (t: Tables) => t[CONVS]![0]!;
const inQueue = (t: Tables) => conv(t)["status"] === "needs_human";

describe("baixa pela fala do hóspede", () => {
  it.each(["normal", "grave"])("%s resolvida só com orientação ⇒ fecha e registra, sem texto do hóspede", async (severity) => {
    const t = base({ severity });
    expect((await read(t)).outcome).toEqual({ status: "applied", action: "resolve", incidentId: "i1" });
    expect(t[INC]![0]).toMatchObject({ status: "resolved", resolved_by: "ai" });
    const trail = t[EVENTS]!.filter((e) => e["event_type"] === INCIDENT_CLOSED_EVENT);
    expect(trail).toMatchObject([{ entity_id: "i1", actor_type: "AI_AGENT", metadata: { proof_message_id: "c", team_action: "none", left_queue: true } }]);
    expect(JSON.stringify(trail)).not.toMatch(/texto de|Não consegue/);
  });
  it.each([
    ["código que não existe", { proof: "m9" }, "unproven"],
    ["sem código", { proof: undefined }, "unproven"],
    ["código malformado", { proof: "c" }, "unproven"],
    ["fala da IA", { proof: "m2" }, "unproven"],
    ["fala anterior ao chamado", { proof: "m1" }, "unproven"],
    ["risco à segurança", { safetyRisk: true }, "safety_risk"],
    ["risco ausente", { safetyRisk: undefined }, "safety_risk"],
    ["risco inválido", { safetyRisk: "false" }, "safety_risk"],
    ["ainda falta reparo, gasto ou visita", { teamAction: "pending" }, "team_action_pending"],
    ["ação da equipe ausente", { teamAction: undefined }, "team_action_pending"],
    ["ação da equipe inválida", { teamAction: "talvez" }, "team_action_pending"],
  ])("%s ⇒ não fecha, seja normal ou grave", async (_n, evidence, reason) => {
    for (const severity of ["normal", "grave"]) {
      const t = base({ severity });
      expect((await read(t, evidence)).outcome).toEqual({ status: "blocked", reason });
      expect([closed(t), inQueue(t), t[EVENTS]]).toEqual([false, true, []]);
    }
  });
  it("a equipe já fez o serviço ⇒ a normal fecha; a grave fica para uma pessoa", async () => {
    const [normal, grave] = [base(), base({ severity: "grave" })];
    await read(normal, { teamAction: "done" });
    expect((await read(grave, { teamAction: "done" })).outcome).toEqual({ status: "blocked", reason: "grave_needs_human" });
    expect([closed(normal), closed(grave)]).toEqual([true, false]);
  });
  it("grave com uma pessoa no comando, ou sem dar para saber ⇒ não fecha; a normal fecha", async () => {
    const taken = { status: "assigned", assigned_to: "u1" };
    const grave = base({ severity: "grave" }, taken);
    expect((await read(grave)).outcome).toEqual({ status: "blocked", reason: "assumed" });
    const unread = base({ severity: "grave" });
    const real = memoryDb(unread) as unknown as { from: (t: string) => Record<string, unknown> };
    const broken = memoryDb(unread, { read: [CONVS] }) as unknown as typeof real;
    const db = { from: (n: string) => {
      const q = real.from(n);
      const select = q["select"] as (c: string) => unknown;
      q["select"] = (c: string) => (n === CONVS && c === "id, status" ? (broken.from(n)["select"] as (c: string) => unknown)(c) : select(c));
      return q;
    } };
    expect((await read(unread, {}, { db })).outcome).toEqual({ status: "blocked", reason: "assumed" });
    const normal = base({}, taken);
    await read(normal);
    expect([closed(grave), closed(unread), closed(normal)]).toEqual([false, false, true]);
    expect(conv(normal)["status"]).toBe("assigned");
  });
  it("o hóspede escreveu durante a leitura (\"voltou\") ⇒ não fecha: a fala nova tem a própria leitura", async () => {
    const t = base();
    expect((await read(t, {}, { during: () => t[MSGS]!.push(msg("d", "20:01")) })).outcome).toEqual({ status: "skipped", reason: "superseded" });
    expect(closed(t)).toBe(false);
    expect(t[INC]![0]).not.toHaveProperty("updated_at"); // nem chega a gravar
  });
  /** Roda `f` uma vez, logo depois de a baixa ser gravada. */
  const afterClose = (t: Tables, f: () => void, broken?: Fail) => {
    const real = memoryDb(t) as unknown as { from: (t: string) => unknown };
    let done = false;
    return { from: (n: string) => {
      if (closed(t) && !done) { done = true; f(); }
      return (done && broken && n === INC ? (memoryDb(t, broken) as unknown as typeof real) : real).from(n);
    } };
  };
  it("fala nova logo depois de gravar ⇒ desfaz só a própria baixa e não toca na fila", async () => {
    const t = base();
    const db = afterClose(t, () => t[MSGS]!.push(msg("d", "20:02")));
    expect((await read(t, {}, { db })).outcome).toEqual({ status: "skipped", reason: "superseded" });
    expect(t[INC]![0]).toMatchObject({ status: "open", resolved_at: null, resolved_by: null, resolution_reason: null, reopened_count: 0 });
    expect([inQueue(t), conv(t)["handoff_reason"], t[EVENTS]]).toEqual([true, REASON, []]);
  });
  it.each([
    ["uma pessoa fechou de novo", { resolved_at: "2026-12-26T20:03:00Z", resolved_by: "human" }],
    ["uma pessoa fechou no mesmo instante", { resolved_by: "human" }],
    ["outra leitura fechou depois", { resolved_at: "2026-12-26T20:03:00Z" }],
    ["o hóspede já reabriu", { status: "open", resolved_at: null, reopened_count: 1 }],
  ])("fala nova, mas %s ⇒ vale o que já foi feito", async (_n, change) => {
    const t = base();
    const db = afterClose(t, () => { t[MSGS]!.push(msg("d", "20:02")); Object.assign(t[INC]![0]!, change); });
    expect((await read(t, {}, { db })).outcome).toEqual({ status: "skipped", reason: "superseded" });
    expect(t[INC]![0]).toMatchObject(change);
    expect([inQueue(t), t[EVENTS]]).toEqual([true, []]);
  });
  it("não deu para desfazer ⇒ erro grave registrado, e a conversa fica na fila", async () => {
    const t = base();
    const db = afterClose(t, () => t[MSGS]!.push(msg("d", "20:02")), { read: [INC] });
    expect((await read(t, {}, { db })).outcome).toEqual({ status: "error" });
    expect(inQueue(t)).toBe(true);
    expect(t[EVENTS]).toMatchObject([{ severity: "critical", metadata: { undo_failed: true, left_queue: false } }]);
  });
  it("outra pessoa fechou no meio ⇒ não sobrescreve nem registra", async () => {
    const t = base();
    expect((await read(t, {}, { during: () => Object.assign(t[INC]![0]!, { status: "resolved", resolved_by: "human" }) })).outcome).toEqual({ status: "error" });
    expect(t[INC]![0]!["resolved_by"]).toBe("human");
    expect([inQueue(t), t[EVENTS]]).toEqual([true, []]);
  });
  it("a palavra da equipe fecha como antes, sem precisar de prova", async () => {
    const t = base({ severity: "grave" });
    t[MSGS]!.push(msg("h", "20:30", "human"));
    await read(t, { proof: undefined, teamAction: undefined, safetyRisk: undefined, queueReasonSettled: undefined }, { trigger: "team" });
    expect(t[INC]![0]).toMatchObject({ status: "resolved", resolved_by: "human" });
    expect(inQueue(t)).toBe(true);
  });
  it("reclamação posterior reabre, e o registro da baixa permanece", async () => {
    const t = base();
    await read(t);
    t[MSGS]!.push(msg("d", "21:00"));
    await read(t, { action: "reopen" });
    expect(t[INC]![0]).toMatchObject({ status: "open", reopened_count: 1, resolution_reason: null });
    expect(t[EVENTS]!.filter((e) => e["event_type"] === INCIDENT_CLOSED_EVENT)).toHaveLength(1);
  });
});

describe("saída da fila", () => {
  it("motivo inteiro resolvido e nada pendente ⇒ a conversa volta para a IA", async () => {
    const t = base();
    await read(t);
    expect(conv(t)).toMatchObject({ status: "ai", handoff_reason: null, handoff_urgency: null, handoff_at: null });
  });
  const stays = async (t: Tables, evidence: Row = {}, o: Parameters<typeof read>[2] = {}) => {
    await read(t, evidence, o);
    expect(closed(t)).toBe(true);
    expect(conv(t)["handoff_reason"]).not.toBeNull();
    expect(conv(t)["status"]).not.toBe("ai");
    expect(t[EVENTS]!.at(-1)).toMatchObject({ metadata: { left_queue: false } });
  };
  it.each([[false], [undefined], ["true"]])("motivo da fila ainda não resolvido (%j) ⇒ a ocorrência fecha e a conversa fica", async (queueReasonSettled) => stays(base(), { queueReasonSettled }));
  it("pedido da plataforma no motivo ⇒ fica: só o anfitrião aceita ou recusa", async () => stays(base({}, { handoff_reason: `${REASON} | ${PLATFORM_CHANGE_REASON}` })));
  it("outra ocorrência aberta ⇒ fica", async () => {
    const t = base();
    t[INC]!.push(incident({ id: "i2", summary: "Falta toalha" }));
    await stays(t);
  });
  it("decisão pendente ⇒ fica", async () => {
    const t = base();
    t["guest_ai_human_decisions"]!.push({ id: "d1", kind: "late_checkout", status: "pending", conversation_id: "c1", created_at: "2026-12-26T19:00:00Z", trigger_message_id: "a" });
    await stays(t);
  });
  it("outro problema já entregue à equipe ⇒ fica", async () => {
    const t = base();
    t[EVENTS]!.push({ id: "e1", event_type: "guest_ai.problem_transferred", conversation_id: "c1", correlation_id: null, created_at: "2026-12-26T19:00:00Z", metadata: { origin_message_id: "a" } });
    await stays(t);
  });
  it.each(["guest_ai_human_decisions"])("%s ilegível ⇒ fica", async (table) => stays(base(), {}, { fail: { read: [table] } }));
  it("ocorrências ou problemas ilegíveis na hora de sair ⇒ fica", async () => {
    for (const table of [INC, EVENTS]) {
      const t = base();
      const real = memoryDb(t) as unknown as { from: (t: string) => unknown };
      const broken = memoryDb(t, { read: [table] }) as unknown as typeof real;
      await stays(t, {}, { db: { from: (n: string) => (closed(t) ? broken : real).from(n) } });
    }
  });
  it.each([
    ["uma pessoa assumiu", { status: "assigned", assigned_to: "u1" }],
    ["saiu da fila por outro caminho", { status: "assigned" }],
    ["ganhou responsável", { assigned_to: "u1" }],
    ["o motivo mudou", { handoff_reason: `${REASON} | Hóspede pediu uma pessoa` }],
    ["entrou de novo na fila", { handoff_at: "2026-12-26T20:00:30Z" }],
    ["a urgência mudou", { handoff_urgency: "normal" }],
  ])("%s durante a leitura ⇒ fica como está", async (_n, change) => {
    const t = base();
    await stays(t, {}, { during: () => Object.assign(conv(t), change) });
    expect(conv(t)).toMatchObject(change);
  });
  it("com responsável desde antes ⇒ fica", async () => stays(base({}, { assigned_to: "u1" })));
  it("urgência vazia também sai", async () => {
    const t = base({}, { handoff_urgency: null });
    await read(t);
    expect(conv(t)["status"]).toBe("ai");
  });
  it.each(["guest", "human"] as const)("fala nova (%s) já na hora de sair ⇒ fica", async (who) => {
    const t = base();
    const real = memoryDb(t) as unknown as { from: (t: string) => unknown };
    // a leitura das decisões só acontece na saída, depois da releitura da baixa
    await stays(t, {}, { db: { from: (n: string) => {
      if (closed(t) && n === "guest_ai_human_decisions" && t[MSGS]!.length === 3) t[MSGS]!.push(msg("d", "20:02", who));
      return real.from(n);
    } } });
  });
  it("a IA respondeu enquanto isso ⇒ sai do mesmo jeito", async () => {
    const t = base();
    await read(t, {}, { during: () => t[MSGS]!.push(msg("d", "20:01", "ai")) });
    expect(conv(t)["status"]).toBe("ai");
  });
  it("a equipe falou durante a leitura ⇒ a ocorrência fecha e a conversa fica com ela", async () => {
    const t = base();
    await stays(t, {}, { during: () => t[MSGS]!.push(msg("d", "20:01", "human")) });
  });
});

describe("o que o modelo recebe e devolve", () => {
  it("cada fala tem código, e o motivo da fila vai sem senha", async () => {
    const { prompt } = await read(base({}, { handoff_reason: `${REASON}. Senha: 482915#` }));
    expect(prompt).toMatch(/\[m1 · .*texto de a/);
    expect(prompt).toMatch(/\[m3 · .*texto de c/);
    expect(prompt).toContain(`Motivo da conversa na fila da equipe: ${REASON}`);
    expect(prompt).not.toContain("482915");
  });
  it("fora da fila, isso é dito", async () => {
    expect((await read(base({}, { status: "ai" }))).prompt).toContain("(não está na fila)");
  });
  it("agradecimento sozinho não resolve e a dúvida tem lado certo", () => {
    const system = String(buildDetectorMessages({ trigger: "guest", entry: "unknown", open: [], recentlyResolved: [], messages: [] })[0]!.content);
    expect(system).toContain("Agradecimento sozinho, promessa de providência futura, silêncio ou mudança de assunto NÃO resolvem");
    expect(system).toContain("Na dúvida: pending, true e false");
    expect(system).toContain("problema resolvido não cancela o pedido do hóspede de falar com uma pessoa");
  });
  it("campos ausentes valem pelo lado seguro", () => {
    expect(parseDetectorOutput('{"action":"resolve","incidentId":"i1"}', { open: ["i1"], resolved: [] })).toMatchObject({ evidence: { proof: null, teamAction: "pending", safetyRisk: true, queueReasonSettled: false } });
  });
});
