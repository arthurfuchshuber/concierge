/**
 * Etapa 2.1A — integração (06/12/2026, caso Thiago, Studio 102). A cadeia REAL (`runTurnChain`) com gerador
 * sintético: a estratégia reconciliada (`suggest_alternatives` → `answer`) precisa chegar ao desfecho, à auditoria,
 * à projeção da linha (`projectOutcome`) e ao adaptador que grava `guest_ai_turns` (`createTurnStore`, RPC
 * `guest_ai_store_turn`, parâmetro `p_strategy`). Bloqueios contra portfólio inventado seguem valendo.
 */
import { describe, expect, it } from "vitest";
import { runTurnChain, type ChainOutcome } from "@/lib/guest-ai/turn-chain";
import { projectOutcome } from "@/lib/guest-ai/turn/generate.server";
import { createTurnStore, type TurnResultInput } from "@/lib/guest-ai/turn/store.server";
import type { GuestAiTurnRpc } from "@/lib/guest-ai/data/client.server";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { ctx, harness, history, turn, v6 } from "./helpers/b23-chain";

const TODAY = "2026-12-06";
const period = { checkin: "2026-12-07", checkout: "2026-12-08", nights: 1 };
const assessment = (bookable: "sim" | "nao") => ({
  ...period,
  nightStatus: [{ date: "2026-12-07", status: bookable === "sim" ? ("livre" as const) : ("ocupada" as const) }],
  allNightsFree: bookable === "sim",
  minNights: 1,
  meetsMinNights: true,
  withinBookingWindow: true,
  bookable,
});
// Etapa 2.1B (Fase 1): link no formato oficial do anúncio (id de 6 a 24 dígitos, como o sistema emite); antes `rooms/<n>`.
const alt = (n: number) => ({
  propertyId: `p${n}`,
  name: `Studio n° ${n}`,
  url: `https://www.airbnb.com.br/rooms/${9_000_000 + n}`,
  ...period,
  minNights: 1,
});
const calendar = (o: Record<string, unknown> = {}) => ({
  status: "available",
  propertyId: "p1",
  today: TODAY,
  windowStart: "2026-12-06",
  windowEnd: "2026-12-20",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  requested: assessment("sim"),
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
  ...o,
});
/** Consulta sem reserva, com o calendário consultado pelo sistema no turno. */
const inquiryCtx = (cal: Record<string, unknown> | null): ConversationContext => {
  const base = ctx({ phase: "inquiry", stay: null });
  // Etapa 2.1B (Fase 1): o imóvel do turno É o Studio 102 (caso real); a fixture herdada chamava-o de outro nome, e o
  // registro de unidades passou a barrar, com razão, "Studio 102" como unidade não comprovada.
  const property = { ...base.guest.property, name: "Studio 102" };
  return {
    ...base,
    guest: { ...base.guest, property, calendar: cal },
  } as unknown as ConversationContext;
};
const THIAGO_MSG = "Boa noite. Tem disponível de segunda pra terça";
const THIAGO_REPLY = "Boa noite! Temos sim: o Studio 102 está livre de segunda para terça, de 7 a 8 de dezembro.";
const modelSaysAlternatives = (over: Record<string, unknown> = {}) =>
  v6({ strategy: "suggest_alternatives", reply: THIAGO_REPLY, groundedOn: ["ctx:calendario_ocupacao"], intents: ["informational_query"], ...over });

async function run(output: unknown, context: ConversationContext) {
  const h = harness(output, { loadContext: async () => context, loadHistory: async () => history(THIAGO_MSG) });
  const r = await runTurnChain({ turn: turn({ reservationId: null }), traceId: "etapa-2-1a" }, h.deps);
  return { r, h };
}
const project = (r: ChainOutcome) => projectOutcome(r, { surface: "airbnb", humanInCommand: false, reservationLinked: false });

/** Adaptador REAL de gravação com uma RPC em memória: captura o que iria ao banco. */
function capturingStore() {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: GuestAiTurnRpc = {
    async call(fn, args) {
      calls.push({ fn, args });
      return { data: { result: "stored" }, error: null };
    },
  };
  return { store: createTurnStore(rpc), calls };
}
const storeInput = (p: ReturnType<typeof project>): TurnResultInput => ({
  suggestionId: "00000000-0000-4000-8000-000000000001",
  attempt: 1,
  state: p.state,
  text: p.text,
  internalQuestion: p.internalQuestion,
  intents: p.intents,
  strategy: p.strategy,
  handoffNeeded: p.handoffNeeded,
  handoffUrgency: p.handoffUrgency,
  outcomeKind: p.outcomeKind,
  outcomeCode: p.outcomeCode,
  warnings: p.warnings,
  context: { stayPhase: p.stayPhase, reservationLinked: false, historyMessages: 1, dossierEntries: 0, credentialPolicy: p.credentialPolicy, senderIdentity: p.senderIdentity, humanInCommand: false },
  gateway: { modelId: null, inputTokens: null, outputTokens: null, costUsd: 0, latencyMs: null, error: null },
});

describe("Etapa 2.1A · integração — caso Thiago (Studio 102) pela cadeia real", () => {
  it("1–6) suggest_alternatives reconciliado chega como answer ao desfecho, à auditoria, à projeção e à gravação; resposta liberada sem handoff", async () => {
    const { r, h } = await run(modelSaysAlternatives(), inquiryCtx(calendar()));
    // 1–2) a cadeia libera a resposta e a decisão termina em `answer`
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") throw new Error(`esperado reply, veio ${r.kind}`);
    expect(r.decision.strategy).toBe("answer");
    // 3) estratégia do desfecho e da decisão do desfecho
    expect(r.strategy).toBe("answer");
    expect(r.text).toBe(THIAGO_REPLY);
    // 4) auditoria (`ChainAudit.decision: ChainDecisionSummary`) — a do desfecho e a enviada ao log
    expect(r.audit.decision?.strategy).toBe("answer");
    expect(r.audit.semanticBlocks).toEqual([]);
    expect(r.audit.structuralBlocks).toEqual([]);
    expect(h.calls.logs.at(-1)?.decision?.strategy).toBe("answer");
    // 5) projeção da linha de `guest_ai_turns` e o parâmetro que a RPC grava
    const p = project(r);
    expect(p).toMatchObject({ state: "available", outcomeKind: "reply", strategy: "answer", handoffNeeded: false, text: THIAGO_REPLY });
    const { store, calls } = capturingStore();
    expect(await store.store(storeInput(p))).toEqual({ kind: "stored" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ fn: "guest_ai_store_turn", args: { p_strategy: "answer", p_handoff_needed: false, p_state: "available" } });
    // 6) sem handoff indevido
    expect(r.decision.handoff.needed).toBe(false);
    expect(p.warnings).not.toContain("handoff_recommended");
  });

  it("7) alternativa inventada (unidade + link) com o imóvel livre: continua bloqueada", async () => {
    const reply = "Boa noite! O Studio 102 está livre, e também temos outra unidade: https://www.airbnb.com.br/rooms/999";
    const { r } = await run(modelSaysAlternatives({ reply }), inquiryCtx(calendar()));
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toContain("alternatives_without_candidates");
    const p = project(r);
    expect(p.strategy).toBe("suggest_alternatives");
    expect(p.outcomeKind).not.toBe("reply");
  });

  it("8) imóvel indisponível sem candidatos: continua bloqueado", async () => {
    const reply = "Nessas datas o Studio 102 está ocupado, mas temos o Studio 205 livre nas mesmas datas.";
    const { r } = await run(modelSaysAlternatives({ reply }), inquiryCtx(calendar({ requested: assessment("nao") })));
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toContain("alternatives_without_candidates");
  });

  it("8b) controle: indisponível com 2 alternativas reais no calendário, fundamentado nele ⇒ segue como suggest_alternatives e passa", async () => {
    const reply =
      "Nessas datas o Studio 102 já está ocupado. Tenho o Studio n° 3 livre de 7 a 8 de dezembro: https://www.airbnb.com.br/rooms/9000003";
    const { r } = await run(modelSaysAlternatives({ reply }), inquiryCtx(calendar({ requested: assessment("nao"), alternatives: [alt(3), alt(4)] })));
    expect(r.kind).toBe("reply");
    if (r.kind === "reply") expect(r.strategy).toBe("suggest_alternatives");
  });

  it("9) datas ambíguas (sem período avaliado): compromisso de disponibilidade não é autorizado", async () => {
    const out = modelSaysAlternatives({ commitments: ["disponibilidade do período"], commitmentKinds: ["availability"] });
    const { r } = await run(out, inquiryCtx(calendar({ requested: null })));
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toContain("unauthorized_commitment");
    expect(r.audit.decision?.unauthorizedKinds).toContain("availability");
  });

  it("promessa comercial ('sua reserva já está confirmada') com o imóvel livre: não reconcilia e bloqueia", async () => {
    const reply = "Boa noite! O Studio 102 está livre de 7 a 8 de dezembro e sua reserva já está confirmada.";
    const { r } = await run(modelSaysAlternatives({ reply }), inquiryCtx(calendar()));
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
  });

  it("colisão com noite ocupada: o turno continua barrado por text_calendar_collision", async () => {
    // a reconciliação da cadeia não tem a leitura do texto (condição 5 é conferida no validador, com a evidência);
    // a resposta que sugere noite ocupada segue recusada pela leitura do texto, como antes
    const reply = "Boa noite! O Studio 102 está livre: pode reservar o dia 9 de dezembro.";
    const occupied = calendar({ occupiedRanges: [{ checkin: "2026-12-09", checkout: "2026-12-10", status: "confirmed" }] });
    const { r } = await run(modelSaysAlternatives({ reply }), inquiryCtx(occupied));
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toContain("text_calendar_collision");
    expect(project(r).outcomeKind).not.toBe("reply");
  });

  it("sem calendário consultado: nada é reconciliado (comportamento anterior)", async () => {
    const { r } = await run(modelSaysAlternatives(), inquiryCtx(null));
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toContain("alternatives_without_candidates");
  });
});
