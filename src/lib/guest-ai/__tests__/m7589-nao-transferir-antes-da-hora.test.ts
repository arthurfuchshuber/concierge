/**
 * M7.5.89: enquanto cabe orientação, a IA conduz; constatado que falta alguém da equipe, transfere. Uma definição só para a
 * IA que responde e para o leitor de ocorrências, e a leitura já pronta chega à nova tentativa como aviso, nunca como veto.
 * Turno, canal e leitor REAIS; o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import { PROBLEM_NEEDS_TEAM } from "@/lib/ai-principles";
import { buildDetectorMessages, type NeedsPerson } from "@/lib/guest-ai-incidents/contracts";
import type { LlmProvider, ProviderOutcome } from "@/lib/guest-ai/llm/providers/types";
import { isProblemHandoff } from "@/lib/guest-ai/orchestrator/handoff-scope";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { PROBLEM_STILL_OPEN_NOTE } from "@/lib/guest-ai/policy/team-topic";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { generateGuestAiTurn, type GenerationTrace, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import { ctx, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

describe("uma definição só", () => {
  const reader = (replyFailed = false) =>
    String(buildDetectorMessages({ trigger: "guest", messages: [], open: [], recentlyResolved: [], entry: "unknown", replyFailed })[0]!.content);
  it("quem responde e quem lê as ocorrências recebem o mesmo texto", () => {
    expect(buildSystemPrompt("airbnb", undefined, { phase: "in_stay" })).toContain(PROBLEM_NEEDS_TEAM);
    expect(reader()).toContain(PROBLEM_NEEDS_TEAM);
    // a IA falhou: nenhuma orientação vai sair, então essa parte não vale
    expect(reader(true)).not.toContain(PROBLEM_NEEDS_TEAM);
  });
  it("o relato sozinho deixou de valer como defeito constatado", () => {
    expect(buildSystemPrompt("airbnb")).not.toContain("pelo próprio relato");
  });
  it("aguardar a resposta segura a transferência, mas não a do que já está constatado", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).toMatch(/enquanto você aguarda a resposta a uma pergunta ou orientação que ainda pode resolver o problema, continue conduzindo-o, sem handoff nem anúncio da equipe/);
    expect(p).toMatch(/não impede a transferência quando já estiver constatado .* mesmo que você também faça uma pergunta complementar/);
  });
});

const HANDOFF = { needed: true, question: "Chuveiro quebrado: providenciar reparo", urgency: "normal" as const };
const problem = (over: Record<string, unknown> = {}) =>
  v6({ strategy: "answer_and_handoff", reply: "A água sai fria ou não sai?", intents: ["problem_report"], handoff: HANDOFF, caseRelation: "no_open_case", ...over });

describe("transferência só por problema relatado", () => {
  const is = (over: Record<string, unknown> = {}) => isProblemHandoff(problem(over) as unknown as ModelDecision);
  it("problema transferido conta", () => expect(is()).toBe(true));
  it.each([
    ["sem transferência", { handoff: { needed: false, question: null, urgency: null } }],
    ["sem problema", { intents: ["operational_request"] }],
    ["emergência", { intents: ["problem_report", "emergency"] }],
    ["pedido formal", { intents: ["problem_report", "formal_change_request"], formalChangeRequests: ["cancellation"] }],
    ["pergunta com botões", { teamDecision: { subject: "other", question: "?", options: [] } }],
    ["dano visto na foto", { visualDiagnosis: { requiresStaffIntervention: true } }],
    ["caso já aberto", { caseRelation: "related" }],
  ])("%s fica de fora", (_n, over) => expect(is(over)).toBe(false));
});

const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" };
/** A 1ª resposta cai por outro motivo (jeito de falar) e a nova tentativa já ia acontecer. */
const REFUSED = "A água sai fria ou não sai? Agradecemos o seu contato e estamos à disposição.";

async function run(outputs: ProviderOutcome[], reading: (() => NeedsPerson | null) | undefined) {
  const notes: boolean[] = [];
  const fake = fakeProvider((n) => outputs[Math.min(n, outputs.length) - 1]!);
  const p: LlmProvider = {
    id: fake.id,
    complete: (req, opts) => {
      notes.push(JSON.stringify(req).includes(PROBLEM_STILL_OPEN_NOTE));
      return fake.complete(req, opts);
    },
  };
  const traces: GenerationTrace[] = [];
  const result = await generateGuestAiTurn(REQ, {
    db: { from: () => { throw new Error("sem banco"); } },
    store: {
      claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
      state: async () => ({ state: "generating", attempt: 1 }),
      store: async () => ({ kind: "stored" }),
    },
    env: {},
    now: () => 1_000_000,
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ({
      status: "identified",
      row: { id: "c1", status: "ai", assigned_to: null, handoff_reason: null, handoff_urgency: null, handoff_at: null, resolved_at: null, ai_paused: false, paused_until: null },
    }),
    ports: () => ({
      loadContext: async () => ctx(),
      loadHistory: async () => history(),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
      loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
    }),
    provider: p,
    log: () => {},
    extractOps: async () => null,
    ops: async () => undefined,
    recordTrace: async (r: GenerationTrace) => void traces.push(r),
    ...(reading ? { problemReading: reading } : {}),
  } as unknown as TurnGenerateDeps);
  const out = (result as { result?: { text: string | null; handoffNeeded: boolean } }).result;
  return { notes, text: out?.text, handoff: out?.handoffNeeded, trace: traces[0]! };
}
const first = okJson(problem({ reply: REFUSED }));
const conducts = okJson(v6({ strategy: "clarify", reply: "A água sai fria ou não sai?", intents: ["problem_report"], caseRelation: "no_open_case" }));
const keeps = okJson(problem({ reply: "O chuveiro caiu da parede. A água ficou fechada?" }));

describe("a leitura pronta na nova tentativa", () => {
  it("ainda cabe orientação ⇒ a nova tentativa fica sabendo, e a IA conduz", async () => {
    const r = await run([first, conducts], () => "not_yet");
    expect(r.notes).toEqual([false, true]);
    expect(r).toMatchObject({ text: "A água sai fria ou não sai?", handoff: false });
    expect(r.trace.retry_reason).toContain(PROBLEM_STILL_OPEN_NOTE);
  });
  it("é aviso, não veto: algo quebrado está constatado e a IA também pergunta ⇒ transfere", async () => {
    const r = await run([first, keeps], () => "not_yet");
    expect(r.notes).toEqual([false, true]);
    expect(r).toMatchObject({ text: "O chuveiro caiu da parede. A água ficou fechada?", handoff: true });
  });
  it.each([["risk"], ["proven"], [null]] as const)("leitura %s ⇒ nada muda", async (v) => {
    expect((await run([first, keeps], () => v)).notes).toEqual([false, false]);
  });
  it("sem leitor ⇒ nada muda", async () => expect((await run([first, keeps], undefined)).notes).toEqual([false, false]));
  it("a 1ª não transferia ⇒ nada muda", async () => {
    const r = await run([okJson(v6({ strategy: "clarify", reply: REFUSED, intents: ["problem_report"], caseRelation: "no_open_case" })), conducts], () => "not_yet");
    expect(r.notes).toEqual([false, false]);
  });
  it("transferiu na primeira, sem recusa ⇒ não há chamada nova: vale o que a IA decidiu", async () => {
    const r = await run([keeps], () => "not_yet");
    expect(r.notes).toEqual([false]);
    expect(r.handoff).toBe(true);
  });
});

describe("o canal liga o leitor à geração", () => {
  const ask = (detectIncident: unknown, generate: unknown) =>
    requestGuestAiReply(REQ, {
      env: { GUEST_AI_AUTONOMOUS: "on" },
      validate: async () => ({ propertyId: "p1" }),
      humanActive: async () => false,
      loadBurst: async () => ["Olá"],
      detectIncident,
      generate,
    } as never);
  const stored = { status: "stored", suggestionId: "s1", state: "available", code: null, result: { text: "Oi", handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] } };
  it("a geração enxerga a leitura assim que ela chega", async () => {
    const seen: unknown[] = [];
    let publish: (v: NeedsPerson | null) => void = () => undefined;
    await ask(
      (_c: string, _m: string, _r: unknown, on: typeof publish) => void (publish = on),
      async (_r: unknown, reading: () => NeedsPerson | null) => {
        seen.push(reading());
        publish("not_yet");
        seen.push(reading());
        return stored;
      },
    );
    expect(seen).toEqual([null, "not_yet"]);
  });
  it.each([
    ["que nunca termina", () => new Promise(() => undefined)],
    ["com erro", async () => Promise.reject(new Error("x"))],
  ])("leitor %s não atrasa nem derruba a resposta", async (_n, detect) => {
    expect(await ask(detect, async () => stored)).toMatchObject({ reply: "Oi", handoff: false });
  });
});
