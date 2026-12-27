/**
 * DECISÃO HUMANA COM 1 CLIQUE (10/11/2026): detecção do pedido de exceção ⇒ decisão + silêncio da IA; silêncio
 * absoluto com decisão pendente; clique ⇒ ação oficial + UMA resposta; duplo clique barrado; "Eu assumo" sem
 * envio; nenhum rótulo proibido na tela.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildDecisionOptions,
  visibleDecisionOptions,
  buildDecisionQuestion,
  decidedHeadline,
  decisionHandoffReason,
  decisionKindFromRequests,
  writtenTimes,
  isDecisionHandoffReason,
} from "@/lib/guest-ai-decision";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { decideHumanDecision, openHumanDecision, hasPendingDecision, type DecisionDb } from "@/lib/guest-ai-decision.server";
import { fallbackDecisionReply, generateDecisionReply, type DecisionReplyInput } from "@/lib/guest-ai-decision-reply.server";

const SRC = path.resolve(__dirname, "../..");
const ON = { GUEST_AI_AUTONOMOUS: "on" };
const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1" };

// ─────────────── banco falso (só o que o servidor usa) ───────────────
type Rows = Record<string, Array<Record<string, unknown>>>;
function fakeDb(rows: Rows, rpc: (fn: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null }) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const updates: Array<{ table: string; patch: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const db: DecisionDb = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const gts: Array<[string, string]> = [];
      let patch: Record<string, unknown> | null = null;
      let insertRow: Record<string, unknown> | null = null;
      const match = () =>
        (rows[table] ?? []).filter(
          (r) => filters.every(([k, v]) => r[k] === v) && gts.every(([k, v]) => typeof r[k] !== "string" || (r[k] as string) > v),
        );
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        is: (k: string, v: null) => (filters.push([k, v ?? undefined]), q),
        gt: (k: string, v: string) => (gts.push([k, v]), q),
        neq: () => q,
        in: () => q,
        order: () => q,
        limit: () => Promise.resolve({ data: match(), error: null }),
        maybeSingle: () => Promise.resolve({ data: match()[0] ?? null, error: null }),
        single: () => Promise.resolve({ data: insertRow ? { id: "new-id" } : (match()[0] ?? null), error: null }),
        update: (p: Record<string, unknown>) => ((patch = p), q),
        insert: (r: Record<string, unknown>) => ((insertRow = r), inserts.push({ table, row: r }), q),
        then: (res: (v: unknown) => unknown) => {
          if (patch) updates.push({ table, patch });
          return Promise.resolve({ data: match(), error: null }).then(res);
        },
      };
      return q;
    },
    rpc(fn, args) {
      calls.push({ fn, args });
      const r = rpc(fn, args);
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    },
  };
  return { db, calls, updates, inserts };
}

const DECISION = {
  id: "d1",
  property_id: "p1",
  conversation_id: "c1",
  trigger_message_id: "m1",
  kind: "late_checkout",
  question_text: "Mariana pede saída às 13h. Aprovar como cortesia?",
  options: buildDecisionOptions("late_checkout", "13:00"),
  status: "decided",
  decided_option_id: "approve",
  decided_by: "u1",
  decided_at: "2026-11-10T17:02:00Z",
  ai_reply_status: "pending",
  ai_reply_message_id: null,
  created_at: "2026-11-10T17:00:00Z",
};
const BASE_ROWS = (): Rows => ({
  guest_ai_human_decisions: [DECISION],
  property_chat_conversations: [
    { id: "c1", property_id: "p1", guest_name: "Mariana Souza", guest_session_id: "guest-abc", reservation_id: "r1", status: "needs_human" },
  ],
  properties: [{ id: "p1", name: "Studio 104", owner_id: "t1", checkout_time: "11:00", checkin_time: "15:00", wifi_password: "senha-wifi-123", lock_code: "4321" }],
  property_chat_messages: [{ id: "m1", conversation_id: "c1", content: "Posso sair às 13h amanhã?" }],
  guest_arrival_status: [{ id: "card-1", reservation_id: "r1", kind: "checkout", late_checkout_time: null }],
  property_reservations: [{ id: "r1", checkout_date: "2026-11-11" }],
});
const claimed = (optionId: string) => (fn: string) =>
  fn === "guest_ai_decision_claim"
    ? { data: { result: "claimed", id: "d1", kind: "late_checkout", option: DECISION.options.find((o) => o.id === optionId) } }
    : fn === "guest_ai_decision_mark_reply"
      ? { data: { result: "marked" } }
      : { data: null };

// ─────────────── parte pura ───────────────
describe("Decisão · parte pura", () => {
  it("só exceções do dia a dia viram decisão (datas, preço e cancelamento seguem o encaminhamento normal)", () => {
    expect(decisionKindFromRequests(["late_checkout"])).toBe("late_checkout");
    expect(decisionKindFromRequests(["early_checkin"])).toBe("early_checkin");
    expect(decisionKindFromRequests(["other_conditions"])).toBe("operational_concession");
    expect(decisionKindFromRequests(["dates", "price", "cancellation", "guest_count"])).toBeNull();
    expect(decisionKindFromRequests([])).toBeNull();
  });

  it("lê o horário pedido em pt/en", () => {
    expect(writtenTimes(["Posso sair às 13h amanhã?"])).toEqual({ times: ["13:00"], doubt: false });
    expect(writtenTimes(["dá pra ficar até 13h30?"])).toEqual({ times: ["13:30"], doubt: false });
    expect(writtenTimes(["check out at 1pm please"])).toEqual({ times: ["13:00"], doubt: false });
    expect(writtenTimes(["can we leave at 12:45?"])).toEqual({ times: ["12:45"], doubt: false });
    expect(writtenTimes(["posso sair mais tarde?"])).toEqual({ times: [], doubt: false });
  });

  it("botões: 2–4, rótulos curtos (cabem a 360px), sem rótulos proibidos", () => {
    for (const [kind, t] of [["late_checkout", "13:00"], ["late_checkout", null], ["early_checkin", "10:00"], ["operational_concession", null]] as const) {
      const opts = buildDecisionOptions(kind, t);
      expect(opts.length).toBeGreaterThanOrEqual(2);
      expect(opts.length).toBeLessThanOrEqual(4);
      for (const o of opts) {
        expect(o.label.length).toBeLessThanOrEqual(26);
        expect(o.label).not.toMatch(/Pr:|Propriet[aá]rio\(a\):/);
        expect(o.id).toMatch(/^[a-z][a-z0-9_]{0,31}$/);
      }
      expect(opts.some((o) => o.ai_intent === "assume")).toBe(true);
    }
    // Mockup ATD-D04/M05 (25/11/2026): em destaque o que mais beneficia o anfitrião — sem entrada no mesmo dia, cobrar;
    // com entrada/saída na sequência, recusar. "Eu Assumo a Conversa" fica só nos dados (oculto na tela).
    expect(buildDecisionOptions("late_checkout", "13:00")[0]).toMatchObject({ id: "charge", label: "Cobrar Meia Diária", variant: "primary" });
    expect(buildDecisionOptions("late_checkout", "13:00")[1]).toMatchObject({ id: "approve", label: "Aprovar como Cortesia", time: "13:00" });
    const conflict = buildDecisionOptions("late_checkout", "13:00", { conflict: true });
    expect(conflict[0]).toMatchObject({ id: "decline", label: "Recusar com Gentileza", variant: "primary" });
    expect(conflict.filter((o) => o.variant === "primary")).toHaveLength(1);
    expect(visibleDecisionOptions(conflict).some((o) => o.ai_intent === "assume")).toBe(false);
  });

  it("pergunta curta (≤ 45 palavras) com horário oficial e entrada no mesmo dia", () => {
    const q = buildDecisionQuestion({
      kind: "late_checkout", guestName: "Mariana Souza", time: "13:00", officialCheckout: "11:00", officialCheckin: null,
      sameDayArrival: false, internalQuestion: null, guestMessage: null,
    });
    expect(q).toBe("Mariana pede saída às **13h00**, sendo o oficial às **11h00**. **Não há entrada no mesmo dia.**");
    expect(q).not.toMatch(/\?$/);
    const long = buildDecisionQuestion({
      kind: "operational_concession", guestName: null, time: null, officialCheckout: null, officialCheckin: null,
      sameDayArrival: null, internalQuestion: null, guestMessage: "palavra ".repeat(200),
    });
    expect(long.split(/\s+/).length).toBeLessThanOrEqual(46);
  });

  it("motivo do chamado identifica a decisão na bolha; carimbo do estado decidido", () => {
    const r = decisionHandoffReason("late_checkout", "13:00");
    expect(r).toBe("Decisão pendente · late check-out às 13h");
    expect(isDecisionHandoffReason(r)).toBe(true);
    expect(isDecisionHandoffReason("Encaminhado para atendimento humano.")).toBe(false);
    expect(decidedHeadline(DECISION as never, "Arthur")).toBe("Late check-out aprovado · 13h");
    expect(decidedHeadline({ ...DECISION, decided_option_id: "assume" } as never, "Arthur")).toBe("Arthur assumiu a conversa");
  });
});

// ─────────────── slot: silêncio e abertura ───────────────
const stored = (over: Record<string, unknown> = {}) => ({
  status: "stored",
  state: "available",
  result: { text: "Vou verificar com a equipe!", handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: ["late_checkout"], ...over },
});
const slotDeps = (over: Record<string, unknown> = {}) => ({
  env: ON,
  validate: async () => ({ propertyId: "p1" }),
  humanActive: async () => false,
  pendingDecision: async () => false,
  ...over,
});

describe("Decisão · slot (silêncio absoluto da IA)", () => {
  it("decisão pendente NÃO silencia a conversa (15/11/2026): a IA gera e responde os demais assuntos", async () => {
    const generate = vi.fn(async () => stored({ text: "O Wi-Fi fica na sala.", formalChangeRequests: [], handoffNeeded: false }));
    const r = await requestGuestAiReply(REQ, slotDeps({ pendingDecision: async () => true, generate }) as never);
    expect(generate).toHaveBeenCalled();
    expect(r).toEqual({ reply: "O Wi-Fi fica na sala.", handoff: false });
  });

  it("pedido de exceção ⇒ abre a decisão e push prioritário; o texto VALIDADO do modelo é preservado (diretiva 11/11/2026)", async () => {
    const openDecision = vi.fn(async () => ({ opened: true, reason: "Decisão pendente · late check-out às 13h" }));
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ handoffNeeded: true }), openDecision }) as never);
    expect(openDecision).toHaveBeenCalledWith(expect.objectContaining({ conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["late_checkout"] }));
    expect({ ...r, formalChange: undefined }).toEqual({ reply: "Vou verificar com a equipe!", handoff: true, handoffReason: "Decisão pendente · late check-out às 13h", handoffUrgency: "high" });  // A3: rastro conferido no oráculo m7572-a3
  });

  it("pedido de exceção sem texto do modelo ⇒ encaminhamento silencioso, sem texto fixo (diretiva 11/11/2026)", async () => {
    const openDecision = vi.fn(async () => ({ opened: true, reason: "Decisão pendente · late check-out às 13h" }));
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text: "" }), openDecision }) as never);
    expect({ ...r, formalChange: undefined }).toEqual({ reply: "", handoff: true, handoffReason: "Decisão pendente · late check-out às 13h", handoffUrgency: "high" });  // A3: rastro conferido no oráculo m7572-a3
  });

  it("já havia decisão aberta para o assunto ⇒ o texto validado (demais assuntos) segue; sem texto, encaminhamento silencioso", async () => {
    const openDecision = async () => ({ opened: false, code: "exists", reason: "Decisão pendente · x" });
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ handoffNeeded: true }), openDecision }) as never);
    expect(r).toMatchObject({ reply: "Vou verificar com a equipe!", handoff: true, handoffReason: "Decisão pendente · x" });
    const mute = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text: "" }), openDecision }) as never);
    expect(mute?.reply).toBe("");
  });

  it("late check-out já autorizado ou falha ao abrir (tabela ausente) ⇒ responde e AINDA avisa a equipe (alteração formal)", async () => {
    for (const code of ["already_authorized", "error", "not_an_exception"]) {
      const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ handoffNeeded: true }), openDecision: async () => ({ opened: false, code }) }) as never);
      expect({ ...r, formalChange: undefined }, code).toEqual({ reply: "Vou verificar com a equipe!", handoff: true, handoffReason: "Pedido de alteração formal: late check-out", handoffUrgency: "normal" });  // A3: rastro conferido no oráculo m7572-a3
    }
  });

  it("cancelamento/datas/valor: a IA responde ao hóspede E a equipe é SEMPRE avisada, mesmo sem o modelo marcar encaminhamento", async () => {
    const reply = "Sinto muito pelo imprevisto! O cancelamento é feito pelo próprio Airbnb, em 'Alterar ou cancelar'.";
    const openDecision = vi.fn(async () => ({ opened: false, code: "not_an_exception" }));
    const r = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => stored({ text: reply, formalChangeRequests: ["cancellation"], handoffNeeded: false }), openDecision }) as never,
    );
    expect({ ...r, formalChange: undefined }).toEqual({ reply, handoff: true, handoffReason: "Pedido de alteração formal: cancelamento", handoffUrgency: "normal" });  // A3: rastro conferido no oráculo m7572-a3
    const multi = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => stored({ text: "ok", formalChangeRequests: ["dates", "price"], handoffNeeded: true, handoffUrgency: "high", internalQuestion: "Hóspede quer mudar as datas; aceitar?" }), openDecision }) as never,
    );
    expect({ ...multi, formalChange: undefined }).toEqual({ reply: "ok", handoff: true, handoffReason: "Hóspede quer mudar as datas; aceitar?", handoffUrgency: "high" });
    // sem texto (falha/silêncio) com alteração formal ⇒ encaminha mesmo assim
    const silent = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => ({ status: "stored", state: "no_suggestion", result: { text: null, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: ["guest_count"] } }), openDecision }) as never,
    );
    expect(silent).toMatchObject({ reply: "", handoff: true, handoffReason: "Pedido de alteração formal: número de hóspedes" });
  });

  it("sem pedido formal ⇒ resposta normal, nenhuma decisão", async () => {
    const openDecision = vi.fn();
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text: "O Wi-Fi fica na sala.", formalChangeRequests: [] }), openDecision }) as never);
    expect(r).toEqual({ reply: "O Wi-Fi fica na sala.", handoff: false });
    expect(openDecision).not.toHaveBeenCalled();
  });
});

// ─────────────── servidor: abrir ───────────────
describe("Decisão · abertura no servidor", () => {
  it("monta pergunta e botões e chama a RPC de abertura", async () => {
    const rows = BASE_ROWS();
    const f = fakeDb(rows, (fn) => (fn === "guest_ai_decision_open" ? { data: { result: "opened", id: "d9" } } : { data: null }));
    const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["late_checkout"], internalQuestion: null }, { db: f.db });
    expect(r).toMatchObject({ opened: true, id: "d9", kind: "late_checkout", reason: "Decisão pendente · late check-out às 13h" });
    const call = f.calls.find((c) => c.fn === "guest_ai_decision_open")!;
    expect(call.args).toMatchObject({ p_tenant_id: "t1", p_property_id: "p1", p_conversation_id: "c1", p_trigger_message_id: "m1", p_kind: "late_checkout" });
    expect(String(call.args["p_question_text"])).toMatch(/^Mariana pede saída às \*\*13h00\*\*, sendo o oficial às \*\*11h00\*\*/);
    expect((call.args["p_options"] as Array<{ id: string }>).map((o) => o.id)).toEqual(["charge", "approve", "decline", "assume"]);
  });

  it("late check-out já concedido no card ⇒ não abre decisão", async () => {
    const rows = BASE_ROWS();
    rows["guest_arrival_status"]![0]!["late_checkout_time"] = "13:00";
    const f = fakeDb(rows, () => ({ data: null }));
    const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["late_checkout"], internalQuestion: null }, { db: f.db });
    expect(r).toEqual({ opened: false, code: "already_authorized" });
    expect(f.calls).toHaveLength(0);
  });

  describe("prazo de 2 h e fala humana (caso Carlos, 12/11/2026)", () => {
    const NOW = Date.parse("2026-11-12T14:00:00Z");
    const rowsWith = (openedAt: string, msgs: Array<Record<string, unknown>> = []) => ({
      guest_ai_human_decisions: [{ id: "d1", conversation_id: "c1", status: "pending", created_at: openedAt }],
      property_chat_messages: msgs,
    });
    const pending = (rows: Rows) => hasPendingDecision("c1", { db: fakeDb(rows, () => ({})).db, now: () => NOW });
    it("aberta há 30 min, sem fala humana depois ⇒ ainda cala a IA", async () => {
      expect(await pending(rowsWith("2026-11-12T13:30:00Z"))).toBe(true);
    });
    it("aberta há mais de 2 h ⇒ não cala mais a IA", async () => {
      expect(await pending(rowsWith("2026-11-11T14:04:36Z"))).toBe(false);
    });
    it("atendente humano falou depois de aberta ⇒ pendência tratada, a IA volta", async () => {
      const msgs = [{ id: "h1", conversation_id: "c1", role: "assistant", sender_type: "human", created_at: "2026-11-12T13:45:00Z" }];
      expect(await pending(rowsWith("2026-11-12T13:30:00Z", msgs))).toBe(false);
    });
    it("mensagem automática (sistema) ou da IA depois não conta como fala humana", async () => {
      const msgs = [
        { id: "s1", conversation_id: "c1", role: "assistant", sender_type: "system", created_at: "2026-11-12T13:45:00Z" },
        { id: "a1", conversation_id: "c1", role: "assistant", sender_type: "ai", created_at: "2026-11-12T13:46:00Z" },
      ];
      expect(await pending(rowsWith("2026-11-12T13:30:00Z", msgs))).toBe(true);
    });
    it("fala humana ANTES da abertura não libera", async () => {
      const msgs = [{ id: "h0", conversation_id: "c1", role: "assistant", sender_type: "human", created_at: "2026-11-12T13:00:00Z" }];
      expect(await pending(rowsWith("2026-11-12T13:30:00Z", msgs))).toBe(true);
    });
  });

  it("leitura da pendência falhando (tabela ainda não aplicada) ⇒ não silencia a IA", async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: "relation does not exist" } }) }) }) }) }) };
    expect(await hasPendingDecision("c1", { db: db as never })).toBe(false);
  });
});

// ─────────────── servidor: o clique ───────────────
describe("Decisão · clique (1 toque)", () => {
  it("aprovar late check-out ⇒ RPC oficial em nome de quem clicou + UMA resposta da IA + conversa sai da fila", async () => {
    const f = fakeDb(BASE_ROWS(), claimed("approve"));
    const reply = vi.fn(async (_i: DecisionReplyInput) => ({ text: "Tudo certo, Mariana! Pode sair até as 13h.", source: "model" as const }));
    const deliver = vi.fn(async (_p: unknown) => "msg-ai-1");
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "approve", userId: "u1" }, { db: f.db, reply, deliver });
    expect(r).toEqual({ ok: true, outcome: "replied", replySource: "model" });
    expect(f.calls.find((c) => c.fn === "guest_ai_decision_claim")!.args).toEqual({ p_decision_id: "d1", p_actor: "u1", p_option_id: "approve" });
    expect(f.calls.find((c) => c.fn === "internal_set_late_checkout")!.args).toEqual({ _arrival_status_id: "card-1", _actor: "u1", _time: "13:00" });
    expect(reply).toHaveBeenCalledTimes(1);
    expect(reply.mock.calls[0]![0]).toMatchObject({ kind: "late_checkout", intent: "approve", time: "13:00", officialCheckout: "11:00" });
    expect(reply.mock.calls[0]![0].forbiddenValues).toEqual(["senha-wifi-123", "4321"]);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledWith({ conversationId: "c1", session: "guest-abc", propertyId: "p1", text: "Tudo certo, Mariana! Pode sair até as 13h." });
    expect(f.calls.find((c) => c.fn === "guest_ai_decision_mark_reply")!.args).toEqual({ p_decision_id: "d1", p_status: "sent", p_message_id: "msg-ai-1" });
    expect(f.updates.find((u) => u.table === "property_chat_conversations")!.patch).toMatchObject({ status: "ai", handoff_reason: null });
  });

  it("confere antes de enviar: a equipe já respondeu o mesmo pedido ⇒ registra 'respondido pela equipe' e a IA não envia nada", async () => {
    const rows = BASE_ROWS();
    const trig = (rows["guest_ai_human_decisions"]![0] as Record<string, unknown>)["trigger_message_id"] as string;
    rows["property_chat_messages"] = [
      { id: trig, conversation_id: "c1", content: "posso sair às 13h?", sender_type: "guest", created_at: "2026-11-12T13:00:00Z" },
      { id: "h1", conversation_id: "c1", content: "Pode sim, até 13h!", sender_type: "human", is_internal_note: false, created_at: "2026-11-12T13:05:00Z" },
    ];
    const f = fakeDb(rows, claimed("assume"));
    const reply = vi.fn();
    const deliver = vi.fn();
    const topic = vi.fn(async () => "answered" as const);
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "approve", userId: "u1" }, { db: f.db, reply, deliver, topic });
    expect(r).toEqual({ ok: true, outcome: "already_answered" });
    expect(topic).toHaveBeenCalledTimes(1);
    expect(f.calls.find((c) => c.fn === "guest_ai_decision_claim")!.args).toMatchObject({ p_option_id: "assume" });
    expect(f.calls.find((c) => c.fn === "internal_set_late_checkout")).toBeUndefined();
    expect(reply).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it("sem fala da equipe depois do pedido: nem consulta o modelo", async () => {
    const f = fakeDb(BASE_ROWS(), claimed("approve"));
    const topic = vi.fn(async () => "answered" as const);
    await decideHumanDecision(
      { decisionId: "d1", optionId: "approve", userId: "u1" },
      { db: f.db, reply: async () => ({ text: "ok", source: "model" as const }), deliver: async () => "m", topic },
    );
    expect(topic).not.toHaveBeenCalled();
  });

  it("duplo clique: o segundo é barrado pelo banco — nenhuma ação, nenhuma resposta", async () => {
    const f = fakeDb(BASE_ROWS(), (fn) => (fn === "guest_ai_decision_claim" ? { data: { result: "already_decided", decided_by: "u1", decided_option_id: "approve" } } : { data: null }));
    const reply = vi.fn();
    const deliver = vi.fn();
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "decline", userId: "u2" }, { db: f.db, reply, deliver });
    expect(r).toMatchObject({ ok: false, code: "already_decided", decidedBy: "u1" });
    expect(f.calls.map((c) => c.fn)).toEqual(["guest_ai_decision_claim"]);
    expect(reply).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
  });

  it("\"Eu assumo a conversa\" ⇒ conversa de quem clicou, IA em silêncio (nada vai ao hóspede)", async () => {
    const f = fakeDb(BASE_ROWS(), claimed("assume"));
    const reply = vi.fn();
    const deliver = vi.fn();
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "assume", userId: "u1" }, { db: f.db, reply, deliver });
    expect(r).toEqual({ ok: true, outcome: "silent" });
    expect(reply).not.toHaveBeenCalled();
    expect(deliver).not.toHaveBeenCalled();
    expect(f.calls.find((c) => c.fn === "internal_set_late_checkout")).toBeUndefined();
    expect(f.calls.find((c) => c.fn === "guest_ai_decision_mark_reply")!.args).toMatchObject({ p_status: "silent" });
    expect(f.updates[0]).toMatchObject({ table: "property_chat_conversations", patch: { status: "assigned", assigned_to: "u1" } });
  });

  it("recusar ⇒ sem ação no card, UMA resposta gentil", async () => {
    const f = fakeDb(BASE_ROWS(), claimed("decline"));
    const deliver = vi.fn(async () => "msg-2");
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "decline", userId: "u1" }, { db: f.db, reply: async (i) => ({ text: fallbackDecisionReply(i), source: "fallback" }), deliver });
    expect(r).toMatchObject({ ok: true, outcome: "replied" });
    expect(f.calls.find((c) => c.fn === "internal_set_late_checkout")).toBeUndefined();
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it("banco recusa o late check-out (permissão/horário) ⇒ NADA é dito ao hóspede", async () => {
    for (const [msg, code] of [["late_checkout_forbidden", "not_authorized"], ["late_checkout_must_be_after_official", "late_checkout_rejected"]] as const) {
      const f = fakeDb(BASE_ROWS(), (fn) => (fn === "internal_set_late_checkout" ? { error: { message: msg } } : claimed("approve")(fn)));
      const deliver = vi.fn();
      const r = await decideHumanDecision({ decisionId: "d1", optionId: "approve", userId: "u1" }, { db: f.db, reply: vi.fn(), deliver });
      expect(r).toEqual({ ok: false, code });
      expect(deliver).not.toHaveBeenCalled();
      expect(f.calls.find((c) => c.fn === "guest_ai_decision_mark_reply")!.args).toMatchObject({ p_status: "error" });
    }
  });

  it("entrega falhou ⇒ decisão fica, resposta marcada como erro, conversa continua na fila", async () => {
    const f = fakeDb(BASE_ROWS(), claimed("charge"));
    const r = await decideHumanDecision({ decisionId: "d1", optionId: "charge", userId: "u1" }, { db: f.db, reply: async () => ({ text: "x", source: "fallback" }), deliver: async () => null });
    expect(r).toEqual({ ok: true, outcome: "reply_failed", code: "delivery_failed" });
    expect(f.calls.find((c) => c.fn === "guest_ai_decision_mark_reply")!.args).toMatchObject({ p_status: "error" });
    expect(f.updates.find((u) => u.table === "property_chat_conversations")).toBeUndefined();
  });
});

// ─────────────── resposta única da IA ───────────────
describe("Decisão · resposta da IA (D9)", () => {
  const input: DecisionReplyInput = {
    conversationId: "00000000-0000-4000-8000-0000000000c1", triggerMessageId: null,
    kind: "late_checkout", intent: "approve", time: "13:00", officialCheckout: "11:00", officialCheckin: "15:00",
    guestName: "Mariana", guestMessage: "Posso sair às 13h?", propertyName: "Studio 104", voice: { surface: "airbnb", country: "Brasil" }, forbiddenValues: ["4321", "senha-wifi-123"],
  };
  const ok = (text: string) => ({ ok: true as const, text, finishReason: "stop" as const, telemetry: {} as never });

  it("usa o texto do modelo quando seguro; credenciais vão como valores proibidos", async () => {
    const llm = vi.fn(async (_m: unknown, _f: readonly string[]) => ok("Oi, Mariana! Pode sair até as 13h, com calma."));
    const r = await generateDecisionReply(input, { llm });
    expect(r).toEqual({ text: "Oi, Mariana! Pode sair até as 13h, com calma.", source: "model" });
    expect(llm.mock.calls[0]![1]).toEqual(["4321", "senha-wifi-123"]);
    expect(JSON.stringify(llm.mock.calls[0]![0])).not.toMatch(/4321|senha-wifi-123/);
  });

  it("saída com credencial, link ou falha do modelo ⇒ texto padrão (nunca vazio, nunca credencial)", async () => {
    for (const llm of [async () => ok("Código 4321, pode sair 13h"), async () => ok("veja https://x.y"), async () => ({ ok: false as const, error: { code: "timeout" as const, retryable: true, httpStatus: null }, telemetry: {} as never }), async () => { throw new Error("x"); }]) {
      const r = await generateDecisionReply(input, { llm: llm as never });
      expect(r.source).toBe("fallback");
      expect(r.text).toMatch(/13h/);
      expect(r.text).not.toMatch(/4321|senha/);
    }
  });
});

// ─────────────── tela e guardas estáticas ───────────────
describe("Decisão · tela e infraestrutura", () => {
  const card = readFileSync(path.join(SRC, "components/handoff/DecisionCard.tsx"), "utf8");
  it("cartão: sem rótulos proibidos, botões empilhados de largura total, carregando/desativado e aviso de concorrência", () => {
    expect(card).not.toMatch(/Pr:|Propriet[aá]rio\(a\):/);
    // Faixa da decisão (ATD-D04/M05): botões pequenos em linha no desktop; no celular grade de 2 com o destaque inteiro
    expect(card).toMatch(/grid grid-cols-2 gap-1\.5/);
    expect(card).toMatch(/col-span-2/);
    expect(card).toMatch(/visibleDecisionOptions/);
    expect(card).toMatch(/disabled=\{busy\}/);
    expect(card).toMatch(/animate-spin/);
    expect(card).toMatch(/Já decidido/);
    // Depois do clique: rótulo no gerúndio com spinner até a IA entregar (ATD-D18/M21)
    expect(card).toMatch(/decisionBusyLabel/);
  });
  it("chat e bolhas usam o cartão; a tabela está no tempo real", () => {
    expect(readFileSync(path.join(SRC, "components/handoff/ConversationView.tsx"), "utf8")).toMatch(/<DecisionStrip/);
    expect(readFileSync(path.join(SRC, "components/handoff/QuickChatBubbles.tsx"), "utf8")).toMatch(/Decisão pendente/);
    expect(readFileSync(path.join(SRC, "components/LiveSync.tsx"), "utf8")).toMatch(/"guest_ai_human_decisions"/);
  });
  it("encerrar a conversa expira a decisão pendente", () => {
    expect(readFileSync(path.join(SRC, "lib/handoff.functions.ts"), "utf8")).toMatch(/expirePendingDecisions\(data\.conversationId\)/);
  });
});

// ─────────────── exceções reais (02/12/2026, decisão do titular) ───────────────
describe("Decisão · tipos de exceção real", () => {
  it("troca de hóspede, cancelamento fora da regra e exceção comercial viram decisão própria; horário vem antes", () => {
    expect(decisionKindFromRequests(["guest_substitution"])).toBe("guest_substitution");
    expect(decisionKindFromRequests(["cancellation_exception"])).toBe("cancellation_exception");
    expect(decisionKindFromRequests(["commercial_exception", "other_conditions"])).toBe("commercial_exception");
    expect(decisionKindFromRequests(["late_checkout", "guest_substitution"])).toBe("late_checkout");
    // dúvida/pedido pela regra (Pilares 3.7 e 4.5) continua sem cartão
    expect(decisionKindFromRequests(["cancellation"])).toBeNull();
    expect(decisionKindFromRequests(["price"])).toBeNull();
  });

  it("botões: 2–4, id e rótulo aceitos pelo banco, destaque que protege o anfitrião, orientar no app", () => {
    for (const kind of ["guest_substitution", "cancellation_exception", "commercial_exception"] as const) {
      const o = buildDecisionOptions(kind, null);
      expect(o.length).toBeGreaterThanOrEqual(2);
      expect(o.length).toBeLessThanOrEqual(4);
      for (const x of o) {
        expect(x.id).toMatch(/^[a-z][a-z0-9_]{0,31}$/);
        expect(x.label.length).toBeLessThanOrEqual(40);
        expect(["approve", "charge", "decline", "assume"]).toContain(x.ai_intent);
      }
      expect(o.some((x) => x.ai_intent === "assume")).toBe(true);
    }
    expect(buildDecisionOptions("cancellation_exception", null).find((x) => x.variant === "primary")!.label).toBe("Manter a Regra da Plataforma");
    expect(buildDecisionOptions("guest_substitution", null).map((x) => x.id)).toEqual(["approve", "guide", "decline", "assume"]);
  });

  it("texto curto da faixa e registros com o assunto", () => {
    const q = buildDecisionQuestion({
      kind: "guest_substitution",
      guestName: "Mariana",
      time: null,
      officialCheckout: null,
      officialCheckin: null,
      sameDayArrival: null,
      internalQuestion: "Titular quer que o irmão, Pedro, fique no lugar dela de 12 a 15/12.",
      guestMessage: "Posso mandar meu irmão no meu lugar?",
    });
    expect(q.startsWith("**Troca de hóspede**: Titular quer")).toBe(true);
    expect(q.split(/\s+/).length).toBeLessThanOrEqual(46);
    const row = { kind: "guest_substitution" as const, options: buildDecisionOptions("guest_substitution", null), decided_option_id: "guide" };
    expect(decidedHeadline(row, "Arthur")).toBe("Troca de hóspede · Orientar no App da Plataforma");
    expect(decisionHandoffReason("cancellation_exception", null)).toBe("Decisão pendente · exceção de cancelamento");
  });

  it("resposta ao hóspede: o fato decidido nunca promete reembolso; orientar no app não concede nem recusa", () => {
    const base: DecisionReplyInput = {
      conversationId: "c1",
      triggerMessageId: "m1",
      kind: "cancellation_exception",
      intent: "decline",
      time: null,
      officialCheckout: "11:00",
      officialCheckin: "15:00",
      guestName: "Mariana",
      guestMessage: "Preciso cancelar e quero o reembolso integral.",
      propertyName: "Studio 104",
      voice: { surface: "airbnb", country: "Brasil" },
      forbiddenValues: [],
    };
    expect(fallbackDecisionReply(base)).toMatch(/política da sua reserva/);
    expect(fallbackDecisionReply({ ...base, optionId: "guide" })).toMatch(/aplicativo da plataforma/);
    expect(fallbackDecisionReply({ ...base, kind: "guest_substitution", intent: "approve" })).toMatch(/atualize o nome do hóspede/);
    expect(fallbackDecisionReply(base)).not.toMatch(/reembols/i);
  });

  it("abre a decisão com o tipo do modelo mesmo com horário na rajada (não vira saída tardia)", async () => {
    const rows = BASE_ROWS();
    rows["property_chat_messages"] = [{ id: "m1", conversation_id: "c1", content: "Meu irmão chega às 13h no meu lugar, pode ser?" }];
    const f = fakeDb(rows, (fn) => (fn === "guest_ai_decision_open" ? { data: { result: "opened", id: "d9" } } : { data: null }));
    const r = await openHumanDecision(
      { conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["guest_substitution"], internalQuestion: "Titular quer enviar o irmão no lugar dela." },
      { db: f.db },
    );
    expect(r).toMatchObject({ opened: true, kind: "guest_substitution", reason: "Decisão pendente · troca de hóspede" });
    const call = f.calls.find((c) => c.fn === "guest_ai_decision_open")!;
    expect(call.args["p_kind"]).toBe("guest_substitution");
    expect((call.args["p_options"] as Array<{ id: string }>).map((o) => o.id)).toEqual(["approve", "guide", "decline", "assume"]);
  });
});
