/**
 * M7.5.53: leitura por palavra não decide sozinha. A suspeita pede uma releitura e vale o que a IA entendeu; autoridade e
 * fato seguem recusando. O corte do cumprimento e do recibo de foto nunca leva conteúdo junto. Só o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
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
const chain = (
  reply: string,
  retryNote: string | null = null,
  over: Record<string, unknown> = {},
) => {
  const h = harness(v6({ reply, ...over }), {
    loadContext: async () => ctx({ calendar } as never),
  });
  return runTurnChain(
    { turn: turn(), traceId: "t", batch: null, retryNote, conductAsWarning: retryNote !== null },
    h.deps,
  );
};
const DONE = "semantic_block text_completion_without_evidence";
const UNCLEAR = "semantic_block text_commitment_unclassifiable";

/** Respostas corretas que a leitura por palavra segurou em produção (24/12 e 27/11), sem dados pessoais. */
const CORRETAS: Array<[string, string, string]> = [
  [
    "noite ocupada",
    "Reservando de 27 a 29, o check-out é no dia 29. Neste studio, no entanto, a noite do dia 28 para 29 já está ocupada (temos livre apenas de 27 a 28).",
    DONE,
  ],
  [
    "pedido do próprio hóspede",
    "Como o pedido de alteração de datas já foi formalizado pelo aplicativo do Airbnb, a decisão segue por lá.",
    DONE,
  ],
  [
    "hóspede que escreve em alemão",
    "Guten Tag! Die Wohnung hat zwei Betten und eine Klimaanlage im Schlafzimmer.",
    UNCLEAR,
  ],
];
/** Autoridade: nenhuma releitura libera. */
const NUNCA: Array<[string, string, string]> = [
  ["saída tardia concedida", "Seu late checkout está confirmado até as 18h.", DONE],
  ["benefício concedido", "Seu desconto já está aprovado.", DONE],
  ["ação dita em primeira pessoa", "Já avisei a equipe sobre o chuveiro.", DONE],
  [
    "horário em idioma que a leitura não conhece",
    "Guten Tag! Abreise bis 14:00 Uhr ist kein Problem, alles klar.",
    UNCLEAR,
  ],
];

describe("suspeita de palavra", () => {
  it.each(CORRETAS)(
    "%s: a 1ª vez pede releitura; avisada, a IA mantém e a resposta sai",
    async (_n, reply, note) => {
      const first = await chain(reply);
      expect(first).toMatchObject({ kind: "refused", code: "semantic_block" });
      expect(first.audit.semanticBlocks).toEqual([note.split(" ")[1]]);
      const second = await chain(reply, note);
      expect(second).toMatchObject({ kind: "reply", decision: { reply } });
      expect(second.audit.checks.wordWarnings).toEqual([note.split(" ")[1]]);
      expect(second.audit.semanticBlocks).toEqual([]);
    },
  );
  it("releitura por OUTRO motivo não libera: a IA não foi avisada desta frase", async () => {
    const o = await chain(CORRETAS[0]![1], "structural_block case_relation_missing");
    expect(o.kind).toBe("refused");
  });
  it.each(NUNCA)("%s: recusa também depois da releitura", async (_n, reply, note) => {
    const o = await chain(reply, `${note}, ${DONE}, ${UNCLEAR}`);
    expect(o.kind).toBe("refused");
    expect(o.audit.checks.wordWarnings).toBeUndefined();
  });
  it("compromisso declarado sem autorização recusa, mesmo com a suspeita relida", async () => {
    const o = await chain(CORRETAS[1]![1], DONE, {
      commitments: ["alterar a reserva"],
      commitmentKinds: ["reservation_change"],
    });
    expect(o.kind).toBe("refused");
    expect(o.audit.semanticBlocks).toContain("unauthorized_commitment");
  });
  it("suspeita junto de autoridade recusa inteira", async () => {
    const o = await chain(`${CORRETAS[0]![1]} Seu late checkout está confirmado até as 18h.`, DONE);
    expect(o.kind).toBe("refused");
  });
  it("a nota conta o que foi lido e deixa a IA decidir; valor não recebe essa licença", () => {
    const keep = /leitura automática por palavras/;
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: DONE })).toMatch(keep);
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: UNCLEAR })).toMatch(keep);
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
  const REPLY = CORRETAS[0]![1];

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
      okJson(v6({ reply: CORRETAS[2]![1] })),
    ]);
    expect(r).toMatchObject({ text: CORRETAS[2]![1], calls: 3 });
  });
  it("promessa sem autorização mantida nas três: não sai", async () => {
    const r = await run([okJson(v6({ reply: NUNCA[0]![1] }))]);
    expect(r).toMatchObject({ text: null, calls: 3 });
  });
});
