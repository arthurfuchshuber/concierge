/**
 * PREVISÃO DE CHEGADA SEM VETO POR PALAVRA (M7.5.31). Casos reais anonimizados: a IA leu a previsão certa e a lista de
 * palavras a recusou (pergunta, condição ou "problema" na mesma frase). O leitor é simulado; aqui se prova só o código.
 */
import { describe, expect, it } from "vitest";
import { evaluateOpsSignals, type OpsPolicyInput } from "@/lib/guest-ai/ops/policy";

const CHECKIN = "2026-12-26";
const evaluate = (
  text: string,
  time: string,
  o: { card?: "checkin" | "checkout"; date?: string; quote?: string; checkinTimeMax?: string | null } = {},
) => {
  const card = o.card ?? "checkin";
  const input: OpsPolicyInput = {
    decision: {
      hospitalityMilestone: null,
      milestoneQuote: null,
      guestEtas: [
        { card, date: o.date ?? (card === "checkin" ? CHECKIN : "2026-12-28"), time, evidence: ["hist:guest:h1"], quote: o.quote ?? text },
      ],
    },
    history: [{ ref: "hist:guest:h1", messageId: "m1", speaker: "guest", text, at: "2026-12-23T15:00:00Z" }],
    phase: "pre_stay",
    timezone: "America/Sao_Paulo",
    now: new Date("2026-12-23T15:01:00Z"),
    reservation: { id: "r1", status: "confirmed", checkinDate: CHECKIN, checkoutDate: "2026-12-28" },
    conversation: { status: "open", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
    cards: { checkin: null, checkout: null },
    property: {
      checkinTime: "15:00",
      checkinTimeMax: o.checkinTimeMax === undefined ? null : o.checkinTimeMax,
      checkoutTime: "11:00",
      checkoutTimeMin: null,
    },
    defaultHandoffReason: "PADRAO",
  };
  const r = evaluateOpsSignals(input);
  expect(r).toHaveLength(1);
  return r[0]!;
};

describe("previsão de chegada: a IA julga, o código confere fatos", () => {
  it.each([
    ["ate que horas posso chegar no domingo, vou chegar perto das 19:00", "19:00"],
    ["nossa previsão de chegada se mantém perto das 18:00", "18:00"],
    ["chegarei na sexta após as 18, teria algum problema?", "18:00"],
    ["caso contrário às 15 estarei aí", "15:00"],
    ["se der tempo de ir ao Paraguai volto para o check-in umas 16:30", "16:30"],
  ])("registra: %s", (text, time) =>
    expect(evaluate(text, time)).toMatchObject({ action: "eta_checkin", outcome: "would_apply", code: null, proposedDate: CHECKIN, proposedTime: time }),
  );
  it("registra a madrugada na noite da data de entrada", () =>
    expect(evaluate("acredito que vamos chegar próximo de 00:30, teria problema?", "00:30", { date: "2026-12-27", checkinTimeMax: "02:00" })).toMatchObject({
      outcome: "would_apply",
      proposedDate: CHECKIN,
      madrugada: true,
    }));

  it("madrugada em imóvel sem limite de chegada cadastrado ⇒ segue recusada pelo limite, não pela frase", () =>
    expect(evaluate("vamos chegar próximo de 00:30", "00:30", { date: "2026-12-27" }).code).toBe("eta_out_of_bounds"));
  it("horário que o hóspede não escreveu ⇒ recusa", () =>
    expect(evaluate("llegaremos en unas 3 horas", "18:00").code).toBe("time_not_in_quote"));
  it("antes do horário oficial de entrada ⇒ recusa: previsão nunca vira entrada antecipada", () =>
    expect(evaluate("seria possível chegar por volta das 14h?", "14:00").code).toBe("eta_out_of_bounds"));
  it("depois do limite de chegada do imóvel ⇒ recusa", () =>
    expect(evaluate("vamos chegar às 23h", "23:00", { checkinTimeMax: "22:00" }).code).toBe("eta_out_of_bounds"));
  it("outra data e trecho que o hóspede não escreveu ⇒ recusa", () => {
    expect(evaluate("vou chegar às 19:00", "19:00", { date: "2026-12-27" }).code).toBe("eta_date_mismatch");
    expect(evaluate("vou chegar às 19:00", "19:00", { quote: "chego às 19:00 em ponto" }).code).toBe("quote_not_in_message");
  });
});

describe("previsão de saída não muda: ela aciona a baixa automática e a limpeza", () => {
  it.each([
    ["Se der, saímos às 7h", "07:00", "lexical_conditional"],
    ["Talvez saímos às 8h", "08:00", "lexical_uncertain"],
    ["Podemos sair às 10h?", "10:00", "lexical_question"],
  ])("recusa: %s", (text, time, code) => expect(evaluate(text, time, { card: "checkout" }).code).toBe(code));
  it("saída afirmada segue registrada", () =>
    expect(evaluate("Vamos sair às 10h", "10:00", { card: "checkout" })).toMatchObject({ action: "eta_checkout", outcome: "would_apply" }));
});
