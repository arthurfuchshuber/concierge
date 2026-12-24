/**
 * CHEGOU NÃO É ENTROU, também no card (M7.5.25; decisão do titular de 24/12/2026, substitui a de 03/12/2026).
 * Aviso de chegada e etapa do caminho nunca baixam o check-in, nem pelo código nem pela entrada declarada pela IA.
 * Caso real: "Em 8min chegamos" baixou o card 6 minutos antes de a pessoa chegar.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateOpsSignals,
  type OpsHistoryEntry,
  type OpsPolicyInput,
} from "@/lib/guest-ai/ops/policy";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { v5 } from "./helpers/b23-chain";

type Row = { speaker: "guest" | "team" | "legacy_ai" | "system"; text: string; at: string };
const entries = (rows: Row[]): OpsHistoryEntry[] =>
  rows.map((r, i) => ({
    ref: `hist:${r.speaker}:h${i + 1}`,
    messageId: `m${i + 1}`,
    speaker: r.speaker,
    text: r.text,
    at: r.at,
  }));

const noMilestone = {
  ...(v5() as unknown as ModelDecision),
  hospitalityMilestone: null,
  milestoneQuote: null,
  guestEtas: [],
} as ModelDecision;
const BASE: Row[] = [
  {
    speaker: "system",
    text: "Sua entrada estará liberada a partir de 15:00.",
    at: "2026-11-25T11:00:00Z",
  },
];
// 25/11 20:39 em São Paulo (check-in 15:00)
const NOW = new Date("2026-11-25T23:39:30Z");
const input = (rows: Row[], over: Partial<OpsPolicyInput> = {}): OpsPolicyInput => ({
  decision: noMilestone,
  history: entries([...BASE, ...rows]),
  phase: "in_stay",
  timezone: "America/Sao_Paulo",
  now: NOW,
  reservation: {
    id: "r1",
    status: "confirmed",
    checkinDate: "2026-11-25",
    checkoutDate: "2026-11-27",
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
  ...over,
});
const g = (text: string, at = "2026-11-25T23:39:00Z"): Row => ({ speaker: "guest", text, at });

const declares = (quote: string, ref = "hist:guest:h2"): ModelDecision =>
  ({
    ...noMilestone,
    hospitalityMilestone: { kind: "checkin_confirmed", evidence: [ref] },
    milestoneQuote: quote,
  }) as ModelDecision;

const NOT_ENTRY = [
  "Em 8min chegamos :)",
  "Chegamos em 10 minutos",
  "Amanhã chegamos cedo",
  "Chegamos",
  "Cheguei",
  "Boa noite! Acabamos de chegar 😊",
  "Já estamos aqui",
  "Estou na frente",
  "Chegamos na garagem",
  "Entrei na garagem",
  "Já estamos no condomínio",
  "Peguei o controle e entrei na garagem",
  "Consegui abrir o portão",
  "Chegamos, estamos meio perdidos",
  "Llegamos en 10 min",
  "We are here",
];

describe("chegada e caminho não confirmam o check-in", () => {
  it.each(NOT_ENTRY)("%j sem marco da IA ⇒ nenhuma baixa", (t) => {
    expect(evaluateOpsSignals(input([g(t)])).filter((e) => e.outcome === "would_apply")).toEqual(
      [],
    );
  });

  it.each(NOT_ENTRY)("%j com a entrada declarada pela IA ⇒ uma só recusa", (t) => {
    expect(evaluateOpsSignals(input([g(t)], { decision: declares(t) }))).toEqual([
      expect.objectContaining({
        action: "checkin_done",
        outcome: "refused",
        // "amanhã" já para na trava de futuro, antes do veto
        code: expect.stringMatching(/^(arrival_not_entry|lexical_future)$/),
        entryPath: "ai_milestone",
      }),
    ]);
  });

  it("depois de suporte, abrir só o portão não é entrar", () => {
    const rows = [
      g("A senha do portão não funciona", "2026-11-25T23:30:00Z"),
      {
        speaker: "legacy_ai" as const,
        text: "Tente o código do portão de novo.",
        at: "2026-11-25T23:31:00Z",
      },
      g("Consegui abrir o portão"),
    ];
    expect(evaluateOpsSignals(input(rows))).toEqual([
      expect.objectContaining({
        outcome: "refused",
        code: "arrival_not_entry",
        entryPath: "access_resolved",
      }),
    ]);
  });
});

describe("entrada de verdade continua baixando o card", () => {
  it.each([
    "Já entramos",
    "Chegamos e já estamos instalados",
    "Chegamos e estamos no apartamento",
    "Abrimos o portão e já entramos",
    "We're here, inside",
    "입실하였습니다",
  ])("%j declarada pela IA ⇒ would_apply", (t) => {
    expect(evaluateOpsSignals(input([g(t)], { decision: declares(t) }))).toEqual([
      expect.objectContaining({
        action: "checkin_done",
        outcome: "would_apply",
        code: null,
        entryPath: "ai_milestone",
      }),
    ]);
  });

  it.each(["Já entramos", "O chuveiro não esquenta"])("%j sem marco da IA ⇒ uso interno", (t) => {
    expect(evaluateOpsSignals(input([g(t)]))).toEqual([
      expect.objectContaining({ outcome: "would_apply", entryPath: "inside_use" }),
    ]);
  });

  it.each(["Conseguimos", "Deu certo", "Já peguei a chave"])(
    "%j depois de suporte de acesso ⇒ regra de 10/11 mantida",
    (t) => {
      const rows = [
        g("A senha do cadeado não funciona", "2026-11-25T23:30:00Z"),
        {
          speaker: "legacy_ai" as const,
          text: "Tente de novo o cadeado.",
          at: "2026-11-25T23:31:00Z",
        },
        g(t),
      ];
      expect(evaluateOpsSignals(input(rows))).toEqual([
        expect.objectContaining({ outcome: "would_apply", entryPath: "access_resolved" }),
      ]);
    },
  );

  it("chegada + liberação da equipe + resposta ⇒ entrada assistida mantida", () => {
    const rows = [
      g("Chegamos", "2026-11-25T23:30:00Z"),
      { speaker: "team" as const, text: "Aberto, podem entrar", at: "2026-11-25T23:32:00Z" },
      g("Perfeito, obrigado"),
    ];
    expect(evaluateOpsSignals(input(rows))).toEqual([
      expect.objectContaining({ outcome: "would_apply", entryPath: "staff_assisted" }),
    ]);
  });

  it("a IA citou só a chegada, mas a conversa prova a entrada ⇒ uma ação, pela prova", () => {
    expect(
      evaluateOpsSignals(
        input([g("Chegamos"), g("O chuveiro não esquenta")], { decision: declares("Chegamos") }),
      ),
    ).toEqual([
      expect.objectContaining({
        outcome: "would_apply",
        entryPath: "inside_use",
        evidenceMessageId: "m3",
      }),
    ]);
  });
});
