/**
 * IA · frente 1 (motor e Gateway). A cadeia REAL (`runTurnChain`) com o gerador REAL da IA e o
 * Gateway REAL (`generateGuestLlm`) — só o TRANSPORTE é falso (nenhuma rede, nenhuma chamada a modelo).
 * Cobre: sugestão disponível com contexto/intenção/avisos, chave mestra, idempotência e concorrência,
 * teto diário e por turno, escopo recusado, substituição antes da rede, falhas do provedor (indisponível,
 * timeout, resposta inválida), controles D9 (promessa de entrada antecipada sem autorização, credenciais
 * nunca no prompt) e a pausa humana (equipe no comando NÃO impede a sugestão, só avisa).
 */
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { readdirSync, readFileSync } from "node:fs";
import pathMod from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CircuitBreaker } from "@/lib/ai-core/router/breaker";
import {
  generateGuestAiTurn,
  OPS_NO_ADVANCE_MAX_MS,
  projectOutcome,
  type TurnGenerateDeps,
  type TurnPorts,
} from "@/lib/guest-ai/turn/generate.server";
import {
  createTurnGenerator,
  turnInputTokenBound,
  TurnGeneratorStop,
} from "@/lib/guest-ai/turn/generator.server";
import {
  turnListingDailyCostUsd,
  TURN_DEFAULT_LISTING_DAILY_COST_USD,
  turnModelId,
  TURN_STATES,
  TURN_WARNINGS,
} from "@/lib/guest-ai/turn/contracts";
import type {
  TurnClaimInput,
  TurnResultInput,
  TurnStore,
} from "@/lib/guest-ai/turn/store.server";
import { createTurnStore } from "@/lib/guest-ai/turn/store.server";
import { turnRpcFrom, TURN_RPC_FUNCTIONS } from "@/lib/guest-ai/data/client.server";
import { GuestAiScopeError } from "@/lib/guest-ai/data/scope.server";
import type { ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { llmMessageText } from "@/lib/guest-ai/llm/contracts";
import { GUEST_AI_DEFAULT_MODEL, GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import type { OwnershipLoad } from "@/lib/guest-ai/data/conversation-ownership.server";
import { normalizePropertyDossier } from "@/lib/guest-ai/dossier/normalize";
import { buildPlaybook } from "@/lib/playbook-build";
import { CONV, ctx, currentRef, history, turn, v6, silence } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

// teto do turno: o real em todos os testes; só o da barra no meio das consultas o aumenta (e devolve no fim)
const ceilingMock = vi.hoisted(() => ({ usd: null as number | null }));
vi.mock("@/lib/guest-ai/turn/contracts", async (load) => {
  const real = await load<typeof import("@/lib/guest-ai/turn/contracts")>();
  return {
    ...real,
    get TURN_MAX_COST_USD() {
      return ceilingMock.usd ?? real.TURN_MAX_COST_USD;
    },
  };
});

const ON = {};
const REQ = {
  surface: "guide_chat" as const,
  conversationId: "c1",
  messageId: "m1",
  expectedOwnerId: "t1",
};
const SECRET_CANARY = "PORTA-9931-CANARIO";

/** Banco das sugestões em memória com a MESMA semântica de reivindicação da migration (uma por mensagem). */
class MemoryTurnStore implements TurnStore {
  rows = new Map<
    string,
    { id: string; state: string; attempt: number; result?: TurnResultInput }
  >();
  claims: TurnClaimInput[] = [];
  spentUsd = 0;
  stateOverride: string | null = null;
  async claim(i: TurnClaimInput) {
    this.claims.push(i);
    const key = `${i.conversationId}:${i.triggerMessageId}`;
    const ex = this.rows.get(key);
    if (ex) return { kind: "exists" as const, suggestionId: ex.id, state: ex.state as never };
    if (this.spentUsd + i.turnCostCeilingUsd > i.dailyCostLimitUsd) {
      this.rows.set(key, { id: `s-${this.rows.size + 1}`, state: "generation_failed", attempt: 1 });
      return { kind: "daily_budget_exceeded" as const, suggestionId: `s-${this.rows.size}` };
    }
    const row = { id: `s-${this.rows.size + 1}`, state: "generating", attempt: 1 };
    this.rows.set(key, row);
    return { kind: "claimed" as const, suggestionId: row.id, attempt: 1, reclaimed: false };
  }
  async state(id: string) {
    const r = [...this.rows.values()].find((x) => x.id === id);
    if (!r) return { state: "missing" as const, attempt: 0 };
    return { state: (this.stateOverride ?? r.state) as never, attempt: r.attempt };
  }
  async store(i: TurnResultInput) {
    const r = [...this.rows.values()].find((x) => x.id === i.suggestionId);
    if (!r) return { kind: "missing" as const };
    if (r.state !== "generating" || r.attempt !== i.attempt) return { kind: "stale" as const };
    r.state = i.state;
    r.result = i;
    this.spentUsd += i.gateway.costUsd;
    return { kind: "stored" as const };
  }
  only() {
    return [...this.rows.values()][0]!;
  }
}

function ports(
  over: Partial<TurnPorts> = {},
  onProps?: (p: {
    onDossierEntries: (n: number) => void;
    onHistoryMessages: (n: number) => void;
  }) => void,
): TurnGenerateDeps["ports"] {
  return (_t, _db, meta) => {
    onProps?.(meta);
    return {
      loadContext: async () => ctx(),
      loadHistory: async () => {
        const h = history();
        meta.onHistoryMessages(h.status === "available" ? h.entries.length : 0);
        return h;
      },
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
      ...over,
    };
  };
}

const ownershipRow = (over: Record<string, unknown> = {}): OwnershipLoad => ({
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
    ...over,
  } as never,
});

function deps(
  provider: ReturnType<typeof fakeProvider>,
  over: Partial<TurnGenerateDeps> & { store?: MemoryTurnStore } = {},
): TurnGenerateDeps & { store: MemoryTurnStore } {
  const store = over.store ?? new MemoryTurnStore();
  return {
    db: {
      from: () => {
        throw new Error("o teste não usa banco real");
      },
    },
    store,
    env: ON,
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ownershipRow(),
    ports: ports(),
    provider,
    log: () => {},
    // bastidores fora deste teste (extrator indisponível ⇒ reserva: sinais da própria decisão, como antes)
    extractOps: async () => null,
    ...over,
  } as TurnGenerateDeps & { store: MemoryTurnStore };
}

describe("G2a · sinais operacionais na mesma geração (observação)", () => {
  it("decisão validada chega ao executor (inclusive em silêncio); falha do executor não altera a sugestão", async () => {
    const calls: Array<{ decision: unknown; suggestionId: unknown; phase: unknown }> = [];
    const okOps = async (i: { decision: unknown; suggestionId: unknown; phase: unknown }) => {
      calls.push({ decision: i.decision, suggestionId: i.suggestionId, phase: i.phase });
    };
    const p1 = fakeProvider(okJson(v6()));
    const r1 = await generateGuestAiTurn(REQ, deps(p1, { ops: okOps as never }));
    expect(r1.status).toBe("stored");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.decision).toMatchObject({ guestEtas: [], milestoneQuote: null });
    expect(calls[0]!.suggestionId).toBeTruthy();

    const p2 = fakeProvider(okJson(silence()));
    await generateGuestAiTurn(REQ, deps(p2, { ops: okOps as never }));
    expect(calls).toHaveLength(2);

    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const p3 = fakeProvider(okJson(v6()));
    const r3 = await generateGuestAiTurn(
      REQ,
      deps(p3, { ops: (async () => Promise.reject(new Error("x"))) as never }),
    );
    expect(r3.status).toBe("stored");
    err.mockRestore();
  });

  it("sem decisão validada (saída inválida) ⇒ nenhum sinal do modelo chega ao executor; só as travas determinísticas (caso Ary)", async () => {
    const ops = vi.fn(async (_i: unknown) => undefined);
    const p = fakeProvider(okJson({ nada: true }));
    await generateGuestAiTurn(REQ, deps(p, { ops: ops as never }));
    for (const c of ops.mock.calls)
      expect((c[0] as { decision: unknown }).decision).toEqual({ hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] });
  });
});

describe("Bastidores · trabalho próprio, ligado à geração mas independente da resposta (08/11/2026)", () => {
  const eta = {
    hospitalityMilestone: null,
    milestoneQuote: null,
    guestEtas: [{ card: "checkin" as const, date: "2026-11-04", time: "16:00", evidence: ["hist:guest:h1"], quote: "chego às 16h" }],
  };
  it("a resposta FALHA (provedor indisponível) e os bastidores gravam mesmo assim, com os sinais do extrator", async () => {
    const calls: Array<{ decision: unknown }> = [];
    const ops = async (i: { decision: unknown }) => {
      calls.push({ decision: i.decision });
    };
    const p = fakeProvider({ kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null });
    const r = await generateGuestAiTurn(REQ, deps(p, { ops: ops as never, extractOps: async () => eta }));
    expect(r.status).toBe("stored");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.decision).toEqual(eta);
  });
  it("UMA CABEÇA SÓ: resposta válida ⇒ o leitor separado nem é chamado; a decisão da resposta vai ao executor", async () => {
    const calls: unknown[] = [];
    const ops = async (i: { decision: unknown }) => {
      calls.push(i.decision);
    };
    const extract = vi.fn(async () => eta);
    const p = fakeProvider(okJson(v6()));
    await generateGuestAiTurn(REQ, deps(p, { ops: ops as never, extractOps: extract }));
    expect(extract).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ guestEtas: [], milestoneQuote: null });
  });
  it("o leitor recebe as etapas de chegada do imóvel da RESERVA, nunca as de outro imóvel do anfitrião (M7.5.25)", async () => {
    const sources = (id: string, value: string | null) => ({
      property: { id, name: "Casa", owner_id: turn().tenantId },
      faqs: [], checkout: [], emergency: [], manuals: [], recommendations: [], listingNormalized: null,
      entries: value ? [{ field_key: "f:procedimento_de_chegada", value, note: null }] : [],
    });
    const dossier = (id: string, role: "primary" | "candidate", value: string | null) =>
      normalizePropertyDossier({
        target: { propertyId: id, tenantId: turn().tenantId, role, audiences: role === "primary" ? ["P", "G"] : ["P"] } as never,
        sources: sources(id, value) as never,
        retrievedAt: "2026-11-03T10:00:00Z",
        buildPlaybook: buildPlaybook as never,
      });
    const failing = () => fakeProvider({ kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null });
    const seen = async (loaded: unknown) => {
      const extract = vi.fn(async (_i: { arrivalSteps?: string | null }) => eta);
      await generateGuestAiTurn(REQ, deps(failing(), { extractOps: extract as never, ports: ports({ loadDossiers: async () => loaded as never }) }));
      expect(extract).toHaveBeenCalledTimes(1);
      return extract.mock.calls[0]![0].arrivalSteps;
    };
    const mine = turn().propertyId;
    // mesmo que o procedimento de outro imóvel vazasse para o dossiê público dele, o leitor não o usaria
    const leaked = { ...dossier("99999999-9999-4999-8999-999999999999", "candidate", null), entries: dossier(mine, "primary", "Chave no bloco 9.").entries };
    expect(await seen({ primary: dossier(mine, "primary", "Chave na portaria, depois bloco 25."), candidates: [leaked] })).toBe("Chave na portaria, depois bloco 25.");
    expect(await seen({ primary: dossier(mine, "primary", null), candidates: [leaked] })).toBeNull();
    expect(await seen(null)).toBeNull();
  });
  it("a resposta é a fonte mesmo com o leitor indisponível", async () => {
    const calls: unknown[] = [];
    const ops = async (i: { decision: unknown }) => {
      calls.push(i.decision);
    };
    const p = fakeProvider(okJson(v6()));
    await generateGuestAiTurn(REQ, deps(p, { ops: ops as never, extractOps: async () => null }));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ guestEtas: [], milestoneQuote: null });
  });
  it("conversa sem estadia (consulta) e resposta falhou ⇒ o leitor nem é chamado", async () => {
    const extract = vi.fn(async () => eta);
    const p = fakeProvider({ kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null });
    await generateGuestAiTurn(
      REQ,
      deps(p, {
        extractOps: extract,
        ports: (_t, _db, meta) => ({ ...ports()!(_t, _db, meta), loadContext: async () => ctx({ phase: "inquiry", stay: null } as never) }),
      }),
    );
    expect(extract).not.toHaveBeenCalled();
  });
});

describe("Observabilidade dos bastidores · o 'não avançou' sempre deixa o motivo (14/11/2026)", () => {
  const empty = { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] };
  const run = async (
    over: Partial<Omit<TurnGenerateDeps, "store">>,
    ops: unknown = async () => ({ status: "no_signal" }),
    failed = true,
  ) => {
    const noAdvance = vi.fn(async (_i: unknown) => undefined);
    // resposta falha ⇒ quem lê é o leitor de reserva (com resposta válida, a fonte é a própria decisão)
    const p = fakeProvider(failed ? { kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null } : okJson(v6()));
    await generateGuestAiTurn(REQ, deps(p, { ops: ops as never, opsNoAdvance: noAdvance, ...over }));
    return noAdvance;
  };
  it("resposta válida sem marco nem previsão ⇒ response_no_signal (o leitor não roda)", async () => {
    const extract = vi.fn(async () => empty as never);
    const n = await run({ extractOps: extract }, async () => ({ status: "no_signal" }), false);
    expect(extract).not.toHaveBeenCalled();
    expect(n.mock.calls[0]![0]).toMatchObject({ code: "response_no_signal" });
  });
  it("resposta falhou + leitura sem marco ⇒ registra o motivo do próprio leitor", async () => {
    const n = await run({ extractOps: async () => ({ ...empty, milestoneAbstain: "access_unresolved" }) as never });
    expect(n).toHaveBeenCalledTimes(1);
    expect(n.mock.calls[0]![0]).toMatchObject({ code: "reader_abstain_access_unresolved", phase: expect.any(String) });
  });
  it("só o 'acesso não resolvido' dito pelo leitor desfaz a espera da entrada (M7.5.72)", async () => {
    const undone = async (extractOps: TurnGenerateDeps["extractOps"]) => {
      const undoEntryHold = vi.fn(async () => undefined);
      await run({ extractOps, undoEntryHold });
      return undoEntryHold.mock.calls.length;
    };
    expect(await undone(async () => ({ ...empty, milestoneAbstain: "access_unresolved" }) as never)).toBe(1);
    expect(await undone(async () => ({ ...empty, milestoneAbstain: "context_unclear" }) as never)).toBe(0);
    expect(await undone(async () => empty as never)).toBe(0);
    expect(await undone(async () => null)).toBe(0);
    expect(await undone(async () => { throw new Error("x"); })).toBe(0);
  });
  it("leitura sem motivo ⇒ reader_no_signal; leitor indisponível ⇒ reader_model_failed", async () => {
    expect((await run({ extractOps: async () => empty as never })).mock.calls[0]![0]).toMatchObject({ code: "reader_no_signal" });
    expect((await run({ extractOps: async () => null })).mock.calls[0]![0]).toMatchObject({ code: "reader_model_failed" });
  });
  it("leitor indisponível ⇒ as travas determinísticas (entrada assistida, late checkout da equipe) ainda rodam (caso Ary)", async () => {
    const ops = vi.fn(async (_i: unknown) => ({ status: "done" }));
    const n = await run({ extractOps: async () => null }, ops);
    expect(ops).toHaveBeenCalledTimes(1);
    expect((ops.mock.calls[0]![0] as { decision: unknown }).decision).toEqual(empty);
    expect(n).not.toHaveBeenCalled();
  });
  it("sinal avaliado pela política (done) ⇒ não registra 'não avançou' (a política já grava aplicada ou recusada)", async () => {
    const n = await run({ extractOps: async () => empty as never }, async () => ({ status: "done" }));
    expect(n).not.toHaveBeenCalled();
  });
  it("conversa sem estadia ⇒ bastidores nem rodam e nada é registrado", async () => {
    const n = await run({
      extractOps: async () => empty as never,
      ports: (_t, _db, meta) => ({ ...ports()!(_t, _db, meta), loadContext: async () => ctx({ phase: "inquiry", stay: null } as never) }),
    });
    expect(n).not.toHaveBeenCalled();
  });
  it("registro travado nunca atrasa a resposta além do prazo próprio e não derruba a geração", async () => {
    const stuck = vi.fn(() => new Promise<void>(() => undefined));
    const p = fakeProvider(okJson(v6()));
    const t0 = Date.now();
    const r = await generateGuestAiTurn(
      REQ,
      deps(p, { ops: (async () => ({ status: "no_signal" })) as never, opsNoAdvance: stuck as never, extractOps: async () => empty as never }),
    );
    expect(r.status).toBe("stored");
    expect(Date.now() - t0).toBeLessThan(OPS_NO_ADVANCE_MAX_MS + 1_500);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const bad = await generateGuestAiTurn(
      REQ,
      deps(fakeProvider(okJson(v6())), { ops: (async () => ({ status: "no_signal" })) as never, opsNoAdvance: (async () => Promise.reject(new Error("x"))) as never, extractOps: async () => empty as never }),
    );
    expect(bad.status).toBe("stored");
    err.mockRestore();
  });
});

describe("IA · geração com a cadeia real e o Gateway real (transporte falso)", () => {
  describe("M7.5.52: no ato da reserva quem cala é a releitura da IA, nunca uma palavra", () => {
    const linked = (bookedMinutesAgo: number | null, phase: "pre_stay" | "in_stay" = "pre_stay") => {
      const c = ctx({ phase });
      return { ...c, guest: { ...c.guest, stay: { ...c.guest.stay!, phase, bookedMinutesAgo } } } as ReturnType<typeof ctx>;
    };
    const request = (kind: "inquiry" | "reservation_request" | null, requestOutcome?: "pending" | "accepted" | "declined") =>
      ctx({ phase: "inquiry", stay: null, inquiry: kind ? { kind, requestOutcome, checkinDate: "2026-12-31", checkoutDate: "2027-01-02" } : null, ...(kind ? {} : { inquiryAbsent: true }) } as never);
    /** 1ª chamada = resposta; 2ª = releitura. */
    const go = async (text: string, context: ReturnType<typeof ctx>, second: ProviderOutcome | ((n: number) => ProviderOutcome), over: Record<string, unknown> = {}) => {
      const p = fakeProvider((n) => (n === 1 ? okJson(v6({ reply: "Olá! Que bom receber a mensagem de vocês.", intents: ["other"], groundedOn: [], ...over })) : typeof second === "function" ? second(n) : second));
      const r = await generateGuestAiTurn(REQ, deps(p, { ports: ports({ loadContext: async () => context, loadHistory: async () => history(text) }) }));
      if (r.status !== "stored") throw new Error("turno não gravado");
      return { calls: p.calls, silent: r.result?.bareAckWithoutQuestion, text: r.result?.text };
    };
    const CALAR = okJson({ decisao: "calar", motivo: "só contexto" });
    const ENVIAR = okJson({ decisao: "enviar", motivo: "há pedido" });
    // casos reais de dezembro, anonimizados; o primeiro é o de 26/12 ("precisamos" contava como pedido)
    const NOTES = [
      "Vamos passar o final de ano em família na cidade e precisamos de hospedagem",
      "Boa tarde! Viajaremos em família, vamos chegar por volta das 20h. Estaremos de carro.",
      "Boa opção pela localização",
      "Boa noite, estamos a passeio e para fazer compras.",
      "Boa tarde",
    ];
    it.each(NOTES)("nota com reserva recém-feita, IA julga calar ⇒ silêncio: %s", async (t) => {
      expect(await go(t, linked(0), CALAR)).toMatchObject({ calls: 2, silent: true });
    });
    it("a releitura do turno recebe o fato do momento da reserva", async () => {
      const seen: string[] = [];
      const p = fakeProvider((n) => (n === 1 ? okJson(v6({ reply: "Olá!", intents: ["other"], groundedOn: [] })) : CALAR));
      const spy = { ...p, complete: async (r: ProviderRequest) => (seen.push(r.messages.map((m) => llmMessageText(m.content)).join("\n")), (p.complete as (r: ProviderRequest) => Promise<ProviderOutcome>)(r)) };
      await generateGuestAiTurn(REQ, deps(spy as ReturnType<typeof fakeProvider>, { ports: ports({ loadContext: async () => linked(0), loadHistory: async () => history(NOTES[0]!) }) }));
      expect(seen[0]).toContain("ctx:confirmacao_ja_enviada");
      expect(seen[1]).toContain("momento_da_reserva");
    });
    it("reserva para o mesmo dia (já em estadia) também é momento da reserva", async () => {
      expect(await go(NOTES[3]!, linked(1, "in_stay"), CALAR)).toMatchObject({ calls: 2, silent: true });
    });
    it.each(["Gostaria de saber o horário do check-in", "Preciso de um berço", "Quanto fica o estacionamento"])("pedido ou pergunta sem ?, IA julga enviar ⇒ responde: %s", async (t) => {
      expect(await go(t, linked(1), ENVIAR)).toMatchObject({ calls: 2, silent: false, text: expect.stringContaining("Olá") });
    });
    it("qualquer ? responde sem releitura, inclusive 'tudo bem?'", async () => {
      for (const t of ["Olá, tudo bem? A gente está querendo ir hoje", "Tem garagem?"]) expect(await go(t, linked(1), CALAR)).toMatchObject({ calls: 1, silent: false });
    });
    it("releitura que falha ⇒ uma segunda tentativa e só; falhou de novo ⇒ a resposta sai", async () => {
      expect(await go(NOTES[0]!, linked(1), okJson({ nada: true }))).toMatchObject({ calls: 3, silent: false });
    });
    it("a segunda tentativa vale: falhou, julgou calar ⇒ silêncio, nos dois momentos", async () => {
      const flaky = (n: number) => (n === 2 ? okJson({ nada: true }) : CALAR);
      expect(await go(NOTES[0]!, linked(1), flaky)).toMatchObject({ calls: 3, silent: true });
      expect(await go(NOTES[0]!, request("reservation_request"), flaky)).toMatchObject({ calls: 3, silent: true });
    });
    // sem "?" e sem rótulo de problema: chegam ao julgamento da IA, e o que ela manda enviar sai
    it.each(["Estou aqui na frente do prédio", "Chegando em 5 minutos", "Já estamos no portão", "Queria entender como funciona a entrada", "Não sei se vocês aceitam cartão"])(
      "quem está no local ou pergunta de forma indireta é julgado e respondido: %s",
      async (t) => {
        for (const phase of ["in_stay", "pre_stay"] as const) expect(await go(t, linked(1, phase), ENVIAR)).toMatchObject({ calls: 2, silent: false });
      },
    );
    it("problema nunca vai à releitura", async () => {
      expect(await go("Não conseguimos entrar", linked(1), CALAR, { intents: ["problem_report"] })).toMatchObject({ silent: false });
    });
    it("fora do momento da reserva a mesma frase não é relida", async () => {
      for (const c of [linked(null), linked(181), request("inquiry")]) expect(await go(NOTES[0]!, c, CALAR)).toMatchObject({ calls: 1, silent: false });
    });
    it("pedido ainda sem reserva: a nota é calada na hora, sem esperar o aceite (caso de 28/12)", async () => {
      for (const c of [request("reservation_request", "pending"), request("reservation_request", "accepted"), request(null)]) {
        expect(await go("Aniversário casamento", c, CALAR)).toMatchObject({ calls: 2, silent: true });
        expect(await go("Preciso de um berço", c, ENVIAR)).toMatchObject({ calls: 2, silent: false });
        expect(await go("Aceitam cachorro?", c, CALAR)).toMatchObject({ calls: 1, silent: false });
      }
    });
    it("a leitura do evento falhou ⇒ não classifica e a resposta sai", async () => {
      const c = ctx({ phase: "inquiry", stay: null, inquiry: null } as never);
      expect(await go("Aniversário casamento", c, CALAR)).toMatchObject({ calls: 1, silent: false });
    });
    it("pedido recusado segue a conversa comum", async () => {
      expect(await go(NOTES[0]!, request("reservation_request", "declined"), CALAR)).toMatchObject({ calls: 1, silent: false });
    });
    it("sem evento da plataforma, só o primeiro contato conta como pedido", async () => {
      const h = history(NOTES[0]!);
      if (h.status !== "available") throw new Error("sem histórico");
      const before = (speaker: string) => ({ ...h, entries: [{ ...h.entries.at(-1)!, ref: "hist:x:h0", messageId: "m0", speaker, text: "Olá!", current: false }, h.entries.at(-1)!] }) as typeof h;
      const turnOf = async (speaker: string, context: ReturnType<typeof ctx>) => {
        const p = fakeProvider((n) => (n === 1 ? okJson(v6({ reply: "Olá! Que bom receber a mensagem de vocês.", intents: ["other"], groundedOn: [] })) : CALAR));
        const r = await generateGuestAiTurn(REQ, deps(p, { ports: ports({ loadContext: async () => context, loadHistory: async () => before(speaker) }) }));
        return r.status === "stored" ? r.result?.bareAckWithoutQuestion : undefined;
      };
      expect(await turnOf("legacy_ai", request(null))).toBe(false);
      expect(await turnOf("team", request(null))).toBe(false);
      expect(await turnOf("system", request(null))).toBe(true);
      expect(await turnOf("legacy_ai", request("reservation_request", "pending"))).toBe(true);
    });
    it("cortesia pura num pedido também é calada na hora", async () => {
      expect(await go("Ok, obrigado", request("reservation_request"), CALAR)).toMatchObject({ silent: true });
    });
  });
  it("disjuntor (10/11/2026): 3ª reivindicação da mesma mensagem ⇒ falha encerrada, NENHUMA chamada ao modelo", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p);
    // simula o banco re-reivindicando uma geração órfã ("generating" há >90 s) pela 3ª vez
    d.store.claim = async (i: TurnClaimInput) => {
      d.store.claims.push(i);
      d.store.rows.set(`${i.conversationId}:${i.triggerMessageId}`, { id: "s-9", state: "generating", attempt: 3 });
      return { kind: "claimed" as const, suggestionId: "s-9", attempt: 3, reclaimed: true };
    };
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toEqual({ status: "stored", suggestionId: "s-9", state: "generation_failed", code: "retry_circuit_open" });
    expect(p.calls).toBe(0);
    expect(d.store.only().result).toMatchObject({ outcomeCode: "retry_circuit_open", gateway: { costUsd: 0 } });
  });
  it("disjuntor: a 2ª reivindicação (uma recuperação) ainda gera normalmente", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p);
    d.store.claim = async (i: TurnClaimInput) => {
      d.store.claims.push(i);
      d.store.rows.set(`${i.conversationId}:${i.triggerMessageId}`, { id: "s-8", state: "generating", attempt: 2 });
      return { kind: "claimed" as const, suggestionId: "s-8", attempt: 2, reclaimed: true };
    };
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(p.calls).toBe(1);
  });
  it("resposta válida ⇒ sugestão DISPONÍVEL com texto, intenção, contexto e custo; uma única chamada ao provedor", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p);
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", suggestionId: "s-1", state: "available", code: null });
    expect(p.calls).toBe(1);
    const res = d.store.only().result!;
    expect(res.text).toBe("O check-in começa às 15h, no horário do imóvel.");
    expect(res.intents).toEqual(["informational_query"]);
    expect(res.outcomeKind).toBe("reply");
    expect(res.context).toMatchObject({
      reservationLinked: true,
      historyMessages: 1,
      credentialPolicy: "deny",
      humanInCommand: false,
    });
    expect(res.context.stayPhase).toBeTruthy();
    expect(res.gateway.modelId).toBe(GUEST_AI_RESERVE_MODEL);
    expect(res.gateway.inputTokens).toBe(900);
    expect(res.gateway.costUsd).toBeGreaterThan(0);
    // reivindicação com os tetos aprovados e a identidade do TURNO validado (nunca do pedido)
    expect(d.store.claims[0]).toMatchObject({
      tenantId: "t1",
      propertyId: "p1",
      conversationId: CONV,
      dailyCostLimitUsd: 2.5, // padrão por anúncio desde 02/12/2026
      turnCostCeilingUsd: 1,
    });
  });

  it("modo autônomo (slot, 10/11/2026): não depende da chave nem da lista da IA e devolve o resultado gravado", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p, { env: {} });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available", result: { text: "O check-in começa às 15h, no horário do imóvel.", handoffNeeded: false } });
    expect(p.calls).toBe(1);
  });

  it("idempotência: a mesma mensagem pedida duas vezes (canal + tela) e em paralelo ⇒ UMA geração", async () => {
    const p = fakeProvider(okJson(v6()));
    const store = new MemoryTurnStore();
    const [a, b, c] = await Promise.all([
      generateGuestAiTurn(REQ, deps(p, { store })),
      generateGuestAiTurn(REQ, deps(p, { store })),
      generateGuestAiTurn(REQ, deps(p, { store })),
    ]);
    expect([a, b, c].filter((x) => x.status === "stored")).toHaveLength(1);
    expect([a, b, c].filter((x) => x.status === "exists")).toHaveLength(2);
    expect(p.calls).toBe(1);
    const again = await generateGuestAiTurn(REQ, deps(p, { store }));
    expect(again.status).toBe("exists");
    expect(p.calls).toBe(1);
  });

  it("execução repetida acompanha a que já gera e devolve o estado final (17/11/2026)", async () => {
    const p = fakeProvider(okJson(v6()));
    const store = new MemoryTurnStore();
    const [a, b] = await Promise.all([
      generateGuestAiTurn(REQ, deps(p, { store })),
      generateGuestAiTurn(REQ, deps(p, { store, existsPollMs: 5 })),
    ]);
    const dup = [a, b].find((x) => x.status === "exists") as { status: "exists"; state: string };
    expect(dup.state).toBe("available");
  });

  it("rajada antes da rede (01/12/2026): mensagem nova chega durante o preparo ⇒ nenhuma chamada ao modelo, slot em silêncio", async () => {
    const p = fakeProvider(okJson(v6()));
    const store = new MemoryTurnStore();
    let checks = 0;
    // 1ª conferência (entrada) não vê nada; a do momento da rede já vê a mensagem nova
    const d = deps(p, { store, checkNewerGuestMessage: async () => (++checks === 1 ? "none" : "newer") });
    expect(await generateGuestAiTurn(REQ, d)).toEqual({
      status: "skipped",
      code: "superseded_by_newer_message",
      detail: null,
    });
    expect(p.calls).toBe(0);
    expect(checks).toBeGreaterThanOrEqual(2);
    // o turno não fica "gerando": registro fechado, sem custo (a reivindicação da mensagem nova o marca substituído)
    const row = store.only();
    expect(row.state).toBe("generation_failed");
    expect(row.result?.outcomeCode).toBe("superseded");
    expect(row.result?.gateway.costUsd).toBe(0);
  });

  it("rajada antes da rede: leitura incerta no momento da rede ⇒ gera normalmente", async () => {
    const p = fakeProvider(okJson(v6()));
    let checks = 0;
    const d = deps(p, { checkNewerGuestMessage: async () => (++checks === 1 ? "none" : "unknown") });
    expect((await generateGuestAiTurn(REQ, d)).status).toBe("stored");
    expect(p.calls).toBeGreaterThan(0);
  });

  it("rajada: com mensagem mais nova do hóspede, esta é dispensada (a mais nova responde ao conjunto); incerto ⇒ gera", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p, { checkNewerGuestMessage: async () => "newer" });
    expect(await generateGuestAiTurn(REQ, d)).toEqual({
      status: "skipped",
      code: "superseded_by_newer_message",
      detail: null,
    });
    expect(p.calls).toBe(0);
    expect(d.store.claims).toHaveLength(0);
    for (const v of ["none", "unknown"] as const) {
      const p2 = fakeProvider(okJson(v6()));
      expect(
        (await generateGuestAiTurn(REQ, deps(p2, { checkNewerGuestMessage: async () => v })))
          .status,
      ).toBe("stored");
    }
  });

  it("teto diário POR ANÚNCIO (15/11/2026; padrão US$ 2,50 desde 02/12/2026): sem variável ou inválida ⇒ US$ 2,50; válida ⇒ respeitada até US$ 50", async () => {
    expect(TURN_DEFAULT_LISTING_DAILY_COST_USD).toBe(2.5);
    expect(turnListingDailyCostUsd({})).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "" })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "   " })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "0" })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "-1" })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "abc" })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "Infinity" })).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "5" })).toBe(5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "0.25" })).toBe(0.25);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "300" })).toBe(50);
    // sem variável: o teto de US$ 2,50 vai ao banco e bloqueia o gasto alto (nenhuma chamada ao modelo)
    {
      const p = fakeProvider(okJson(v6()));
      const store = new MemoryTurnStore();
      store.spentUsd = 50;
      const d = deps(p, { store, env: {} });
      expect((await generateGuestAiTurn(REQ, d)).status).toBe("daily_budget_exceeded");
      expect(store.claims[0]).toMatchObject({ dailyCostLimitUsd: 2.5 });
      expect(p.calls).toBe(0);
    }
    // sem variável e abaixo do teto padrão ⇒ gera normalmente
    {
      const p = fakeProvider(okJson(v6()));
      const store = new MemoryTurnStore();
      store.spentUsd = 0;
      const d = deps(p, { store, env: {} });
      expect((await generateGuestAiTurn(REQ, d)).status).toBe("stored");
      expect(store.claims[0]).toMatchObject({ dailyCostLimitUsd: 2.5 });
    }
    // com teto configurado: atingido ⇒ nenhuma chamada
    {
      const p = fakeProvider(okJson(v6()));
      const store = new MemoryTurnStore();
      store.spentUsd = 0.9;
      const d = deps(p, {
        store,
        env: { GUEST_AI_LISTING_DAILY_COST_USD: "1" },
      });
      expect((await generateGuestAiTurn(REQ, d)).status).toBe("daily_budget_exceeded");
      expect(p.calls).toBe(0);
    }
  });

  it("escopo recusado no backend (mensagem de outra conversa, outro tenant) ⇒ nada é reivindicado", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p, {
      validateTurnScope: async () => {
        throw new GuestAiScopeError("tenant_mismatch");
      },
    });
    expect(await generateGuestAiTurn(REQ, d)).toEqual({
      status: "skipped",
      code: "scope_refused",
      detail: "tenant_mismatch",
    });
    expect(d.store.claims).toHaveLength(0);
    expect(p.calls).toBe(0);
  });

  it("mensagem mais nova do hóspede chegou durante a geração ⇒ a sugestão antiga NÃO chama o Gateway", async () => {
    const p = fakeProvider(okJson(v6()));
    const store = new MemoryTurnStore();
    store.stateOverride = "superseded";
    const r = await generateGuestAiTurn(REQ, deps(p, { store }));
    expect(p.calls).toBe(0);
    expect(r.status).toBe("stored");
    expect(store.only().result).toMatchObject({
      state: "generation_failed",
      outcomeCode: "superseded",
    });
  });

  it.each<[string, ProviderOutcome, string]>([
    [
      "provedor indisponível (5xx)",
      {
        kind: "error",
        error: { code: "provider_unavailable", retryable: true, httpStatus: 503 },
        usage: null,
        requestId: null,
      } as ProviderOutcome,
      "provider_unavailable",
    ],
    [
      "limite de requisições (429)",
      {
        kind: "error",
        error: { code: "rate_limited", retryable: true, httpStatus: 429 },
        usage: null,
        requestId: null,
      } as ProviderOutcome,
      "rate_limited",
    ],
    [
      "400 de formato JSON (Titular e Reserva recusam)",
      {
        kind: "error",
        error: { code: "json_format_rejected", retryable: false, httpStatus: 400 },
        usage: null,
        requestId: null,
      } as ProviderOutcome,
      "json_format_rejected",
    ],
    [
      "erro de autenticação do provedor",
      {
        kind: "error",
        error: { code: "auth", retryable: false, httpStatus: 401 },
        usage: null,
        requestId: null,
      } as ProviderOutcome,
      "auth",
    ],
  ])("%s ⇒ falha de geração com o código do Gateway; nenhum texto", async (_n, outcome, code) => {
    const p = fakeProvider(outcome);
    const d = deps(p);
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "generation_failed" });
    const res = d.store.only().result!;
    expect(res.text).toBeNull();
    expect(res.gateway.error).toBe(code);
    expect(res.outcomeKind).toBe("technical_error");
  });

  it("resposta inválida (não-JSON / fora do contrato) ⇒ recusada pela cadeia; nada vira sugestão", async () => {
    const notJson = fakeProvider({
      kind: "ok",
      text: "Claro! O check-in é às 15h.",
      finishReason: "stop",
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      requestId: null,
    });
    const d1 = deps(notJson);
    await generateGuestAiTurn(REQ, d1);
    expect(d1.store.only().result).toMatchObject({ state: "generation_failed", text: null });
    const wrongShape = fakeProvider(okJson({ resposta: "oi" }));
    const d2 = deps(wrongShape);
    await generateGuestAiTurn(REQ, d2);
    expect(d2.store.only().result).toMatchObject({
      state: "generation_failed",
      text: null,
      outcomeKind: "refused",
    });
  });

  it("timeout do provedor ⇒ falha de geração dentro do prazo (o atendimento humano não espera)", async () => {
    const p = fakeProvider(() => new Promise<ProviderOutcome>(() => {}));
    const d = deps(p, { deadlineMs: 1_500 });
    const t0 = Date.now();
    const r = await generateGuestAiTurn(REQ, d);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(r).toMatchObject({ status: "stored", state: "generation_failed" });
    expect(d.store.only().result!.text).toBeNull();
  }, 20_000);

  it("D9 · promessa de ENTRADA ANTECIPADA sem autorização formal ⇒ recusada (nunca vira sugestão)", async () => {
    const early = v6({
      reply: "Pode entrar às 10h.",
      commitments: ["entrada às 10h"],
      commitmentKinds: ["early_checkin"],
      groundedOn: ["ctx:entrada_antecipada"],
    });
    const d = deps(fakeProvider(okJson(early)));
    await generateGuestAiTurn(REQ, d);
    const res = d.store.only().result!;
    expect(res.state).toBe("generation_failed");
    expect(res.text).toBeNull();
    expect(res.outcomeCode).toMatch(/^semantic_block/);
    expect(res.warnings).toContain("unauthorized_commitment");
  });

  it("D9 · credencial no contexto ⇒ a cadeia recusa ANTES do Gateway (o modelo nunca recebe senha)", async () => {
    const p = fakeProvider(okJson(v6()));
    const leaky = ctx({ credentials: { lockCode: SECRET_CANARY } } as never);
    const d = deps(p, { ports: ports({ loadContext: async () => leaky }) });
    await generateGuestAiTurn(REQ, d);
    expect(p.calls).toBe(0);
    expect(d.store.only().result).toMatchObject({
      state: "generation_failed",
      outcomeKind: "refused",
      text: null,
    });
  });

  it("D9 · o prompt enviado ao provedor tem a decisão D9 e nenhuma credencial", async () => {
    let seen = "";
    const p = fakeProvider(okJson(v6()));
    const orig = p.complete.bind(p);
    p.complete = async (req: ProviderRequest, s?: AbortSignal) => {
      seen = req.messages.map((m) => llmMessageText(m.content)).join("\n");
      return orig(req as never, s as never);
    };
    await generateGuestAiTurn(REQ, deps(p));
    expect(seen).toContain("politica_d9");
    expect(seen).not.toContain(SECRET_CANARY);
    expect(seen).not.toMatch(/lock_code|gate_code|wifi_password|pin_code/);
  });

  it("resposta + encaminhamento leva o que a equipe precisa fazer ao chamado (caso Nailton, 18/11/2026)", () => {
    const audit = { decision: null, checks: { unknownFacts: 0, sourceConflicts: 0, senderIdentity: null, dossierScope: "ok", credentialPolicy: "deny" } } as never;
    const situation = { humanAction: { needed: true, urgency: "normal" }, existingCase: "none", emergency: false, intents: ["other"] };
    const out = projectOutcome(
      { kind: "reply", text: "Perfeito, Nailton!", strategy: "answer_and_handoff", situation, audit, decision: { handoff: { needed: true, question: "Combinar a entrega presencial das chaves", urgency: "normal" } } } as never,
      { surface: "airbnb", humanInCommand: false, reservationLinked: true },
    );
    expect(out.internalQuestion).toBe("Combinar a entrega presencial das chaves");
  });
  it("marca do guia ([[info:…]]/[[tag:…]]) segue gravada até o slot, que a resolve com a D9 (outbound-text.ts)", async () => {
    const audit = {
      decision: null,
      checks: {
        unknownFacts: 0,
        sourceConflicts: 0,
        senderIdentity: null,
        dossierScope: "ok",
        credentialPolicy: "deny",
      },
    } as never;
    const situation = {
      humanAction: { needed: false, urgency: null },
      existingCase: "none",
      emergency: false,
      intents: ["informational_query"],
    };
    const tagged = projectOutcome(
      { kind: "reply", text: "As regras estão em [[info:house-rules]].", strategy: "answer", situation, audit } as never,
      { surface: "guide_chat", humanInCommand: false, reservationLinked: true },
    );
    expect(tagged).toMatchObject({ state: "available", outcomeKind: "reply" });
    expect(tagged.text).toContain("[[info:house-rules]]");
    const ok = projectOutcome(
      {
        kind: "reply",
        text: "As regras estão no guia, na seção da casa.",
        strategy: "answer",
        situation,
        audit,
      } as never,
      { surface: "guide_chat", humanInCommand: false, reservationLinked: true },
    );
    expect(ok).toMatchObject({
      state: "available",
      text: "As regras estão no guia, na seção da casa.",
    });
  });

  it("equipe no comando (IA pausada) ⇒ a sugestão AINDA é gerada para a equipe, com aviso — o veto é do envio autônomo", async () => {
    const d = deps(fakeProvider(okJson(v6())), {
      loadOwnership: async () =>
        ownershipRow({ status: "assigned", assigned_to: "u1", ai_paused: true }),
    });
    await generateGuestAiTurn(REQ, d);
    const res = d.store.only().result!;
    expect(res.state).toBe("available");
    expect(res.context.humanInCommand).toBe(true);
    expect(res.warnings).toContain("human_in_command");
  });

  it("silêncio do modelo ⇒ sem sugestão (nada a enviar)", async () => {
    const d = deps(fakeProvider(okJson(silence())));
    await generateGuestAiTurn(REQ, d);
    expect(d.store.only().result).toMatchObject({
      state: "no_suggestion",
      text: null,
      outcomeKind: "silence",
    });
  });

  it("falha inesperada em uma porta ⇒ técnica e fail-closed (sem texto; a linha não fica 'gerando')", async () => {
    const d = deps(fakeProvider(okJson(v6())), {
      ports: ports({
        loadHistory: async () => {
          throw new Error("boom com dado do hóspede");
        },
      }),
    });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "generation_failed" });
    expect(d.store.only().state).toBe("generation_failed");
    expect(JSON.stringify(d.store.only().result)).not.toContain("dado do hóspede");
  });
});

describe("IA · gerador (limites próprios sobre o Gateway)", () => {
  const prompt = {
    system: "s",
    messages: [{ role: "user" as const, content: "olá" }],
    sourceIds: null,
    promptVersion: "x",
  };
  it("custo por turno acima do teto ⇒ bloqueia antes da rede", async () => {
    const p = fakeProvider(okJson(v6()));
    const g = createTurnGenerator({ cost: TEST_COST,
      modelId: GUEST_AI_DEFAULT_MODEL,
      maxOutputTokens: 1536,
      reasoningEffort: "low",
      remainingMs: () => 10_000,
      beforeNetwork: async () => true,
      traceId: "t",
      maxTurnCostUsd: 0.000001,
      provider: p,
      log: () => {},
    });
    await expect(g.generate(prompt, new AbortController().signal)).rejects.toMatchObject({
      code: "budget_turn_exceeded",
    });
    expect(p.calls).toBe(0);
  });
  it("uma chamada por geração; prazo esgotado e modelo fora do registro bloqueiam antes da rede", async () => {
    const p = fakeProvider(okJson(v6()));
    const mk = (over: Record<string, unknown> = {}) =>
      createTurnGenerator({ cost: TEST_COST,
        modelId: GUEST_AI_DEFAULT_MODEL,
        maxOutputTokens: 512,
        reasoningEffort: "low",
        remainingMs: () => 10_000,
        beforeNetwork: async () => true,
        traceId: "t",
        provider: p,
        log: () => {},
        ...over,
      });
    const g = mk();
    await g.generate(prompt, new AbortController().signal);
    await expect(g.generate(prompt, new AbortController().signal)).rejects.toBeInstanceOf(
      TurnGeneratorStop,
    );
    await expect(
      mk({ remainingMs: () => 0 }).generate(prompt, new AbortController().signal),
    ).rejects.toMatchObject({ code: "deadline_expired" });
    await expect(
      mk({ modelId: "nao/existe" }).generate(prompt, new AbortController().signal),
    ).rejects.toMatchObject({ code: "model_unregistered" });
    expect(p.calls).toBe(1);
  });
  it("limite superior de tokens de entrada: bytes UTF-8 + moldura; prompt ilegível ⇒ 0", () => {
    expect(turnInputTokenBound(prompt)).toBe(1 + 4 + 64 + 16 * 2); // "olá" = 4 bytes UTF-8
    expect(
      turnInputTokenBound({ ...prompt, messages: [{ role: "user", content: 1 as never }] }),
    ).toBe(0);
  });
  it("modelo: só do registro; padrão da IA é o Gemini Flash (10/11/2026)", () => {
    expect(turnModelId({})).toBe(GUEST_AI_RESERVE_MODEL);
    expect(turnModelId({ GUEST_AI_MODEL: "openai/gpt-6-astra" })).toBe("openai/gpt-6-astra");
    // modelo aposentado/desconhecido ⇒ volta ao Flash
    expect(turnModelId({ GUEST_AI_MODEL: "google/gemini-3.1-flash-lite" })).toBe(GUEST_AI_RESERVE_MODEL);
    expect(turnModelId({ GUEST_AI_MODEL: "x/y" })).toBe(GUEST_AI_RESERVE_MODEL);
  });
});

describe("IA · porta fechada, adaptador e disparo", () => {
  it("a porta recusa qualquer RPC fora da lista fechada sem chamar o cliente", async () => {
    const rpc = vi.fn(async () => ({ data: { result: "x" }, error: null }));
    const port = turnRpcFrom({ rpc } as never);
    expect(await port.call("guest_ai_edit_turn" as never, {})).toEqual({
      data: null,
      error: { code: "turn_rpc_not_allowed" },
    });
    expect(await port.call("shadow_trip" as never, {})).toEqual({
      data: null,
      error: { code: "turn_rpc_not_allowed" },
    });
    expect(rpc).not.toHaveBeenCalled();
    const ac = new AbortController();
    ac.abort();
    expect(
      await turnRpcFrom({ rpc } as never, ac.signal).call("guest_ai_purge_turns", {}),
    ).toEqual({ data: null, error: { code: "aborted" } });
  });
  it("adaptador: respostas fora do vocabulário ⇒ erro (fail-closed)", async () => {
    const st = (data: unknown, error: unknown = null) =>
      createTurnStore({ call: async () => ({ data, error }) });
    const claimIn = {
      tenantId: "t",
      propertyId: "p",
      conversationId: "c",
      triggerMessageId: "m",
      surface: "airbnb",
      dailyCostLimitUsd: 2.5, // padrão por anúncio desde 02/12/2026
      turnCostCeilingUsd: 1,
    };
    expect(
      await st({
        result: "claimed",
        suggestion_id: "s",
        generation_attempts: 2,
        reclaimed: true,
      }).claim(claimIn),
    ).toEqual({ kind: "claimed", suggestionId: "s", attempt: 2, reclaimed: true });
    expect(
      await st({ result: "exists", suggestion_id: "s", state: "available" }).claim(claimIn),
    ).toEqual({ kind: "exists", suggestionId: "s", state: "available" });
    expect(await st({ result: "invalid", reason: "scope" }).claim(claimIn)).toEqual({
      kind: "invalid",
      reason: "scope",
    });
    expect(await st({ result: "weird" }).claim(claimIn)).toEqual({ kind: "error" });
    expect(await st(null, { message: "x" }).claim(claimIn)).toEqual({ kind: "error" });
    expect(await st({ result: "claimed" }).claim(claimIn)).toEqual({ kind: "error" });
    expect(await st({ state: "generating", generation_attempts: 1 }).state("s")).toEqual({
      state: "generating",
      attempt: 1,
    });
    const resIn: TurnResultInput = {
      suggestionId: "s",
      attempt: 1,
      state: "available",
      text: "t",
      internalQuestion: null,
      intents: [],
      strategy: null,
      handoffNeeded: false,
      handoffUrgency: null,
      outcomeKind: "reply",
      outcomeCode: null,
      warnings: [],
      context: {
        stayPhase: null,
        reservationLinked: null,
        historyMessages: null,
        dossierEntries: null,
        credentialPolicy: null,
        senderIdentity: null,
        humanInCommand: null,
      },
      gateway: {
        modelId: null,
        inputTokens: null,
        outputTokens: null,
        costUsd: 0,
        latencyMs: null,
        error: null,
      },
    };
    expect(await st({ result: "stale" }).store(resIn)).toEqual({ kind: "stale" });
    expect(await st({ result: "stored" }).store(resIn)).toEqual({ kind: "stored" });
    expect(await st({ result: "nope" }).store(resIn)).toEqual({ kind: "error" });
  });
  it("projeção do desfecho: só vocabulários fechados; urgência/alerta e pergunta interna", () => {
    const audit = {
      decision: null,
      checks: {
        unknownFacts: 0,
        sourceConflicts: 0,
        senderIdentity: null,
        dossierScope: "ok",
        credentialPolicy: "deny",
      },
    } as never;
    const alert = projectOutcome(
      {
        kind: "urgent_internal_alert",
        situation: {
          humanAction: { needed: true, urgency: "high" },
          existingCase: "none",
          emergency: true,
          intents: ["emergency"],
        },
        audit,
      } as never,
      { surface: "whatsapp", humanInCommand: true, reservationLinked: false },
    );
    expect(alert).toMatchObject({
      state: "no_suggestion",
      handoffNeeded: true,
      handoffUrgency: "high",
    });
    expect(alert.warnings).toEqual(
      expect.arrayContaining([
        "emergency",
        "handoff_recommended",
        "human_in_command",
        "reservation_not_linked",
      ]),
    );
    const ask = projectOutcome(
      {
        kind: "human_action",
        question: "Confirmar troca de toalhas?",
        situation: {
          humanAction: { needed: true, urgency: "normal" },
          existingCase: "none",
          emergency: false,
          intents: ["operational_request"],
        },
        audit,
      } as never,
      { surface: "guide_chat", humanInCommand: false, reservationLinked: true },
    );
    expect(ask).toMatchObject({
      state: "no_suggestion",
      internalQuestion: "Confirmar troca de toalhas?",
    });
    for (const w of [...alert.warnings, ...ask.warnings]) expect(TURN_WARNINGS).toContain(w);
    expect(TURN_STATES).toContain(alert.state);
  });
});

describe("IA · isolamento estático (a IA nunca envia)", () => {
  const DIR = pathMod.resolve(__dirname, "..", "turn");
  const files = readdirSync(DIR).map((n) => pathMod.join(DIR, n));
  const noComments = (f: string) =>
    readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  it("turn/ não referencia rotina de envio, provedor de canal, push, escrita de mensagem nem o slot", () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files) {
      const c = noComments(f);
      expect(c, f).not.toMatch(
        /deliverToAirbnbThread|sendChannexThreadMessage|sinch|sendHumanMessageToConversation|sendWhatsapp|handoff\.(server|functions)|whatsapp\.(server|functions)|sendHandoffPush|sendGuestReplyPush|sendPushToGuest/i,
      );
      expect(c, f).not.toMatch(/\.(insert|update|upsert|delete)\s*\(/);
      expect(c, f).not.toMatch(/slot\.server|requestGuestAiReply/);
      expect(c, f).not.toMatch(/supabaseAdmin|integrations\/supabase/);
    }
  });
  it("slot.server.ts: desligado devolve null; ligado usa a cadeia da IA (import dinâmico)", async () => {
    const slot = readFileSync(pathMod.resolve(__dirname, "..", "slot.server.ts"), "utf8");
    expect(slot).toMatch(/import\("@\/lib\/guest-ai\/turn\/generate\.server"\)/);
    const { requestGuestAiReply } = await import("@/lib/guest-ai/slot.server");
    await expect(
      requestGuestAiReply({ surface: "airbnb", conversationId: "c", messageId: "m" }, { env: {} }),
    ).resolves.toBeNull();
  });
});

describe("IA · visão (fotos do hóspede na cadeia real)", () => {
  const IMG = "data:image/jpeg;base64,/9j/AAAA";
  const withImage = () =>
    history("A fechadura está assim, o que faço?", [
      { role: "user", sender_type: "guest", attachment_type: "image", content: "" },
    ]);
  const imageEntry = () => {
    const h = withImage();
    if (h.status !== "available") throw new Error("histórico indisponível");
    return { h, e: h.entries.find((x) => x.media?.kind === "image")! };
  };
  const capture = () => {
    const seen: ProviderRequest[] = [];
    const p = fakeProvider(okJson(v6()));
    const orig = p.complete.bind(p);
    p.complete = async (req: ProviderRequest, s?: AbortSignal) => {
      seen.push(req);
      return orig(req as never, s as never);
    };
    return { p, seen };
  };
  const imageParts = (req: ProviderRequest) =>
    req.messages.flatMap((m) =>
      typeof m.content === "string" ? [] : m.content.filter((x) => x.type === "image_url"),
    );

  it("foto do hóspede no histórico ⇒ vai ao modelo como `image_url`, legendada com o id citável da mensagem", async () => {
    const { h, e } = imageEntry();
    const { p, seen } = capture();
    let calls = 0;
    const d = deps(p, {
      ports: ports({ loadHistory: async () => h }),
      loadImages: async () => {
        calls += 1;
        return [
          {
            status: "loaded",
            messageId: e.messageId,
            at: e.at,
            dataUrl: IMG,
            width: 800,
            height: 600,
            bytes: 1000,
            tokenBound: 1_120,
          },
        ];
      },
    });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(calls).toBe(1);
    expect(imageParts(seen[0]!)).toEqual([{ type: "image_url", image_url: { url: IMG } }]);
    expect(seen[0]!.messages.map((m) => llmMessageText(m.content)).join("\n")).toContain(
      `Foto 1 — mensagem ${e.ref}`,
    );
  });

  it("sem foto no histórico ⇒ nenhuma consulta de imagem; prompt só texto", async () => {
    const { p, seen } = capture();
    let calls = 0;
    const d = deps(p, { loadImages: async () => ((calls += 1), []) });
    await generateGuestAiTurn(REQ, d);
    expect(calls).toBe(0);
    expect(seen[0]!.messages.every((m) => typeof m.content === "string")).toBe(true);
  });

  it("falha ao carregar a foto ⇒ sugestão gerada mesmo assim, com `[imagem não carregada]` no prompt", async () => {
    const { p, seen } = capture();
    const d = deps(p, {
      ports: ports({ loadHistory: async () => withImage() }),
      loadImages: async () => {
        throw new Error("storage fora");
      },
    });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(imageParts(seen[0]!)).toEqual([]);
    expect(seen[0]!.messages.map((m) => llmMessageText(m.content)).join("\n")).toContain(
      "[imagem não carregada]",
    );
  });

  it("foto com falha de leitura (`failed`) ⇒ aviso com o id citável; nenhuma imagem enviada", async () => {
    const { h, e } = imageEntry();
    const { p, seen } = capture();
    const d = deps(p, {
      ports: ports({ loadHistory: async () => h }),
      loadImages: async () => [
        { status: "failed", messageId: e.messageId, at: e.at, reason: "download_failed" },
      ],
    });
    await generateGuestAiTurn(REQ, d);
    expect(imageParts(seen[0]!)).toEqual([]);
    expect(seen[0]!.messages.map((m) => llmMessageText(m.content)).join("\n")).toContain(
      `[imagem não carregada] — mensagem ${e.ref}`,
    );
  });
});

describe("IA · memória do hóspede recorrente na cadeia real", () => {
  const capture = () => {
    const seen: ProviderRequest[] = [];
    const p = fakeProvider(okJson(v6()));
    const orig = p.complete.bind(p);
    p.complete = async (req: ProviderRequest, s?: AbortSignal) => {
      seen.push(req);
      return orig(req as never, s as never);
    };
    return { p, seen };
  };
  const text = (req: ProviderRequest) =>
    req.messages.map((m) => llmMessageText(m.content)).join("\n");

  it("hóspede recorrente ⇒ o prompt leva o bloco do perfil com estadias e preferências", async () => {
    const { p, seen } = capture();
    const d = deps(p, {
      ports: ports({
        loadGuestProfile: async () => ({
          status: "found",
          via: "ota",
          stayCount: 2,
          lastStayCheckout: "2026-05-10",
          notes: [{ categoria: "preferencia", texto: "Pede travesseiros extras" }],
        }),
      }),
    });
    expect(await generateGuestAiTurn(REQ, d)).toMatchObject({
      status: "stored",
      state: "available",
    });
    const t = text(seen[0]!);
    expect(t).toContain("<perfil_do_hospede>");
    expect(t).toContain('"status":"recorrente"');
    expect(t).toContain("Pede travesseiros extras");
  });

  it("falha ao ler o perfil ⇒ sugestão gerada mesmo assim, perfil `indisponivel`", async () => {
    const { p, seen } = capture();
    const d = deps(p, {
      ports: ports({
        loadGuestProfile: async () => {
          throw new Error("tabela ausente");
        },
      }),
    });
    expect(await generateGuestAiTurn(REQ, d)).toMatchObject({
      status: "stored",
      state: "available",
    });
    expect(text(seen[0]!)).toContain('"status":"indisponivel"');
  });

  it("sem porta de perfil (comportamento anterior) ⇒ nenhum bloco de perfil", async () => {
    const { p, seen } = capture();
    await generateGuestAiTurn(REQ, deps(p));
    const user = seen[0]!.messages
      .filter((m) => m.role === "user")
      .map((m) => llmMessageText(m.content))
      .join("\n");
    expect(user).not.toContain("<perfil_do_hospede>");
  });
});

describe("Uma cabeça só: o marco vem da resposta (caso Vânia, 11/11/2026)", () => {
  const abstain = { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [], milestoneAbstain: "context_unclear" };
  const inStay: TurnGenerateDeps["ports"] = (_t, _db, meta) => ({
    ...ports()!(_t, _db, meta),
    loadContext: async () => ctx({ phase: "in_stay", stay: { ...ctx().guest.stay!, phase: "in_stay" } }),
  });
  const withMilestone = () =>
    v6({
      intents: ["departure_confirmation", "acknowledgment"],
      hospitalityMilestone: { kind: "checkout_confirmed", evidence: [currentRef()] },
      milestoneQuote: "Qual é o horário do check-in?",
    });

  it("a saída reconhecida pela resposta vai à política, mesmo que um leitor separado se abstivesse", async () => {
    const decisions: unknown[] = [];
    const ops = vi.fn(async (i: { decision: unknown }) => {
      decisions.push(i.decision);
      return { status: "done" };
    });
    const extract = vi.fn(async () => abstain as never);
    const noAdvance = vi.fn(async () => undefined);
    const p = fakeProvider(okJson(withMilestone()));
    const r = await generateGuestAiTurn(
      REQ,
      deps(p, { ops: ops as never, opsNoAdvance: noAdvance as never, extractOps: extract, ports: inStay }),
    );
    expect(r.status).toBe("stored");
    expect(extract).not.toHaveBeenCalled();
    expect(ops).toHaveBeenCalledTimes(1);
    expect(decisions[0]).toMatchObject({ hospitalityMilestone: { kind: "checkout_confirmed" } });
    expect(noAdvance).not.toHaveBeenCalled();
  });

  it("resposta sem decisão validada ⇒ o leitor de reserva entra e o motivo dele fica na auditoria", async () => {
    const ops = vi.fn(async () => ({ status: "no_signal" }));
    const extract = vi.fn(async () => abstain as never);
    const noAdvance = vi.fn(async (_i: unknown) => undefined);
    const p = fakeProvider({ kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null });
    await generateGuestAiTurn(
      REQ,
      deps(p, { ops: ops as never, opsNoAdvance: noAdvance as never, extractOps: extract, ports: inStay }),
    );
    expect(extract).toHaveBeenCalledTimes(1);
    expect(noAdvance.mock.calls[0]![0]).toMatchObject({ code: "reader_abstain_context_unclear" });
  });
});

describe("prazo do turno autônomo (16/11/2026, casos Matheus e Larissa: geração morta sem gravar)", () => {
  // relógio falso: cada chamada ao modelo "gasta" 13 s e devolve uma saída fora do contrato (pede 2ª tentativa)
  const slowWrong = (clock: { t: number }) =>
    fakeProvider(() => {
      clock.t += 13_000;
      return okJson({ resposta: "oi" });
    });

  it("autônomo: com menos de ~14 s restantes NÃO faz a 2ª chamada; grava a falha dentro do prazo", async () => {
    const clock = { t: 1_000_000 };
    const p = slowWrong(clock);
    const d = deps(p, { now: () => clock.t, schedule: () => () => {} });
    const r = await generateGuestAiTurn(REQ, d);
    expect(p.calls).toBe(1);
    expect(r).toMatchObject({ status: "stored", state: "generation_failed" });
  });

});

import type { GenerationTrace } from "@/lib/guest-ai/turn/generate.server";
describe("rastro da geração (16/11/2026, auditoria)", () => {
  it("grava tempo total, tentativas, motivo da nova tentativa e desfecho; só códigos fechados", async () => {
    const clock = { t: 1_000_000 };
    const p = fakeProvider(() => {
      clock.t += 5_000;
      return okJson({ resposta: "oi" });
    });
    const traces: GenerationTrace[] = [];
    const d = deps(p, { now: () => clock.t, schedule: () => () => {}, recordTrace: async (r) => void traces.push(r) });
    await generateGuestAiTurn(REQ, d);
    expect(traces).toHaveLength(1);
    const t = traces[0]!;
    // a IA insiste: até 2 novas tentativas corretivas, a última marcada (diretiva 27/11/2026)
    expect(t.attempts).toBe(3);
    expect(t.retry_reason).toMatch(/^[a-z0-9_ ,]+$/);
    expect(t.retry_reason).toMatch(/ultima_tentativa$/);
    expect(t.total_ms).toBe(15_000);
    expect(t.autonomous).toBe(true);
    expect(t.final_kind).toBe("refused");
  });
  it("falha ao gravar o rastro não derruba a geração", async () => {
    const p = fakeProvider(okJson(v6()));
    const d = deps(p, { recordTrace: async () => { throw new Error("db down"); } });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored" });
  });
});


describe("a IA conduz até o fim (27/11/2026)", () => {
  it("nota da nova tentativa junta os motivos e marca a última, sempre ≤ 200 caracteres e só códigos", async () => {
    const { correctiveRetryNote, MAX_CORRECTIVE_RETRIES } = await import("@/lib/guest-ai/turn/generate.server");
    expect(MAX_CORRECTIVE_RETRIES).toBe(2);
    expect(correctiveRetryNote(["semantic_block a"], false)).toBe("semantic_block a");
    expect(correctiveRetryNote(["semantic_block a", "structural_block b"], true)).toBe("semantic_block a, structural_block b ultima_tentativa");
    const long = correctiveRetryNote(["x".repeat(150), "y".repeat(150)], true);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long).toMatch(/^[a-z_ ,]+ultima_tentativa$/);
  });
  it("a última tentativa pede resposta com o que é fato, sem chamar a equipe à toa", async () => {
    const { buildSystemPrompt } = await import("@/lib/guest-ai/system-prompt");
    const sys = buildSystemPrompt("airbnb", undefined, { retryNote: "semantic_block text_commitment_unclassifiable ultima_tentativa" });
    expect(sys).toMatch(/Esta é a última tentativa: o hóspede não pode ficar sem resposta/);
    expect(sys).toMatch(/não pôde ser usada \(semantic_block text_commitment_unclassifiable\)/);
    const first = buildSystemPrompt("airbnb", undefined, { retryNote: "semantic_block x" });
    expect(first).not.toMatch(/última tentativa/);
  });
});

describe("o teto nunca cala a IA (25/12/2026)", () => {
  const capture = (outcome: Parameters<typeof fakeProvider>[0] = okJson(v6())) => {
    const seen: ProviderRequest[] = [];
    const p = fakeProvider(outcome);
    const orig = p.complete.bind(p);
    p.complete = async (req: ProviderRequest, s?: AbortSignal) => {
      seen.push(req);
      return orig(req as never, s as never);
    };
    return { p, seen };
  };
  // roteiro do tamanho real de produção: acima de 100 mil bytes o Astra não cabe em US$ 1 no pior caso
  const bigHistory = (text: string) => history(text, Array.from({ length: 40 }, () => ({ content: "a".repeat(2_900) })));
  const portsWith = (h: unknown) => ports({ loadHistory: async () => h as never }) as never;

  it.each([
    "Sou oficial da polícia militar e vou visitar imóveis na região",
    "Tem cheiro de gás forte na cozinha",
    "Meu filho se machucou, onde fica o hospital mais próximo?",
    "O apartamento está imundo, quero reembolso e vou cancelar a reserva",
    "Qual a senha do Wi-Fi?",
  ])("nenhuma palavra escolhe o modelo: %s ⇒ principal, com resposta", async (text) => {
    const { p, seen } = capture();
    const d = deps(p, { ports: portsWith(bigHistory(text)) });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_RESERVE_MODEL]);
  });

  it("Astra fixado que não cabe no teto ⇒ o mesmo turno segue no principal e grava o modelo que respondeu", async () => {
    const { p, seen } = capture();
    const d = deps(p, { env: { ...ON, GUEST_AI_MODEL: GUEST_AI_DEFAULT_MODEL }, ports: portsWith(bigHistory("Tem garagem?")) });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_RESERVE_MODEL]);
    expect(d.store.only().result!.gateway.modelId).toBe(GUEST_AI_RESERVE_MODEL);
  });

  it("Astra fixado que cabe no teto ⇒ segue no Astra (a porta continua aberta)", async () => {
    const { p, seen } = capture();
    await generateGuestAiTurn(REQ, deps(p, { env: { ...ON, GUEST_AI_MODEL: GUEST_AI_DEFAULT_MODEL } }));
    expect(seen[0]!.spec.id).toBe(GUEST_AI_DEFAULT_MODEL);
  });

  it("router: nova tentativa iria ao Astra e não cabe ⇒ sai no principal", async () => {
    const early = v6({ reply: "Pode entrar às 10h.", commitments: ["entrada às 10h"], commitmentKinds: ["early_checkin"], groundedOn: ["ctx:entrada_antecipada"] });
    const { p, seen } = capture((n) => (n === 1 ? okJson(early) : okJson(v6())));
    const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
    const d = deps(p, { env: { ...ON, GUEST_AI_ROUTER: "on" }, breaker: new CircuitBreaker({ onEvent: () => {} }), ports: portsWith(bigHistory("Tem garagem?")) });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_RESERVE_MODEL, GUEST_AI_RESERVE_MODEL]);
    // o gasto da 1ª tentativa continua na conta do turno
    expect(d.store.only().result!.gateway.costUsd).toBeGreaterThan(0);
  });

  // Com o teto real (US$ 1) o Astra nem recebe consultas: duas chamadas com o roteiro mínimo já não cabem. O caminho
  // existe para quando o teto, o preço ou o tamanho do roteiro mudarem.
  it("Astra barrado DEPOIS de uma consulta ⇒ o principal refaz a consulta, responde com ela e o gasto fica na conta", async () => {
    ceilingMock.usd = 2;
    try {
      const ask = (inputTokens: number): ProviderOutcome => ({
        kind: "ok",
        text: "",
        finishReason: "tool_calls",
        toolCalls: [
          { id: "c_dist", name: "calculate_property_distance", arguments: JSON.stringify({ destination_address_or_coords: "Rodoviária de Foz do Iguaçu" }) },
        ],
        usage: { inputTokens, outputTokens: 100, totalTokens: inputTokens + 100 },
        requestId: "r-tool",
      });
      // a 1ª chamada (Astra, US$ 10 por milhão) gasta US$ 1,70 de US$ 2: a resposta final dele já não cabe
      const { p, seen } = capture((n) => (n === 1 ? ask(170_000) : n === 2 ? ask(900) : okJson(v6())));
      const d = deps(p, {
        env: { ...ON, GUEST_AI_MODEL: GUEST_AI_DEFAULT_MODEL },
        loadPropertyOrigin: async () => ({ origin: { lat: -25.5, lng: -54.5 }, city: "Foz do Iguaçu", region: "PR", country: "BR" }) as never,
        toolHttp: async () => ({
          ok: true,
          status: 200,
          json: async () => [{ originIndex: 0, destinationIndex: 0, condition: "ROUTE_EXISTS", distanceMeters: 4_200, duration: "600s" }],
        }),
      });
      const r = await generateGuestAiTurn(REQ, d);
      expect(r).toMatchObject({ status: "stored", state: "available" });
      expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_DEFAULT_MODEL, GUEST_AI_RESERVE_MODEL, GUEST_AI_RESERVE_MODEL]);
      // o principal recomeça do pedido original, sem sobra da rodada do Astra, e recebe UM resultado: o da consulta dele
      const results = (i: number) => seen[i]!.messages.filter((m) => m.role === "tool").map((m) => llmMessageText(m.content));
      expect(results(1)).toEqual([]);
      expect(results(2)).toHaveLength(1);
      expect(results(2)[0]).toContain("4200");
      const g = d.store.only().result!.gateway;
      expect(g.modelId).toBe(GUEST_AI_RESERVE_MODEL);
      expect(g.costUsd).toBeGreaterThan(1.7); // o gasto do Astra não some
      expect(g.costUsd).toBeLessThan(2); // e o teto continua valendo para o turno inteiro
    } finally {
      ceilingMock.usd = null;
    }
  });

  it("M7.5.36 2A: cada consulta externa do turno chega ao registro, e registro que falha não muda a resposta", async () => {
    const ask: ProviderOutcome = {
      kind: "ok",
      text: "",
      finishReason: "tool_calls",
      toolCalls: [{ id: "c_dist", name: "calculate_property_distance", arguments: JSON.stringify({ destination_address_or_coords: "Rodoviária de Foz do Iguaçu" }) }],
      usage: { inputTokens: 900, outputTokens: 100, totalTokens: 1_000 },
      requestId: "r-tool",
    };
    // com o teto real o Astra nem recebe consultas (ver o teste anterior); o teto sobe só aqui
    ceilingMock.usd = 2;
    try {
    const { p } = capture((n) => (n === 1 ? ask : okJson(v6())));
    const recorded: Array<{ tool: string; ok: boolean; conversationId: string; suggestionId: string; delivered: boolean }> = [];
    const d = deps(p, {
      env: { ...ON, GUEST_AI_MODEL: GUEST_AI_DEFAULT_MODEL },
      loadPropertyOrigin: async () => ({ origin: { lat: -25.5, lng: -54.5 }, city: "Foz do Iguaçu", region: "PR", country: "BR" }) as never,
      toolHttp: async () => ({ ok: true, status: 200, json: async () => [{ originIndex: 0, destinationIndex: 0, condition: "ROUTE_EXISTS", distanceMeters: 4_200, duration: "600s" }] }),
      recordToolUse: async (i) => {
        recorded.push({ tool: i.tool, ok: i.ok, conversationId: i.conversationId, suggestionId: i.suggestionId, delivered: i.delivered });
        throw new Error("registro fora do ar");
      },
    });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r).toMatchObject({ status: "stored", state: "available" });
    expect(recorded).toEqual([{ tool: "calculate_property_distance", ok: true, conversationId: expect.any(String), suggestionId: expect.any(String), delivered: true }]);
    } finally {
      ceilingMock.usd = null;
    }
  });
});

describe("M7.5.36 2A · consulta registrada mesmo quando o turno acaba sem resposta", () => {
  it("o modelo consulta e a chamada final falha ⇒ o turno não responde, mas a consulta está registrada", async () => {
    ceilingMock.usd = 2;
    try {
      const ask: ProviderOutcome = {
        kind: "ok", text: "", finishReason: "tool_calls",
        toolCalls: [{ id: "c_dist", name: "calculate_property_distance", arguments: JSON.stringify({ destination_address_or_coords: "Rodoviária de Foz do Iguaçu" }) }],
        usage: { inputTokens: 900, outputTokens: 100, totalTokens: 1_000 }, requestId: "r-tool",
      };
      const p = fakeProvider((n: number) => (n === 1 ? ask : ({ kind: "error", code: "provider_unavailable", requestId: "r-x" } as never))) as never;
      const recorded: string[] = [];
      const d = deps(p, {
        env: { ...ON, GUEST_AI_MODEL: GUEST_AI_DEFAULT_MODEL },
        loadPropertyOrigin: async () => ({ origin: { lat: -25.5, lng: -54.5 }, city: "Foz do Iguaçu", region: "PR", country: "BR" }) as never,
        toolHttp: async () => ({ ok: true, status: 200, json: async () => [{ originIndex: 0, destinationIndex: 0, condition: "ROUTE_EXISTS", distanceMeters: 4_200, duration: "600s" }] }),
        recordToolUse: async (i) => void recorded.push(`${i.tool}:${i.delivered}`),
      });
      const r = await generateGuestAiTurn(REQ, d);
      expect(r).not.toMatchObject({ status: "stored", state: "available" });
      expect(recorded).toEqual(["calculate_property_distance:true"]);
    } finally {
      ceilingMock.usd = null;
    }
  });
});

describe("C.2 · Router Elástico na Guest AI (chave GUEST_AI_ROUTER)", () => {
  const ROUTER = { ...ON, GUEST_AI_ROUTER: "on" };
  const capture = (outcome: Parameters<typeof fakeProvider>[0] = okJson(v6())) => {
    const seen: ProviderRequest[] = [];
    const p = fakeProvider(outcome);
    const orig = p.complete.bind(p);
    p.complete = async (req: ProviderRequest, s?: AbortSignal) => {
      seen.push(req);
      return orig(req as never, s as never);
    };
    return { p, seen };
  };
  const withGuestText = (text: string) => {
    const h = history();
    if (h.status !== "available") throw new Error("histórico indisponível");
    const last = h.entries[h.entries.length - 1]!;
    return { ...h, entries: [...h.entries.slice(0, -1), { ...last, text }] };
  };
  const logs = () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((...a: unknown[]) => {
      if (a[0] === "[guest-ai-router]") lines.push(String(a[1]));
    });
    return { lines: () => lines.map((l) => JSON.parse(l) as Record<string, unknown>), restore: () => spy.mockRestore() };
  };
  const openBreaker = async (...vendors: Array<"google" | "openai">) => {
    const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
    const b = new CircuitBreaker({ onEvent: () => {} });
    for (const v of vendors) for (let i = 0; i < 3; i++) b.acquire(v)!.settle("fail");
    return b;
  };

  it("rota inicial ⇒ Gemini também com palavra de incidente; log sem texto, com turnId e tentativa", async () => {
    const l = logs();
    try {
      const { p, seen } = capture();
      const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
      await generateGuestAiTurn(REQ, deps(p, { env: ROUTER, breaker: new CircuitBreaker({ onEvent: () => {} }), ports: ports({ loadHistory: async () => withGuestText("Deu curto-circuito na tomada e saiu fumaça") }) as never }));
      expect(seen[0]!.spec.id).toBe(GUEST_AI_RESERVE_MODEL);
      const [first] = l.lines();
      expect(first).toMatchObject({ attempt: 1, policy: "c2.v1", kind: "inicial", model: GUEST_AI_RESERVE_MODEL, reasonCodes: ["padrao"] });
      expect(typeof first!["turnId"]).toBe("string");
      expect(JSON.stringify(l.lines())).not.toMatch(/curto|fumaça/);
    } finally {
      l.restore();
    }
  });

  it("circuito do Gemini aberto ⇒ Astra (breaker_open:google)", async () => {
    const l = logs();
    try {
      const { p, seen } = capture();
      await generateGuestAiTurn(REQ, deps(p, { env: ROUTER, breaker: await openBreaker("google") }));
      expect(seen[0]!.spec.id).toBe(GUEST_AI_DEFAULT_MODEL);
      expect(l.lines()[0]).toMatchObject({ reasonCodes: ["breaker_open:google"] });
    } finally {
      l.restore();
    }
  });

  it("os dois circuitos abertos ⇒ falha técnica explícita, sem nenhum envio ao provedor", async () => {
    const l = logs();
    try {
      const { p, seen } = capture();
      const breaker = await openBreaker("google", "openai");
      const d = deps(p, { env: ROUTER, breaker });
      const r = await generateGuestAiTurn(REQ, d);
      expect(r).toMatchObject({ status: "stored", state: "generation_failed" });
      expect(seen).toHaveLength(0);
      expect(l.lines()[0]).toMatchObject({ reasonCodes: ["ambos_indisponiveis"] });
    } finally {
      l.restore();
    }
  });

  it("bloqueio corrigível na 1ª tentativa (Gemini) ⇒ a nova tentativa vai ao Astra (AJ-04)", async () => {
    const l = logs();
    try {
      const early = v6({ reply: "Pode entrar às 10h.", commitments: ["entrada às 10h"], commitmentKinds: ["early_checkin"], groundedOn: ["ctx:entrada_antecipada"] });
      const { p, seen } = capture((n) => (n === 1 ? okJson(early) : okJson(v6())));
      const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
      const d = deps(p, { env: ROUTER, breaker: new CircuitBreaker({ onEvent: () => {} }) });
      await generateGuestAiTurn(REQ, d);
      expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_RESERVE_MODEL, GUEST_AI_DEFAULT_MODEL]);
      expect(l.lines()[1]).toMatchObject({ attempt: 2, kind: "nova_tentativa", model: GUEST_AI_DEFAULT_MODEL });
      expect((l.lines()[1]!["reasonCodes"] as string[])[0]).toBe("bloqueio_corrigivel");
    } finally {
      l.restore();
    }
  });

  it("a mesma recusa com a chave desligada repete no Gemini (comportamento anterior)", async () => {
    const early = v6({ reply: "Pode entrar às 10h.", commitments: ["entrada às 10h"], commitmentKinds: ["early_checkin"], groundedOn: ["ctx:entrada_antecipada"] });
    const { p, seen } = capture((n) => (n === 1 ? okJson(early) : okJson(v6())));
    await generateGuestAiTurn(REQ, deps(p));
    expect(seen.map((s) => s.spec.id)).toEqual([GUEST_AI_RESERVE_MODEL, GUEST_AI_RESERVE_MODEL]);
  });

  it("AJ-04: bloqueio de autoridade/segurança nunca escala; compromisso não autorizado é corrigível; D9/guard/escopo fora do retryReason", async () => {
    const { escalatableRefusal, retryReason, GUEST_NEVER_ESCALATE_BLOCKS } = await import("@/lib/guest-ai/turn/generate.server");
    const refused = (code: string, semanticBlocks: string[] = [], structuralBlocks: string[] = []) =>
      ({ kind: "refused", code, stage: "semantic_validation", audit: { semanticBlocks, structuralBlocks } }) as never;
    expect(escalatableRefusal(refused("semantic_block", ["unauthorized_commitment"]))).toBe(true);
    expect(escalatableRefusal(refused("structural_block", [], ["x"]))).toBe(true);
    expect(escalatableRefusal(refused("parse_invalid_json"))).toBe(true);
    for (const b of GUEST_NEVER_ESCALATE_BLOCKS) {
      expect(escalatableRefusal(refused("semantic_block", [b]))).toBe(false);
      expect(escalatableRefusal(refused("semantic_block", ["unauthorized_commitment", b]))).toBe(false);
    }
    expect([...GUEST_NEVER_ESCALATE_BLOCKS].sort()).toEqual(
      ["ambiguous_topic_commitment", "emergency_without_escalation", "output_guard_failed", "output_sensitive_content", "problem_still_open", "protected_topic_second_action"],
    );
    for (const c of ["credentials_present", "guard_blocked", "guard_failed", "guard_ambiguous", "guard_missing", "scope_refused", "ai_paused_by_team", "compose_over_budget"]) {
      expect(retryReason(refused(c))).toBeNull();
      expect(escalatableRefusal(refused(c))).toBe(false);
    }
    expect(escalatableRefusal({ kind: "technical_error", code: "model_call_failed", stage: "generate" } as never)).toBe(false);
  });

  it("credencial no contexto (D9) nunca escala: recusa antes do Gateway", async () => {
    const { p, seen } = capture();
    const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
    const leaky = ctx({ credentials: { lockCode: SECRET_CANARY } } as never);
    await generateGuestAiTurn(REQ, deps(p, { env: ROUTER, breaker: new CircuitBreaker({ onEvent: () => {} }), ports: ports({ loadContext: async () => leaky }) as never }));
    expect(seen).toHaveLength(0);
  });

  it("falha técnica do provedor não escala e conta no circuito do fornecedor, por envio", async () => {
    const { CircuitBreaker } = await import("@/lib/ai-core/router/breaker");
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    const { p, seen } = capture({ kind: "error", error: { code: "provider_unavailable", retryable: true, httpStatus: 503 }, usage: null, requestId: null } as never);
    await generateGuestAiTurn(REQ, deps(p, { env: ROUTER, breaker }));
    // falha técnica nunca escala: nenhum envio ao Astra
    expect(seen.some((s) => s.spec.id === GUEST_AI_DEFAULT_MODEL)).toBe(false);
    expect(seen[0]!.spec.id).toBe(GUEST_AI_RESERVE_MODEL);
    // cada envio ao Gemini contou; com 3 ou mais o circuito do Google abre e o do OpenAI fica como estava
    const googleSends = seen.filter((s) => s.spec.vendor === "google").length;
    expect(googleSends).toBeGreaterThan(0);
    expect(breaker.state("openai")).toBe("closed");
    if (googleSends >= 3) expect(breaker.state("google")).toBe("open");
  });
});

// M7.6.4-F1 · retentativa corretiva do orquestrador com bloqueio monetário (parecer GOV-1 do GPT: prova no fluxo real)
import { fetchFeeAuthorization } from "@/lib/guest-ai/data/fee-facts.server";
describe("M7.6.4-F1 · monetary_unauthorized no orquestrador real (generate.server)", () => {
  const feeDb = {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({
            data: [
              {
                property_id: "p1",
                synced_at: new Date(Date.now() - 3_600_000).toISOString(),
                sync_paused_at: null,
                not_found_at: null,
                standard_fees: [
                  { fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 150, amount_type: "flat", charge_type: "PER_GROUP", charge_period: "PER_BOOKING" },
                ],
                listing_currency: "BRL",
              },
            ],
            error: null,
          }),
        }),
      }),
    }),
  };
  const setup = async () => {
    const monetary = await fetchFeeAuthorization(
      turn(),
      { now: new Date() },
      { db: feeDb as never },
    );
    const phrase = monetary.authorized[0]!.phrase;
    const seen: unknown[] = [];
    const withMoney = ports({
      loadContext: async () => {
        const c = ctx({ monetary } as never);
        seen.push(c.guest.monetary);
        return c;
      },
    });
    return { monetary, phrase, seen, withMoney };
  };
  const reply = (text: string) => okJson(v6({ reply: text, groundedOn: [] }));
  const storedReply = (store: MemoryTurnStore) => JSON.stringify([...store.rows.values()].map((r) => r.result ?? null));

  it("1ª recusa monetária ⇒ nova tentativa com a MESMA autorização ⇒ só a frase autorizada é enviada", async () => {
    const { phrase, seen, withMoney } = await setup();
    const p = fakeProvider((n) => (n === 1 ? reply("A taxa de limpeza é R$ 90,00.") : reply(`A taxa de limpeza é ${phrase}.`)));
    const d = deps(p, { ports: withMoney });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r.status).toBe("stored");
    expect(p.calls).toBe(2);
    const out = storedReply(d.store);
    expect(out).toContain(phrase);
    expect(out).not.toContain("90,00");
    // a autorização é o MESMO objeto nas duas execuções da cadeia
    expect(seen.length).toBe(2);
    expect(seen[0]).toBe(seen[1]);
  });
  it("recusa em TODAS as tentativas (1 + 2 retentativas) ⇒ nenhum valor não autorizado é enviado", async () => {
    const { seen, withMoney } = await setup();
    const p = fakeProvider(() => reply("A taxa de limpeza é R$ 90,00."));
    const d = deps(p, { ports: withMoney });
    const r = await generateGuestAiTurn(REQ, d);
    expect(r.status).toBe("stored");
    expect(p.calls).toBe(3); // o validador recusou em cada tentativa; limite de 2 retentativas
    expect(storedReply(d.store)).not.toContain("90,00");
    expect(seen.length).toBe(3);
    expect(seen[0]).toBe(seen[2]);
  });
  it("o rastro registra o código fechado monetary_unauthorized e a última tentativa; a dica chega ao prompt da retentativa", async () => {
    const { withMoney } = await setup();
    const prompts: string[] = [];
    const base = fakeProvider(() => reply("A taxa de limpeza é R$ 90,00."));
    const p = {
      ...base,
      async complete(req: ProviderRequest) {
        prompts.push(JSON.stringify(req));
        return (base as unknown as { complete: (r: unknown) => Promise<ProviderOutcome> }).complete(req);
      },
    };
    const traces: GenerationTrace[] = [];
    await generateGuestAiTurn(REQ, deps(p as never, { ports: withMoney, recordTrace: async (r) => void traces.push(r) }));
    expect(prompts.length).toBe(3);
    expect(traces[0]!.attempts).toBe(3);
    expect(traces[0]!.retry_reason).toContain("monetary_unauthorized");
    expect(traces[0]!.retry_reason).toMatch(/ultima_tentativa$/);
    expect(traces[0]!.final_kind).toBe("refused");
    expect(prompts[0]).not.toContain("monetary_unauthorized");
    expect(prompts[1]).toContain("monetary_unauthorized");
  });
  it("sem a chave (ctx sem monetary) a mesma resposta NÃO é recusada: sem retentativa (comportamento anterior)", async () => {
    const p = fakeProvider(() => reply("A taxa de limpeza é R$ 90,00."));
    await generateGuestAiTurn(REQ, deps(p));
    expect(p.calls).toBe(1);
  });
});

describe("M7.1-CREDS-04 (etapa B) · retomada depois da resposta parcial", () => {
  // nossa resposta parcial, "Ok" do hóspede; a releitura do silêncio, quando consultada, manda calar
  const run = async (over: Record<string, unknown> = {}) => {
    const prompts: string[] = [];
    const p = {
      ...fakeProvider(okJson({})),
      async complete(r: ProviderRequest) {
        prompts.push(r.messages.map((m) => llmMessageText(m.content)).join("\n"));
        return prompts.length === 1 ? okJson(v6()) : okJson({ decisao: "calar", motivo: "x" });
      },
    };
    const loadHistory = async () => history("Ok", [{ sender_type: "ai", content: "A vaga é a 14." }]);
    const r = await generateGuestAiTurn({ ...REQ, ...over }, deps(p as never, { ports: ports({ loadHistory }) }));
    const silenced = (r as { result?: { bareAckWithoutQuestion?: boolean } }).result?.bareAckWithoutQuestion;
    return { prompts, silenced };
  };
  it("a IA recebe os tipos que voltaram, sem valor, e o 'Ok' antigo não a cala", async () => {
    const r = await run({ credentialsReturned: ["lock"] });
    expect(r.prompts).toHaveLength(1);
    expect(r.prompts[0]).toContain("ctx:credenciais_de_volta_ao_cadastro");
    expect(r.prompts[0]).toMatch(/"tipos":\s*\["lock"\]/);
    expect(r.silenced).toBe(false);
  });
  it("turno normal: nenhum fato novo e a releitura do silêncio como sempre", async () => {
    const r = await run();
    expect(r.prompts).toHaveLength(2);
    expect(r.prompts.join()).not.toContain("credenciais_de_volta");
    expect(r.silenced).toBe(true);
  });
  it("um problema relatado aparece no resultado, com ou sem encaminhamento", async () => {
    const reported = async (intents: string[]) => {
      const r = await generateGuestAiTurn(REQ, deps(fakeProvider(okJson(v6({ intents })))));
      return (r as { result?: { problemReported?: boolean } }).result?.problemReported;
    };
    expect(await reported(["informational_query"])).toBe(false);
    expect(await reported(["informational_query", "problem_report"])).toBe(true);
  });
});

describe("Base elástica no turno (26/12/2026)", () => {
  const passou = {
    kind: "ok" as const,
    text: "",
    finishReason: "tool_calls" as const,
    toolCalls: [{ id: "p1", name: "passar_ao_outro_modelo", arguments: JSON.stringify({ motivo: "difícil", falta_resolver: "conciliar" }) }],
    usage: { inputTokens: 2_000, outputTokens: 50, totalTokens: 2_050 },
    requestId: "r",
  };
  async function turno(env: Record<string, string>, script: unknown[], over: Pick<TurnGenerateDeps, "breaker" | "loadOwnership"> = {}) {
    const models: string[] = [];
    const reservas: unknown[] = [];
    const traces: Array<{ blocked_detail?: string | null }> = [];
    const provider = {
      id: "fake",
      complete: async (req: { spec: { id: string } }) => {
        models.push(req.spec.id);
        return (script.shift() ?? okJson(v6())) as never;
      },
    };
    const store = Object.assign(new MemoryTurnStore(), {
      reserveHandoff: async (i: { turnCeilingUsd: number }) => (reservas.push(i), i.turnCeilingUsd),
    });
    const r = await generateGuestAiTurn(
      REQ,
      deps(provider as never, { store, env, longTurn: true, breaker: new CircuitBreaker({ onEvent: () => {} }), recordTrace: async (t) => void traces.push(t), ...over }),
    );
    return { r, models, reservas, note: traces[0]?.blocked_detail ?? "" };
  }

  it("ligada: o Gemini passa, o banco reserva para esta geração e a resposta do GPT é a do turno", async () => {
    const t = await turno({ GUEST_AI_ELASTIC: "on" }, [passou, okJson(v6())]);
    expect(t.r).toMatchObject({ status: "stored", state: "available" });
    expect(t.models).toEqual(["google/gemini-3.8-flash", "openai/gpt-6-astra"]);
    expect(t.reservas).toEqual([
      { suggestionId: "s-1", attempt: 1, turnCeilingUsd: 2, conversationDailyUsd: 4, dailyCostLimitUsd: 2.5 },
    ]);
    expect(t.note).toContain("passagem:google>openai");
  });
  it("desligada: uma chamada, sem reserva", async () => {
    const t = await turno({}, [okJson(v6())]);
    expect([t.models.length, t.reservas.length]).toEqual([1, 0]);
  });
  it("circuito do Gemini aberto: o GPT assume desde a primeira chamada, com a reserva feita", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 10; i += 1) breaker.acquire("google")?.settle("fail");
    const t = await turno({ GUEST_AI_ELASTIC: "on" }, [okJson(v6())], { breaker });
    expect(t.models).toEqual(["openai/gpt-6-astra"]);
    expect(t.reservas).toHaveLength(1);
    expect(t.note).toContain("passagem:google>openai:fornecedor_indisponivel");
  });
  it("a equipe assume enquanto a IA pensa: nada é gasto com o GPT", async () => {
    let n = 0;
    const loadOwnership = async () =>
      ++n === 1 ? ownershipRow() : ownershipRow({ status: "human", assigned_to: "u1", ai_paused: true, paused_until: new Date(Date.now() + 3_600_000).toISOString() });
    const t = await turno({ GUEST_AI_ELASTIC: "on" }, [passou, okJson(v6())], { loadOwnership });
    expect(t.models).toEqual(["google/gemini-3.8-flash", "google/gemini-3.8-flash"]);
    expect(t.reservas).toHaveLength(0);
    expect(t.note).toContain("passagem_recusada:google:situacao_mudou");
  });
  it("releitura da equipe indisponível: a passagem é recusada e o Gemini conclui", async () => {
    let n = 0;
    const loadOwnership = async () => {
      if (++n === 1) return ownershipRow();
      throw new Error("banco fora");
    };
    const t = await turno({ GUEST_AI_ELASTIC: "on" }, [passou, okJson(v6())], { loadOwnership });
    expect(t.models).toEqual(["google/gemini-3.8-flash", "google/gemini-3.8-flash"]);
    expect([t.reservas.length, t.note.includes("passagem_recusada:google:situacao_mudou")]).toEqual([0, true]);
  });
  it("circuito do Gemini aberto e reserva recusada: o GPT ainda responde e a recusa fica no rastro", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 10; i += 1) breaker.acquire("google")?.settle("fail");
    let n = 0;
    const loadOwnership = async () => {
      if (++n === 1) return ownershipRow();
      throw new Error("banco fora");
    };
    const t = await turno({ GUEST_AI_ELASTIC: "on" }, [okJson(v6())], { breaker, loadOwnership });
    expect(t.r).toMatchObject({ status: "stored" });
    expect(t.models).toEqual(["openai/gpt-6-astra"]);
    expect(t.note).toContain("passagem_recusada:google:situacao_mudou");
  });
});
