import { describe, expect, it } from "vitest";
import { decisionRuleStatement, decisionOptionChosen } from "../guest-ai-decision-rule";

const opt = (id: string, ai_intent: string, label = id) => ({ id, label, variant: "secondary", ai_intent }) as never;
const base = { question_text: "O hóspede pediu **late check-out** às 14h.", status: "decided" as const };

describe("consolidação da decisão humana", () => {
  it("a regra descreve situação e conduta, sem negrito", () => {
    const s = decisionRuleStatement({ ...base, options: [opt("a", "charge", "Cobrar meia diária")], decided_option_id: "a" });
    expect(s).toContain("late check-out");
    expect(s).toContain("Cobrar meia diária");
    expect(s).not.toContain("**");
  });
  it("assumir a conversa, decisão pendente ou sem opção não geram regra", () => {
    expect(decisionRuleStatement({ ...base, options: [opt("assume", "assume")], decided_option_id: "assume" })).toBeNull();
    expect(decisionOptionChosen({ options: [opt("a", "charge")], decided_option_id: "a", status: "pending" })).toBeNull();
    expect(decisionRuleStatement({ ...base, options: [], decided_option_id: null })).toBeNull();
  });
});
