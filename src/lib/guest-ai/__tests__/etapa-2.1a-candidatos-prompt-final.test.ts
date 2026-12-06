/**
 * Etapa 2.1A — Risco B (auditoria independente, 06/12/2026): `candidateCount` da reconciliação vem SÓ dos candidatos
 * presentes na composição FINAL, a que foi ao modelo. Cadeia REAL (`runTurnChain`) com dossiês REAIS emitidos pelo
 * carregador (portfólio sintético da B2.2), gerador sintético e orçamento do compositor ajustado para forçar a versão
 * enxuta. A gravação é SIMULADA: o adaptador real `createTurnStore` fala com uma RPC em memória (nada vai ao banco).
 */
import { describe, expect, it } from "vitest";
import { buildPlaybook } from "@/lib/playbook-build";
import { ALTERNATIVE_PURPOSE, authorizeCandidateProperty, primaryDossierTarget } from "@/lib/guest-ai/data/property-access.server";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import { finalPromptCandidateCount, runTurnChain, type ChainDossiers, type ChainOutcome } from "@/lib/guest-ai/turn-chain";
import type { ComposeResult } from "@/lib/guest-ai/composer";
import { defaultBudgetConfig, type BudgetConfig } from "@/lib/guest-ai/budget";
import { projectOutcome } from "@/lib/guest-ai/turn/generate.server";
import { createTurnStore } from "@/lib/guest-ai/turn/store.server";
import type { GuestAiTurnRpc } from "@/lib/guest-ai/data/client.server";
import type { ComposedPrompt, ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { issue } from "@/lib/guest-ai/trust";
import { ctx as baseCtx, harness, history, v6, TURN_FIELDS } from "./helpers/b23-chain";
import { P1, P2, P3, T1, portfolioDb } from "./helpers/b22-portfolio";

const NOW = () => new Date("2026-11-03T12:00:00Z");
const build = buildPlaybook as never;
const turn = () => issue("turn", { ...TURN_FIELDS, propertyId: P1, tenantId: T1, reservationId: null }) as ValidatedTurn;

const period = { checkin: "2026-12-07", checkout: "2026-12-08", nights: 1 };
const calendar = {
  status: "available",
  propertyId: P1,
  today: "2026-12-06",
  windowStart: "2026-12-06",
  windowEnd: "2026-12-20",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  requested: { ...period, nightStatus: [{ date: "2026-12-07", status: "livre" }], allNightsFree: true, minNights: 1, meetsMinNights: true, withinBookingWindow: true, bookable: "sim" },
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
};
/** Consulta sem reserva no imóvel P1 (tenant T1), com o calendário do turno comprovando o período livre. */
const inquiryCtx = (): ConversationContext => {
  const base = baseCtx({ phase: "inquiry", stay: null });
  return {
    ...base,
    guest: { ...base.guest, property: { ...base.guest.property, id: P1, tenantId: T1 }, calendar },
  } as unknown as ConversationContext;
};

/** Dossiês emitidos pelo carregador real (principal P1 + candidatos autorizados). */
async function loadDossiers(candidates: string[]): Promise<ChainDossiers> {
  const { db } = portfolioDb();
  const primary = await fetchPropertyDossier(primaryDossierTarget(turn(), ["P", "G"]), { db, now: NOW, buildPlaybook: build });
  const cands = [];
  for (const id of candidates) {
    const d = await authorizeCandidateProperty(turn(), id, ALTERNATIVE_PURPOSE, { db });
    if (!d.ok) throw new Error(d.reason);
    cands.push(await fetchPropertyDossier(d.target, { db, now: NOW, buildPlaybook: build }));
  }
  return { primary, candidates: cands };
}

const THIAGO_MSG = "Boa noite. Tem disponível de segunda pra terça";
const THIAGO_REPLY = "Boa noite! Temos sim: o imóvel está livre de segunda para terça, de 7 a 8 de dezembro.";
const thiago = (over: Record<string, unknown> = {}) =>
  v6({ strategy: "suggest_alternatives", reply: THIAGO_REPLY, groundedOn: ["ctx:calendario_ocupacao"], intents: ["informational_query"], ...over });

async function run(output: unknown, dossiers: ChainDossiers | null, budget?: BudgetConfig) {
  const h = harness(output, {
    loadContext: async () => inquiryCtx(),
    loadHistory: async () => history(THIAGO_MSG),
    loadDossiers: async () => dossiers,
    ...(budget ? { budget } : {}),
  });
  const r = await runTurnChain({ turn: turn(), traceId: "risco-b" }, h.deps);
  return { r, h };
}
/** Refs de candidatos (`dos:altN:*`) citáveis no prompt que foi ao modelo. */
const candidateRefsInPrompt = (p: ComposedPrompt | undefined) =>
  [...new Set([...(p?.sourceIds ?? [])].filter((id) => /^dos:alt\d+:/.test(id)).map((id) => id.split(":")[1]))].sort();
const promptChars = (p: ComposedPrompt) => p.system.length + p.messages.reduce((n, m) => n + m.content.length, 0);

/** Persistência SIMULADA: adaptador real de gravação + RPC em memória que só captura os argumentos. */
async function persistSimulated(r: ChainOutcome) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: GuestAiTurnRpc = {
    async call(fn, args) {
      calls.push({ fn, args });
      return { data: { result: "stored" }, error: null };
    },
  };
  const p = projectOutcome(r, { surface: "airbnb", humanInCommand: false, reservationLinked: false });
  await createTurnStore(rpc).store({
    suggestionId: "00000000-0000-4000-8000-0000000000b1",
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
    context: { stayPhase: p.stayPhase, reservationLinked: false, historyMessages: 1, dossierEntries: null, credentialPolicy: p.credentialPolicy, senderIdentity: p.senderIdentity, humanInCommand: false },
    gateway: { modelId: null, inputTokens: null, outputTokens: null, costUsd: 0, latencyMs: null, error: null },
  });
  return { projected: p, calls };
}

/** Orçamento entre o prompt COM candidatos e o SEM candidatos: a 1ª composição estoura, a enxuta cabe. */
async function leanBudget(): Promise<BudgetConfig> {
  const full = await run(thiago(), await loadDossiers([P2, P3]));
  const bare = await run(thiago(), await loadDossiers([]));
  const a = promptChars(full.h.calls.prompts[0]!);
  const b = promptChars(bare.h.calls.prompts[0]!);
  expect(a).toBeGreaterThan(b + 200);
  return { ...defaultBudgetConfig(), gatewayMaxChars: Math.floor((a + b) / 2) };
}

describe("Etapa 2.1A · Risco B — candidateCount = candidatos do prompt FINAL (cadeia real)", () => {
  it("1) composição normal: os 2 candidatos estão no prompt e contam ⇒ nada é reconciliado (alternatives_not_grounded)", async () => {
    const { r, h } = await run(thiago(), await loadDossiers([P2, P3]));
    expect(h.calls.generate).toBe(1);
    expect(candidateRefsInPrompt(h.calls.prompts[0])).toEqual(["alt1", "alt2"]);
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toContain("alternatives_not_grounded");
  });

  it("2) composição enxuta: candidatos descartados pelo orçamento NÃO contam ⇒ Thiago reconcilia até p_strategy (persistência simulada)", async () => {
    const budget = await leanBudget();
    const { r, h } = await run(thiago(), await loadDossiers([P2, P3]), budget);
    // o prompt que foi ao modelo é o enxuto: nenhum candidato citável
    expect(h.calls.generate).toBe(1);
    expect(candidateRefsInPrompt(h.calls.prompts[0])).toEqual([]);
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") return;
    expect(r.decision.strategy).toBe("answer");
    expect(r.strategy).toBe("answer");
    expect(r.audit.decision?.strategy).toBe("answer");
    expect(h.calls.logs.at(-1)?.decision?.strategy).toBe("answer");
    const { projected, calls } = await persistSimulated(r);
    expect(projected).toMatchObject({ strategy: "answer", outcomeKind: "reply", handoffNeeded: false });
    expect(calls[0]).toMatchObject({ fn: "guest_ai_store_turn", args: { p_strategy: "answer", p_handoff_needed: false } });
  });

  it("4) sem candidatos (só o principal): contagem zero ⇒ Thiago reconcilia (regressão)", async () => {
    const { r, h } = await run(thiago(), await loadDossiers([]));
    expect(candidateRefsInPrompt(h.calls.prompts[0])).toEqual([]);
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") return;
    expect(r.strategy).toBe("answer");
    const { calls } = await persistSimulated(r);
    expect(calls[0]?.args["p_strategy"]).toBe("answer");
  });

  it("5) sem composição válida (nem a enxuta cabe): o modelo não é chamado e não há reconciliação", async () => {
    const { r, h } = await run(thiago(), await loadDossiers([P2, P3]), { ...defaultBudgetConfig(), gatewayMaxChars: 1_000 });
    expect(h.calls.generate).toBe(0);
    expect(r).toMatchObject({ kind: "refused", stage: "compose", code: "compose_over_budget" });
    expect(r.audit.decision).toBeNull();
  });

  it("7) controle: resposta que usa um candidato realmente apresentado segue as validações existentes", async () => {
    const reply = "Nessas datas tenho uma opção do mesmo anfitrião que comporta o grupo.";
    // um id citável REAL do candidato 1, tirado do prompt que foi ao modelo
    const probe = await run(thiago(), await loadDossiers([P2, P3]));
    const alt1Id = [...(probe.h.calls.prompts[0]?.sourceIds ?? [])].find((id) => id.startsWith("dos:alt1:"));
    expect(alt1Id).toBeDefined();
    const grounded = await run(thiago({ reply, groundedOn: ["ctx:calendario_ocupacao", alt1Id!] }), await loadDossiers([P2, P3]));
    // a cadeia não reconcilia (há candidatos no prompt); a decisão passa pelo validador como suggest_alternatives
    expect(grounded.r.audit.structuralBlocks).toEqual([]);
    expect(grounded.r.audit.stagesCompleted).toContain("semantic_validation");
    expect(grounded.r.kind).toBe("reply");
    if (grounded.r.kind === "reply") expect(grounded.r.strategy).toBe("suggest_alternatives");
    // a mesma resposta sem citar o candidato continua barrada
    const ungrounded = await run(thiago({ reply }), await loadDossiers([P2, P3]));
    expect(ungrounded.r.kind).toBe("refused");
    expect(ungrounded.r.audit.semanticBlocks).toContain("alternatives_not_grounded");
  });
});

describe("Etapa 2.1A · Risco B — finalPromptCandidateCount (composição final)", () => {
  const promptWith = (roles: Array<"primary" | "candidate">): ComposeResult =>
    ({ kind: "prompt", dossierRefs: roles.map((role, i) => ({ ref: i === 0 ? "principal" : `alt${i}`, propertyId: `p${i}`, role })) }) as unknown as ComposeResult;
  it("1) normal: conta só as refs candidate do prompt final", () => {
    expect(finalPromptCandidateCount(promptWith(["primary", "candidate", "candidate"]))).toBe(2);
  });
  it("2) enxuta sem candidatos: zero", () => {
    expect(finalPromptCandidateCount(promptWith(["primary"]))).toBe(0);
  });
  it("3) enxuta com candidatos preservados: só os que ficaram no prompt final", () => {
    expect(finalPromptCandidateCount(promptWith(["primary", "candidate"]))).toBe(1);
  });
  it("4) sem dossiê algum: zero", () => {
    expect(finalPromptCandidateCount(promptWith([]))).toBe(0);
  });
  it("5) composição inválida ou inexistente: zero, sem recorrer à lista original", () => {
    expect(finalPromptCandidateCount(null)).toBe(0);
    expect(finalPromptCandidateCount(undefined)).toBe(0);
    expect(finalPromptCandidateCount({ kind: "over_budget", reason: "gateway_chars", metrics: {} } as unknown as ComposeResult)).toBe(0);
    expect(finalPromptCandidateCount({ kind: "unavailable", reason: "guard_failed" } as ComposeResult)).toBe(0);
  });
});
