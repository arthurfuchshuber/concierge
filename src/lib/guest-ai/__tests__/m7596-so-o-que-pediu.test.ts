/**
 * M7.5.96 (titular, 27/12/2026): responder só ao que foi pedido, com poucas palavras, e nunca incentivar a pedir o que não
 * dá. Prova o TEXTO que o modelo recebe; o comportamento se confirma nas conversas reais.
 */
import { describe, expect, it } from "vitest";
import { dateChangeFactValue, withHouseRule } from "@/lib/guest-ai/calendar-occupancy";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { analyzeReplyCommitments, relaysLateArrivalToTeam, type TextContext } from "@/lib/guest-ai/validation/commitment-text";

const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;

describe("M7.5.96", () => {
  it.each(SURFACES)("o princípio chega uma vez, em toda fase (%s)", (surface) => {
    for (const phase of [undefined, "inquiry", "pre_stay", "in_stay", "post_checkout"] as const) {
      const p = buildSystemPrompt(surface, undefined, { phase });
      expect(p.split("Só o que foi pedido, com poucas palavras")).toHaveLength(2);
      expect(p).toMatch(/o que a pessoa conta para situar o pedido servem para você chegar à resposta: não se repetem, confirmam nem comentam/);
      expect(p).toMatch(/salvo quando sem ele ela correria risco ou decidiria errado/);
      expect(p).toMatch(/apresente poucas opções alinhadas ao que ela procura/);
    }
  });

  it("pedido impossível: um motivo basta, sem prazo na noite ocupada e sem convite à solicitação", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "pre_stay" });
    expect(p).toMatch(/noite ocupada já responde, sem falar de prazo/);
    expect(p).toMatch(/Nunca incentive a pedir formalmente o que não dá/);
    expect(p).toMatch(/Só quando ainda pode dar, depois, oriente o caminho formal pelo aplicativo/);
    expect(p).not.toContain("quando existir, o caminho que ela tem");
  });

  it("prazo encerrado: mudar a data não dá; cancelar sem custo não dá, mas cancelar nunca é dito impossível", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "pre_stay" });
    expect(p).toMatch(/Mudança de data que não dá \(noites ocupadas ou prazo encerrado\): diga isso com o motivo que basta e pare aí/);
    expect(p).toMatch(/terminou o prazo para cancelar sem custo, sem afirmar que cancelar é impossível/);
    expect(p).toMatch(/só entra se a pessoa perguntar como ou quiser cancelar mesmo assim, sem prometer reembolso/);
  });

  it("várias perguntas pedem várias respostas curtas; persuadir é um argumento, não uma lista", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "inquiry" });
    expect(p).toMatch(/várias perguntas na mesma mensagem pedem uma frase curta para cada/);
    expect(p).toMatch(/um argumento real, ligado ao que ela contou, vale mais que uma lista/);
    expect(p).toMatch(/Pedido de desconto, sem encaminhar, em poucas frases: a tarifa é dinâmica e já ajustada ao período; quando ajudar a decidir, um único argumento, o que mais pesa/);
    expect(p).toMatch(/sem deixar pergunta sem resposta/);
  });

  it("o que não muda: o pedido real segue registrado e a equipe avisada", () => {
    expect(buildSystemPrompt("airbnb")).toMatch(/registre em formalChangeRequests \(a equipe é avisada em paralelo\)/);
  });

  it("o fato do prazo encerrado não convida a pedir; o do prazo aberto continua mostrando o caminho", () => {
    const d = { status: "desconhecido", checkin: "2027-03-01", checkout: "2027-03-03", nights: 2 } as const;
    expect(dateChangeFactValue(withHouseRule(d, "closed"))["regra_da_casa"]).toMatch(/nem oriente a pedir/);
    expect(dateChangeFactValue(withHouseRule(d, "open"))["regra_da_casa"]).toMatch(/pode ser pedida pela plataforma/);
  });
});

describe("M7.5.98: os bastidores na fala com o hóspede", () => {
  const ctx = { officialCheckinTime: "15:00", officialCheckoutTime: "11:00", calendar: null, language: "pt" } as unknown as TextContext;
  const kinds = (s: string) => analyzeReplyCommitments(s, ctx).claims.map((c) => c.kind);

  it("o roteiro e a persona não mandam mais citar a equipe ao hóspede", () => {
    const p = buildSystemPrompt("airbnb");
    // titular, 31/12: não anuncia verificação nem retorno (substitui o "verifica internamente e retorna" de 27/12)
    expect(p).toMatch(/Não anuncie que vai verificar, consultar ou retornar depois/);
    expect(p).not.toMatch(/verifica internamente e retorna|retorna o quanto antes/);
    expect(p).not.toMatch(/verificar esse ponto com a equipe|a equipe voltará a ele|validação da nossa equipe interna|alinhando com a nossa equipe/);
  });

  it("'vou verificar internamente' vale como repasse à equipe: exige pedido real", () => {
    for (const s of ["Vou verificar internamente e retorno quando possível.", "Vou verificar internamente a possibilidade de mudar a data da reserva."]) expect(kinds(s)).toEqual(["team_relay"]);
    expect(kinds("O registro fica internamente na lavanderia.")).toEqual([]);
  });

  it("chegada tardia com acesso autônomo continua sem repasse, nas duas formas de dizer", () => {
    expect(relaysLateArrivalToTeam("Vou verificar internamente a possibilidade de receber vocês nesse horário.")).toBe(true);
    expect(relaysLateArrivalToTeam("Vou verificar com a equipe a possibilidade de receber vocês nesse horário.")).toBe(true);
    expect(relaysLateArrivalToTeam("A chegada nesse horário é tranquila, a entrada é autônoma.")).toBe(false);
  });
});
