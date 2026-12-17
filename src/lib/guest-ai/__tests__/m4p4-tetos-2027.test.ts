/**
 * M4.P4 (17/12/2026): tetos de custo por chamada depois de 01/01/2027.
 * O Flash (modelo Reserva) dobra de preço no catálogo em 01/01/2027 (entrada 0,75 → 1,5; saída 3,75 → 7,5 por 1M).
 * Com os tetos antigos (US$ 0,01) o leitor de sinais operacionais e o extrator de aprendizado parariam por completo:
 * a janela aceita ficaria menor do que o próprio prompt fixo. Oráculo:
 *  1. a janela aceita em 01/01/2027 com o teto novo é IGUAL à de hoje com o teto antigo (recalibração neutra);
 *  2. leitura e aprendizado típicos passam dos dois lados da virada (31/12 23:59:59 e 01/01 00:00);
 *  3. o teto continua existindo: carga acima da janela é recusada ANTES da rede (até 31/12 a janela fica mais folgada,
 *     porque o teto novo já vale com o preço antigo; documentado no teste);
 *  4. o preço é o do relógio do processo (o mesmo da reserva do Gateway): virada de 01/01 em pleno turno.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type {
  LlmProvider,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/guest-ai/llm/providers/types";
import {
  OPS_EXTRACTOR_MAX_COST_USD,
  OPS_EXTRACTOR_MAX_OUTPUT_TOKENS,
  OPS_EXTRACTOR_SYSTEM,
  readOpsSignals,
} from "@/lib/guest-ai/turn/ops-extractor.server";
import {
  LEARNING_EXTRACT_MAX_OUTPUT_TOKENS,
  type TranscriptMessage,
} from "@/lib/guest-ai-learning/extractor";
import {
  extractAndProposeLearnings,
  LEARNING_EXTRACT_MAX_ATTEMPT_COST_USD,
} from "@/lib/guest-ai-learning/extractor.server";

const OLD_CAP = 0.01;
const DEC = Date.parse("2026-12-31T23:59:59Z");
const JAN = Date.parse("2027-01-01T00:00:00Z");
const spec = modelSpec(GUEST_AI_RESERVE_MODEL)!;

/** Maior entrada estimada aceita por um teto, a um instante (busca binária sobre o estimador real). */
function window(cap: number, out: number, at: number): number {
  let lo = 0;
  let hi = 1_000_000;
  while (lo < hi) {
    const m = Math.floor((lo + hi + 1) / 2);
    if (estimateCostUsd(spec, m, out, at) <= cap) lo = m;
    else hi = m - 1;
  }
  return lo;
}

function provider(body: unknown): LlmProvider & { calls: number } {
  const p = {
    id: "fake",
    calls: 0,
    async complete(_req: ProviderRequest): Promise<ProviderOutcome> {
      p.calls += 1;
      return {
        kind: "ok",
        text: JSON.stringify(body),
        finishReason: "stop",
        usage: { inputTokens: 900, outputTokens: 60, totalTokens: 960 },
        requestId: "r",
      };
    },
  };
  return p;
}

describe("1) recalibração neutra: a virada de preço não encolhe a janela", () => {
  it("o modelo Reserva é o Flash e o preço dele de fato dobra em 01/01/2027 (entrada e saída)", () => {
    expect(GUEST_AI_RESERVE_MODEL).toBe("google/gemini-3.8-flash");
    expect(estimateCostUsd(spec, 1_000_000, 0, JAN)).toBeCloseTo(
      2 * estimateCostUsd(spec, 1_000_000, 0, DEC),
      8,
    );
    expect(estimateCostUsd(spec, 0, 1_000_000, JAN)).toBeCloseTo(
      2 * estimateCostUsd(spec, 0, 1_000_000, DEC),
      8,
    );
  });
  it("leitor: janela de 2027 com o teto novo = janela de hoje com o teto antigo (9.833); o teto antigo daria 3.166", () => {
    expect(OPS_EXTRACTOR_MAX_COST_USD).toBe(0.02);
    const today = window(OLD_CAP, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, DEC);
    expect(today).toBe(9_833);
    expect(window(OPS_EXTRACTOR_MAX_COST_USD, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, JAN)).toBe(today);
    const fixed = new TextEncoder().encode(OPS_EXTRACTOR_SYSTEM).length + 200;
    expect(window(OLD_CAP, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, JAN)).toBe(3_166);
    expect(window(OLD_CAP, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, JAN) - fixed).toBeLessThan(400); // sobraria < 400 bytes para a conversa
  });
  it("aprendizado: janela de 2027 com o teto novo = janela de hoje com o teto antigo (8.213); o teto antigo daria 1.546", () => {
    expect(LEARNING_EXTRACT_MAX_ATTEMPT_COST_USD).toBe(0.02);
    const today = window(OLD_CAP, LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, DEC);
    expect(today).toBe(8_213);
    expect(
      window(LEARNING_EXTRACT_MAX_ATTEMPT_COST_USD, LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, JAN),
    ).toBe(today);
    expect(window(OLD_CAP, LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, JAN)).toBe(1_546);
  });
});

// ---------------------------------------------------------------- leitor de sinais operacionais
const TZ = "America/Sao_Paulo";
function hist(rows: Array<{ speaker: "guest" | "team"; text: string; at: string }>): HistoryResult {
  return {
    status: "available",
    entries: rows.map((r, i) => ({
      ref: `hist:${r.speaker}:h${i + 1}`,
      messageId: `m${i + 1}`,
      speaker: r.speaker,
      channel: "airbnb",
      at: r.at,
      text: r.text,
      media: null,
      delivery: "delivered",
      current: i === rows.length - 1,
    })),
  } as unknown as HistoryResult;
}
/** Conversa típica de chegada (14 mensagens, o máximo que o leitor recebe; a última é do hóspede). */
const TYPICAL = Array.from({ length: 14 }, (_, i) => ({
  speaker: (i % 2 === 1 ? "guest" : "team") as "guest" | "team",
  text:
    i % 2 === 1
      ? "Oi, estamos chegando no prédio daqui a pouco, a portaria já sabe da nossa reserva?"
      : "Sim, a portaria já tem o seu nome. Qualquer dúvida estamos por aqui.",
  at: new Date(Date.parse("2026-12-31T20:00:00Z") + i * 60_000).toISOString(),
}));
/** Conversa acima da janela: 14 mensagens no teto de 700 caracteres, com acentos (2 bytes cada). */
const HUGE = TYPICAL.map((r) => ({ ...r, text: "ãçé ".repeat(175).slice(0, 700) }));
const NO_SIGNAL = {
  hospitalityMilestone: null,
  milestoneQuote: null,
  milestoneAbstain: "no_fact",
  guestEtas: [],
};
const read = async (rows: typeof TYPICAL, nowMs: number, p: LlmProvider) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(nowMs));
  try {
    return await readOpsSignals(
      {
        history: hist(rows),
        phase: "in_stay",
        timezone: TZ,
        checkInAt: "2026-12-31T18:00:00Z",
        checkOutAt: "2027-01-03T14:00:00Z",
        now: new Date(nowMs),
        traceId: "t",
        cost: TEST_COST,
        remainingMs: () => 20_000,
        signal: new AbortController().signal,
      },
      { provider: p, log: () => {} },
    );
  } finally {
    vi.useRealTimers();
  }
};

describe("2–4) leitor de sinais dos dois lados da virada", () => {
  it.each([
    ["31/12 23:59:59", DEC],
    ["01/01 00:00", JAN],
  ])("conversa típica em %s ⇒ chama o modelo (nunca reader_budget)", async (_l, at) => {
    const p = provider(NO_SIGNAL);
    const r = await read(TYPICAL, at, p);
    expect(r.reason).not.toBe("reader_budget");
    expect(r.reason).toBe("reader_abstain_no_fact");
    expect(p.calls).toBe(1);
  });
  it("até 31/12 o teto novo é mais folgado (janela 23.166): nenhuma conversa de 14 × 700 caracteres o atinge", () => {
    expect(window(OPS_EXTRACTOR_MAX_COST_USD, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, DEC)).toBe(23_166);
  });
  it("conversa acima da janela em 01/01 ⇒ reader_budget ANTES da rede (o teto continua)", async () => {
    const p = provider(NO_SIGNAL);
    const r = await read(HUGE, JAN, p);
    expect(r.reason).toBe("reader_budget");
    expect(p.calls).toBe(0);
  });
  it("o preço é o do relógio do processo: turno com `now` de dezembro lido já em 01/01 usa o preço de 2027", async () => {
    const fixed = new TextEncoder().encode(OPS_EXTRACTOR_SYSTEM).length + 200;
    // cabe na janela de 2027 com o teto novo, mas não caberia com o teto antigo ao preço de 2027
    const rows = [{ speaker: "guest" as const, text: "a".repeat(700), at: "2026-12-31T23:58:00Z" }];
    expect(fixed + 700).toBeGreaterThan(window(OLD_CAP, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, JAN));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(JAN));
    try {
      const p = provider(NO_SIGNAL);
      const r = await readOpsSignals(
        {
          history: hist(rows),
          phase: "in_stay",
          timezone: TZ,
          checkInAt: "2026-12-31T18:00:00Z",
          checkOutAt: "2027-01-03T14:00:00Z",
          now: new Date(DEC),
          traceId: "t",
          cost: TEST_COST,
          remainingMs: () => 20_000,
          signal: new AbortController().signal,
        },
        { provider: p, log: () => {} },
      );
      expect(r.reason).toBe("reader_abstain_no_fact");
      expect(p.calls).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ---------------------------------------------------------------- extrator de aprendizado
const ON = { GUEST_AI_LEARNING_EXTRACTOR: "on" };
const CONV: TranscriptMessage[] = [
  { id: "a1", speaker: "guest", text: "O Wi-Fi não pega na varanda." },
  { id: "a2", speaker: "team", text: "Ligue o repetidor branco que fica atrás da TV da sala." },
  { id: "a3", speaker: "guest", text: "Liguei e funcionou, obrigado!" },
];
/** Transcrito acima da janela (cabe nos 24 KB do transcrito, não no teto por tentativa). */
const LONG: TranscriptMessage[] = Array.from({ length: 12 }, (_, i) => ({
  id: `b${i}`,
  speaker: i % 2 === 0 ? "guest" : "team",
  text: "ãçé ".repeat(300).slice(0, 1_200),
}));

describe("2–3) extrator de aprendizado dos dois lados da virada", () => {
  afterEach(() => vi.useRealTimers());
  const run = async (at: number, messages: TranscriptMessage[]) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at));
    const p = provider({ candidatos: [] });
    const r = await extractAndProposeLearnings(
      { trigger: "checkout_done", propertyId: "prop-1", messages, traceId: "t" },
      { env: ON, provider: p, propose: vi.fn(), log: () => {} },
    );
    return { r, calls: p.calls };
  };
  it.each([
    ["31/12 23:59:59", DEC],
    ["01/01 00:00", JAN],
  ])("situação encerrada típica em %s ⇒ chama o modelo", async (_l, at) => {
    const { r, calls } = await run(at, CONV);
    expect(r.reason).not.toBe("budget_call_exceeded");
    expect(calls).toBe(1);
  });
  it.each([
    ["31/12 23:59:59", DEC],
    ["01/01 00:00", JAN],
  ])("transcrito acima da janela em %s ⇒ budget_call_exceeded antes da rede", async (_l, at) => {
    const { r, calls } = await run(at, LONG);
    expect(r).toMatchObject({ status: "skipped", reason: "budget_call_exceeded" });
    expect(calls).toBe(0);
  });
});
