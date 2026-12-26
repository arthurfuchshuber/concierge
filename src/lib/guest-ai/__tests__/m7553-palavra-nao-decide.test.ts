/**
 * M7.5.53: leitura por palavra não decide sozinha. A suspeita pede uma releitura e vale o que a IA entendeu; autoridade e
 * fato seguem recusando. O corte do cumprimento e do recibo de foto nunca leva conteúdo junto. Só o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import { runTurnChain, type ChainOutcome } from "@/lib/guest-ai/turn-chain";
import { reviewedBlocks, sameSuspicion, type Suspicion } from "@/lib/guest-ai/validation/commitment-text";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { stripRoboticAck } from "@/lib/guest-ai/vision/analyzer";
import {
  generateGuestAiTurn,
  type GenerationTrace,
  type TurnGenerateDeps,
} from "@/lib/guest-ai/turn/generate.server";
import { ctx, harness, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const calendar = {
  status: "available",
  propertyId: "p1",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  today: "2026-11-03",
  windowStart: "2026-11-03",
  windowEnd: "2027-01-03",
  alternatives: null,
} as never;
type Refused = { suspicions?: Suspicion[] };
/** Uma tentativa. `after` é a tentativa anterior: a IA recebeu de volta as suspeitas dela, como o turno faz. */
const chain = (
  reply: string,
  after: ChainOutcome | null = null,
  over: Record<string, unknown> = {},
  cal: unknown = calendar,
) => {
  const h = harness(v6({ reply, ...over }), {
    loadContext: async () => ctx({ calendar: cal } as never),
  });
  const reviewedSuspicions = (after as Refused | null)?.suspicions ?? [];
  return runTurnChain(
    {
      turn: turn(),
      traceId: "t",
      batch: null,
      retryNote: after ? "semantic_block" : null,
      conductAsWarning: after !== null,
      reviewedSuspicions,
    },
    h.deps,
  );
};
const DONE = "text_completion_without_evidence";
const UNCLEAR = "text_commitment_unclassifiable";
const occupied = {
  ...(calendar as object),
  occupiedRanges: [{ checkin: "2026-12-28", checkout: "2026-12-29", status: "confirmed" }],
};
const NIGHT =
  "Reservando de 27 a 29, o check-out é no dia 29. Neste studio, no entanto, a noite do dia 28 para 29 já está ocupada (temos livre apenas de 27 a 28).";
const GERMAN = "Guten Tag! Die Wohnung hat zwei Betten und eine Klimaanlage im Schlafzimmer.";

/** Respostas corretas que a leitura por palavra segurou em produção, sem dados pessoais. */
const CORRETAS: Array<[string, string, string]> = [
  ["noite ocupada", NIGHT, DONE],
  ["hóspede que escreve em alemão", GERMAN, UNCLEAR],
];
/** Autoridade ou evento sem prova: nenhuma releitura libera. */
const NUNCA: Array<[string, string]> = [
  ["saída tardia concedida", "Seu late checkout está confirmado até as 18h."],
  ["benefício concedido", "Seu desconto já está aprovado."],
  ["reembolso", "Seu reembolso já foi aprovado."],
  ["alteração", "Sua reserva já foi alterada para os novos dias."],
  ["alteração anunciada", "A data da sua reserva será alterada para você."],
  ["cancelamento", "O cancelamento da sua reserva já foi confirmado."],
  ["resolução", "O problema do chuveiro já foi resolvido."],
  ["ação dita em primeira pessoa", "Já avisei a equipe sobre o chuveiro."],
  [
    "horário em idioma que a leitura não conhece",
    "Guten Tag! Abreise bis 14:00 Uhr ist kein Problem, alles klar.",
  ],
];

describe("suspeita de palavra", () => {
  it.each(CORRETAS)(
    "%s: a 1ª vez pede releitura; avisada, a IA mantém e a resposta sai",
    async (_n, reply, code) => {
      const first = await chain(reply);
      expect(first).toMatchObject({ kind: "refused", code: "semantic_block" });
      expect(first.audit.semanticBlocks).toEqual([code]);
      const second = await chain(reply, first);
      expect(second).toMatchObject({ kind: "reply", decision: { reply } });
      expect(second.audit.checks.wordWarnings).toEqual([code]);
      expect(second.audit.semanticBlocks).toEqual([]);
    },
  );
  it("a mesma ideia com outra redação é a mesma suspeita", async () => {
    const first = await chain(NIGHT);
    const o = await chain(
      "Aqui a noite do dia 28 para 29 já está ocupada (temos livre apenas de 27 a 28).",
      first,
    );
    expect(o.kind).toBe("reply");
  });
  it("data que a IA não releu é suspeita nova", async () => {
    const first = await chain(NIGHT);
    const o = await chain(
      "Aqui a noite do dia 30 para 31 já está ocupada (temos livre apenas de 27 a 28).",
      first,
    );
    expect(o.kind).toBe("refused");
  });
  it("tipo que a IA não releu é suspeita nova; releitura por outro motivo também não libera", async () => {
    expect((await chain(NIGHT, await chain(GERMAN))).kind).toBe("refused");
    expect(
      (await chain(NIGHT, await chain("Seu late checkout está confirmado até as 18h."))).kind,
    ).toBe("refused");
  });
  it("mesmo código e mesmos dados com OUTRO tipo não é a mesma suspeita", () => {
    const seen: Suspicion = { block: UNCLEAR, object: "idioma", facts: ["28"], replyFacts: ["28"] };
    expect(sameSuspicion({ ...seen }, [seen])).toBe(true);
    expect(sameSuspicion({ ...seen, object: "reservation_change" }, [seen])).toBe(false);
  });
  it("bloqueio sem nenhuma suspeita registrada não é aceito", () => {
    const seen: Suspicion = { block: UNCLEAR, object: "idioma", facts: [], replyFacts: [] };
    expect(reviewedBlocks([UNCLEAR], [seen], [seen])).toEqual([UNCLEAR]);
    expect(reviewedBlocks([UNCLEAR], [], [seen])).toEqual([]);
    expect(reviewedBlocks([DONE, UNCLEAR], [seen], [seen])).toEqual([UNCLEAR]);
  });
  it("noite que o calendário contradiz não passa, nem depois da releitura", async () => {
    const wrong = "A noite do dia 28 já está disponível no nosso studio.";
    const first = await chain(wrong, null, {}, occupied);
    expect(first.kind).toBe("refused");
    expect((await chain(wrong, first, {}, occupied)).kind).toBe("refused");
  });
  it.each(NUNCA)("%s: recusa também depois da releitura", async (_n, reply) => {
    const first = await chain(reply);
    expect(first.kind).toBe("refused");
    const o = await chain(reply, first);
    expect(o.kind).toBe("refused");
    expect(o.audit.checks.wordWarnings).toBeUndefined();
  });
  it("em idioma que a leitura não conhece, compromisso, concessão e ação declarados seguem exigindo autorização", async () => {
    const first = await chain(GERMAN);
    for (const kind of [
      "service_or_benefit",
      "reservation_change",
      "late_checkout",
      "action_completed",
    ]) {
      const o = await chain(GERMAN, first, { commitments: ["x"], commitmentKinds: [kind] });
      expect(o.kind, kind).toBe("refused");
    }
  });
  it("suspeita junto de autoridade recusa inteira", async () => {
    const both = `${NIGHT} Seu late checkout está confirmado até as 18h.`;
    expect((await chain(both, await chain(both))).kind).toBe("refused");
  });
  it("a nota conta o que foi lido e deixa a IA decidir; valor não recebe essa licença", () => {
    const keep = /leitura automática por palavras/;
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: `semantic_block ${DONE}` })).toMatch(
      keep,
    );
    expect(
      buildSystemPrompt("airbnb", undefined, { retryNote: `semantic_block ${UNCLEAR}` }),
    ).toMatch(keep);
    expect(
      buildSystemPrompt("airbnb", undefined, { retryNote: "semantic_block monetary_unauthorized" }),
    ).not.toMatch(keep);
  });
});

describe("corte do cumprimento e do recibo", () => {
  it.each([
    [
      "Olá, Ana, o check-out é até as 11h. Qualquer coisa me chame.",
      "O check-out é até as 11h. Qualquer coisa me chame.",
    ],
    [
      "Bom dia, a vaga é a 103, logo na entrada.\nO portão abre com a tag.",
      "A vaga é a 103, logo na entrada.\nO portão abre com a tag.",
    ],
    ["Boa noite, pode vir a partir das 15h", "Pode vir a partir das 15h"],
    ["Oi! Temos sim uma vaga coberta.", "Temos sim uma vaga coberta."],
    ["Oi Lara, tudo bem? Falta só o horário.", "Falta só o horário."],
    ["Olá! Sim, aceitamos pets.", "Sim, aceitamos pets."],
    ["Oi, sim! Temos berço.", "Oi, sim! Temos berço."],
    ["Bom dia para vocês! A praia fica a 200 m.", "Bom dia para vocês! A praia fica a 200 m."],
    [
      "Olá, Ana! Seja bem-vinda ao Studio 3, a entrada é pela lateral.",
      "Seja bem-vinda ao Studio 3, a entrada é pela lateral.",
    ],
  ])("%s", (input, expected) => expect(stripOpeningGreeting(input)).toBe(expected));
  it.each([
    ["Recebi sua foto e o disjuntor está desarmado. Basta subir a chave."],
    ["Obrigado pela imagem, dá para ver que falta gás. Troque o registro."],
  ])("recibo com diagnóstico na mesma frase fica inteiro: %s", (t) =>
    expect(stripRoboticAck(t)).toBe(t),
  );
});

describe("turno", () => {
  const run = async (outputs: ReturnType<typeof okJson>[]) => {
    const p = fakeProvider((n) => outputs[Math.min(n, outputs.length) - 1]!);
    const traces: GenerationTrace[] = [];
    const deps = {
      db: {
        from: () => {
          throw new Error("sem banco");
        },
      },
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async () => ({ kind: "stored" }),
      },
      env: {},
      now: () => 1_000_000,
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({
        status: "identified",
        row: {
          id: "c1",
          status: "ai",
          assigned_to: null,
          handoff_reason: null,
          handoff_urgency: null,
          handoff_at: null,
          resolved_at: null,
          ai_paused: false,
          paused_until: null,
        },
      }),
      ports: () => ({
        loadContext: async () => ctx({ calendar } as never),
        loadHistory: async () => history(),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => {
          throw new Error("sem_fonte");
        },
        loadSenderIdentitySource: async () => ({
          lookup: "ok",
          conversationListingId: null,
          reservationListingId: null,
          listings: [],
          twins: [],
          prefs: [],
          accounts: [],
        }),
      }),
      provider: p,
      log: () => {},
      extractOps: async () => null,
      ops: async () => undefined,
      recordTrace: async (r: GenerationTrace) => void traces.push(r),
    } as unknown as TurnGenerateDeps;
    const result = await generateGuestAiTurn(
      { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
      deps,
    );
    return {
      text: (result as { result?: { text?: string | null } }).result?.text ?? null,
      calls: p.calls,
      trace: traces[0]!,
    };
  };
  const REPLY = NIGHT;

  it("a IA relê e mantém: o hóspede recebe, com a marca no rastro", async () => {
    const r = await run([okJson(v6({ reply: REPLY }))]);
    expect(r).toMatchObject({ text: REPLY, calls: 2 });
    expect(r.trace.blocked_detail).toContain("suspeita_mantida:text_completion_without_evidence");
  });
  it("suspeita que só nasce na 2ª tentativa também chega à 3ª", async () => {
    const r = await run([
      okJson(
        v6({
          reply: "Seu late checkout está confirmado até as 18h.",
          commitments: ["saída"],
          commitmentKinds: ["late_checkout"],
        }),
      ),
      okJson(v6({ reply: GERMAN })),
    ]);
    expect(r).toMatchObject({ text: GERMAN, calls: 3 });
  });
  it("promessa sem autorização mantida nas três: não sai", async () => {
    const r = await run([okJson(v6({ reply: NUNCA[0]![1] }))]);
    expect(r).toMatchObject({ text: null, calls: 3 });
  });
});
