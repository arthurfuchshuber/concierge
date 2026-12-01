import { describe, expect, it } from "vitest";
import { personaPrinciples } from "../persona";

describe("persona: concisão, sem repetição, emoção proporcional e sem fecho (20/11/2026)", () => {
  const ids = personaPrinciples().map((p) => p.id);
  it("princípios presentes", () => {
    for (const id of ["short_by_default", "no_restating", "proportional_emotion", "no_wrap_up"]) expect(ids).toContain(id);
  });
});
