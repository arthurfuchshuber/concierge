/**
 * Caso de 18/12/2026 (Airbnb): a IA colou o campo inteiro na mensagem. Orientação do GPT (item D): campos do dossiê e do
 * anúncio são matéria-prima, não texto pronto. Só prompt (sem regra de palavras); o texto abaixo é a garantia de que a
 * orientação está presente em todas as superfícies e não foi diluída.
 */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt, SYSTEM_PROMPT_VERSION } from "@/lib/guest-ai/system-prompt";

const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;

describe("campo como matéria-prima (prompt)", () => {
  it("versão do roteiro identifica a mudança", () => expect(SYSTEM_PROMPT_VERSION).toBe("system.2026-12-26.10"));
  for (const surface of SURFACES) {
    const p = buildSystemPrompt(surface);
    it(`${surface}: matéria-prima, só o trecho necessário, sem colar o campo`, () => {
      expect(p).toContain("matéria-prima, nunca texto pronto");
      expect(p).toContain("só o trecho que ele precisa agora");
      expect(p).toContain("não cole nem reproduza o campo inteiro");
    });
    it(`${surface}: condições, exceções, negativas, horários e limites preservados; dúvida = perguntar`, () => {
      expect(p).toMatch(/Preserve condições, exceções, negativas, horários e limites/);
      expect(p).toContain("pergunte");
    });
    it(`${surface}: a regra não vira lista de palavras nem lógica "se isso, faça aquilo"`, () => {
      const i = p.indexOf("matéria-prima, nunca texto pronto");
      const trecho = p.slice(i, i + 520);
      expect(trecho).not.toMatch(/sempre que (o hóspede )?(perguntar|citar)|se (o hóspede )?(disser|escrever)/i);
    });
  }
});
