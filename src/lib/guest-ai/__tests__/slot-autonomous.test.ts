/**
 * Condução autônoma (10/11/2026): contrato do `requestGuestAiReply` com a cadeia, sem rede nem banco
 * (validação, posse humana e geração injetadas).
 */
import { describe, expect, it, vi } from "vitest";
import { AUTONOMOUS_HANDOFF_REASON, autonomousPropertyAllowed, requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { CONTINGENCY_REASONS, contingencyReason } from "@/lib/guest-ai/contingency";
import { isSameProblem } from "@/lib/handoff-alert";
import { classifyHandoff } from "@/lib/guest-ai/quality/reply-quality";

const ON = { GUEST_AI_AUTONOMOUS: "on" };
const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" };
const turn = { propertyId: "p1" };
const stored = (state: string, result: Record<string, unknown>) => ({ status: "stored", suggestionId: "s1", state, code: null, result: { formalChangeRequests: [], text: null, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, outcomeKind: "reply", ...result } });

function deps(over: Record<string, unknown> = {}) {
  return {
    env: ON,
    validate: vi.fn(async () => turn),
    humanActive: vi.fn(async () => false),
    generate: vi.fn(async () => stored("available", { text: "O check-in começa às 15h." })),
    ...over,
  };
}

describe("slot autônomo · fail-closed", () => {
  it("desligado: null, nada é validado nem gerado", async () => {
    const d = deps({ env: {} });
    expect(await requestGuestAiReply(REQ, d)).toBeNull();
    expect(d.validate).not.toHaveBeenCalled();
    expect(d.generate).not.toHaveBeenCalled();
  });
  it("imóvel fora da lista: null (fallback humano de sempre)", async () => {
    const d = deps({ env: { ...ON, GUEST_AI_AUTONOMOUS_PROPERTIES: "p9, p8" } });
    expect(await requestGuestAiReply(REQ, d)).toBeNull();
    expect(d.generate).not.toHaveBeenCalled();
    expect(autonomousPropertyAllowed("p1", { GUEST_AI_AUTONOMOUS_PROPERTIES: "p1,p2" })).toBe(true);
    expect(autonomousPropertyAllowed("p1", {})).toBe(true);
  });
  it("escopo recusado: encaminha à equipe sem gerar", async () => {
    const d = deps({ validate: vi.fn(async () => { throw new Error("scope"); }) });
    const r = await requestGuestAiReply(REQ, d);
    expect(r).toMatchObject({ reply: "", handoff: true });
    expect(d.generate).not.toHaveBeenCalled();
  });
});

describe("slot autônomo · posse humana", () => {
  it("equipe atendendo: silêncio sem encaminhar (não fala por cima do atendente)", async () => {
    const d = deps({ humanActive: vi.fn(async () => true) });
    expect(await requestGuestAiReply(REQ, d)).toEqual({ reply: "", handoff: false });
    expect(d.generate).not.toHaveBeenCalled();
  });
  it("posse incerta: não arrisca, encaminha à equipe", async () => {
    const d = deps({ humanActive: vi.fn(async () => null) });
    expect(await requestGuestAiReply(REQ, d)).toMatchObject({ reply: "", handoff: true });
    expect(d.generate).not.toHaveBeenCalled();
  });
});

describe("slot autônomo · projeção da cadeia para o canal", () => {
  it("M7.5.94: só a resposta que não deixa retorno para depois sai como completa", async () => {
    const run = (r: Record<string, unknown>) => requestGuestAiReply(REQ, deps({ generate: vi.fn(async () => stored("available", { text: "Tem, sim.", ...r })) }));
    expect(await run({ promisesReturn: false })).toMatchObject({ reply: "Tem, sim.", complete: true });
    for (const r of [{ promisesReturn: true }, {}, { promisesReturn: false, handoffNeeded: true }]) expect(await run(r)).not.toHaveProperty("complete");
  });

  it("M7.5.22: o sinal de nota só sai em resposta simples, nunca com encaminhamento nem quando ausente", async () => {
    const g = (r: Record<string, unknown>) => deps({ generate: vi.fn(async () => stored("available", { text: "Bem-vindos!", ...r })) });
    expect(await requestGuestAiReply(REQ, g({ bookingNote: true }))).toEqual({ reply: "Bem-vindos!", handoff: false, bookingNote: true, turnId: "s1" });
    expect(await requestGuestAiReply(REQ, g({ bookingNote: false }))).toEqual({ reply: "Bem-vindos!", handoff: false, turnId: "s1" });
    const forwarded = await requestGuestAiReply(REQ, g({ bookingNote: true, handoffNeeded: true }));
    expect(forwarded?.handoff).toBe(true);
    expect(forwarded).not.toHaveProperty("bookingNote");
  });
  it("resposta aprovada: texto, sem encaminhar", async () => {
    expect(await requestGuestAiReply(REQ, deps())).toEqual({ reply: "O check-in começa às 15h.", handoff: false, turnId: "s1" });
    // só o guia reserva a gravação da resposta (M7.5.88)
    expect(await requestGuestAiReply({ ...REQ, surface: "airbnb" }, deps())).toEqual({ reply: "O check-in começa às 15h.", handoff: false });
  });
  it("resposta que pede a equipe: texto + encaminhamento com motivo e urgência", async () => {
    const d = deps({ generate: vi.fn(async () => stored("available", { text: "Já chamei a equipe.", handoffNeeded: true, handoffUrgency: "high", internalQuestion: "Vazamento no banheiro" })) });
    expect(await requestGuestAiReply(REQ, d)).toEqual({ reply: "Já chamei a equipe.", handoff: true, handoffReason: "Vazamento no banheiro", handoffUrgency: "high", turnId: "s1" });
  });
  it("silêncio legítimo: nada a dizer e sem encaminhar", async () => {
    const d = deps({ generate: vi.fn(async () => stored("no_suggestion", {})) });
    expect(await requestGuestAiReply(REQ, d)).toEqual({ reply: "", handoff: false });
  });
  it("sem texto mas pedindo a equipe (alerta urgente): encaminha", async () => {
    const d = deps({ generate: vi.fn(async () => stored("no_suggestion", { handoffNeeded: true, handoffUrgency: "high" })) });
    expect(await requestGuestAiReply(REQ, d)).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high", handoffReason: AUTONOMOUS_HANDOFF_REASON });
  });
  it("falha da geração, teto diário, erro: o hóspede recebe o aviso de contingência e a equipe, urgência normal (M7.1, D-M71-3) (caso Gilmar)", async () => {
    const cases = [
      [stored("generation_failed", {}), "technical"],
      [{ status: "daily_budget_exceeded", suggestionId: "s" }, "cost"],
      [{ status: "skipped", code: "internal_error", detail: null }, "technical"],
    ] as const;
    for (const [r, cause] of cases) {
      const out = await requestGuestAiReply(REQ, deps({ generate: vi.fn(async () => r), loadBurst: async () => ["Qual a senha do Wi-Fi?"] }));
      expect(out).toEqual({ reply: "", handoff: true, handoffReason: contingencyReason(cause), handoffUrgency: "normal", replyFailed: true });
    }
  });
  describe("M7.5.17: o motivo do chamado diz a causa real da falha", () => {
    const run = (r: unknown, over: Record<string, unknown> = {}) =>
      requestGuestAiReply(REQ, deps({ generate: vi.fn(async () => r), loadBurst: async () => ["Qual a senha do Wi-Fi?"], ...over }));
    const failed = (code: string, outcomeKind: string, extra: Record<string, unknown> = {}) => ({
      ...stored("generation_failed", { outcomeKind, ...extra }),
      code,
    });
    it.each([
      ["resposta recusada na conferência", failed("semantic_block_text_unit_unverified", "refused"), "review"],
      ["teto de custo do turno", failed("budget_turn_exceeded", "technical_error"), "cost"],
      ["prazo da etapa", failed("stage_timeout", "technical_error"), "time"],
      ["prazo gravado pelo banco", failed("generation_timeout", "technical_error"), "time"],
      ["prazo antes da rede", failed("deadline_expired", "technical_error"), "time"],
      ["queda com o código no detalhe", { status: "skipped", code: "internal_error", detail: "budget_turn_exceeded" }, "cost"],
      ["erro do modelo", failed("model_call_failed", "technical_error"), "technical"],
      ["falha de outra execução, causa desconhecida", { status: "exists", suggestionId: "s", state: "generation_failed" }, "technical"],
    ] as const)("%s", async (_n, r, cause) => {
      expect(await run(r)).toEqual({ reply: "", handoff: true, handoffReason: contingencyReason(cause), handoffUrgency: "normal", replyFailed: true });
      expect((await run(r, { loadBurst: async () => ["Quanto custa a diária?"] }))?.handoffReason).toBe(contingencyReason(cause));
    });
    it("passou do prazo do canal ⇒ não terminou a tempo", async () => {
      const r = await run(null, { generate: vi.fn(() => new Promise(() => {})), generationTimeoutMs: 5 });
      expect(r?.handoffReason).toBe(contingencyReason("time"));
    });
    it("nem a mensagem do hóspede pôde ser lida ⇒ a causa não se perde", async () => {
      const r = await run(failed("budget_turn_exceeded", "technical_error"), { loadBurst: async () => { throw new Error("x"); } });
      expect(r?.handoffReason).toBe(contingencyReason("cost"));
    });
    it("urgência alta só quando a própria IA pediu a equipe com urgência alta neste turno", async () => {
      const u = async (extra: Record<string, unknown>, text = "Qual a senha do Wi-Fi?") =>
        (await run(failed("semantic_block_x", "refused", extra), { loadBurst: async () => [text] }))?.handoffUrgency;
      expect(await u({ handoffNeeded: true, handoffUrgency: "high" })).toBe("high");
      expect(await u({ handoffNeeded: true, handoffUrgency: "normal" })).toBe("normal");
      expect(await u({ handoffNeeded: false, handoffUrgency: "high" })).toBe("normal");
      // o código não infere risco pelas palavras do hóspede
      expect(await u({}, "Tem cheiro de gás aqui, o que eu faço?")).toBe("normal");
    });
    it("declaração ilegível também mantém a urgência alta que a IA declarou", async () => {
      const u = (extra: Record<string, unknown>) => run(stored("available", { text: "Oi", formalChangeRequests: "x", ...extra }));
      const base = { reply: "", handoff: true, handoffReason: contingencyReason("technical"), replyFailed: true };
      expect(await u({ handoffNeeded: true, handoffUrgency: "high" })).toEqual({ ...base, handoffUrgency: "high" });
      expect(await u({ handoffNeeded: true, handoffUrgency: "normal" })).toEqual({ ...base, handoffUrgency: "normal" });
      expect(await u({})).toEqual({ ...base, handoffUrgency: "normal" });
    });
    it("todas as frases seguem reconhecidas: mesma fila de falhas, um aviso só, falha técnica no relatório", () => {
      const all = [...CONTINGENCY_REASONS];
      expect(all).toHaveLength(15);
      for (const a of all) for (const b of all) expect(isSameProblem(a, b), `${a} × ${b}`).toBe(true);
      for (const c of ["time", "review", "cost", "technical"] as const) expect(classifyHandoff(contingencyReason(c)), c).toBe("technical_failure");
      // M7.5.70: calar por escolha não é falha técnica
      expect(classifyHandoff(contingencyReason("silence"))).not.toBe("technical_failure");
    });
  });
  it("falha da geração com mensagem só de cortesia: silêncio e equipe avisada com o motivo padrão", async () => {
    const out = await requestGuestAiReply(REQ, deps({ generate: vi.fn(async () => stored("generation_failed", {})), loadBurst: async () => ["Obrigado!"] }));
    expect(out).toMatchObject({ reply: "", handoff: true, handoffReason: AUTONOMOUS_HANDOFF_REASON, handoffUrgency: "normal" });
  });
  it("rajada: mensagem mais nova chegou ⇒ esta fica em silêncio (a mais nova responde)", async () => {
    const d = deps({ generate: vi.fn(async () => ({ status: "skipped", code: "superseded_by_newer_message", detail: null })) });
    expect(await requestGuestAiReply(REQ, d)).toEqual({ reply: "", handoff: false });
  });
  it("mesma mensagem já gerada por outra execução: silêncio aqui (a outra entrega); falhou ⇒ contingência", async () => {
    const ok = deps({ generate: vi.fn(async () => ({ status: "exists", suggestionId: "s", state: "available" })) });
    expect(await requestGuestAiReply(REQ, ok)).toEqual({ reply: "", handoff: false });
    const failed = deps({ generate: vi.fn(async () => ({ status: "exists", suggestionId: "s", state: "generation_failed" })), loadBurst: async () => ["Qual a senha do wifi?"] });
    expect(await requestGuestAiReply(REQ, failed)).toMatchObject({ handoff: true });
  });
  it("erro inesperado nunca lança: encaminha à equipe", async () => {
    const d = deps({ generate: vi.fn(async () => { throw new Error("x"); }) });
    expect(await requestGuestAiReply(REQ, d)).toMatchObject({ handoff: true });
  });
});
