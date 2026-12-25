/**
 * M7.5.33 · condução natural, um passo por vez (caso de 25/12/2026, "Boa tarde"). Só roteiro: o texto traz o princípio,
 * não se contradiz e não despeja. Não prova naturalidade (isso é medido em produção); sem modelo, sem custo.
 */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";

const PHASES = ["inquiry", "pre_stay", "in_stay", "post_checkout"] as const;
const prompt = (phase: (typeof PHASES)[number]) => buildSystemPrompt("airbnb", undefined as never, { phase } as never);

describe("M7.5.33 · o roteiro traz o princípio em todas as fases", () => {
  for (const phase of PHASES) {
    it(`fase ${phase}`, () => {
      const p = prompt(phase);
      expect(p).toContain("Se trouxe só a saudação, a resposta é só a saudação, como faria uma pessoa");
      expect(p).toContain("Cada resposta traz só o passo que a conversa pede agora");
      expect(p).toContain("Antecipe algo quando toca o que a pessoa contou, não para preencher espaço");
      expect(p).toContain("a saudação pura não entra aqui");
      expect(p).not.toContain("siga direto para a resposta");
    });
  }
  it("na chegada o próximo passo é real e a IA não descreve ação que não faz (fases com reserva ativa)", () => {
    for (const phase of ["pre_stay", "in_stay"] as const) {
      expect(prompt(phase)).toContain("não descreva ação que você não está fazendo");
    }
  });
  it("mantém o que não muda: exceção da pendência aberta, sem clichê de atendimento e promessa sem prazo", () => {
    const p = prompt("in_stay");
    expect(p).toContain("com ctx:pendencia_aberta");
    expect(p).toContain("nada de perguntar em que pode ajudar");
    expect(p).toContain("Só afirme envio ou entrega futura quando o contexto mostrar quem envia e quando");
    expect(p).toContain("encaminhe NO MESMO turno");
  });
  it("sem frase pronta: o roteiro não traz exemplo literal de saudação ou de convite a informar chegada", () => {
    const p = prompt("in_stay");
    expect(p).not.toMatch(/Seja bem-vind[ao]!/);
    expect(p).not.toMatch(/organizarmos os detalhes/i);
  });
});
