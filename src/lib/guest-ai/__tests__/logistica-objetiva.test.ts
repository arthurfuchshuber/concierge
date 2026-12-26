/** Caso Studio 103 / Izabela (05/12/2026): "a vaga é a de número 103 (descoberta)" — ficha técnica colada na instrução. */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";

describe("logística sem qualificador técnico de cadastro", () => {
  it("prompt: o que a pessoa precisa para agir, sem ficha técnica", () => {
    for (const phase of ["inquiry", "pre_stay", "in_stay"] as const) {
      const s = buildSystemPrompt("airbnb", GUEST_PERSONA, { phase });
      expect(s, phase).toMatch(/a informação que a pessoa precisa para agir, sem a ficha técnica em volta/);
      // M7.5.55: princípio no lugar da lista de qualificadores
      expect(s, phase).not.toMatch(/descoberta|térreo|sem elevador/);
    }
  });
  it("persona: clear_objective e natural", () => {
    const all = personaPrinciples(GUEST_PERSONA).map((p) => `${p.id}: ${p.guidance}`).join("\n");
    expect(all).toMatch(/clear_objective: .*sem a ficha técnica em volta/);
    expect(all).toMatch(/natural: .*nunca colado como ficha técnica/);
  });
});
