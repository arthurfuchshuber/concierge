/**
 * Fallback sem emudecimento (12/11/2026, caso Gilmar — Studio 103): "Porém não consigo acesso a senha wifi" às
 * 20h30 do dia do check-in. A geração estourou o prazo e o fallback, que só tratava pedidos de horário, devolveu
 * texto vazio: o hóspede ficou sem resposta no Airbnb.
 */
import { describe, expect, it, vi } from "vitest";
import { CONTINGENCY_REASON, GENERATION_FALLBACK_MS, requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { TURN_AUTO_CALL_MAX_MS } from "@/lib/guest-ai/turn/generate.server";

const REQ = { surface: "airbnb" as const, conversationId: "c1", messageId: "m1" };
const deps = (over: Record<string, unknown>) => ({
  env: { GUEST_AI_AUTONOMOUS: "on" },
  validate: async () => ({ propertyId: "p1" }),
  humanActive: async () => false,
  pendingDecision: async () => false,
  generationTimeoutMs: 20,
  ...over,
});
const hang = () => new Promise(() => {});

describe("tempos", () => {
  it("chamada elástica com 20 s e corrida do slot com 30 s (teto da resposta ao hóspede)", () => {
    expect(TURN_AUTO_CALL_MAX_MS).toBe(20_000);
    expect(GENERATION_FALLBACK_MS).toBe(30_000);
  });
});

describe("dúvida operacional com o modelo fora do ar", () => {
  it("caso Gilmar (Wi-Fi) + timeout ⇒ encaminhamento SILENCIOSO à equipe com urgência normal (M7.1, D-M71-3) (sem frase de SAC)", async () => {
    const openDecision = vi.fn();
    const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => ["Porém não consigo acesso a senha wifi"], openDecision }) as never);
    expect(openDecision).not.toHaveBeenCalled();
    expect(r?.reply).toBe("");
    expect(r).toEqual({ reply: "", handoff: true, handoffReason: `${CONTINGENCY_REASON} Hóspede: "Porém não consigo acesso a senha wifi"`, handoffUrgency: "normal" });
  });
  it("geração que falha (erro ou resultado inválido) ⇒ mesmo encaminhamento silencioso", async () => {
    for (const generate of [async () => { throw new Error("gateway"); }, async () => ({ status: "failed" })]) {
      const r = await requestGuestAiReply(REQ, deps({ generate, loadBurst: async () => ["O chuveiro não esquenta"] }) as never);
      expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "normal" });
    }
  });
  it("falha até para ler a mensagem ⇒ equipe avisada, hóspede sem frase pré-fabricada", async () => {
    const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => { throw new Error("db"); } }) as never);
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "normal" });
  });
  it("'ok, obrigado' ⇒ nada é presumido: a equipe recebe a fala (M7.5.30)", async () => {
    const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => ["Ok, obrigado!"] }) as never);
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "normal" });
  });
  it("fala com senha fica só na conversa: o motivo do chamado sai sem ela (M7.5.30)", async () => {
    const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => ["A senha da porta é 4827, mas não abre"] }) as never);
    expect(r).toEqual({ reply: "", handoff: true, handoffReason: CONTINGENCY_REASON, handoffUrgency: "normal" });
  });
  it("registra o plano B, e a falha do registro não impede o aviso à equipe (M7.5.30)", async () => {
    const recordPlanB = vi.fn(async () => { throw new Error("db"); });
    const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => ["O chuveiro não esquenta"], recordPlanB }) as never);
    expect(recordPlanB).toHaveBeenCalledWith({ conversationId: "c1", messageId: "m1" });
    expect(r).toMatchObject({ reply: "", handoff: true });
  });
  it("nenhum texto pré-fabricado de atendimento chega ao hóspede em contingência (auditoria 14/11/2026)", async () => {
    for (const burst of [["Porém não consigo acesso a senha wifi"], ["O chuveiro não esquenta"], ["Qual o horário do check-in?"]]) {
      const r = await requestGuestAiReply(REQ, deps({ generate: hang, loadBurst: async () => burst }) as never);
      expect(r?.reply).toBe("");
      expect(JSON.stringify(r)).not.toMatch(/acionei|nossa equipe|já acionei/i);
    }
  });
});
