/**
 * M7.5.106 (titular, 28/12/2026): responder só à pergunta e resolver sozinha o combinado simples. Prova o TEXTO que o modelo
 * recebe; o comportamento se confirma nas conversas reais.
 */
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";

const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;

describe.each(SURFACES)("M7.5.106 (%s)", (surface) => {
  const p = buildSystemPrompt(surface, undefined, { phase: "in_stay" });

  it("o que a pessoa conta para situar o pedido não vira assunto da resposta", () => {
    expect(p).toMatch(
      /o que a pessoa conta para situar o pedido servem para você chegar à resposta: não se repetem, confirmam nem comentam/,
    );
    expect(p).toMatch(
      /sair antes não precisa de liberação, e isso só se diz a quem pergunta se pode/,
    );
    expect(p).toMatch(/Ao hóspede, responda ao que já dá para responder do que ela perguntou/);
    expect(p).not.toMatch(/conte com naturalidade o que já se sabe do momento/);
  });

  it("a quem só informa ou confirma nada se acrescenta, sem ressalva que desfaça a regra; quem está executando segue conduzido", () => {
    expect(p).toMatch(
      /acrescente o próximo passo só quando a pessoa está de fato executando, decidindo ou travada[^;]*; a quem só informa ou confirma, não acrescente nada, salvo a sugestão consultiva da estadia já em curso/,
    );
  });

  it("dado que falta no cadastro não basta para chamar a equipe", () => {
    expect(
      p.split("Dado que falta no cadastro não é, sozinho, motivo para perguntar"),
    ).toHaveLength(2);
    expect(p).toMatch(
      /engano seria pequeno e fácil de corrigir, conclua com o bom senso .* sem apresentar o combinado como instrução do imóvel/,
    );
    expect(p.indexOf("Dado que falta no cadastro")).toBeLessThan(
      p.indexOf("preenche teamDecision"),
    );
  });

  it("devolver a chave se decide pelo contexto, sem ordem que mande à equipe", () => {
    expect(p).toMatch(
      /Onde deixar a chave: vale o que o dossiê ou a equipe disseram; sem isso, decida pelo contexto e pelo bom senso, preservando a segurança do imóvel e a possibilidade de recuperar a chave/,
    );
    expect(p).not.toMatch(/sem fonte, encaminhe/);
    expect(p).not.toMatch(/manutenção presencial, chaves/);
  });

  it("chave não volta como intervenção física genérica; o acesso que depende da equipe continua", () => {
    expect(p).toMatch(/presença física \(reparo, enxoval, levar ou buscar algo no local\)/);
    expect(p).not.toMatch(/presença física \([^)]*chaves/);
    expect(p).toMatch(/Acesso que depende de ação da equipe \(portão remoto, chaves\)/);
  });

  it("o que é da equipe continua da equipe", () => {
    expect(p).toMatch(
      /Vai à equipe o que envolve dinheiro, reserva, liberar entrada ou credencial, segurança, exceção a uma regra da casa ou algo que o contexto não permite concluir/,
    );
    expect(p).toMatch(
      /A decisão, a liberação de entrada e o que pode piorar a situação ficam com a equipe/,
    );
    expect(p).toMatch(/Entrada antecipada:[^\n]*o pedido vai à equipe/);
    expect(p).toMatch(/Saída tardia: a resposta é não/);
    expect(p).toMatch(
      /Acesso que depende de ação da equipe \(portão remoto, chaves\)[^\n]*urgência alta/,
    );
  });
});
