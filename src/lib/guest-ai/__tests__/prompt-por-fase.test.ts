import { describe, expect, it } from "vitest";
import { applyPhaseScope, buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { renderPersona } from "@/lib/guest-ai/persona";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: StayPhase[] = ["inquiry", "pre_stay", "in_stay", "post_checkout", "cancelled", "no_show", "unknown"];
const sys = (phase?: StayPhase) => buildSystemPrompt("airbnb", undefined, phase ? { phase } : {});

describe("prompt por fase (16/11/2026)", () => {
  it("nenhuma marca de escopo chega ao modelo, em nenhuma fase nem canal", () => {
    for (const ch of ["airbnb", "whatsapp", "guide_chat"] as const)
      for (const phase of [...PHASES, undefined]) expect(buildSystemPrompt(ch, undefined, { phase })).not.toMatch(/\u0001/);
  });

  it("sem fase ou fase desconhecida ⇒ prompt inteiro (nunca falta regra por dúvida)", () => {
    expect(sys("unknown")).toBe(sys());
    for (const phase of PHASES) expect(sys().length).toBeGreaterThanOrEqual(sys(phase).length);
  });

  it("consulta: regras de venda e calendário entram; marcos, chegada, acesso e avarias ficam de fora", () => {
    const s = sys("inquiry");
    expect(s).toMatch(/Consulta: no Airbnb a pessoa só escreve depois de escolher período e hóspedes/);
    expect(s).toMatch(/periodo_consultado: reservavel_neste_anuncio/);
    expect(s).not.toMatch(/Marcos\. Entrada: declare hospitalityMilestone checkin_confirmed/);
    expect(s).not.toMatch(/Chegou não é entrou/);
    expect(s).not.toMatch(/Problemas no imóvel: pese a gravidade/);
    expect(s).not.toMatch(/Acesso: ctx:metodo_de_acesso/);
  });

  it("reserva antes da chegada e estadia: chegada, acesso, marcos e avarias entram; regras de consulta ficam de fora", () => {
    for (const phase of ["pre_stay", "in_stay"] as const) {
      const s = sys(phase);
      expect(s).toMatch(/Chegou não é entrou/);
      expect(s).toMatch(/Acesso: ctx:metodo_de_acesso é a única verdade/);
      expect(s).toMatch(/Marcos\. Entrada: declare hospitalityMilestone checkin_confirmed/);
      expect(s).toMatch(/Problemas no imóvel: pese a gravidade/);
      expect(s).not.toMatch(/Consulta: no Airbnb a pessoa só escreve/);
    }
  });

  it("depois da saída: marcos de saída e avarias ficam; chegada e acesso saem", () => {
    const s = sys("post_checkout");
    expect(s).toMatch(/Foto das chaves, do cofre ou do imóvel no dia da saída/);
    expect(s).toMatch(/Problemas no imóvel: pese a gravidade/);
    expect(s).not.toMatch(/Chegou não é entrou/);
    expect(s).not.toMatch(/Acesso: ctx:metodo_de_acesso/);
  });

  it("regras que hóspede de consulta também aciona continuam em todas as fases", () => {
    for (const phase of PHASES) {
      const s = sys(phase);
      expect(s).toMatch(/abrir exceção a eles é decisão da equipe/);
      expect(s).toMatch(/entrar depois ou sair antes não precisa de liberação, e isso só se diz a quem pergunta se pode/);
      expect(s).toMatch(/Chegada dentro da janela de check-in é previsão normal/);
      expect(s).toMatch(/Quando não cabe aqui, seja consultora/);
      expect(s).toMatch(/Pedido de desconto, sem encaminhar/);
      expect(s).toMatch(/Portaria, recepção ou câmeras do anúncio descrevem o prédio, nunca o método de entrada/);
      expect(s).toContain(renderPersona());
    }
  });

  it("filtro puro: só tira linhas marcadas de outro escopo e remove as marcas", () => {
    const t = ["comum", "\u0001consulta\u0001só consulta", "  \u0001reserva_ativa\u0001  * subitem ativo"].join("\n");
    expect(applyPhaseScope(t, "inquiry")).toBe(["comum", "só consulta"].join("\n"));
    expect(applyPhaseScope(t, "in_stay")).toBe(["comum", "    * subitem ativo"].join("\n"));
    expect(applyPhaseScope(t, null)).toBe(["comum", "só consulta", "    * subitem ativo"].join("\n"));
  });
});
