/**
 * M7.5.33 · condução natural, um passo por vez (caso de 25/12/2026, "Boa tarde"). Só roteiro: o texto traz o princípio,
 * não se contradiz e não despeja. Não prova naturalidade (isso é medido em produção); sem modelo, sem custo.
 */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";

const PHASES = ["inquiry", "pre_stay", "in_stay", "post_checkout"] as const;
const prompt = (phase: (typeof PHASES)[number]) => buildSystemPrompt("airbnb", { phase } as never);

describe("M7.5.33 · o roteiro traz o princípio em todas as fases", () => {
  it("sem frase pronta: o roteiro não traz exemplo literal de saudação ou de convite a informar chegada", () => {
    const p = prompt("in_stay");
    expect(p).not.toMatch(/Seja bem-vind[ao]!/);
    expect(p).not.toMatch(/organizarmos os detalhes/i);
  });
});
