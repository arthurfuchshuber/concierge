/**
 * M7.5.39 (partes A e B): a entrada é um fato da conversa, não do assunto da mensagem. Quem já entrou pergunta do wifi ou
 * relata a falta de água; o mesmo pedido antes da chegada não dá baixa. Validador, cadeia, política e executor reais; a
 * decisão do modelo é simulada: estes testes provam a esteira, não o julgamento do modelo.
 */
import { describe, expect, it, vi } from "vitest";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { HistoryRow } from "@/lib/guest-ai/history";
import { runOps } from "@/lib/guest-ai/ops/executor.server";
import { evaluateOpsSignals } from "@/lib/guest-ai/ops/policy";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import type { StayPhase } from "@/lib/guest-ai/types";
import { ctx, harness, history, turn, v6 } from "./helpers/b23-chain";

const CARD = { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null };
const STATE = {
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-11-03", checkoutDate: "2026-11-06" },
  cards: { checkin: CARD, checkout: null },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
} as unknown as OpsState;
const NOW = new Date("2026-11-03T22:00:00Z");
const guest = (id: string, content: string): Partial<HistoryRow> => ({ id, role: "user", sender_type: "guest", content });
const staff = (id: string, content: string): Partial<HistoryRow> => ({ id, content });

/** Turno com a decisão dada: devolve a resposta, se o marco ficou e o que chegou ao card. */
async function turnWith(o: { msg: string; before: Partial<HistoryRow>[]; intent: string; milestone: boolean; quote?: string; phase?: StayPhase; now?: Date }) {
  const h = history(o.msg, o.before);
  const current = h.status === "available" ? h.entries.at(-1)!.ref : "";
  const phase = o.phase ?? "in_stay";
  const x = harness(
    v6({
      reply: "Claro, já te ajudo com isso.",
      groundedOn: [],
      intents: [o.intent],
      hospitalityMilestone: o.milestone ? { kind: "checkin_confirmed", evidence: [current] } : null,
      milestoneQuote: o.milestone ? (o.quote ?? o.msg) : null,
    }),
    { loadContext: async () => ctx({ phase, stay: { ...ctx().guest.stay!, phase } }), loadHistory: async () => h },
  );
  const r = await runTurnChain({ turn: turn(), traceId: "t", batch: null }, x.deps);
  const apply = vi.fn(async () => ({ ok: true as const, cardAfter: {} }));
  if (r.kind === "reply")
    await runOps(
      { turn: turn(), decision: r.decision, history: h, phase, timezone: "America/Sao_Paulo", suggestionId: null },
      {
        env: { GUEST_AI_OPS_MODE: "live" },
        now: () => o.now ?? NOW,
        loadState: async () => STATE,
        apply: apply as never,
        rpc: { call: async (fn: string) => ({ data: { result: fn === "guest_ai_ops_claim" ? "claimed" : fn === "guest_ai_ops_finish" ? "finished" : "recorded", id: "x" }, error: null }) } as never,
      },
    );
  return { kind: r.kind, dropped: r.audit.checks.milestoneDropped, applied: apply.mock.calls.length };
}

const ARRIVED = [guest("g1", "Chegamos"), staff("s1", "Que ótimo! Conseguiram encontrar a anfitriã com as chaves?")];

describe("o assunto da mensagem não impede a baixa de quem já entrou", () => {
  it.each([
    ["pede o wifi depois de chegar", "Oi, qual a senha do wifi?", ARRIVED, "informational_query"],
    ["relata falta de água no chuveiro", "O chuveiro do quarto está sem água", ARRIVED, "problem_report"],
    ["já dentro, pergunta do ar da sala, em outro idioma", "저희는 입실하였습니다 그런데 거실에는 에어컨이 없나요?", [], "informational_query"],
  ])("%s ⇒ responde e dá uma baixa", async (_n, msg, before, intent) => {
    expect(await turnWith({ msg, before, intent, milestone: true })).toEqual({ kind: "reply", dropped: undefined, applied: 1 });
  });
});

describe("o mesmo assunto, sem a entrada, não dá baixa", () => {
  it("wifi pedido antes de chegar: sem marco não há baixa, e mesmo um marco errado é barrado pela fase e pelo dia", async () => {
    const wifi = { msg: "Oi, qual a senha do wifi?", before: [staff("s1", "Boa viagem!")], intent: "informational_query" };
    expect((await turnWith({ ...wifi, milestone: false })).applied).toBe(0);
    expect((await turnWith({ ...wifi, milestone: true, phase: "pre_stay", now: new Date("2026-11-02T15:00:00Z") })).applied).toBe(0);
  });
  it("trecho que o hóspede não escreveu segue barrado", async () => {
    expect((await turnWith({ msg: "Qual a senha do wifi?", before: ARRIVED, intent: "informational_query", milestone: true, quote: "já entramos" })).applied).toBe(0);
  });
  it.each([
    "Estou na frente",
    "Cheguei agora aqui na frente",
    "Boa noite, acabei de chegar mas a senha não está funcionando",
    "Em 8min chegamos :)",
    "Estou no endereço errado, agora indo pro endereço certo",
    "Qual a senha do wifi?",
  ])("nenhuma palavra dá baixa sozinha no código: %s", (msg) => {
    const h = history(msg, ARRIVED);
    const ev = evaluateOpsSignals({
      ...STATE,
      decision: { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] },
      history: (h.status === "available" ? h.entries : []) as never,
      phase: "in_stay",
      timezone: "America/Sao_Paulo",
      now: NOW,
      defaultHandoffReason: "x",
    });
    expect(ev).toEqual([]);
  });
});

describe("roteiro", () => {
  const prompt = buildSystemPrompt("airbnb");
  it("separa o registro da entrada do gesto de acolher e não obriga assunto nenhum", () => {
    expect(prompt).toContain("independentemente do assunto ou da intenção da mensagem atual");
    expect(prompt).toContain("sem condicionar a declaração do marco a esse gesto");
    expect(prompt).toContain("se existe alguma etapa de acesso pendente");
    expect(prompt).toContain("credencial liberada, chegada à porta, plano ou fala de terceiro não são, sozinhos, evidência; na dúvida, não declare.");
    expect(prompt).not.toContain("na primeira confirmação de que entraram, acolha");
  });
});
