/**
 * M7.1 F1 (15/12/2026) — família Rogério/Studio 3: alternativa do PORTFÓLIO devolvida pelo `query_portfolio`.
 *
 * Cadeia real (`runTurnChain`) com gerador, ferramenta, registro de unidades e validadores reais; só o transporte do
 * modelo é falso. Antes da F1 as quatro combinações (com/sem reserva × `suggest_alternatives`/`answer`) eram recusadas
 * (`alternatives_without_candidates` e/ou `text_commitment_undeclared`) mesmo com a unidade comprovada pela ferramenta.
 * Os negativos garantem que a prova do portfólio só vale para a unidade e o período que ela devolveu.
 */
import { describe, expect, it } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { runTurnChain, type ChainOutcome } from "@/lib/guest-ai/turn-chain";
import { createTurnGenerator } from "@/lib/guest-ai/turn/generator.server";
import type {
  LlmProvider,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/guest-ai/llm/providers/types";
import type { PortfolioListing } from "@/lib/guest-ai/tools/contracts";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { ctx as baseCtx, harness, history, turn as b23turn, v6 } from "./helpers/b23-chain";

const TODAY = "2026-12-06";
const P = { checkin: "2026-12-07", checkout: "2026-12-08" };
const rooms = (n: number) => `https://www.airbnb.com.br/rooms/${9_000_000 + n}`;
const LISTING = (name: string, n: number): PortfolioListing =>
  ({
    name,
    url: rooms(n),
    checkin: P.checkin,
    checkout: P.checkout,
    nights: 1,
    exactPeriod: true,
    minNights: 1,
    maxGuests: 4,
    bedrooms: 1,
    bathrooms: 1,
    amenities: ["Wi-Fi"],
    sameOwner: true,
    avgNightly: null,
    propertyId: "p9",
  }) as PortfolioListing;
const OFFER = `No mesmo local tenho o Studio Serena livre de 7 a 8 de dezembro: ${rooms(11)}`;
const calendar = (propertyId: string) => ({
  status: "available",
  propertyId,
  today: TODAY,
  windowStart: TODAY,
  windowEnd: "2026-12-20",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  requested: null,
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
});

function generator(o: {
  strategy: string;
  reply: string;
  askTools?: boolean;
  listings?: PortfolioListing[];
}) {
  const seen: ProviderRequest[] = [];
  const final: ProviderOutcome = {
    kind: "ok",
    text: JSON.stringify(
      v6({
        strategy: o.strategy,
        reply: o.reply,
        groundedOn: ["ctx:calendario_ocupacao"],
        intents: ["informational_query"],
      }),
    ),
    finishReason: "stop",
    usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
    requestId: "r2",
  };
  const first: ProviderOutcome =
    o.askTools === false
      ? final
      : {
          kind: "ok",
          text: "",
          finishReason: "tool_calls",
          toolCalls: [{ id: "c_port", name: "query_portfolio", arguments: JSON.stringify(P) }],
          usage: { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 },
          requestId: "r1",
        };
  const provider: LlmProvider = {
    id: "fake",
    async complete(req) {
      seen.push(req);
      return seen.length === 1 ? first : final;
    },
  };
  return createTurnGenerator({
    cost: TEST_COST,
    modelId: "google/gemini-3.8-flash",
    maxOutputTokens: 4_096,
    minOutputTokens: 1_536,
    reasoningEffort: "auto",
    remainingMs: () => 25_000,
    beforeNetwork: async () => true,
    traceId: "m71-f1",
    provider,
    log: () => {},
    loadToolContext: async () => ({
      origin: null,
      city: "Foz do Iguaçu",
      region: "PR",
      country: "Brasil",
      surface: "airbnb",
      today: TODAY,
      portfolio: async () => o.listings ?? [LISTING("Studio Serena", 11)],
      evidenceScope: { tenantId: "t1" },
    }),
    toolAvailability: { weather: false, flights: false, webSearch: false },
  });
}

async function run(o: {
  strategy: string;
  reply?: string;
  withStay: boolean;
  askTools?: boolean;
  listings?: PortfolioListing[];
}): Promise<ChainOutcome> {
  const g = generator({
    strategy: o.strategy,
    reply: o.reply ?? OFFER,
    askTools: o.askTools,
    listings: o.listings,
  });
  const base = o.withStay ? baseCtx() : baseCtx({ phase: "inquiry", stay: null });
  const c = {
    ...base,
    guest: {
      ...base.guest,
      property: { ...base.guest.property, id: "p1", tenantId: "t1", name: "Studio 3" },
      calendar: calendar("p1"),
    },
  } as unknown as ConversationContext;
  const h = harness(null, {
    loadContext: async () => c,
    loadHistory: async () =>
      history("Bom dia! Gostaria sim! Tenho outros amigos que gostariam de ver", [
        { content: "Mas há outros studios nesse mesmo local. Gostaria de verificar ?" },
      ]),
    generate: (prompt, sg) => g.generate(prompt, sg),
    unitEvidence: () => g.unitEvidence?.() ?? [],
  });
  return runTurnChain(
    { turn: b23turn(o.withStay ? {} : { reservationId: null }), traceId: "m71" },
    h.deps,
  );
}

describe("M7.1 F1 — Rogério/Studio 3: oferta do query_portfolio é resposta autônoma", () => {
  for (const withStay of [true, false]) {
    for (const strategy of ["suggest_alternatives", "answer"]) {
      it(`reserva ativa=${withStay}, ${strategy} ⇒ reply sem bloqueio`, async () => {
        const r = await run({ strategy, withStay });
        expect(r.audit.semanticBlocks).toEqual([]);
        expect(r.kind).toBe("reply");
        expect(r.audit.checks.units?.check?.portfolioOffers).toBe(1);
      });
    }
  }
});

describe("M7.1 F1 — a prova do portfólio vale só para a unidade e o período devolvidos", () => {
  it("sem consulta ao portfólio ⇒ continua recusado", async () => {
    const r = await run({ strategy: "suggest_alternatives", withStay: true, askTools: false });
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toContain("alternatives_without_candidates");
  });

  it("portfólio vazio ⇒ oferta recusada (unidade sem prova)", async () => {
    const r = await run({ strategy: "suggest_alternatives", withStay: true, listings: [] });
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
  });

  it("unidade que a ferramenta NÃO devolveu ⇒ recusado", async () => {
    const r = await run({
      strategy: "suggest_alternatives",
      withStay: true,
      reply: `No mesmo local tenho o Studio Aurora livre de 7 a 8 de dezembro: ${rooms(77)}`,
    });
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
  });

  it("período fora do devolvido ⇒ recusado (text_unit_not_offerable)", async () => {
    const r = await run({
      strategy: "suggest_alternatives",
      withStay: true,
      reply: `No mesmo local tenho o Studio Serena livre de 15 a 18 de dezembro: ${rooms(11)}`,
    });
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toContain("text_unit_not_offerable");
  });

  it("disponibilidade de outra oração sem a unidade do portfólio ⇒ continua exigindo fonte", async () => {
    const r = await run({
      strategy: "answer",
      withStay: true,
      reply: `No mesmo local tenho o Studio Serena livre de 7 a 8 de dezembro: ${rooms(11)}. O seu studio também está disponível no dia 20.`,
    });
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toContain("text_commitment_undeclared");
  });
});
