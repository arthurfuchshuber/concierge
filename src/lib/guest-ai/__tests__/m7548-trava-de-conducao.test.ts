/**
 * M7.5.48: bloqueio que só lê o JEITO DE FALAR pede uma releitura e nunca cala a IA nem transfere. Autoridade e fato
 * seguem recusando. Cadeia e turno REAIS; só o transporte do modelo é falso.
 */
import { describe, expect, it } from "vitest";
import { generateGuestAiTurn, REREAD_CHANGED_SITUATION, rereadFailed, type GenerationTrace, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { CONDUCT_BLOCKS, TEXT_BLOCKS, onlyConductBlocked } from "@/lib/guest-ai/validation/commitment-text";
import type { ProviderOutcome } from "@/lib/guest-ai/llm/providers/types";
import type { TurnResultInput } from "@/lib/guest-ai/turn/store.server";
import { ctx, currentRef, harness, history, silence, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const calendar = { status: "available", propertyId: "p1", occupiedRanges: [], sameDayTurnovers: [], stay: null, mentionedDates: [], today: "2026-11-03", windowStart: "2026-11-03", windowEnd: "2027-01-03", alternatives: null } as never;
/** Caso real (26/12, Studio 104): "acima" quer dizer o prédio, não outra unidade para reservar. */
const ACIMA = "Fique tranquilo, não há outro apartamento em cima do seu.";
const VARIOS = "Nao ha outro apartamento em cima do seu. Voces podem aproveitar a area externa a vontade durante toda a estadia, sem precisar de reserva nem de nenhum combinado antes.";
const BOA = "O check-in começa às 15h, no horário do imóvel.";
const AUTORIDADE = "Seu late checkout está confirmado até as 18h. Não há outro apartamento em cima do seu.";

const withCalendar = () => ctx({ calendar } as never);
const chain = (reply: string, over: Record<string, unknown> = {}, conductAsWarning = false) => {
  const h = harness(v6({ reply, ...over }), { loadContext: async () => withCalendar() });
  return runTurnChain({ turn: turn(), traceId: "t", batch: null, conductAsWarning }, h.deps);
};

describe("lista de condução", () => {
  it("fechada, dentro dos bloqueios de texto, sem nenhum de autoridade ou fato", () => {
    for (const b of CONDUCT_BLOCKS) expect(TEXT_BLOCKS).toContain(b);
    const authority = TEXT_BLOCKS.filter((b) => !(CONDUCT_BLOCKS as readonly string[]).includes(b));
    expect(authority).toEqual([
      "text_commitment_undeclared", "text_completion_without_evidence", "text_commitment_unclassifiable", "text_time_mismatch",
      "text_calendar_collision", "text_booking_confirmed_on_pending_request", "text_extension_repeated", "text_late_arrival_relay",
    ]);
  });
  it.each(CONDUCT_BLOCKS.map((b) => [b]))("%s sozinho é condução; junto de autoridade, não", (b) => {
    expect(onlyConductBlocked([b])).toBe(true);
    expect(onlyConductBlocked([b, "text_calendar_collision"])).toBe(false);
    expect(onlyConductBlocked([b, "credential_not_released"])).toBe(false);
  });
  it("nenhum bloqueio não é condução", () => expect(onlyConductBlocked([])).toBe(false));
  it("a nota da releitura conta o que foi lido e deixa a IA manter a frase; autoridade não recebe essa licença", () => {
    const keep = /se a sua frase fala de outra coisa, mantenha-a/;
    expect(buildSystemPrompt("airbnb", { retryNote: "semantic_block text_denies_portfolio" })).toMatch(keep);
    expect(buildSystemPrompt("airbnb", { retryNote: "semantic_block monetary_unauthorized" })).not.toMatch(keep);
  });
});

describe("cadeia", () => {
  it("1ª vez: recusa para reler e leva a resposta pronta de reserva", async () => {
    const o = await chain(ACIMA);
    expect(o).toMatchObject({ kind: "refused", code: "semantic_block", conductReserve: { kind: "reply", decision: { reply: ACIMA } } });
    expect(o.audit.semanticBlocks).toEqual(["text_denies_portfolio"]);
    expect(o.audit.checks.conductWarnings).toBeUndefined();
  });
  it("na releitura: a mesma frase passa, com o aviso no rastro", async () => {
    const o = await chain(ACIMA, {}, true);
    expect(o).toMatchObject({ kind: "reply", decision: { reply: ACIMA } });
    expect(o.audit.checks.conductWarnings).toEqual(["text_denies_portfolio"]);
    expect(o.audit.semanticBlocks).toEqual([]);
  });
  it.each([false, true])("autoridade junto de condução recusa sempre e não deixa reserva (releitura: %s)", async (reread) => {
    const o = await chain(AUTORIDADE, {}, reread);
    expect(o.kind).toBe("refused");
    expect((o as { conductReserve?: unknown }).conductReserve).toBeUndefined();
    expect(o.audit.semanticBlocks).toContain("text_denies_portfolio");
    expect(o.audit.semanticBlocks.length).toBeGreaterThan(1);
  });
  it("vários pontos de condução de uma vez ⇒ um só aviso com todos", async () => {
    const first = await chain(VARIOS);
    expect(first.audit.semanticBlocks.length).toBeGreaterThan(1);
    const o = await chain(VARIOS, {}, true);
    expect(o.kind).toBe("reply");
    expect(o.audit.checks.conductWarnings).toEqual(first.audit.semanticBlocks);
  });
  it("sem bloqueio nenhum ⇒ nem reserva nem aviso", async () => {
    const o = await chain(BOA);
    expect(o.kind).toBe("reply");
    expect(o.audit.checks.conductWarnings).toBeUndefined();
  });
});

const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" };
const FAIL: ProviderOutcome = { kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null };

async function run(outputs: ProviderOutcome[], over: Partial<TurnGenerateDeps> = {}, clockStep = 0, onCall: () => void = () => {}) {
  const p = fakeProvider((n) => {
    clock.t += clockStep;
    onCall();
    return outputs[Math.min(n, outputs.length) - 1]!;
  });
  const clock = { t: 1_000_000 };
  const traces: GenerationTrace[] = [];
  const stored: TurnResultInput[] = [];
  const decisions: unknown[] = [];
  const deps = {
    db: { from: () => { throw new Error("sem banco"); } },
    store: {
      claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
      state: async () => ({ state: "generating", attempt: 1 }),
      store: async (i: TurnResultInput) => (stored.push(i), { kind: "stored" }),
    },
    env: {},
    now: () => clock.t,
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ({
      status: "identified",
      row: { id: "c1", status: "ai", assigned_to: null, handoff_reason: null, handoff_urgency: null, handoff_at: null, resolved_at: null, ai_paused: false, paused_until: null },
    }),
    ports: () => ({
      loadContext: async () => withCalendar(),
      loadHistory: async () => history(),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
      loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
    }),
    provider: p,
    log: () => {},
    extractOps: async () => null,
    ops: async (i: { decision: unknown }) => void decisions.push(i.decision),
    recordTrace: async (r: GenerationTrace) => void traces.push(r),
    ...over,
  } as unknown as TurnGenerateDeps;
  const result = await generateGuestAiTurn(REQ, deps);
  return { result, calls: p.calls, trace: traces[0]!, stored, decisions };
}
const text = (r: Awaited<ReturnType<typeof run>>) => (r.result as { result?: { text?: string | null } }).result?.text;
const reply = (t: string, over: Record<string, unknown> = {}) => okJson(v6({ reply: t, ...over }));

describe("turno", () => {
  it("a IA relê e mantém a frase (caso do Studio 104): sai na 2ª, sem transferir, com o aviso no rastro", async () => {
    const r = await run([reply(ACIMA)]);
    expect(r.calls).toBe(2);
    expect(text(r)).toBe(ACIMA);
    expect(r.result).toMatchObject({ status: "stored", state: "available", result: { handoffNeeded: false } });
    expect(r.trace.blocked_detail).toContain("conducao_aviso:text_denies_portfolio");
    expect(r.trace.blocked_detail).not.toContain("conducao_reserva");
  });
  it("a IA relê e melhora: vale a nova, sem aviso", async () => {
    const r = await run([reply(ACIMA), reply(BOA)]);
    expect(r.calls).toBe(2);
    expect(text(r)).toBe(BOA);
    expect(r.trace.blocked_detail ?? "").not.toContain("conducao_");
  });
  it.each([
    ["erro do modelo", FAIL, "falhou"],
    ["saída ilegível", okJson({ nada: true }), "bloqueada"],
    ["barrada por autoridade", okJson(v6({ reply: AUTORIDADE })), "bloqueada"],
    ["cortada", { kind: "ok", text: "{", finishReason: "length", usage: { inputTokens: 900, outputTokens: 120, totalTokens: 1020 }, requestId: "x" } as ProviderOutcome, "falhou"],
  ])("releitura com %s ⇒ sai a 1ª resposta, uma vez, sem 3ª chamada nem transferência", async (_n, second, how) => {
    const r = await run([reply(ACIMA), second, reply("não devia chegar aqui")]);
    expect(r.calls).toBe(2);
    expect(text(r)).toBe(ACIMA);
    expect(r.result).toMatchObject({ state: "available", result: { handoffNeeded: false } });
    expect(r.trace).toMatchObject({ final_kind: "reply" });
    expect(r.trace.blocked_detail).toContain(`conducao_reserva:${how}`);
    expect(r.trace.blocked_detail).toContain("conducao_aviso:text_denies_portfolio");
    expect(r.stored).toHaveLength(1);
  });
  it("o silêncio decidido na releitura vale", async () => {
    const r = await run([reply(ACIMA), okJson(silence())]);
    expect(r.result).toMatchObject({ state: "no_suggestion" });
    expect(text(r) ?? null).toBeNull();
  });
  it("1ª barrada por autoridade NUNCA é recuperada, nem com a releitura falhando", async () => {
    const r = await run([reply(AUTORIDADE), FAIL]);
    expect(text(r) ?? "").not.toContain("late checkout");
    expect(r.trace.blocked_detail ?? "").not.toContain("conducao_reserva");
  });
  it("autoridade primeiro e só condução depois ⇒ a corrigida sai com o aviso", async () => {
    const r = await run([reply(AUTORIDADE), reply(ACIMA)]);
    expect(r.calls).toBe(2);
    expect(text(r)).toBe(ACIMA);
    expect(r.trace.blocked_detail).toContain("conducao_aviso:text_denies_portfolio");
  });
  it("chegou mensagem mais nova durante a releitura ⇒ a reserva não sai: quem responde é o turno novo", async () => {
    let n = 0;
    const r = await run([reply(ACIMA)], {
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: n >= 1 ? "superseded" : "generating", attempt: 1 }),
        store: async () => ({ kind: "stored" }),
      } as never,
    }, 0, () => void (n += 1));
    expect(r.calls).toBe(1);
    expect(text(r) ?? null).toBeNull();
  });
  const o = (kind: string, code?: string) => ({ kind, code }) as never;
  it.each([...REREAD_CHANGED_SITUATION])("%s na releitura: a situação mudou, a reserva não vale", (code) => {
    expect(rereadFailed(o("refused", code))).toBe(false);
  });
  it("a lista do que derruba a reserva é fechada", () => {
    expect([...REREAD_CHANGED_SITUATION].sort()).toEqual([
      "ai_paused_by_team", "batch_contains_paused_messages", "batch_history_mismatch", "batch_scope_mismatch", "batch_turn_mismatch",
      "context_inconsistent", "conversation_identity_mismatch", "credential_policy_inconsistent", "dossier_out_of_scope",
      "history_scope_mismatch", "human_ownership_inconsistent", "paused_decision_invalid", "property_identity_mismatch",
      "property_tenant_mismatch", "reply_during_pause", "reservation_conversation_mismatch", "tenant_unknown",
    ]);
  });
  it.each([
    "compose_over_budget", "compose_unavailable", "grounding_unverifiable", "final_inconsistent", "structural_validator_invalid",
    "semantic_validator_invalid", "guard_missing", "guard_failed", "guard_ambiguous", "guard_blocked", "history_unavailable",
    "context_incomplete", "credential_decision_config_conflict", "structural_block", "semantic_block", "parse_invalid_json", "codigo_que_ainda_nao_existe",
  ])("%s na releitura: falha do mecanismo, vale a reserva", (code) => {
    expect(rereadFailed(o("refused", code))).toBe(true);
  });
  it("erro técnico é falha; silêncio, pausa, alerta e resposta são desfecho", () => {
    expect(rereadFailed(o("technical_error", "model_call_failed"))).toBe(true);
    for (const k of ["silence", "paused", "urgent_internal_alert", "reply", "human_action"]) expect(rereadFailed(o(k))).toBe(false);
  });
  const second = (change: (c: ReturnType<typeof withCalendar>) => unknown) => {
    let n = 0;
    return {
      ports: (() => ({
        loadContext: async () => ((n += 1) === 1 ? withCalendar() : change(withCalendar())),
        loadHistory: async () => history(),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
        loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
      })) as never,
    };
  };
  it("releitura parada antes do modelo por falha do mecanismo ⇒ a reserva sai (turno inteiro)", async () => {
    const r = await run([reply(ACIMA)], second((c) => ({ ...c, guest: { ...c.guest, phase: "inexistente" } })));
    expect(r.calls).toBe(1);
    expect(text(r)).toBe(ACIMA);
    expect(r.trace.blocked_detail).toContain("conducao_reserva:bloqueada");
  });
  it("a conversa passou para outra reserva entre as leituras ⇒ a reserva NÃO sai (turno inteiro)", async () => {
    const r = await run([reply(ACIMA)], second((c) => ({ ...c, guest: { ...c.guest, stay: { ...c.guest.stay, reservationId: "outra" } } })));
    expect(r.calls).toBe(1);
    expect(text(r) ?? null).toBeNull();
    expect(r.trace.blocked_detail ?? "").not.toContain("conducao_reserva");
  });
  it("sem tempo para reler ⇒ sai a reserva", async () => {
    const r = await run([reply(ACIMA)], {}, 10 * 60_000);
    expect(r.calls).toBe(1);
    expect(text(r)).toBe(ACIMA);
    expect(r.trace.blocked_detail).toContain("conducao_reserva:sem_releitura");
  });
  it("a reserva leva o encaminhamento e os sinais dela, executados uma vez só", async () => {
    const eta = { card: "checkin", date: "2026-11-03", time: "16:00", evidence: [currentRef()], quote: "check-in" };
    const r = await run([reply(ACIMA, { guestEtas: [eta] }), FAIL]);
    expect(text(r)).toBe(ACIMA);
    expect(r.decisions).toHaveLength(1);
    expect(r.decisions[0]).toMatchObject({ guestEtas: [expect.objectContaining({ time: "16:00" })] });
  });
  it("o custo das duas chamadas é contado, com ou sem reserva", async () => {
    const cost = async (o: ProviderOutcome[]) => (await run(o)).stored[0]!.gateway.costUsd;
    const kept = await cost([reply(ACIMA), okJson({ nada: true })]);
    const reread = await cost([reply(ACIMA), reply(BOA)]);
    const single = await cost([reply(BOA)]);
    expect(single).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(single * 1.9);
    expect(kept).toBeCloseTo(reread, 8);
  });
});

/** M7.5.62: várias credenciais de acesso liberadas e a frase não diz qual. Uma correção; a entrega nunca se perde. */
describe("turno · credencial sem nome", () => {
  const M = "[[CREDENCIAIS]]";
  const SEM_NOME = `Aqui está: ${M}`;
  const COM_NOME = `A senha do cadeado é ${M}.`;
  const allow = (access: string[]) =>
    ctx({
      calendar,
      access: { credentialsAllowed: false, policyResult: { decision: "allow", allowed: true, reason: "within_release_window", evaluatedAt: "2026-11-03T12:00:00Z" }, releasedLabels: { access, others: ["Wi-Fi"] } },
    } as never);
  const go = async (outputs: ProviderOutcome[], access = ["porta", "Cadeado-Cofre"]) => {
    const notices: string[] = [];
    const context = { ...allow(access), credentialPolicy: { decision: "allow", reason: "within_release_window" } };
    const r = await run(outputs, {
      ports: () => ({
        loadContext: async () => context,
        loadHistory: async () => history("Como eu entro?"),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
        loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
      }),
      entryAccessEvent: async (i: { notice: string }) => void notices.push(i.notice),
    } as never);
    return { ...r, notices };
  };
  const entrega = (t: string) => reply(t, { credentialIntent: "would_deliver" });
  it("corrige na releitura: sai a frase com o nome, sem aviso", async () => {
    const r = await go([entrega(SEM_NOME), entrega(COM_NOME)]);
    expect([r.calls, text(r), r.notices]).toEqual([2, COM_NOME, []]);
  });
  it("persiste: a entrega sai mesmo assim, em duas chamadas, com o aviso interno", async () => {
    const r = await go([entrega(SEM_NOME)]);
    expect([r.calls, text(r), r.notices]).toEqual([2, SEM_NOME, ["credential_unnamed"]]);
  });
  it.each([
    ["sem a credencial", reply(BOA)],
    ["em silêncio", okJson(silence())],
    ["com erro", FAIL],
  ])("a releitura volta %s: vale a primeira, com a entrega", async (_n, second) => {
    const r = await go([entrega(SEM_NOME), second]);
    expect(text(r)).toBe(SEM_NOME);
    expect(r.trace.blocked_detail).toContain("conducao_reserva");
  });
  it("uma credencial só: nenhuma releitura", async () => {
    const r = await go([entrega(SEM_NOME)], ["porta"]);
    expect([r.calls, text(r), r.notices]).toEqual([1, SEM_NOME, []]);
  });
});
