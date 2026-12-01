import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../system-prompt";

describe("recomendação investigativa (15/11/2026)", () => {
  const s = buildSystemPrompt("airbnb");
  it("sem aspas no texto da regra", () => {
    const i = s.indexOf("Recomendação investigativa");
    expect(s.slice(i, i + 900)).not.toMatch(/["“”]/);
  });
});
