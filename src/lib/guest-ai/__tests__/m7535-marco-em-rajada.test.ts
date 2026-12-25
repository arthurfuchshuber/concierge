/**
 * M7.5.35: o hóspede escreve em rajada ("acabamos de entrar" e, em seguida, uma pergunta). O validador e a política dos
 * cards provam o marco pelo MESMO critério, e um marco mal comprovado nunca custa a resposta ao hóspede.
 * Cadeia, geração, política e executor reais; só modelo, banco e escrita no card são falsos (nenhuma rede).
 */
import { describe, expect, it, vi } from "vitest";
import { generateGuestAiTurn, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import { runOps, type OpsRunInput } from "@/lib/guest-ai/ops/executor.server";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { runTurnChain, type ChainDeps } from "@/lib/guest-ai/turn-chain";
import { validateSemantics } from "@/lib/guest-ai/validation/semantic-validator";
import type { HistoryRow } from "@/lib/guest-ai/history";
import type { StayPhase } from "@/lib/guest-ai/types";
import { ctx, harness, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const guest = (id: string, content: string): Partial<HistoryRow> => ({ id, role: "user", sender_type: "guest", content });
const staff = (id: string, content: string): Partial<HistoryRow> => ({ id, content });
const QUESTION = "Tem algum registro fechado? A torneira está sem água.";
/** h1 equipe · h2 e h3 hóspede · h4 a pergunta que disparou o turno. */
const burst = () => history(QUESTION, [staff("s1", "Boa viagem!"), guest("g1", "Oi"), guest("g2", "Acabamos de entrar na casa")]);
/** A mesma fala de entrada, já respondida antes da pergunta. */
const answered = () => history(QUESTION, [guest("g2", "Acabamos de entrar na casa"), staff("s1", "Sejam bem-vindos!")]);

const REPLY = "Vamos resolver juntos. A falta de água é na casa toda ou só nessa torneira?";
const decided = (evidence: string[], over: Record<string, unknown> = {}) =>
  v6({
    reply: REPLY,
    groundedOn: [],
    intents: ["arrival_confirmation", "informational_query"],
    hospitalityMilestone: { kind: "checkin_confirmed", evidence },
    milestoneQuote: "Acabamos de entrar na casa",
    ...over,
  });

const inStay = (phase: StayPhase = "in_stay") => ctx({ phase, stay: { ...ctx().guest.stay!, phase } });
const chain = async (output: unknown, h = burst(), phase: StayPhase = "in_stay") => {
  const x = harness(output, { loadContext: async () => inStay(phase), loadHistory: async () => h });
  return runTurnChain({ turn: turn(), traceId: "t", batch: null }, x.deps);
};

describe("validador: a rajada inteira prova o marco", () => {
  it.each([
    ["primeira fala da rajada", burst(), "hist:guest:h2"],
    ["fala do meio", burst(), "hist:guest:h3"],
    ["última fala", burst(), "hist:guest:h4"],
  ])("%s ⇒ marco mantido", async (_n, h, ref) => {
    const r = await chain(decided([ref]), h);
    expect(r.kind).toBe("reply");
    if (r.kind === "reply") expect(r.decision.hospitalityMilestone?.evidence).toEqual([ref]);
    expect(r.audit.checks.milestoneDropped).toBeUndefined();
  });

  it.each([
    ["fala já respondida", answered(), ["hist:guest:h1"], "evidence_not_current"],
    ["fala da equipe", burst(), ["hist:team:h1"], "evidence_not_guest"],
    ["hóspede e equipe juntos", burst(), ["hist:guest:h3", "hist:team:h1"], "evidence_not_guest"],
    ["id que não existe", burst(), ["hist:guest:h9"], "evidence_not_guest"],
    ["fato do contexto", burst(), ["ctx:checkin_oficial"], "evidence_not_guest"],
  ])("%s ⇒ o marco sai, o motivo fica e a resposta segue", async (_n, h, refs, code) => {
    const r = await chain(decided(refs), h);
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") return;
    expect(r.text).toBe(REPLY);
    expect(r.decision.hospitalityMilestone).toBeNull();
    expect(r.decision.milestoneQuote).toBeNull();
    expect(r.audit.checks.milestoneDropped).toEqual({ kind: "checkin_confirmed", blocks: ["milestone_without_current_guest_evidence"], code });
  });

  it("saída com intenção incompatível ⇒ só o marco sai (na entrada, a intenção não conta: M7.5.39)", async () => {
    const r = await chain(decided(["hist:guest:h3"], { intents: ["informational_query"], hospitalityMilestone: { kind: "checkout_confirmed", evidence: ["hist:guest:h3"] } }));
    expect(r.kind).toBe("reply");
    expect(r.audit.checks.milestoneDropped).toEqual({ kind: "checkout_confirmed", blocks: ["milestone_inconsistent"], code: null });
  });

  it("marco sem prova E outro bloqueio ⇒ continua barrada", async () => {
    const r = await chain(decided(["hist:team:h1"], { reply: "A senha é 4821." }));
    expect(r.kind).toBe("refused");
    expect(r.audit.structuralBlocks).toEqual(expect.arrayContaining(["possible_fabricated_credential", "milestone_without_current_guest_evidence"]));
    expect(r.audit.checks.milestoneDropped).toBeUndefined();
  });

});

describe("validador semântico: marco repetido, fora de fase ou sem estadia", () => {
  const leaving = (over: Record<string, unknown> = {}) =>
    decided(["hist:guest:h3"], { intents: ["departure_confirmation"], hospitalityMilestone: { kind: "checkout_confirmed", evidence: ["hist:guest:h3"] }, ...over });
  const semanticChain = async (output: unknown, context: ReturnType<typeof ctx>, deps: Partial<ChainDeps> = {}) =>
    runTurnChain({ turn: turn(), traceId: "t", batch: null }, harness(output, { loadContext: async () => context, loadHistory: async () => burst(), ...deps }).deps);

  it.each([
    ["repetido", decided(["hist:guest:h3"]), inStay(), { priorMilestones: { status: "known", acknowledged: ["checkin_confirmed"] } }, "milestone_repeated"],
    ["fora de fase", leaving(), inStay("pre_stay"), {}, "milestone_phase_incompatible"],
    ["sem estadia", decided(["hist:guest:h3"]), ctx({ phase: "in_stay", stay: null }), {}, "milestone_without_stay"],
  ])("%s ⇒ o marco sai, o motivo fica e a resposta segue", async (_n, output, context, deps, block) => {
    const r = await semanticChain(output, context, deps as Partial<ChainDeps>);
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") return;
    expect(r.text).toBe(REPLY);
    expect(r.decision).toMatchObject({ hospitalityMilestone: null, milestoneQuote: null });
    expect(r.audit.checks.milestoneDropped?.blocks).toEqual([block]);
    expect(r.audit.semanticBlocks).toEqual([]);
  });

  it("fora de fase E outro bloqueio ⇒ continua barrada", async () => {
    const r = await semanticChain(leaving({ reply: "Já acionei a equipe para verificar." }), inStay("pre_stay"));
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toEqual(expect.arrayContaining(["milestone_phase_incompatible", "text_completion_without_evidence"]));
  });

  it("a resposta é revalidada SEM o marco: o que só aparece aí continua barrando", async () => {
    const seen: boolean[] = [];
    const semantic: NonNullable<ChainDeps["validators"]>["semantic"] = (i) => {
      seen.push(!!i.decision.hospitalityMilestone);
      const report = validateSemantics(i);
      return i.decision.hospitalityMilestone ? report : { ...report, verdict: "block", blocks: ["emergency_without_escalation"] };
    };
    const r = await semanticChain(leaving(), inStay("pre_stay"), { validators: { semantic } });
    expect(seen).toEqual([true, false]);
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toEqual(["emergency_without_escalation"]);
  });
});

const CARD = { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null };
const STATE = {
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-11-03", checkoutDate: "2026-11-06" },
  cards: { checkin: CARD, checkout: null },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
} as unknown as OpsState;

function opsDb(state: OpsState = STATE) {
  const claimed = new Set<string>();
  const apply = vi.fn(async () => ({ ok: true as const, cardAfter: { exists: true, status: "done" } }));
  const rpc = {
    call: async (fn: string, a: Record<string, unknown>) => {
      if (fn !== "guest_ai_ops_claim") return { data: { result: fn === "guest_ai_ops_finish" ? "finished" : "recorded" }, error: null };
      const key = `${a.p_trigger_message_id}:${a.p_action}`;
      const again = claimed.has(key);
      claimed.add(key);
      return { data: { result: again ? "exists" : "claimed", id: key }, error: null };
    },
  } as never;
  const ops = (i: OpsRunInput) =>
    runOps(i, { env: { GUEST_AI_OPS_MODE: "live" }, now: () => new Date("2026-11-03T20:00:00Z"), loadState: async () => state, rpc, apply: apply as never });
  return { ops, apply };
}

async function generated(output: unknown, o: { h?: ReturnType<typeof burst>; phase?: StayPhase; db?: ReturnType<typeof opsDb> } = {}) {
  const provider = fakeProvider(okJson(output));
  let calls = 0;
  const complete = provider.complete.bind(provider);
  provider.complete = (...a: Parameters<typeof complete>) => {
    calls += 1;
    return complete(...a);
  };
  const db = o.db ?? opsDb();
  const noAdvance = vi.fn(async (_i: { code: string }) => undefined);
  const trace = vi.fn(async (_t: Record<string, unknown>) => undefined);
  const result = await generateGuestAiTurn(
    { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
    {
      db: { from: () => { throw new Error("o teste não usa banco real"); } },
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async () => ({ kind: "stored" }),
      },
      env: {},
      longTurn: true,
      now: () => Date.parse("2026-11-03T20:00:00Z"),
      schedule: () => () => {},
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({ status: "unavailable" }),
      checkNewerGuestMessage: async () => "none",
      ports: () => ({
        loadContext: async () => inStay(o.phase),
        loadHistory: async () => o.h ?? burst(),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
        loadSenderIdentitySource: async () => { throw new Error("sem_fonte"); },
      }),
      provider,
      log: () => {},
      ops: db.ops,
      opsNoAdvance: noAdvance,
      recordTrace: trace,
    } as unknown as TurnGenerateDeps,
  );
  return { result, calls, apply: db.apply, codes: noAdvance.mock.calls.map((c) => c[0].code), detail: String(trace.mock.calls[0]?.[0]?.["blocked_detail"] ?? "") };
}

describe("turno inteiro", () => {
  it("rajada com a entrada na fala do meio ⇒ responde na 1ª tentativa e dá a baixa uma vez", async () => {
    const db = opsDb();
    const a = await generated(decided(["hist:guest:h3"]), { db });
    expect(a.result).toMatchObject({ status: "stored", result: { text: REPLY } });
    expect(a.calls).toBe(1);
    expect(db.apply).toHaveBeenCalledTimes(1);
    await generated(decided(["hist:guest:h3"]), { db });
    expect(db.apply).toHaveBeenCalledTimes(1);
  });

  it("marco sem prova ⇒ uma chamada só (sem nova tentativa nem leitor), sem baixa, com o motivo na auditoria", async () => {
    const r = await generated(decided(["hist:guest:h1"]), { h: answered() });
    expect(r.result).toMatchObject({ status: "stored", result: { text: REPLY } });
    expect(r.calls).toBe(1);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["evidence_not_current"]);
    expect(r.detail).toContain("marco_retirado:checkin_confirmed:milestone_without_current_guest_evidence");
  });

  it("card já baixado e outra pergunta na rajada ⇒ responde a pergunta e não baixa de novo", async () => {
    const done = { ...STATE, cards: { checkin: { ...CARD, status: "done", doneAt: "2026-11-03T18:00:00Z" }, checkout: null } } as OpsState;
    const r = await generated(decided(["hist:guest:h3"]), { db: opsDb(done) });
    expect(r.result).toMatchObject({ status: "stored", result: { text: REPLY } });
    expect(r.apply).not.toHaveBeenCalled();
  });

  it("marco fora de fase ⇒ responde, sem baixa, sem nova tentativa", async () => {
    const r = await generated(decided(["hist:guest:h3"], { intents: ["departure_confirmation"], hospitalityMilestone: { kind: "checkout_confirmed", evidence: ["hist:guest:h3"] } }), { phase: "pre_stay" });
    expect(r.result).toMatchObject({ status: "stored", result: { text: REPLY } });
    expect(r.calls).toBe(1);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.detail).toContain("marco_retirado:checkout_confirmed:milestone_phase_incompatible");
  });

  it("validador e política recebem a mesma conversa, sem início antecipado do turno", async () => {
    const h = burst();
    const seen: OpsRunInput[] = [];
    const db = opsDb();
    await generated(decided(["hist:guest:h3"]), { h, db: { ...db, ops: (i) => (seen.push(i), db.ops(i)) } });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.history).toBe(h);
    expect(seen[0]!.sinceMessageId).toBeUndefined();
  });

  it("trecho que o hóspede não escreveu ⇒ responde, sem baixa (a política barra)", async () => {
    const r = await generated(decided(["hist:guest:h3"], { milestoneQuote: "já estamos dentro" }));
    expect(r.result).toMatchObject({ status: "stored", result: { text: REPLY } });
    expect(r.apply).not.toHaveBeenCalled();
  });
});
