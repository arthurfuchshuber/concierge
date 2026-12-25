/**
 * M7.1-OPS-01, etapa 2a: o leitor de reserva tem prazo e cancelamento PRÓPRIOS. Geração real, leitor real, política e
 * executor reais; só o transporte do modelo, o relógio, o banco e a escrita no card são falsos (nenhuma rede).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTONOMOUS_DEADLINE_MS,
  generateGuestAiTurn,
  OPS_NO_ADVANCE_MAX_MS,
  OPS_READER_TAIL_MS,
  opsReaderBudgetMs,
  type TurnGenerateDeps,
} from "@/lib/guest-ai/turn/generate.server";
import { LONG_TURN } from "@/lib/guest-ai/turn/contracts";
import {
  OPS_EXTRACTOR_MIN_MS,
  OPS_EXTRACTOR_TIMEOUT_MS,
} from "@/lib/guest-ai/turn/ops-extractor.server";
import { runOps, type OpsRunInput } from "@/lib/guest-ai/ops/executor.server";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { llmMessageText } from "@/lib/guest-ai/llm/contracts";
import { ctx, currentRef, history, turn } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const REQ = {
  surface: "guide_chat" as const,
  conversationId: "c1",
  messageId: "m1",
  expectedOwnerId: "t1",
};
const SAID = "Já entramos, obrigado!";
const ENTERED = {
  hospitalityMilestone: { kind: "checkin_confirmed", evidence: [currentRef()] },
  milestoneQuote: "Já entramos",
  guestEtas: [],
};
const CARD = {
  status: "pending",
  doneAt: null,
  arrivalTimeOverride: null,
  arrivalTimeSource: null,
  mutedUntil: null,
  lateCheckoutTime: null,
  lateCheckoutApprovedAt: null,
};
const STATE = {
  conversation: {
    status: "ai",
    assignedTo: null,
    handoffReason: null,
    handoffUrgency: null,
    aiPaused: false,
    pausedUntil: null,
  },
  reservation: {
    id: "r1",
    status: "confirmed",
    checkinDate: "2026-11-03",
    checkoutDate: "2026-11-06",
  },
  cards: { checkin: CARD, checkout: null },
  property: {
    checkinTime: "15:00",
    checkinTimeMax: null,
    checkoutTime: "11:00",
    checkoutTimeMin: null,
  },
} as unknown as OpsState;

/** Banco dos bastidores: uma reivindicação por mensagem + ação, como a função restrita de produção. */
function opsDb(broken = false) {
  const claimed = new Set<string>();
  const apply = vi.fn(async (_r: unknown) => ({
    ok: true as const,
    cardAfter: { exists: true, status: "done" },
  }));
  const rpc = {
    call: async (fn: string, a: Record<string, unknown>) => {
      if (broken) throw new Error("db down");
      if (fn === "guest_ai_ops_claim") {
        const key = `${a.p_trigger_message_id}:${a.p_action}`;
        if (claimed.has(key)) return { data: { result: "exists", id: key }, error: null };
        claimed.add(key);
        return { data: { result: "claimed", id: key }, error: null };
      }
      return {
        data: { result: fn === "guest_ai_ops_finish" ? "finished" : "recorded" },
        error: null,
      };
    },
  } as never;
  const ops = (i: OpsRunInput) =>
    runOps(i, {
      env: { GUEST_AI_OPS_MODE: "live" },
      now: () => new Date("2026-11-03T20:00:00Z"),
      loadState: async () => STATE,
      rpc,
      apply: apply as never,
    });
  return { ops, apply };
}

interface Scenario {
  /** Quanto a chamada da RESPOSTA gasta (ms); ao passar do prazo da geração o cancelamento dela dispara. */
  spent: number;
  reader?: (
    req: ProviderRequest,
    signal: AbortSignal | undefined,
    advance: (ms: number) => void,
  ) => ProviderOutcome | Promise<ProviderOutcome>;
  text?: string;
  newer?: Array<"newer" | "none" | "unknown">;
  db?: ReturnType<typeof opsDb>;
  long?: boolean;
}

/** Um turno em que a resposta falha depois de gastar `spent`; o relógio e os temporizadores são controlados. */
async function runTurn(s: Scenario) {
  const clock = { t: Date.parse("2026-11-03T19:59:00Z") };
  const timers: Array<{ at: number; fn: () => void; off: boolean }> = [];
  const advance = (ms: number) => {
    clock.t += ms;
    for (const t of timers)
      if (!t.off && t.at <= clock.t) {
        t.off = true;
        t.fn();
      }
  };
  const readerCalls: ProviderRequest[] = [];
  let answered = false;
  const provider = fakeProvider(okJson({}));
  provider.complete = async (req: ProviderRequest, signal?: AbortSignal) => {
    const isReader = req.maxOutputTokens === 700;
    if (!isReader) {
      if (!answered) advance(s.spent);
      answered = true;
      return {
        kind: "error",
        error: { code: "bad_request", retryable: false } as never,
        usage: null,
        requestId: null,
      };
    }
    readerCalls.push(req);
    return s.reader ? await s.reader(req, signal, advance) : okJson(ENTERED);
  };
  const db = s.db ?? opsDb();
  const noAdvance = vi.fn(async (_i: { code: string }) => undefined);
  const rows = new Map<string, { attempt: number; state: string }>();
  const newer = [...(s.newer ?? [])];
  let armed = false;
  const deps = {
    db: {
      from: () => {
        throw new Error("o teste não usa banco real");
      },
    },
    store: {
      claim: async () => {
        rows.set("s1", { attempt: 1, state: "generating" });
        return { kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false };
      },
      state: async () => ({ state: rows.get("s1")!.state, attempt: 1 }),
      store: async (i: { state: string }) => {
        rows.get("s1")!.state = i.state;
        armed = true; // a partir daqui, as conferências de mensagem nova são as do leitor
        return { kind: "stored" };
      },
    },
    env: {},
    longTurn: s.long ?? true,
    now: () => clock.t,
    schedule: (fn: () => void, ms: number) => {
      const t = { at: clock.t + ms, fn, off: false };
      timers.push(t);
      return () => {
        t.off = true;
      };
    },
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ({ status: "unavailable" }) as never,
    checkNewerGuestMessage: async () => (armed ? (newer.shift() ?? "none") : "none"),
    ports: () => ({
      loadContext: async () =>
        ctx({ phase: "in_stay", stay: { ...ctx().guest.stay!, phase: "in_stay" } }),
      loadHistory: async () => history(s.text ?? SAID),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => {
        throw new Error("sem_fonte");
      },
      loadSenderIdentitySource: async () => {
        throw new Error("sem_fonte");
      },
    }),
    provider,
    log: () => {},
    ops: db.ops,
    opsNoAdvance: noAdvance,
  } as unknown as TurnGenerateDeps;
  const result = await generateGuestAiTurn(REQ, deps);
  const codes = noAdvance.mock.calls.map((c) => c[0].code);
  return { result, codes, readerCalls, apply: db.apply };
}

afterEach(() => vi.restoreAllMocks());

describe("prazo do leitor (puro)", () => {
  it("turno longo: a reserva de 8 s cabe inteira depois do prazo da geração e termina antes da contingência", () => {
    for (const elapsedMs of [0, 40_000, LONG_TURN.deadlineMs, LONG_TURN.deadlineMs + 2_000])
      expect(opsReaderBudgetMs({ longTurn: true, elapsedMs })).toBe(OPS_EXTRACTOR_TIMEOUT_MS);
    for (
      let elapsedMs = 0;
      elapsedMs <= LONG_TURN.fallbackMs - OPS_READER_TAIL_MS;
      elapsedMs += 500
    )
      expect(elapsedMs + opsReaderBudgetMs({ longTurn: true, elapsedMs })).toBeLessThanOrEqual(
        LONG_TURN.fallbackMs - OPS_READER_TAIL_MS,
      );
    expect(opsReaderBudgetMs({ longTurn: true, elapsedMs: 200_000 })).toBe(0);
    expect(OPS_READER_TAIL_MS).toBeGreaterThan(OPS_NO_ADVANCE_MAX_MS);
  });
  it("turno curto: não há folga além do prazo da geração", () => {
    expect(opsReaderBudgetMs({ longTurn: false, elapsedMs: 5_000 })).toBe(OPS_EXTRACTOR_TIMEOUT_MS);
    expect(opsReaderBudgetMs({ longTurn: false, elapsedMs: AUTONOMOUS_DEADLINE_MS })).toBe(0);
  });
});

describe("a geração gasta o tempo e o fato do hóspede não se perde", () => {
  it("E1 · geração cancelada por prazo ⇒ o leitor ainda lê, a política aprova e o card é gravado", async () => {
    let aborted: boolean | undefined;
    const r = await runTurn({
      spent: LONG_TURN.deadlineMs + 100,
      reader: (_q, signal) => {
        aborted = signal?.aborted;
        return okJson(ENTERED);
      },
    });
    expect(r.result).toMatchObject({ status: "stored", state: "generation_failed" });
    expect(r.readerCalls).toHaveLength(1);
    expect(aborted).not.toBe(true);
    expect(r.apply).toHaveBeenCalledTimes(1);
    expect(r.apply.mock.calls[0]![0]).toMatchObject({
      action: "checkin_done",
      reservationId: "r1",
    });
    expect(r.codes).toEqual([]);
  });
  it("E6 · leitor falha ou devolve lixo ⇒ a resposta não muda e o motivo fica gravado", async () => {
    const bad = await runTurn({ spent: LONG_TURN.deadlineMs + 100, reader: () => okJson([]) });
    expect(bad.result).toMatchObject({ status: "stored", state: "generation_failed" });
    expect(bad.apply).not.toHaveBeenCalled();
    expect(bad.codes).toEqual(["reader_invalid_output"]);
  });
  it("E2 · o prazo do próprio leitor o cancela", async () => {
    const seen: Array<boolean | undefined> = [];
    await runTurn({
      spent: 0,
      reader: (_q, signal, advance) => {
        for (const ms of [OPS_EXTRACTOR_TIMEOUT_MS - 1, 1]) {
          advance(ms);
          seen.push(signal?.aborted);
        }
        return okJson(ENTERED);
      },
    });
    expect(seen).toEqual([false, true]);
  });
  it("E7 · sem o piso de tempo o leitor nem começa e o motivo é reader_deadline", async () => {
    expect(OPS_EXTRACTOR_MIN_MS).toBe(1_500);
    const ceiling = LONG_TURN.fallbackMs - OPS_READER_TAIL_MS;
    const below = await runTurn({ spent: ceiling - OPS_EXTRACTOR_MIN_MS + 1 });
    expect(below.readerCalls).toHaveLength(0);
    expect(below.codes).toEqual(["reader_deadline"]);
    const at = await runTurn({ spent: ceiling - OPS_EXTRACTOR_MIN_MS });
    expect(at.readerCalls).toHaveLength(1);
  });
  it("turno curto cancelado por prazo ⇒ reader_deadline, como antes", async () => {
    const r = await runTurn({ spent: AUTONOMOUS_DEADLINE_MS + 1, long: false });
    expect(r.readerCalls).toHaveLength(0);
    expect(r.codes).toEqual(["reader_deadline"]);
  });
  it("E8 · o leitor recebe só a conversa e as datas: nada do dossiê nem de credencial", async () => {
    const r = await runTurn({
      spent: LONG_TURN.deadlineMs + 100,
      text: "Já entramos. A senha é 48213#",
    });
    const sent = r.readerCalls[0]!.messages.map((m) => llmMessageText(m.content)).join("\n");
    expect(sent).toContain("Já entramos");
    expect(sent).not.toContain("48213");
  });
});

describe("política, repetição e gravação", () => {
  it("E4/E14 · a mesma mensagem reprocessada grava uma vez só", async () => {
    const db = opsDb();
    await runTurn({ spent: LONG_TURN.deadlineMs + 100, db });
    await runTurn({ spent: LONG_TURN.deadlineMs + 100, db });
    expect(db.apply).toHaveBeenCalledTimes(1);
  });
  it("E15 · leitura plausível sem o trecho literal do hóspede ⇒ a política recusa", async () => {
    const r = await runTurn({
      spent: LONG_TURN.deadlineMs + 100,
      reader: () => okJson({ ...ENTERED, milestoneQuote: "Entramos agora há pouco" }),
    });
    expect(r.apply).not.toHaveBeenCalled();
  });
  it("E5 · saída em andamento não vira saída concluída", async () => {
    const r = await runTurn({
      spent: LONG_TURN.deadlineMs + 100,
      text: "Já estamos indo embora",
      reader: () =>
        okJson({
          hospitalityMilestone: { kind: "checkout_confirmed", evidence: [currentRef()] },
          milestoneQuote: "Já estamos indo embora",
          guestEtas: [],
        }),
    });
    expect(r.apply).not.toHaveBeenCalled();
  });
  it("E13 · a gravação falha ⇒ a resposta segue e a auditoria diz que falhou, nunca 'sem sinal'", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await runTurn({ spent: LONG_TURN.deadlineMs + 100, db: opsDb(true) });
    expect(r.result).toMatchObject({ status: "stored" });
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["reader_write_failed"]);
  });
});

describe("mensagem posterior prevalece (E3, E11, E12)", () => {
  it("o hóspede já escreveu de novo ⇒ nem gasta a leitura; o turno da mais nova lê o conjunto", async () => {
    const r = await runTurn({ spent: LONG_TURN.deadlineMs + 100, newer: ["newer"] });
    expect(r.readerCalls).toHaveLength(0);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["reader_newer_message"]);
  });
  it("a correção chega DURANTE a leitura ⇒ a leitura antiga não grava por cima", async () => {
    const r = await runTurn({ spent: LONG_TURN.deadlineMs + 100, newer: ["none", "newer"] });
    expect(r.readerCalls).toHaveLength(1);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["reader_newer_message"]);
  });
  it("conferência incerta ⇒ segue (um erro de leitura não perde o fato)", async () => {
    const r = await runTurn({ spent: LONG_TURN.deadlineMs + 100, newer: ["unknown", "unknown"] });
    expect(r.apply).toHaveBeenCalledTimes(1);
  });
});
