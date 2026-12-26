/**
 * GENTILEZA EM TODAS AS FALAS (titular, 26/12/2026): prova que o princípio chega ao modelo em toda fase e que nenhum
 * horário ou limite mudou. NÃO prova que o modelo soa gentil: isso só o uso real mostra.
 */
import { describe, expect, it } from "vitest";
import { buildDecisionReplyPrompt } from "@/lib/guest-ai-decision-reply.server";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: Array<StayPhase | undefined> = [undefined, "pre_stay", "in_stay"];

describe("gentileza sem recitar regra", () => {
  it("o princípio chega em todas as fases e canais", () => {
    for (const s of ["airbnb", "whatsapp", "guide_chat"] as const)
      for (const phase of PHASES) {
        const p = buildSystemPrompt(s, undefined, { phase });
        expect(p).toMatch(
          /seja qual for o assunto, e responda a isso\. Regra, horário, limite e procedimento são referência para você conduzir, não texto a recitar/,
        );
        expect(p).toMatch(/o que vale continua claro, sem prometer exceção/);
      }
  });
  it("persona: gentil em todas as falas, firme na decisão e não no tom", () => {
    const g = (id: string) => personaPrinciples(GUEST_PERSONA).find((x) => x.id === id)!.guidance;
    expect(g("cordial_respectful")).toMatch(/Gentil em todas as falas/);
    expect(g("firm_limits")).toMatch(/a firmeza está na decisão, nunca no tom/);
  });
  it("o roteiro não dita mais o tom de regulamento", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).not.toMatch(/a saída precisa ser pontual|a saída é no horário oficial/);
  });
  it("os limites do titular continuam os mesmos", () => {
    const p = buildSystemPrompt("airbnb");
    for (const re of [
      /Entrada antecipada: quem libera é a equipe.*sem prometer, negar, dar prazo nem garantir aviso/,
      /Saída tardia: não é possível estender, nem com cobrança/,
      /Credencial liberada não autoriza entrar antes do horário oficial/,
      /com outra entrada no dia da saída ou noite ocupada, diga com franqueza e delicadeza que não dá para ficar além do horário de saída/,
    ])
      expect(p, String(re)).toMatch(re);
  });
  it("resposta após decisão da equipe: gentil e sem dúvida sobre o que foi decidido", () => {
    const sys = buildDecisionReplyPrompt({
      conversationId: "c",
      triggerMessageId: "m",
      kind: "late_checkout",
      intent: "decline",
      optionId: "decline",
      time: null,
      officialCheckout: "11:00",
      officialCheckin: "15:00",
      guestName: null,
      guestMessage: "posso sair mais tarde?",
      propertyName: "Casa",
      forbiddenValues: [],
    })[0].content;
    expect(sys).toMatch(
      /sem tom de ordem nem de regulamento, e sem deixar dúvida sobre o que ficou decidido/,
    );
  });
});
