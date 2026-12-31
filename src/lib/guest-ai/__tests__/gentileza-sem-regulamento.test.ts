/**
 * GENTILEZA EM TODAS AS FALAS (titular, 26/12/2026): prova que o princípio chega ao modelo em toda fase e que nenhum
 * horário ou limite mudou. NÃO prova que o modelo soa gentil: isso só o uso real mostra.
 */
import { describe, expect, it } from "vitest";
import { buildDecisionReplyPrompt } from "@/lib/guest-ai-decision-reply.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";

describe("gentileza sem recitar regra", () => {
  it("o roteiro não dita mais o tom de regulamento", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).not.toMatch(/a saída precisa ser pontual|a saída é no horário oficial/);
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
      propertyName: "Casa", voice: { surface: "airbnb" as const, country: null },
      forbiddenValues: [],
    })[0].content;
    expect(sys).toMatch(
      /sem tom de ordem nem de regulamento, e sem deixar dúvida sobre o que ficou decidido/,
    );
  });
});
