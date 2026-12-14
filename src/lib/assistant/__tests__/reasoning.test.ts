import { describe, expect, it } from "vitest";
import { maxStepsFor, reasoningFor } from "../reasoning";

describe("política de raciocínio", () => {
  it("reduz (sem zerar) em saudação e agradecimento", () => {
    for (const m of ["oi", "Olá", "bom dia", "ok", "obrigado!", "valeu", "tchau"]) {
      expect(reasoningFor(m)).toBe("low");
    }
  });

  it("pensa fundo quando pedem o porquê ou comparação", () => {
    for (const m of [
      "por que a pendência de manutenção já aparece na limpeza?",
      "qual a diferença entre limpeza normal e completa?",
    ]) {
      expect(reasoningFor(m), m).toBe("max");
    }
  });

  /**
   * 22/09/2026 — indicar lugar é buscar e escolher, não deliberar. No topo,
   * "melhor restaurante perto daqui?" levava três minutos e o hóspede ficava
   * sem resposta; em "alto" a resposta é a mesma e chega a tempo.
   */
  it("pedido de indicação responde em alto", () => {
    for (const m of [
      "me recomenda um restaurante bom aqui perto",
      "vale a pena antecipar o check-in?",
      "qual o melhor horário pra limpeza?",
    ]) {
      expect(reasoningFor(m), m).toBe("high");
    }
  });

  /**
   * 20/09/2026 — "não pode demorar tanto para responder". Pergunta de como o
   * sistema funciona não manda fazer nada e não pede julgamento: responde no
   * nível alto, que é o mesmo modelo chegando muito antes.
   */
  it("pergunta informativa responde em alto, não no topo", () => {
    expect(reasoningFor("como funciona o checkout automático?")).toBe("high");
    expect(reasoningFor("como faço para anexar um vídeo em uma limpeza?")).toBe("high");
    expect(reasoningFor("quantas limpezas eu tenho amanhã")).toBe("high");
  });

  it("pedido de gravação vai ao topo mesmo sem ninguém avisar", () => {
    expect(reasoningFor("exclua todas as pendências de limpeza do studio 105")).toBe("max");
    expect(reasoningFor("marca o checkout do 103 como concluído")).toBe("high");
  });

  it("pensa fundo quando há várias perguntas ou texto longo", () => {
    expect(reasoningFor("que horas é o checkout? e o wifi qual é?")).toBe("max");
    expect(reasoningFor("a".repeat(200))).not.toBe("low");
  });

  it("assunto sensível (hóspede, dinheiro, cancelamento) vai ao topo", () => {
    expect(reasoningFor("o hóspede do 105 chegou?")).toBe("max");
    expect(reasoningFor("teve algum cancelamento essa semana")).toBe("max");
  });

  it("reduz um pouco numa consulta pontual de um dado só", () => {
    expect(reasoningFor("que horas é o checkout?")).toBe("medium");
    expect(reasoningFor("qual é a senha do wifi?")).toBe("medium");
  });

  /**
   * 14/12/2026 — polidez não é complexidade: "por gentileza" estourava a contagem de 8 palavras e uma consulta
   * de cadastro ia para "high". Sem a polidez, até 16 palavras de uma pergunta só seguem em "medium".
   */
  it("consulta de cadastro com polidez continua pontual", () => {
    for (const m of [
      "Qual é o número do apartamento da Lívia, por gentileza?",
      "Por favor, qual o endereço do Studio 105?",
      "Quem é o proprietário do apartamento 302 do Edifício Atlântico, por favor?",
      "qual a senha do portão do condomínio onde fica o studio 101 da rua das flores?",
      "Bom dia! Onde fica a caixa de chaves do 204?",
    ]) {
      expect(reasoningFor(m), m).toBe("medium");
    }
  });

  it("a calibragem não rebaixa o que precisa pensar", () => {
    // Assunto sensível, julgamento, indicação e várias perguntas não viram consulta pontual por ter polidez.
    expect(reasoningFor("Qual o valor do reembolso da reserva do 105, por favor?")).toBe("max");
    expect(reasoningFor("Qual a diferença entre limpeza normal e completa, por gentileza?")).toBe("max");
    expect(reasoningFor("Qual o melhor horário para a limpeza do 105, por favor?")).toBe("high");
    expect(reasoningFor("Qual o endereço do 105? E quem é o proprietário, por favor?")).toBe("max");
    // Pergunta longa demais continua fora do degrau pontual.
    expect(
      reasoningFor(
        "qual imóvel teve mais pendências de manutenção abertas nos últimos três meses considerando só os do centro e os da praia",
      ),
    ).toBe("high");
  });

  it("nunca deixa um pedido de ação no mínimo", () => {
    // "ok" sozinho é trivial, mas no painel toda mensagem pode virar gravação.
    expect(reasoningFor("ok", { isAction: true })).toBe("max");
    expect(reasoningFor("abre uma pendência no 105", { isAction: true })).toBe("max");
  });

  it("risco alto manda direto para o topo", () => {
    expect(reasoningFor("oi", { highRisk: true })).toBe("max");
  });

  it("não confunde um 'ok' que continua numa pergunta de verdade", () => {
    expect(reasoningFor("ok, mas por que a limpeza mudou de dia?")).toBe("max");
  });

  it("dá mais passos de ferramenta a quem pensa mais", () => {
    expect(maxStepsFor("max")).toBeGreaterThanOrEqual(maxStepsFor("high"));
    expect(maxStepsFor("high")).toBeGreaterThan(maxStepsFor("medium"));
    expect(maxStepsFor("medium")).toBeGreaterThan(maxStepsFor("low"));
  });
});
