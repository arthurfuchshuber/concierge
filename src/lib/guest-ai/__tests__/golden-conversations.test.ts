/**
 * CONVERSAS DE OURO (auditoria 14/11/2026). Cada caso é um incidente real ou um risco conhecido, com o resultado
 * que o hóspede PODE ver. Toda regra nova do roteiro deve ganhar um caso aqui antes de entrar no prompt; a poda
 * futura do roteiro (≈70 mil caracteres) só vale se esta suíte continuar verde.
 */
import { describe, expect, it } from "vitest";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { evaluateSendBarrier, barrierGate, type BarrierInput } from "@/lib/guest-ai/send-barrier";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GENERATION_FALLBACK_MS } from "@/lib/guest-ai/slot.server";

const REQ = { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" } as const;
const SOUL = /dados de acesso eu te passo|Seguem as informações de acesso|já acionei nossa equipe|\[\[|\{\{/i;

const turn = (text: string | null, over: Record<string, unknown> = {}, creds: unknown = null) => ({
  env: { GUEST_AI_AUTONOMOUS: "on" },
  validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
  pendingDecision: async () => false,
  humanActive: async () => false,
  generate: async () => ({
    status: "stored",
    state: text === null ? "no_suggestion" : "available",
    result: { text, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] },
  }),
  outboundContext: async () => ({ surface: "airbnb", credentials: creds, property: null, guideSlug: null }),
  ...over,
});
const run = (t: ReturnType<typeof turn>) => requestGuestAiReply(REQ, t as never);

describe("OURO 1 · caso Jayr (14/11/2026): atendente fala durante a geração", () => {
  const base: BarrierInput = {
    triggerId: "g1",
    triggerCreatedAt: "2026-11-14T18:09:39.000Z",
    rowsAfter: [],
    conversation: { status: "assigned", ai_paused: false, paused_until: null, assigned_to: "u1" },
    pausedNow: false,
  };
  it("anfitrião respondeu 30 s depois do hóspede ⇒ a IA NÃO envia", () => {
    const rows = [{ id: "h1", created_at: "2026-11-14T18:10:09.000Z", role: "assistant", sender_type: "human" }];
    expect(barrierGate(evaluateSendBarrier({ ...base, rowsAfter: rows }))).toMatchObject({ allowed: false });
  });
  it("conversa assumida sem mensagem nova ⇒ a IA NÃO envia", () => {
    expect(barrierGate(evaluateSendBarrier(base))).toEqual({ allowed: false, reason: "human_ownership" });
  });
});

describe("OURO 2 · acesso ao imóvel", () => {
  it("imóvel sem credencial + modelo promete entrada pela portaria ⇒ silêncio e equipe", async () => {
    const r = await run(turn("O condomínio tem portaria 24h, é só se identificar. Seguem os dados: [[CREDENCIAIS]]"));
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high" });
  });
  it("credencial liberada pela D9 ⇒ entrega normal, sem tag crua", async () => {
    const r = await run(turn("Sua senha da porta: [[CREDENCIAIS]]", {}, { lockCode: "4821", accessInstructions: null }));
    expect(r?.reply).toContain("4821");
    expect(r?.reply).not.toMatch(SOUL);
  });
});

describe("OURO 3 · silêncio inteligente e discrição", () => {
  it("agradecimento sem pergunta ⇒ silêncio (nada a acrescentar)", async () => {
    const r = await run(turn(null));
    expect(r).toMatchObject({ reply: "" });
    expect(r?.handoff).toBeFalsy();
  });
  it("equipe atendendo ⇒ silêncio, sem aviso repetido", async () => {
    expect(await run(turn("Olá!", { humanActive: async () => true }))).toEqual({ reply: "", handoff: false });
  });
  it("posse incerta ⇒ não arrisca", async () => {
    expect(await run(turn("Olá!", { humanActive: async () => null }))).toMatchObject({ reply: "", handoff: true });
  });
});

describe("OURO 4 · falha técnica nunca vira SAC para o hóspede", () => {
  it("geração lançou erro ⇒ texto vazio + equipe, sem frase pronta", async () => {
    const r = await run(turn("x", { generate: async () => { throw new Error("gateway"); } }));
    expect(r).toMatchObject({ reply: "", handoff: true });
    expect(JSON.stringify(r)).not.toMatch(SOUL);
  });
  it("escopo recusado ⇒ texto vazio + equipe", async () => {
    const r = await run(turn("x", { validate: async () => { throw new Error("scope"); } }));
    expect(r).toMatchObject({ reply: "", handoff: true });
  });
});

describe("OURO 5 · nenhuma tag crua chega ao hóspede", () => {
  it("tags desconhecidas e residuais são removidas", async () => {
    const r = await run(turn("O check-in é às 15h. {{handoff}} [[algo:x]]"));
    expect(r?.reply ?? "").not.toMatch(/\{\{|\[\[/);
  });
});

describe("OURO 8 · prazo de geração", () => {
  it("o slot espera até 30 s (decisão do titular), igual ao corte do gateway", () => {
    expect(GENERATION_FALLBACK_MS).toBe(30_000);
  });
});

describe("OURO 9 · decisões do titular de 01/12/2026 (GOVERNANCE.md, Pilares 2.4, 3.3, 3.5, 4.1, 4.2)", () => {
  const p = buildSystemPrompt("airbnb");
  it("3.3: a frase de extensão orientada pelo roteiro não cai na trava de convite a reservar", async () => {
    const { invitesToBook } = await import("@/lib/guest-ai/validation/commitment-text");
    for (const s of [
      "Que bom que está gostando! A noite seguinte está livre: se quiser ficar mais, dá para incluir essa diária na sua reserva pela plataforma.",
      "Se quiser aproveitar mais um dia, é só incluir a diária de sábado na sua reserva pelo aplicativo.",
      "Para chegar às 2h, seria preciso incluir a diária de véspera na sua reserva pela plataforma.",
    ])
      expect(invitesToBook(s), s).toBe(false);
  });
});
