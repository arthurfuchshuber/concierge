/**
 * M7.5.15 (26/12/2026): recusas que a equipe decide. A IA recebe o FATO (pedido, decisão, o que vale), não uma frase
 * para copiar; o texto padrão, usado só quando ela falha, é gentil sem inventar motivo; e fica registrado de onde saiu
 * a resposta. Aprovação, cobrança, orientação e todos os pedidos de horário não mudam (congelados na foto ao lado).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDecisionReplyPrompt,
  decidedFact,
  fallbackDecisionReply,
  generateDecisionReply,
  type DecisionReply,
  type DecisionReplyInput,
} from "@/lib/guest-ai-decision-reply.server";

const events: Array<Record<string, any>> = [];
let auditFails = false;
vi.mock("@/lib/audit/events.server", () => ({
  eventIdOf: (type: string, key: string) => `${type}:${key}`,
  logSystemEvent: async (_db: unknown, e: Record<string, any>) => {
    if (auditFails) throw new Error("banco fora");
    events.push(e);
  },
}));
import { decideHumanDecision } from "@/lib/guest-ai-decision.server";

const base: DecisionReplyInput = {
  conversationId: "c1", triggerMessageId: "m1", kind: "operational_concession", intent: "decline", time: null,
  officialCheckout: "11:00", officialCheckin: "15:00", guestName: "Mariana", guestMessage: "Pode ser?",
  propertyName: "Studio 104", voice: { surface: "airbnb", country: "Brasil" }, forbiddenValues: ["4321"],
};
const own = (effect: "grant" | "grant_with_charge" | "deny" | "inform") => ({ effect, label: "Guardar a moto na garagem", ask: "Pode guardar a moto?", own: true });
const REFUSALS: Array<[string, Partial<DecisionReplyInput>]> = [
  ["troca de hóspede", { kind: "guest_substitution" }],
  ["cancelamento", { kind: "cancellation_exception" }],
  ["condição comercial", { kind: "commercial_exception" }],
  ["genérico", {}],
  ["opção escrita pela IA", { decided: own("deny") }],
];
const system = (i: DecisionReplyInput) => String(buildDecisionReplyPrompt(i)[0]!.content);

describe("recusa: fato, não frase", () => {
  it.each(REFUSALS)("%s: diz a decisão, sem a frase antiga nem instrução de tom dentro do fato", (_n, over) => {
    const fact = decidedFact({ ...base, ...over });
    expect(fact).toMatch(/Decisão da equipe: não|É uma recusa/);
    expect(fact).not.toMatch(/desta vez|Seja gentil|cordialidade|com gentileza/);
  });
  it("o princípio e as cautelas entram só nas recusas", () => {
    for (const [, over] of REFUSALS) expect(system({ ...base, ...over })).toContain("não invente um e não deixe em aberto o que já foi decidido");
    expect(system({ ...base, kind: "cancellation_exception" })).toContain("Não estimule o cancelamento.");
    expect(system({ ...base, kind: "commercial_exception" })).toContain("Não argumente preço.");
    expect(system(base)).not.toMatch(/estimule|argumente/);
  });
  it.each(REFUSALS)("%s com a IA falhando: sem motivo, sem promessa de revisão, sem reembolso", async (_n, over) => {
    const r = await generateDecisionReply({ ...base, ...over }, { llm: async () => ({ ok: false }) as never });
    expect(r).toMatchObject({ source: "fallback", cause: "model_failed" });
    expect(r.text).toMatch(/^Oi, Mariana! /);
    expect(r.text).not.toMatch(/porque|pois|devido|por causa|motivo/i);
    expect(r.text).not.toMatch(/revis|reavali|verificar|retorno|em breve|quem sabe/i);
    expect(r.text).not.toMatch(/reembols|devolu|estorn/i);
    expect(r.text).not.toMatch(/Infelizmente|estou por aqui|desta vez/);
  });
});

describe("o que não é recusa fica idêntico", () => {
  const same: Array<Partial<DecisionReplyInput>> = [];
  for (const kind of ["late_checkout", "early_checkin"] as const)
    for (const intent of ["approve", "charge", "decline"] as const) for (const time of [null, "13:00"]) same.push({ kind, intent, time });
  for (const kind of ["late_checkout", "early_checkin"] as const) same.push({ kind, intent: "decline", decided: own("deny") });
  for (const kind of ["guest_substitution", "cancellation_exception", "commercial_exception", "operational_concession"] as const) {
    same.push({ kind, intent: "approve" });
    if (kind !== "operational_concession") same.push({ kind, intent: "decline", optionId: "guide" });
  }
  same.push({ intent: "charge" }, { kind: "fact_confirmation", intent: "approve", factQuestion: "A garagem é só minha?", factAnswer: "Compartilhada" });
  for (const e of ["grant", "grant_with_charge", "inform"] as const) same.push({ intent: "approve", decided: own(e) });
  it("fato, instrução e texto padrão, caractere a caractere", () => {
    expect(same.map((over) => {
      const i = { ...base, ...over };
      return { caso: over, fato: decidedFact(i), instrucao: system(i), padrao: fallbackDecisionReply(i) };
    })).toMatchSnapshot();
  });
});

describe("causa do texto padrão", () => {
  const said = (text: string, finishReason = "stop") => async () => ({ ok: true, text, finishReason, telemetry: {} }) as never;
  it.each([
    ["model_failed", async () => { throw new Error("x"); }],
    ["cut", said("Olá", "length")],
    ["empty", said("  ")],
    ["protected_data", said("O código é 4321")],
    ["link", said("Veja https://x.y")],
    ["too_long", said("a".repeat(3001))],
  ])("%s", async (cause, llm) => {
    expect(await generateDecisionReply(base, { llm: llm as never })).toEqual({ text: fallbackDecisionReply(base), source: "fallback", cause });
  });
});

describe("registro interno da origem", () => {
  const option = { id: "decline", label: "Recusar com Gentileza", variant: "secondary", ai_intent: "decline" };
  const rows: Record<string, unknown> = {
    guest_ai_human_decisions: { id: "d1", property_id: "p1", conversation_id: "c1", trigger_message_id: "m1", kind: "guest_substitution", question_text: "", options: [option], status: "pending", created_at: "2026-12-26T17:00:00Z" },
    property_chat_conversations: { id: "c1", property_id: "p1", guest_name: "Mariana", guest_session_id: "s", reservation_id: "r1", status: "ai" },
    properties: { id: "p1", name: "Studio 104", owner_id: "t1", lock_code: "4321" },
    property_chat_messages: { id: "m1", content: "Meu irmão pode ir no meu lugar?" },
  };
  const db = {
    from: (table: string) => {
      const q: any = new Proxy({}, {
        get: (_t, k) =>
          k === "maybeSingle" ? async () => ({ data: rows[table] ?? null, error: null })
          : k === "then" ? (res: any) => Promise.resolve({ data: rows[table] ? [rows[table]] : [], error: null }).then(res)
          : () => q,
      });
      return q;
    },
    rpc: async (fn: string) => ({ data: fn === "guest_ai_decision_claim" ? { result: "claimed", option } : { result: "marked" }, error: null }),
  };
  const tap = (reply: DecisionReply, delivered: string | null = "msg") =>
    decideHumanDecision({ decisionId: "d1", optionId: "decline", userId: "u1" }, { db: db as never, topic: async () => "not_answered" as never, reply: async () => reply, deliver: async () => delivered });
  beforeEach(() => { events.length = 0; auditFails = false; });

  it("um evento por decisão entregue, com origem e causa, sem texto nem senha", async () => {
    expect(await tap({ text: "resposta-ao-hospede", source: "fallback", cause: "cut" })).toMatchObject({ ok: true, outcome: "replied" });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: "guest_ai.decision_reply:d1", eventType: "guest_ai.decision_reply", tenantId: "t1", conversationId: "c1", propertyId: "p1", metadata: { reply_source: "fallback", cause: "cut", kind: "guest_substitution", intent: "decline" } });
    expect(JSON.stringify(events)).not.toMatch(/resposta-ao-hospede|irmão|4321|Mariana/);
  });
  it("resposta da IA também é registrada, sem causa", async () => {
    await tap({ text: "ok", source: "model" });
    expect(events[0]!.metadata).toMatchObject({ reply_source: "model", cause: null });
  });
  it("não entregou: nada é registrado; registro falhando não muda o resultado", async () => {
    expect(await tap({ text: "ok", source: "model" }, null)).toMatchObject({ outcome: "reply_failed" });
    expect(events).toHaveLength(0);
    auditFails = true;
    expect(await tap({ text: "ok", source: "model" })).toEqual({ ok: true, outcome: "replied", replySource: "model" });
  });
});
