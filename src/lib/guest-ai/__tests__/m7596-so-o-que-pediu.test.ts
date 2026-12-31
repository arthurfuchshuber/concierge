/**
 * M7.5.96 (titular, 27/12/2026): responder só ao que foi pedido, com poucas palavras, e nunca incentivar a pedir o que não
 * dá. Prova o TEXTO que o modelo recebe; o comportamento se confirma nas conversas reais.
 */
import { describe, expect, it } from "vitest";
import { dateChangeFactValue, withHouseRule } from "@/lib/guest-ai/calendar-occupancy";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { analyzeReplyCommitments, relaysLateArrivalToTeam, type TextContext } from "@/lib/guest-ai/validation/commitment-text";

describe("M7.5.96", () => {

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
