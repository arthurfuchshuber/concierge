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
import { normalizeHistory, type HistoryResult, type HistoryRow } from "@/lib/guest-ai/history";
import { currentGuestBatch } from "@/lib/guest-ai/ops/policy";
import { fetchConversationHistory } from "@/lib/guest-ai/data/history.server";
import { hasNewerGuestMessage } from "@/lib/guest-ai/data/newer-guest-message.server";
import { CONV, ctx, currentRef, history, MSG, turn } from "./helpers/b23-chain";
import { row } from "./helpers/b21-fixtures";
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
function opsDb(broken = false, state: OpsState = STATE) {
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
      loadState: async () => state,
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
  /** O que a releitura devolve (a conversa até a mensagem mais nova do hóspede). */
  reload?: () => Promise<HistoryResult>;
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
  const checkedAfter: unknown[] = [];
  const reload = vi.fn(
    s.reload ??
      (async (): Promise<HistoryResult> => ({ status: "unavailable", reason: "lookup_failed" })),
  );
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
    checkNewerGuestMessage: async (_t: unknown, _db: unknown, after?: unknown) => {
      if (!armed) return "none";
      checkedAfter.push(after ?? null);
      return newer.shift() ?? "none";
    },
    reloadHistory: reload,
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
  return { result, codes, readerCalls, apply: db.apply, reload, checkedAfter };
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

describe("mensagem posterior: o leitor vê o conjunto (E3, E11, E12)", () => {
  const LEFT = "Já saímos, deixei a chave na mesa.";
  const late = LONG_TURN.deadlineMs + 100;
  /** Conversa recarregada: a fala que disparou o turno e o que veio depois. */
  const reloaded = (...after: Array<Partial<HistoryRow>>) => {
    const rows = [
      row({ id: MSG, created_at: "2026-11-03T19:58:00Z", content: LEFT }),
      ...after.map((r, i) => row({ id: `n${i + 1}`, created_at: `2026-11-03T19:59:0${i}Z`, ...r })),
    ];
    return async () =>
      normalizeHistory(rows, { conversationId: CONV, currentMessageId: rows.at(-1)!.id });
  };
  const leaving = (): OpsState =>
    ({
      ...STATE,
      reservation: { ...STATE.reservation!, checkinDate: "2026-10-31", checkoutDate: "2026-11-03" },
      cards: { checkin: { ...CARD, status: "done" }, checkout: { ...CARD } },
    }) as OpsState;
  const LEFT_READ = {
    hospitalityMilestone: { kind: "checkout_confirmed", evidence: ["hist:guest:h1"] },
    milestoneQuote: "Já saímos",
    guestEtas: [],
  };
  const payload = (q: ProviderRequest) => {
    const user = llmMessageText(q.messages[1]!.content);
    return JSON.parse(user.slice(user.indexOf("{"))) as {
      mensagens: Array<{ atual: boolean; texto: string }>;
    };
  };

  it("'já saímos' + 'obrigado' ⇒ recarrega uma vez, lê as duas falas e grava a saída", async () => {
    const r = await runTurn({
      spent: late,
      text: LEFT,
      newer: ["newer"],
      reload: reloaded({ content: "Obrigado!" }),
      db: opsDb(false, leaving()),
      reader: () => okJson(LEFT_READ),
    });
    expect(r.reload).toHaveBeenCalledTimes(1);
    expect(payload(r.readerCalls[0]!).mensagens).toMatchObject([
      { atual: true, texto: LEFT },
      { atual: true, texto: "Obrigado!" },
    ]);
    // a conferência final compara com a última mensagem JÁ LIDA, não com a que disparou o turno
    expect(r.checkedAfter).toEqual([null, { messageId: "n1", at: "2026-11-03T19:59:00Z" }]);
    expect(r.apply).toHaveBeenCalledTimes(1);
    expect(r.apply.mock.calls[0]![0]).toMatchObject({ action: "checkout_done" });
    expect(r.codes).toEqual([]);
  });
  it("alguém da equipe falou entre as duas ⇒ a primeira fala continua no turno", async () => {
    const r = await runTurn({
      spent: late,
      text: LEFT,
      newer: ["newer"],
      reload: reloaded(
        { role: "assistant", sender_type: "human", content: "Boa viagem!" },
        { content: "Obrigado!" },
      ),
      db: opsDb(false, leaving()),
      reader: () => okJson(LEFT_READ),
    });
    expect(payload(r.readerCalls[0]!).mensagens.map((m) => m.atual)).toEqual([true, false, true]);
    expect(r.apply).toHaveBeenCalledTimes(1);
  });
  it("'já saímos' + 'ainda não, em 10 min' ⇒ o leitor vê a correção e a saída não é gravada", async () => {
    const r = await runTurn({
      spent: late,
      text: LEFT,
      newer: ["newer"],
      reload: reloaded({ content: "Ops, ainda não, em 10 min" }),
      db: opsDb(false, leaving()),
      // leitor que julga pelo que recebeu: sem a correção à vista, declararia a saída
      reader: (q) =>
        okJson(
          payload(q).mensagens.some((m) => m.texto.includes("ainda não"))
            ? {
                hospitalityMilestone: null,
                milestoneQuote: null,
                guestEtas: [],
                milestoneAbstain: "question_or_plan",
              }
            : LEFT_READ,
        ),
    });
    expect(r.readerCalls).toHaveLength(1);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["reader_abstain_question_or_plan"]);
  });
  it("duas ordens (leitor antes ou depois do turno novo) ⇒ uma gravação só, sem perder o fato", async () => {
    for (const readerFirst of [true, false]) {
      const state = leaving();
      const db = opsDb(false, state);
      db.apply.mockImplementation(async () => {
        state.cards!.checkout!.status = "done";
        return { ok: true as const, cardAfter: { exists: true, status: "done" } };
      });
      const load = reloaded({ content: "Obrigado!" });
      const reader = () =>
        runTurn({
          spent: late,
          text: LEFT,
          newer: ["newer"],
          reload: load,
          db,
          reader: () => okJson(LEFT_READ),
        });
      const newTurn = async () =>
        db.ops({
          turn: turn({ messageId: "n1" }),
          decision: LEFT_READ as never,
          history: await load(),
          phase: "in_stay",
          timezone: "America/Sao_Paulo",
          suggestionId: "s2",
        });
      for (const step of readerFirst ? [reader, newTurn] : [newTurn, reader]) await step();
      expect(db.apply, `leitor primeiro: ${readerFirst}`).toHaveBeenCalledTimes(1);
    }
  });
  it("chega OUTRA durante a leitura ⇒ não grava e registra reader_newer_message", async () => {
    for (const newer of [
      ["none", "newer"],
      ["newer", "newer"],
    ] as Array<Array<"none" | "newer">>) {
      const r = await runTurn({
        spent: late,
        text: LEFT,
        newer,
        reload: reloaded({ content: "Obrigado!" }),
        db: opsDb(false, leaving()),
        reader: () => okJson(LEFT_READ),
      });
      expect(r.readerCalls).toHaveLength(1);
      expect(r.apply).not.toHaveBeenCalled();
      expect(r.codes).toEqual(["reader_newer_message"]);
    }
  });
  it("a releitura falha ⇒ não lê às cegas nem grava", async () => {
    const r = await runTurn({ spent: late, newer: ["newer"] });
    expect(r.readerCalls).toHaveLength(0);
    expect(r.apply).not.toHaveBeenCalled();
    expect(r.codes).toEqual(["reader_newer_message"]);
  });
  it("conferência incerta ⇒ segue (um erro de leitura não perde o fato)", async () => {
    const r = await runTurn({ spent: late, newer: ["unknown", "unknown"] });
    expect(r.apply).toHaveBeenCalledTimes(1);
  });
});

describe("leitura do banco para a releitura", () => {
  it("vai até a mensagem mais nova do hóspede; sem o pedido, para na que disparou o turno", async () => {
    const rows = [
      row({ id: MSG, created_at: "2026-11-03T10:00:00Z", content: "Já saímos" }),
      row({ id: "n1", created_at: "2026-11-03T10:01:00Z", content: "Obrigado" }),
      row({
        id: "t1",
        created_at: "2026-11-03T10:02:00Z",
        role: "assistant",
        sender_type: "human",
        content: "Boa viagem",
      }),
    ];
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "gt", "neq", "abortSignal"]) q[m] = () => q;
    q.limit = async () => ({ data: rows, error: null });
    const db = { from: () => q } as never;
    const t = turn({ reservationId: null });
    const ids = (h: HistoryResult) =>
      h.status === "available" ? h.entries.map((e) => e.messageId) : h;
    expect(ids(await fetchConversationHistory(t, { db }))).toEqual([MSG]);
    expect(ids(await fetchConversationHistory(t, { db, throughLatestGuest: true }))).toEqual([
      MSG,
      "n1",
    ]);
  });
  it("a conferência usa a última mensagem já lida", async () => {
    const seen: unknown[] = [];
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "abortSignal"]) q[m] = () => q;
    for (const m of ["gt", "neq"]) q[m] = (_k: string, v: unknown) => (seen.push(v), q);
    q.limit = async () => ({ data: [], error: null });
    const after = { messageId: "n1", at: "2026-11-03T10:01:00Z" };
    expect(await hasNewerGuestMessage(turn(), { db: { from: () => q } as never, after })).toBe(
      "none",
    );
    expect(seen).toEqual([after.at, after.messageId]);
  });
  it("turno corrente: sem a releitura, a fala de outra pessoa separa; com ela, só o que veio antes fica fora", () => {
    const e = (messageId: string, speaker: "guest" | "team") => ({ messageId, speaker });
    const h = [
      e("g0", "guest"),
      e("t0", "team"),
      e("g1", "guest"),
      e("t1", "team"),
      e("g2", "guest"),
    ];
    expect(currentGuestBatch(h).map((x) => x.messageId)).toEqual(["g2"]);
    expect(currentGuestBatch(h, "g1").map((x) => x.messageId)).toEqual(["g1", "g2"]);
    expect(currentGuestBatch(h, "sumiu").map((x) => x.messageId)).toEqual(["g2"]);
  });
});
