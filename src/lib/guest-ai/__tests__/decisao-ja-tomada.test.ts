import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";

// Caso Carlos (16/11/2026): contestou a avaliação de 4 estrelas e a cobrança de uma taça após a saída.
describe("decisão já tomada (avaliação, cobrança de dano)", () => {
  it("não vale em consulta (sem estadia)", () => {
    expect(buildSystemPrompt("airbnb", undefined, { phase: "inquiry" })).not.toMatch(/Avaliação já publicada/);
  });
});
