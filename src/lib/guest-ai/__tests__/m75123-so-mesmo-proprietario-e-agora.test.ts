import { describe, expect, it } from "vitest";
import { parseTeamDecision } from "@/lib/team-decision";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";

/** M7.5.124: estado do momento não vira dado do imóvel, e luz ou água nunca se respondem com dúvida. */
describe("M7.5.124 resposta da equipe só vira aprendizado quando é duradoura", () => {
  const base = { subject: "property_fact", question: "O imóvel está com energia agora?", options: [{ effect: "inform", text: "Sim" }, { effect: "inform", text: "Não" }] };

  it("sem declaração explícita, não é duradoura", () => {
    expect(parseTeamDecision(base)?.lasting).toBeUndefined();
    expect(parseTeamDecision({ ...base, lasting: false })?.lasting).toBeUndefined();
    expect(parseTeamDecision({ ...base, lasting: "true" })?.lasting).toBeUndefined();
    expect(parseTeamDecision({ ...base, lasting: true })?.lasting).toBe(true);
  });

  it("o roteiro manda perguntar à equipe, sem dizer que não sabe", () => {
    const roteiro = PRINCIPLE_PROMPT_SECTIONS.map(([, t]) => t).join("\n");
    expect(roteiro).toContain("pergunte à equipe antes de responder esse ponto, e ao hóspede nunca diga que não sabe");
    expect(roteiro).not.toContain("com o que o sistema registra deste imóvel");
  });
});
