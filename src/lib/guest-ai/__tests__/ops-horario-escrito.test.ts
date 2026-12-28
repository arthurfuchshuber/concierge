/** Horários escritos numa frase: usado para conferir se o horário lido pela IA está mesmo na fala da equipe (M7.5.67). */
import { describe, expect, it } from "vitest";
import { normalizeText, timesIn } from "@/lib/guest-ai/ops/lexical";

describe("timesIn", () => {
  it("13h, 13h30, 13:30, 1pm, 1:30 pm, 14 horas", () => {
    expect(timesIn(normalizeText("pode sair às 13h"))).toEqual(["13:00"]);
    expect(timesIn(normalizeText("até 13h30"))).toEqual(["13:30"]);
    expect(timesIn(normalizeText("até 13:30"))).toEqual(["13:30"]);
    expect(timesIn(normalizeText("you can leave at 1pm"))).toEqual(["13:00"]);
    expect(timesIn(normalizeText("until 1:30 pm"))).toEqual(["13:30"]);
    expect(timesIn(normalizeText("até as 14 horas"))).toEqual(["14:00"]);
    expect(timesIn(normalizeText("sem horário"))).toEqual([]);
  });
});
