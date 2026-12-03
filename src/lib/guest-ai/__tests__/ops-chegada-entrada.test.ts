/**
 * CHEGADA AO IMÓVEL = ENTRADA (decisão do titular, 03/12/2026): "Chegamos"/"Cheguei" dito como fato, no imóvel,
 * confirma o check-in pelas MESMAS travas da confirmação de entrada, sem depender do marco do modelo.
 * Casos reais: 25/11 "Chegamos" (card fechado só pela equipe), 23/11 "Cheguei".
 */
import { describe, expect, it } from "vitest";
import { evaluateOpsSignals, type OpsHistoryEntry, type OpsPolicyInput } from "@/lib/guest-ai/ops/policy";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { v5 } from "./helpers/b23-chain";

type Row = { speaker: "guest" | "team" | "legacy_ai" | "system"; text: string; at: string };
const entries = (rows: Row[]): OpsHistoryEntry[] =>
  rows.map((r, i) => ({ ref: `hist:${r.speaker}:h${i + 1}`, messageId: `m${i + 1}`, speaker: r.speaker, text: r.text, at: r.at }));

const noMilestone = { ...(v5() as unknown as ModelDecision), hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] } as ModelDecision;
const BASE: Row[] = [{ speaker: "system", text: "Sua entrada estará liberada a partir de 15:00.", at: "2026-11-25T11:00:00Z" }];
// 25/11 20:39 em São Paulo (check-in 15:00)
const NOW = new Date("2026-11-25T23:39:30Z");
const input = (rows: Row[], over: Partial<OpsPolicyInput> = {}): OpsPolicyInput => ({
  decision: noMilestone,
  history: entries([...BASE, ...rows]),
  phase: "in_stay",
  timezone: "America/Sao_Paulo",
  now: NOW,
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-11-25", checkoutDate: "2026-11-27" },
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  cards: { checkin: null, checkout: null },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
  defaultHandoffReason: "PADRAO",
  ...over,
});
const g = (text: string, at = "2026-11-25T23:39:00Z"): Row => ({ speaker: "guest", text, at });

describe("chegada ao imóvel confirma o check-in (mesmas travas da entrada)", () => {
  it.each(["Chegamos", "Cheguei", "Boa noite! Acabamos de chegar 😊", "Chegamos no apartamento, obrigado!", "Já estamos aqui"])(
    "%j no dia da entrada, depois do horário ⇒ checkin_done",
    (t) => {
      expect(evaluateOpsSignals(input([g(t)]))).toEqual([
        expect.objectContaining({ action: "checkin_done", outcome: "would_apply", code: null, evidenceMessageId: "m2" }),
      ]);
    },
  );

  it("antes do horário de check-in, sem entrada antecipada combinada ⇒ recusa not_in_stay", () => {
    const r = evaluateOpsSignals(input([g("Chegamos", "2026-11-25T16:00:00Z")], { phase: "pre_stay", now: new Date("2026-11-25T16:00:30Z") }));
    expect(r).toEqual([expect.objectContaining({ outcome: "refused", code: "not_in_stay" })]);
  });

  it.each([
    ["chegada na cidade", [g("Chegamos na cidade")]],
    ["chegada no aeroporto", [g("Cheguei no aeroporto agora")]],
    ["a caminho", [g("Estou chegando")]],
    ["plano", [g("Quando chegarmos aviso")]],
    ["pergunta", [g("Chegamos, onde fica a chave?")]],
    ["chegada com erro no código (caso 22/11)", [g("Olá boa tarde já cheguei em frente a casa, mas está dando erro no código")]],
    ["chegada seguida de dificuldade", [g("Chegamos", "2026-11-25T23:38:00Z"), g("O portão não abre")]],
    ["chegada de turno anterior (a IA já respondeu)", [g("Chegamos", "2026-11-25T23:30:00Z"), { speaker: "legacy_ai", text: "Que bom!", at: "2026-11-25T23:31:00Z" }]],
  ] as Array<[string, Row[]]>)("sem baixa: %s", (_n, rows) => {
    expect(evaluateOpsSignals(input(rows))).toEqual([]);
  });

  it("outro dia ou card já concluído ⇒ nada a avaliar", () => {
    expect(evaluateOpsSignals(input([g("Chegamos")], { now: new Date("2026-11-26T20:00:00Z") }))).toEqual([]);
    expect(evaluateOpsSignals(input([g("Chegamos")], { cards: { checkin: { status: "done", doneAt: "x" } as never, checkout: null } }))).toEqual([]);
  });

  it("reserva cancelada ⇒ recusa", () => {
    expect(evaluateOpsSignals(input([g("Chegamos")], { reservation: { id: "r1", status: "cancelled", checkinDate: "2026-11-25", checkoutDate: "2026-11-27" } }))).toEqual([
      expect.objectContaining({ outcome: "refused", code: "reservation_not_active" }),
    ]);
  });
});
