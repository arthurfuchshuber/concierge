/** Caso Studio 103 / Izabela (05/12/2026): "a vaga é a de número 103 (descoberta)" — ficha técnica colada na instrução. */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";

describe("logística sem qualificador técnico de cadastro", () => {
  it("prompt: só a identificação objetiva; parênteses de cadastro só se o hóspede perguntou", () => {
    for (const phase of ["inquiry", "pre_stay", "in_stay"] as const) {
      const s = buildSystemPrompt("airbnb", GUEST_PERSONA, { phase });
      expect(s, phase).toMatch(/Orientação de chegada e logística \(chave, cofre, portão, vaga de estacionamento\): diga só a identificação objetiva/);
      expect(s, phase).toMatch(/\(descoberta\), \(coberta\), \(térreo\) ou \(sem elevador\), não entra no meio da instrução, salvo se o hóspede perguntou expressamente/);
    }
  });
  it("persona: clear_objective e natural", () => {
    const all = personaPrinciples(GUEST_PERSONA).map((p) => `${p.id}: ${p.guidance}`).join("\n");
    expect(all).toMatch(/clear_objective: .*sem qualificador técnico do cadastro entre parênteses \(descoberta, coberta, térreo, sem elevador\)/);
    expect(all).toMatch(/natural: .*nunca colado como ficha técnica/);
  });
});
