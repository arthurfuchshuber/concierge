/**
 * M4.P4 (17/12/2026): tetos por chamada do leitor de sinais e do extrator de aprendizado.
 * O Flash (modelo Reserva) dobra de preço no catálogo em 01/01/2027. Com o teto fixo de US$ 0,01 as duas chamadas
 * parariam por completo (a janela ficaria menor que o próprio prompt fixo). Diretriz do titular (17/12): mudança de
 * fornecedor (preço, modelo) é absorvida sozinha pelo código. Os tetos passaram a ser de TAMANHO. Oráculo:
 *  1. a janela é a mesma de hoje (9.833 / 8.213) e NÃO depende do preço: nem a virada de 01/01 nem troca de modelo a mudam;
 *  2. leitura e aprendizado típicos chamam o modelo dos dois lados da virada (31/12 23:59:59 e 01/01 00:00);
 *  3. o teto continua: carga acima da janela é recusada ANTES da rede, dos dois lados da virada;
 *  4. modelo sem preço no catálogo continua recusado antes da rede (custo não conferível ⇒ não chama).
 */
import { OPEN_STORED_TEXT } from "@/lib/guest-ai/__tests__/helpers/open-stored-text";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import {
  OPS_EXTRACTOR_MAX_INPUT_TOKENS,
  OPS_EXTRACTOR_MAX_OUTPUT_TOKENS,
  OPS_EXTRACTOR_SYSTEM,
  readOpsSignals,
} from "@/lib/guest-ai/turn/ops-extractor.server";
import { LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, type TranscriptMessage } from "@/lib/guest-ai-learning/extractor";
import { extractAndProposeLearnings, LEARNING_EXTRACT_MAX_INPUT_TOKENS } from "@/lib/guest-ai-learning/extractor.server";

const DEC = Date.parse("2026-12-31T23:59:59Z");
const JAN = Date.parse("2027-01-01T00:00:00Z");
const spec = modelSpec(GUEST_AI_RESERVE_MODEL)!;
const OPS_FIXED = new TextEncoder().encode(OPS_EXTRACTOR_SYSTEM).length + 200;

/** Janela que o teto antigo (US$ 0,01) dava a um instante: o que o teto de tamanho preserva. */
function oldWindow(out: number, at: number): number {
  let lo = 0;
  let hi = 1_000_000;
  while (lo < hi) {
    const m = Math.floor((lo + hi + 1) / 2);
    if (estimateCostUsd(spec, m, out, at) <= 0.01) lo = m;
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
      return { kind: "ok", text: JSON.stringify(body), finishReason: "stop", usage: { inputTokens: 900, outputTokens: 60, totalTokens: 960 }, requestId: "r" };
    },
  };
  return p;
}

async function at<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(ms));
  try {
    return await fn();
  } finally {
    vi.useRealTimers();
  }
}

describe("1) a janela é a de hoje e não depende do preço", () => {
  it("o Flash de fato dobra em 01/01/2027 e o teto antigo em dólar encolheria a janela abaixo do prompt fixo", () => {
    expect(GUEST_AI_RESERVE_MODEL).toBe("google/gemini-3.8-flash");
    expect(estimateCostUsd(spec, 1_000_000, 0, JAN)).toBeCloseTo(2 * estimateCostUsd(spec, 1_000_000, 0, DEC), 8);
    expect(estimateCostUsd(spec, 0, 1_000_000, JAN)).toBeCloseTo(2 * estimateCostUsd(spec, 0, 1_000_000, DEC), 8);
    expect(oldWindow(OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, JAN) - OPS_FIXED).toBeLessThan(400);
    expect(oldWindow(LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, JAN)).toBe(1_546); // menor prompt de aprendizado: 1.580
  });
  it("os tetos de tamanho são exatamente a janela que valia hoje (9.833 e 8.213)", () => {
    expect(OPS_EXTRACTOR_MAX_INPUT_TOKENS).toBe(oldWindow(OPS_EXTRACTOR_MAX_OUTPUT_TOKENS, DEC));
    expect(LEARNING_EXTRACT_MAX_INPUT_TOKENS).toBe(oldWindow(LEARNING_EXTRACT_MAX_OUTPUT_TOKENS, DEC));
    expect([OPS_EXTRACTOR_MAX_INPUT_TOKENS, LEARNING_EXTRACT_MAX_INPUT_TOKENS]).toEqual([9_833, 8_213]);
  });
});

// ---------------------------------------------------------------- leitor de sinais operacionais
const TZ = "America/Sao_Paulo";
type Row = { speaker: "guest" | "team"; text: string; at: string };
function hist(rows: Row[]): HistoryResult {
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
const TYPICAL: Row[] = Array.from({ length: 14 }, (_, i) => ({
  speaker: i % 2 === 1 ? "guest" : "team",
  text:
    i % 2 === 1
      ? "Oi, estamos chegando no prédio daqui a pouco, a portaria já sabe da nossa reserva?"
      : "Sim, a portaria já tem o seu nome. Qualquer dúvida estamos por aqui.",
  at: new Date(Date.parse("2026-12-31T20:00:00Z") + i * 60_000).toISOString(),
}));
/** Conversa acima da janela: 14 mensagens no teto de 700 caracteres, com acentos (2 bytes cada). */
const HUGE: Row[] = TYPICAL.map((r) => ({ ...r, text: "ãçé ".repeat(175).slice(0, 700) }));
const NO_SIGNAL = { hospitalityMilestone: null, milestoneQuote: null, milestoneAbstain: "no_fact", guestEtas: [] };
const read = (rows: Row[], ms: number, p: LlmProvider, modelId?: string) =>
  at(ms, () =>
    readOpsSignals(
      {
        history: hist(rows),
        phase: "in_stay",
        timezone: TZ,
        checkInAt: "2026-12-31T18:00:00Z",
        checkOutAt: "2027-01-03T14:00:00Z",
        now: new Date(ms),
        traceId: "t",
        cost: TEST_COST,
        remainingMs: () => 20_000,
        signal: new AbortController().signal,
      },
      { provider: p, log: () => {}, ...(modelId ? { modelId } : {}) },
    ),
  );

describe("2–4) leitor de sinais", () => {
  it.each([["31/12 23:59:59", DEC], ["01/01 00:00", JAN]])("conversa típica em %s ⇒ chama o modelo", async (_l, ms) => {
    const p = provider(NO_SIGNAL);
    const r = await read(TYPICAL, ms, p);
    expect(r.reason).toBe("reader_abstain_no_fact");
    expect(p.calls).toBe(1);
  });
  it.each([["31/12 23:59:59", DEC], ["01/01 00:00", JAN]])("conversa acima da janela em %s ⇒ reader_budget antes da rede", async (_l, ms) => {
    const p = provider(NO_SIGNAL);
    expect((await read(HUGE, ms, p)).reason).toBe("reader_budget");
    expect(p.calls).toBe(0);
  });
  it("troca de fornecedor: o mesmo tamanho passa com um modelo de outro fornecedor e outro preço, sem mudar constante", async () => {
    const other = modelSpec("openai/gpt-6-astra");
    expect(other).toBeTruthy();
    expect(estimateCostUsd(other!, 9_000, 700, JAN)).toBeGreaterThan(estimateCostUsd(spec, 9_000, 700, JAN));
    const p = provider(NO_SIGNAL);
    expect((await read(TYPICAL, JAN, p, "openai/gpt-6-astra")).reason).toBe("reader_abstain_no_fact");
    expect(p.calls).toBe(1);
  });
  it("modelo sem preço no catálogo ⇒ reader_budget antes da rede", async () => {
    const p = provider(NO_SIGNAL);
    expect((await read(TYPICAL, Date.parse("2026-11-01T00:00:00Z"), p)).reason).toBe("reader_budget"); // antes da 1ª vigência
    expect(p.calls).toBe(0);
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

describe("2–4) extrator de aprendizado", () => {
  afterEach(() => vi.useRealTimers());
  const run = (ms: number, messages: TranscriptMessage[]) =>
    at(ms, async () => {
      const p = provider({ candidatos: [] });
      const r = await extractAndProposeLearnings(
        { trigger: "checkout_done", propertyId: "prop-1", messages, traceId: "t" },
        { env: ON, storedText: async () => OPEN_STORED_TEXT, provider: p, propose: vi.fn(), log: () => {} },
      );
      return { r, calls: p.calls };
    });
  it.each([["31/12 23:59:59", DEC], ["01/01 00:00", JAN]])("situação encerrada típica em %s ⇒ chama o modelo", async (_l, ms) => {
    const { r, calls } = await run(ms, CONV);
    expect(r.reason).not.toBe("budget_call_exceeded");
    expect(calls).toBe(1);
  });
  it.each([["31/12 23:59:59", DEC], ["01/01 00:00", JAN]])("transcrito acima da janela em %s ⇒ budget_call_exceeded antes da rede", async (_l, ms) => {
    const { r, calls } = await run(ms, LONG);
    expect(r).toMatchObject({ status: "skipped", reason: "budget_call_exceeded" });
    expect(calls).toBe(0);
  });
  it("modelo sem preço (antes da 1ª vigência do catálogo) ⇒ não chama", async () => {
    const { r, calls } = await run(Date.parse("2026-11-01T00:00:00Z"), CONV);
    expect(r).toMatchObject({ status: "skipped", reason: "budget_call_exceeded" });
    expect(calls).toBe(0);
  });
});
