/**
 * Etapa 2.1B · Fase 1 (06/12/2026) — cenários D14–D22 pela CADEIA REAL (`runTurnChain`) e pelo turno real
 * (`generateGuestAiTurn`: laço corretivo, gerador e Gateway reais, só o TRANSPORTE é falso). Gravação SIMULADA
 * (adaptador real `createTurnStore` com RPC em memória), como na 2.1A. Nada vai ao banco, à rede ou a um modelo.
 */
import { describe, expect, it } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { buildPlaybook } from "@/lib/playbook-build";
import {
  ALTERNATIVE_PURPOSE,
  authorizeCandidateProperty,
  primaryDossierTarget,
} from "@/lib/guest-ai/data/property-access.server";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import {
  runTurnChain,
  type ChainDeps,
  type ChainDossiers,
  type ChainOutcome,
} from "@/lib/guest-ai/turn-chain";
import { defaultBudgetConfig, type BudgetConfig } from "@/lib/guest-ai/budget";
import {
  generateGuestAiTurn,
  projectOutcome,
  type GenerationTrace,
  type TurnGenerateDeps,
  type TurnPorts,
} from "@/lib/guest-ai/turn/generate.server";
import {
  createTurnGenerator,
  MAX_TOOL_ROUNDS,
  type TurnGenerator,
} from "@/lib/guest-ai/turn/generator.server";
import {
  createTurnStore,
  type TurnClaimInput,
  type TurnResultInput,
  type TurnStore,
} from "@/lib/guest-ai/turn/store.server";
import type { GuestAiTurnRpc } from "@/lib/guest-ai/data/client.server";
import type { ComposedPrompt, ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import type {
  LlmProvider,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/guest-ai/llm/providers/types";
import type { PortfolioListing } from "@/lib/guest-ai/tools/contracts";
import { canReconcileAvailabilityLabel } from "@/lib/guest-ai/validation/reconcile";
import { buildTurnUnitRegistry } from "@/lib/guest-ai/validation/unit-registry";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { issue } from "@/lib/guest-ai/trust";
import {
  ctx as baseCtx,
  harness,
  history,
  silence,
  turn as b23turn,
  v6,
  TURN_FIELDS,
} from "./helpers/b23-chain";
import { P1, P2, P3, T1, portfolioDb } from "./helpers/b22-portfolio";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const TODAY = "2026-12-06";
const P = { checkin: "2026-12-07", checkout: "2026-12-08", nights: 1 };
const rooms = (n: number) => `https://www.airbnb.com.br/rooms/${9_000_000 + n}`;
const assessment = (bookable: "sim" | "nao") => ({
  ...P,
  nightStatus: [{ date: P.checkin, status: bookable === "sim" ? "livre" : "ocupada" }],
  allNightsFree: bookable === "sim",
  minNights: 1,
  meetsMinNights: true,
  withinBookingWindow: true,
  bookable,
});
const calendar = (propertyId: string, o: Record<string, unknown> = {}) => ({
  status: "available",
  propertyId,
  today: TODAY,
  windowStart: TODAY,
  windowEnd: "2026-12-20",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  requested: assessment("sim"),
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
  ...o,
});
/** Consulta sem reserva, com o calendário do turno no contexto. */
const inquiryCtx = (o: {
  id?: string;
  tenantId?: string;
  name?: string;
  cal?: Record<string, unknown> | null;
}): ConversationContext => {
  const base = baseCtx({ phase: "inquiry", stay: null });
  const property = {
    ...base.guest.property,
    id: o.id ?? "p1",
    tenantId: o.tenantId ?? "t1",
    name: o.name ?? "Studio 102",
  };
  return {
    ...base,
    guest: {
      ...base.guest,
      property,
      calendar: o.cal === undefined ? calendar(property.id) : o.cal,
    },
  } as unknown as ConversationContext;
};
const MSG_DATES = "Boa noite. Tem disponível de segunda pra terça, 7 a 8 de dezembro?";

/** Persistência SIMULADA: adaptador real de gravação + RPC em memória que só captura os argumentos. */
async function persistSimulated(r: ChainOutcome) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc: GuestAiTurnRpc = {
    async call(fn, args) {
      calls.push({ fn, args });
      return { data: { result: "stored" }, error: null };
    },
  };
  const p = projectOutcome(r, {
    surface: "airbnb",
    humanInCommand: false,
    reservationLinked: false,
  });
  await createTurnStore(rpc).store({
    suggestionId: "00000000-0000-4000-8000-0000000002b1",
    attempt: 1,
    state: p.state,
    text: p.text,
    internalQuestion: p.internalQuestion,
    intents: p.intents,
    strategy: p.strategy,
    handoffNeeded: p.handoffNeeded,
    handoffUrgency: p.handoffUrgency,
    outcomeKind: p.outcomeKind,
    outcomeCode: p.outcomeCode,
    warnings: p.warnings,
    context: {
      stayPhase: p.stayPhase,
      reservationLinked: false,
      historyMessages: 1,
      dossierEntries: null,
      credentialPolicy: p.credentialPolicy,
      senderIdentity: p.senderIdentity,
      humanInCommand: false,
    },
    gateway: {
      modelId: null,
      inputTokens: null,
      outputTokens: null,
      costUsd: 0,
      latencyMs: null,
      error: null,
    },
  });
  return { projected: p, calls };
}

/** A auditoria da cadeia (desfecho + log) nunca carrega nome de unidade, link ou texto. */
function expectAuditWithoutNames(r: ChainOutcome, logs: unknown[], forbidden: string[]) {
  const json = JSON.stringify([r.audit, logs]);
  for (const f of forbidden) expect(json, f).not.toContain(f);
}

// ───────────────────────────── D14 — composição enxuta ─────────────────────────────
describe("Etapa 2.1B · D14 — composição enxuta: só conta o que foi ao prompt FINAL", () => {
  const NOW = () => new Date("2026-11-03T12:00:00Z");
  const build = buildPlaybook as never;
  const turn = () =>
    issue("turn", {
      ...TURN_FIELDS,
      propertyId: P1,
      tenantId: T1,
      reservationId: null,
    }) as ValidatedTurn;
  async function loadDossiers(candidates: string[]): Promise<ChainDossiers> {
    const { db } = portfolioDb();
    const primary = await fetchPropertyDossier(primaryDossierTarget(turn(), ["P", "G"]), {
      db,
      now: NOW,
      buildPlaybook: build,
    });
    const cands = [];
    for (const id of candidates) {
      const d = await authorizeCandidateProperty(turn(), id, ALTERNATIVE_PURPOSE, { db });
      if (!d.ok) throw new Error(d.reason);
      cands.push(await fetchPropertyDossier(d.target, { db, now: NOW, buildPlaybook: build }));
    }
    return { primary, candidates: cands };
  }
  const promptChars = (p: ComposedPrompt) =>
    p.system.length + p.messages.reduce((n, m) => n + m.content.length, 0);

  it("oferta pelo calendário passa; unidade só do dossiê descartado ⇒ text_unit_unverified", async () => {
    const dossiers = await loadDossiers([P2, P3]);
    const name2 = dossiers.candidates![0]!.publicName!;
    const name3 = dossiers.candidates![1]!.publicName!;
    expect(name2).toBeTruthy();
    expect(name3).toBeTruthy();
    // o calendário do turno traz P2 como alternativa real (mesma unidade do dossiê candidato 1); P3 só existe no dossiê
    const cal = calendar(P1, {
      requested: assessment("nao"),
      alternatives: [{ propertyId: P2, name: name2, url: rooms(2), ...P, minNights: 1 }],
    });
    const context = inquiryCtx({ id: P1, tenantId: T1, name: "AP01 - Flat Marcador1", cal });
    const run = async (reply: string, ds: ChainDossiers, budget?: BudgetConfig) => {
      const out = v6({
        strategy: "suggest_alternatives",
        reply,
        groundedOn: ["ctx:calendario_ocupacao"],
        intents: ["informational_query"],
      });
      const h = harness(out, {
        loadContext: async () => context,
        loadHistory: async () => history(MSG_DATES),
        loadDossiers: async () => ds,
        ...(budget ? { budget } : {}),
      });
      const r = await runTurnChain({ turn: turn(), traceId: "d14" }, h.deps);
      return { r, h };
    };
    // orçamento entre o prompt COM candidatos e o SEM candidatos ⇒ a composição final é a enxuta
    const full = await run("x", await loadDossiers([P2, P3]));
    const bare = await run("x", await loadDossiers([]));
    const a = promptChars(full.h.calls.prompts[0]!);
    const b = promptChars(bare.h.calls.prompts[0]!);
    expect(a).toBeGreaterThan(b + 200);
    const lean: BudgetConfig = {
      ...defaultBudgetConfig(),
      gatewayMaxChars: Math.floor((a + b) / 2),
    };

    const viaCal = await run(
      `Nessas datas o imóvel está ocupado, mas tenho o ${name2} livre de 7 a 8 de dezembro: ${rooms(2)}`,
      await loadDossiers([P2, P3]),
      lean,
    );
    expect(
      [...(viaCal.h.calls.prompts[0]?.sourceIds ?? [])].some((id) => id.startsWith("dos:alt")),
    ).toBe(false);
    expect(viaCal.r.kind).toBe("reply");
    expect(viaCal.r.audit.checks.units?.registry.bySource.candidate_dossier).toBe(0);
    expect(viaCal.r.audit.checks.units?.check?.verified).toBeGreaterThan(0);

    const viaDropped = await run(
      `Nessas datas o imóvel está ocupado, mas tenho o ${name3} livre de 7 a 8 de dezembro.`,
      await loadDossiers([P2, P3]),
      lean,
    );
    expect(viaDropped.r.kind).toBe("refused");
    expect(viaDropped.r.audit.semanticBlocks).toContain("text_unit_unverified");
    if (viaDropped.r.kind === "refused") {
      expect(viaDropped.r.blocked?.reply).toBeNull(); // o rascunho com unidade recusada não vai à auditoria
      expect(viaDropped.r.unitRejected?.length).toBeGreaterThan(0); // só em memória, para virar hash no turno
    }
    expectAuditWithoutNames(viaDropped.r, viaDropped.h.calls.logs, [name3, "Marcador3"]);
    const { calls } = await persistSimulated(viaDropped.r);
    expect(calls[0]?.args["p_state"]).not.toBe("available");
  });
});

// ─────────────────── D15–D17 — evidência do query_portfolio por tentativa ───────────────────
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
  }) as PortfolioListing;
const PORT_CALL = {
  id: "c_port",
  name: "query_portfolio",
  arguments: JSON.stringify({ checkin: P.checkin, checkout: P.checkout }),
};
const SERENA_REPLY = `Nessas datas este imóvel está ocupado. Tenho a Vila Serena livre de 7 a 8 de dezembro: ${rooms(11)}`;
const serenaDecision = () =>
  v6({
    strategy: "answer",
    reply: SERENA_REPLY,
    groundedOn: ["ctx:calendario_ocupacao"],
    intents: ["informational_query"],
  });

function portfolioGenerator(o: {
  askTools: boolean;
  firstInputTokens?: number;
  ceiling?: number;
  tenantScope?: string | null;
}) {
  const seen: ProviderRequest[] = [];
  const final: ProviderOutcome = {
    kind: "ok",
    text: JSON.stringify(serenaDecision()),
    finishReason: "stop",
    usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
    requestId: "r2",
  };
  const first: ProviderOutcome = o.askTools
    ? {
        kind: "ok",
        text: "",
        finishReason: "tool_calls",
        toolCalls: [PORT_CALL],
        usage: {
          inputTokens: o.firstInputTokens ?? 2_000,
          outputTokens: 300,
          totalTokens: (o.firstInputTokens ?? 2_000) + 300,
        },
        requestId: "r1",
      }
    : final;
  const provider: LlmProvider = {
    id: "fake",
    async complete(req) {
      seen.push(req);
      return seen.length === 1 ? first : final;
    },
  };
  const g = createTurnGenerator({
    cost: TEST_COST,
    modelId: "google/gemini-3.8-flash",
    maxOutputTokens: 4_096,
    minOutputTokens: 1_536,
    reasoningEffort: "auto",
    remainingMs: () => 25_000,
    beforeNetwork: async () => true,
    traceId: "s-21b",
    provider,
    log: () => {},
    ...(o.ceiling ? { maxTurnCostUsd: o.ceiling } : {}),
    loadToolContext: async () => ({
      origin: null,
      city: "Foz do Iguaçu",
      region: "PR",
      country: "Brasil",
      surface: "airbnb",
      today: TODAY,
      portfolio: async () => [LISTING("Vila Serena", 11)],
      evidenceScope: o.tenantScope === null ? null : { tenantId: o.tenantScope ?? "t1" },
    }),
    toolAvailability: { weather: false, flights: false, webSearch: false },
  });
  return { g, seen };
}
/** Cadeia real alimentada pelo gerador da tentativa (o mesmo arranjo de `generate.server.ts`). */
async function chainWith(g: TurnGenerator) {
  const ctxOcc = inquiryCtx({ cal: calendar("p1", { requested: assessment("nao") }) });
  const h = harness(null, {
    loadContext: async () => ctxOcc,
    loadHistory: async () => history(MSG_DATES),
    generate: (prompt, sg) => g.generate(prompt, sg),
    unitEvidence: () => g.unitEvidence?.() ?? [],
  });
  const r = await runTurnChain({ turn: b23turn({ reservationId: null }), traceId: "d15" }, h.deps);
  return { r, h };
}

describe("Etapa 2.1B · D15–D17 — evidência do query_portfolio entregue ao modelo, por tentativa", () => {
  it("D15) resultados entregues ⇒ a oferta da unidade devolvida passa (gerador e cadeia reais)", async () => {
    const { g, seen } = portfolioGenerator({ askTools: true });
    const { r } = await chainWith(g);
    expect(seen).toHaveLength(2);
    expect(String(seen[1]!.messages.find((m) => m.role === "tool")?.content)).toContain(
      "Vila Serena",
    );
    expect(g.unitEvidence!()).toHaveLength(1);
    expect(r.kind).toBe("reply");
    expect(r.audit.checks.units?.portfolioEvidence).toBe(1);
    expect(r.audit.checks.units?.registry.bySource.portfolio_tool).toBe(1);
    // o modelo nunca recebe propertyId nem o escopo de conta
    expect(JSON.stringify(seen.map((s) => s.messages))).not.toMatch(
      /propertyId|tenantId|evidenceScope/,
    );
  });

  it("D16) resultados trocados por `indisponivel` por orçamento ⇒ evidência descartada; a oferta é barrada", async () => {
    // procura a 1ª chamada cara o bastante para a final caber só sem os resultados (sem depender de preço fixo)
    let found: { r: ChainOutcome; g: TurnGenerator; seen: ProviderRequest[] } | null = null;
    // (o teto também varia: o prompt cresce com as regras e a janela de tokens que satisfaz a condição se desloca)
    for (const ceiling of [0.085, 0.09, 0.095, 0.1, 0.105, 0.11, 0.115, 0.12])
      for (let tokens = 20_000; tokens <= 120_000 && !found; tokens += 250) {
        const { g, seen } = portfolioGenerator({
          askTools: true,
          firstInputTokens: tokens,
          ceiling,
        });
        const { r } = await chainWith(g);
        const tool = seen[1]?.messages.find((m) => m.role === "tool");
        if (tool && String(tool.content) === JSON.stringify({ ok: false, erro: "indisponivel" }))
          found = { r, g, seen };
      }
    expect(found).not.toBeNull();
    const { r, g } = found!;
    expect(g.unitEvidence!()).toEqual([]);
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
    expect(r.audit.checks.units?.portfolioEvidence).toBe(0);
  });

  it("falha da ferramenta nunca vira 'sem alternativas' nem evidência", async () => {
    const { g } = portfolioGenerator({ askTools: true, tenantScope: null });
    const { r } = await chainWith(g);
    expect(g.unitEvidence!()).toEqual([]); // sem escopo de conta, nenhuma evidência é produzida
    expect(r.kind).toBe("refused");
    // unidade e link sem prova: o link de anúncio desconhecido é acusado primeiro
    expect(r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
  });

  it("D17) evidência da tentativa 1 não vale na tentativa 2 (gerador novo, sem consulta)", async () => {
    let generator: TurnGenerator = portfolioGenerator({ askTools: true }).g;
    const ctxOcc = inquiryCtx({ cal: calendar("p1", { requested: assessment("nao") }) });
    const deps: ChainDeps = {
      ...harness(null).deps,
      loadContext: async () => ctxOcc,
      loadHistory: async () => history(MSG_DATES),
      generate: (prompt, sg) => generator.generate(prompt, sg),
      unitEvidence: () => generator.unitEvidence?.() ?? [],
    };
    const first = await runTurnChain(
      { turn: b23turn({ reservationId: null }), traceId: "d17-1" },
      deps,
    );
    expect(first.kind).toBe("reply");
    generator = portfolioGenerator({ askTools: false }).g; // nova tentativa: gerador novo, cita sem consultar
    const second = await runTurnChain(
      { turn: b23turn({ reservationId: null }), traceId: "d17-2", retryNote: "semantic_block x" },
      deps,
    );
    expect(second.kind).toBe("refused");
    expect(second.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
    expect(second.audit.checks.units?.portfolioEvidence).toBe(0);
  });

  it("MAX_TOOL_ROUNDS inalterado", () => {
    expect(MAX_TOOL_ROUNDS).toBe(3);
  });
});

// ─────────────────── D18–D19 — laço corretivo existente (turno real) ───────────────────
class MemoryTurnStore implements TurnStore {
  rows = new Map<
    string,
    { id: string; state: string; attempt: number; result?: TurnResultInput }
  >();
  async claim(i: TurnClaimInput) {
    const key = `${i.conversationId}:${i.triggerMessageId}`;
    const row = { id: `s-${this.rows.size + 1}`, state: "generating", attempt: 1 };
    this.rows.set(key, row);
    return { kind: "claimed" as const, suggestionId: row.id, attempt: 1, reclaimed: false };
  }
  async state(id: string) {
    const r = [...this.rows.values()].find((x) => x.id === id);
    return r
      ? { state: r.state as never, attempt: r.attempt }
      : { state: "missing" as const, attempt: 0 };
  }
  async store(i: TurnResultInput) {
    const r = [...this.rows.values()].find((x) => x.id === i.suggestionId);
    if (!r) return { kind: "missing" as const };
    r.state = i.state;
    r.result = i;
    return { kind: "stored" as const };
  }
  only() {
    return [...this.rows.values()][0]!;
  }
}
const REQ = {
  surface: "guide_chat" as const,
  conversationId: "c1",
  messageId: "m1",
  expectedOwnerId: "t1",
};
function turnDeps(
  provider: LlmProvider,
  traces: GenerationTrace[],
): TurnGenerateDeps & { store: MemoryTurnStore } {
  const store = new MemoryTurnStore();
  const ports: TurnGenerateDeps["ports"] = () =>
    ({
      loadContext: async () => baseCtx(),
      loadHistory: async () =>
        history("Vocês têm outro apartamento livre no prédio para meus amigos?"),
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
    }) as unknown as TurnPorts;
  return {
    db: {
      from: () => {
        throw new Error("o teste não usa banco real");
      },
    },
    store,
    env: {},
    validateTurnScope: async () => b23turn(),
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
      } as never,
    }),
    ports,
    provider,
    log: () => {},
    extractOps: async () => null,
    ops: (async () => ({ status: "no_signal" })) as never,
    recordTrace: async (t: GenerationTrace) => void traces.push(t),
  } as unknown as TurnGenerateDeps & { store: MemoryTurnStore };
}
const INVENTED = v6({
  strategy: "answer",
  reply: "Temos o Studio 205 livre no mesmo prédio para seus amigos.",
  groundedOn: ["ctx:checkin_oficial"],
  intents: ["informational_query"],
});
const CORRECT = v6({
  strategy: "answer",
  reply: "Posso consultar as unidades livres para as datas dos seus amigos: quais seriam?",
  groundedOn: ["ctx:checkin_oficial"],
  intents: ["informational_query"],
});
const systemOf = (req: ProviderRequest) =>
  req.messages
    .filter((m) => m.role === "system")
    .map((m) => String(m.content))
    .join("\n");

describe("Etapa 2.1B · D18–D19 — nova tentativa pelo laço existente (MAX_CORRECTIVE_RETRIES = 2)", () => {
  it("D18) 1ª inventa, 2ª corrige ⇒ resposta final válida; nota só com códigos; 2 execuções da cadeia", async () => {
    const seen: ProviderRequest[] = [];
    const base = fakeProvider((n) => okJson(n === 1 ? INVENTED : CORRECT));
    const provider: LlmProvider = {
      id: "fake",
      complete: async (req, s) => (seen.push(req), base.complete(req, s)),
    };
    const traces: GenerationTrace[] = [];
    const d = turnDeps(provider, traces);
    await generateGuestAiTurn(REQ, d);
    expect(seen).toHaveLength(2);
    expect(d.store.only().result?.text).toBe(CORRECT.reply);
    expect(traces[0]!.attempts).toBe(2);
    expect(traces[0]!.retry_reason).toMatch(/^semantic_block [a-z0-9_ ,]*text_unit_unverified/);
    // a nota corretiva da 2ª tentativa: só códigos fechados, nunca o nome recusado
    // a nota vai no fim da mensagem; as instruções de sistema são as mesmas da 1ª (`correcao-no-fim.test.ts`)
    expect(systemOf(seen[1]!)).toBe(systemOf(seen[0]!));
    const suffix = String(seen[1]!.messages.at(-1)!.content).split("## Correção desta tentativa")[1] ?? "";
    expect(suffix).toMatch(/text_unit_unverified/);
    expect(suffix).not.toMatch(/Studio 205|studio 205|\b205\b/);
    expect(traces[0]!.blocked_detail ?? "").not.toMatch(/205/);
  });

  it("D19) 1ª e 2ª (e a última) repetem ⇒ bloqueio; repetição registrada; nenhuma tentativa além do teto", async () => {
    const seen: ProviderRequest[] = [];
    const base = fakeProvider(() => okJson(INVENTED));
    const provider: LlmProvider = {
      id: "fake",
      complete: async (req, s) => (seen.push(req), base.complete(req, s)),
    };
    const traces: GenerationTrace[] = [];
    const d = turnDeps(provider, traces);
    await generateGuestAiTurn(REQ, d);
    expect(seen).toHaveLength(3); // 1 + MAX_CORRECTIVE_RETRIES
    const t = traces[0]!;
    expect(t.attempts).toBe(3);
    expect(t.final_kind).toBe("refused");
    expect(t.blocked_reply ?? null).toBeNull(); // rascunho com unidade inventada não é guardado
    expect(t.blocked_detail).toMatch(/text_unit_unverified/);
    expect(t.blocked_detail).toMatch(/unit_hash:[0-9a-f]{12}\b/);
    expect(t.blocked_detail).toMatch(/unit_repeat:2\b/); // a mesma forma voltou nas duas novas tentativas
    // M7.5.35 C: duração por etapa de cada tentativa (só números), depois das marcas que já existiam
    expect(t.blocked_detail).toMatch(/ms_t1=[A-Za-z0-9|]*T\d+, ms_t2=[A-Za-z0-9|]*T\d+, ms_t3=[A-Za-z0-9|]*T\d+$/);
    expect(t.blocked_detail).not.toMatch(/studio|Studio|205/);
    expect(d.store.only().result?.text ?? null).toBeNull();
    for (const req of seen.slice(1)) expect(systemOf(req)).not.toMatch(/Studio 205/);
  });

  it("M7.5.20) noite ocupada oferecida em todas as tentativas ⇒ o rastro guarda a data de CADA uma", async () => {
    const night = (n: number) => (n === 1 ? "29" : "30");
    const provider = fakeProvider((n) => okJson(v6({ reply: `Pode reservar a noite de ${night(n)}/12.` })));
    const traces: GenerationTrace[] = [];
    const d = turnDeps(provider, traces);
    const calendar = {
      status: "available",
      propertyId: "p1",
      today: "2026-12-24",
      windowStart: "2026-12-24",
      windowEnd: "2027-01-10",
      occupiedRanges: [{ checkin: "2026-12-29", checkout: "2027-01-03", status: "confirmed" }],
      sameDayTurnovers: [],
      stay: null,
      mentionedDates: [],
    };
    const base = baseCtx();
    const context = { ...base, guest: { ...base.guest, calendar } };
    const ports = d.ports as unknown as (...a: unknown[]) => Record<string, unknown>;
    d.ports = ((...a: unknown[]) => ({ ...ports(...a), loadContext: async () => context })) as unknown as TurnGenerateDeps["ports"];
    await generateGuestAiTurn(REQ, d);
    expect(traces[0]!.final_kind).toBe("refused");
    expect(traces[0]!.blocked_detail).toMatch(/noite_colidida:t1=2026-12-29, noite_colidida:t2=2026-12-30, noite_colidida:t3=2026-12-30/);
  });
});

// ─────────────────── D20–D22 — reconciliação 2.1A e silêncio ───────────────────
describe("Etapa 2.1B · D20–D22 — reconciliação da 2.1A preservada e silêncio", () => {
  const thiago = (reply: string) =>
    v6({
      strategy: "suggest_alternatives",
      reply,
      groundedOn: ["ctx:calendario_ocupacao"],
      intents: ["informational_query"],
    });
  const runThiago = async (reply: string) => {
    const h = harness(thiago(reply), {
      loadContext: async () => inquiryCtx({}),
      loadHistory: async () => history(MSG_DATES),
    });
    const r = await runTurnChain(
      { turn: b23turn({ reservationId: null }), traceId: "d20" },
      h.deps,
    );
    return { r, h };
  };

  it("D20) 'Studio 205' falso com o imóvel livre ⇒ não reconcilia (a regra léxica sozinha deixaria passar)", async () => {
    const reply = "Boa noite! O Studio 205 está livre de segunda para terça, de 7 a 8 de dezembro.";
    // sem o registro, as seis condições da 2.1A aceitariam o rótulo (nenhuma palavra "outro/alternativa/link")
    const d = thiago(reply) as never;
    expect(
      canReconcileAvailabilityLabel(d, { calendar: calendar("p1") as never, candidateCount: 0 }),
    ).toBe(true);
    const units = buildTurnUnitRegistry({
      tenantId: "t1",
      propertyId: "p1",
      context: inquiryCtx({}),
      calendarInPrompt: true,
      complexInPrompt: false,
      dossiers: [],
      portfolioEvidence: [],
      historyTexts: [],
    });
    expect(
      canReconcileAvailabilityLabel(d, {
        calendar: calendar("p1") as never,
        candidateCount: 0,
        units,
      }),
    ).toBe(false);
    const { r } = await runThiago(reply);
    expect(r.kind).toBe("refused");
    expect(r.audit.decision?.strategy).toBe("suggest_alternatives");
    expect(r.audit.semanticBlocks).toEqual(
      expect.arrayContaining(["alternatives_without_candidates", "text_unit_unverified"]),
    );
  });

  it("D21) caso Thiago / Studio 102 real ⇒ continua reconciliando até a gravação (p_strategy = answer)", async () => {
    const { r } = await runThiago(
      "Boa noite! Temos sim: o Studio 102 está livre de segunda para terça, de 7 a 8 de dezembro.",
    );
    expect(r.kind).toBe("reply");
    if (r.kind !== "reply") return;
    expect(r.strategy).toBe("answer");
    expect(r.audit.semanticBlocks).toEqual([]);
    const { calls } = await persistSimulated(r);
    expect(calls[0]).toMatchObject({
      fn: "guest_ai_store_turn",
      args: { p_strategy: "answer", p_handoff_needed: false },
    });
  });

  it("D22) estratégia silence com reply vazio ⇒ o validador de unidades não acusa nada", async () => {
    const h = harness(silence(), { loadHistory: async () => history("Ok, obrigado!") });
    const r = await runTurnChain({ turn: b23turn(), traceId: "d22" }, h.deps);
    expect(r.kind).toBe("silence");
    expect(r.audit.semanticBlocks).toEqual([]);
    expect(r.audit.checks.units?.check ?? null).toBeNull();
  });
});
