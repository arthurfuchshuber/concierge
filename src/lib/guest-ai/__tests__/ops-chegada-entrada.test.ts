/**
 * QUEM JULGA A ENTRADA É A IA (M7.5.25; decisões do titular de 24/12/2026). Nenhuma frase, sozinha, confirma ou barra o
 * check-in: a IA lê a conversa e as etapas de acesso daquele imóvel. O código confere só fatos (mensagem do hóspede no
 * turno, trecho literal, reserva, horário e card).
 */
import { describe, expect, it } from "vitest";
import {
  evaluateOpsSignals,
  type OpsHistoryEntry,
  type OpsPolicyInput,
} from "@/lib/guest-ai/ops/policy";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { v5 } from "./helpers/b23-chain";

const noMilestone = {
  ...(v5() as unknown as ModelDecision),
  hospitalityMilestone: null,
  milestoneQuote: null,
  guestEtas: [],
} as ModelDecision;
const declares = (quote: string): ModelDecision => ({
  ...noMilestone,
  hospitalityMilestone: { kind: "checkin_confirmed", evidence: ["hist:guest:h3"] },
  milestoneQuote: quote,
});

/** A equipe liberou o acesso antes: contexto em que os antigos detectores davam a baixa sozinhos. */
const history = (text: string): OpsHistoryEntry[] =>
  [
    { speaker: "guest", text: "Chegamos, mas a senha não funciona", at: "2026-12-24T20:30:00Z" },
    { speaker: "team", text: "Aberto, podem seguir", at: "2026-12-24T20:35:00Z" },
    { speaker: "guest", text, at: "2026-12-24T20:40:00Z" },
  ].map((r, i) => ({ ...r, ref: `hist:${r.speaker}:h${i + 1}`, messageId: `m${i + 1}` }));

const input = (text: string, decision: ModelDecision): OpsPolicyInput => ({
  decision,
  history: history(text),
  phase: "in_stay",
  timezone: "America/Sao_Paulo",
  now: new Date("2026-12-24T20:41:00Z"),
  reservation: {
    id: "r1",
    status: "confirmed",
    checkinDate: "2026-12-24",
    checkoutDate: "2026-12-26",
  },
  conversation: {
    status: "ai",
    assignedTo: null,
    handoffReason: null,
    handoffUrgency: null,
    aiPaused: false,
    pausedUntil: null,
  },
  cards: { checkin: null, checkout: null },
  property: {
    checkinTime: "15:00",
    checkinTimeMax: null,
    checkoutTime: "11:00",
    checkoutTimeMin: null,
  },
  defaultHandoffReason: "PADRAO",
});

describe("a entrada só é confirmada pelo julgamento da IA", () => {
  it.each([
    "Em 8min chegamos :)",
    "Chegamos",
    "Já peguei a chave",
    "Deu certo, obrigada",
    "Consegui",
    "Entrei na garagem",
    "Já entramos",
    "O sofá-cama do quarto está quebrado",
  ])("%j sem a IA declarar ⇒ o código não baixa nem recusa nada", (t) => {
    expect(evaluateOpsSignals(input(t, noMilestone))).toEqual([]);
  });

  it.each([
    // recusados pela trava de palavras em produção, embora a IA tivesse declarado a entrada
    "저희는 입실하였습니다 그런데 거실에는 에어컨이 없나요?",
    "Já estou na casa, quando saio e volto tem que desativar o alarme?",
    "chegamos tarde e não consegui avisar ontem, mas chegamos e deu tudo certo",
    "Consegui acessá-lo, sem dúvidas até o momento.",
    // última etapa do caminho, segundo a conversa
    "Já peguei a chave",
    "Wir sind drin, danke",
  ])("%j com a IA declarando ⇒ baixa, em qualquer idioma e sem trava de palavra", (t) => {
    expect(evaluateOpsSignals(input(t, declares(t)))).toEqual([
      expect.objectContaining({ action: "checkin_done", outcome: "would_apply", evidenceMessageId: "m3" }),
    ]);
  });

  it("o fato continua conferido: trecho inventado, reserva cancelada e fora da estadia recusam", () => {
    const base = input("Chegamos", declares("Já entramos"));
    expect(evaluateOpsSignals(base)[0]).toMatchObject({ code: "quote_not_in_message" });
    const ok = input("Já entramos", declares("Já entramos"));
    expect(
      evaluateOpsSignals({ ...ok, reservation: { ...ok.reservation!, status: "cancelled" } })[0],
    ).toMatchObject({ code: "reservation_not_active" });
    expect(evaluateOpsSignals({ ...ok, phase: "pre_stay" })[0]).toMatchObject({ code: "not_in_stay" });
  });
});
