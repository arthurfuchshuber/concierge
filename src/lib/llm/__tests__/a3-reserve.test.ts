/**
 * 7.2.10-A3: reserva Astra <-> Flash no agente do Assistente (só no caminho ai-core), pela matriz única de falhas
 * (`ai-core/reserve.ts`). Transporte falso no nível do `meteredFetch`: nenhuma chamada externa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ASTRA = "openai/gpt-6-astra";
const FLASH = "google/gemini-3.8-flash";

type Step =
  | { kind: "tools"; calls: string[] }
  | { kind: "text"; text: string }
  | { kind: "status"; status: number }
  | { kind: "throw"; error: Error }
  | { kind: "raw"; body: string }
  | { kind: "hang" }
  | { kind: "streamThenHang"; text: string };

const script: Step[] = [];
const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
const opened: Array<{ model: unknown; wire: unknown }> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (url: string, init: RequestInit, call: Record<string, unknown>) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    opened.push({ model: call["model"], wire: call["wire"] });
    const step = script.shift() ?? { kind: "text", text: "fim" };
    if (step.kind === "throw") throw step.error;
    if (step.kind === "hang")
      return await new Promise((_, reject) => {
        const fail = () => reject(new DOMException("abortado", "AbortError"));
        if (init.signal?.aborted) fail();
        init.signal?.addEventListener("abort", fail);
      });
    if (step.kind === "status") return { res: new Response("erro", { status: step.status }), settle: async () => undefined };
    if (step.kind === "streamThenHang") {
      const enc = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(`data: ${JSON.stringify({ type: "response.output_text.delta", delta: step.text })}\n\n`));
          const fail = () => c.error(new DOMException("abortado", "AbortError"));
          if (init.signal?.aborted) fail();
          init.signal?.addEventListener("abort", fail);
        },
      });
      return { res: new Response(body, { status: 200 }), settle: async () => undefined };
    }
    if (step.kind === "raw") return { res: new Response(step.body, { status: 200 }), settle: async () => undefined };
    const n = sent.length;
    if (url.endsWith("/chat/completions")) {
      const message =
        step.kind === "tools"
          ? { content: null, tool_calls: step.calls.map((name, i) => ({ id: `g${n}_${i}`, type: "function", function: { name, arguments: "{}" } })) }
          : { content: step.text };
      const json = { choices: [{ message, finish_reason: step.kind === "tools" ? "tool_calls" : "stop" }], usage: { prompt_tokens: 50, completion_tokens: 5 } };
      return { res: new Response(JSON.stringify(json), { status: 200 }), settle: async () => undefined };
    }
    const output =
      step.kind === "tools"
        ? step.calls.map((name, i) => ({ type: "function_call", name, call_id: `c${n}_${i}`, arguments: "{}" }))
        : [{ type: "message", content: [{ type: "output_text", text: step.text }] }];
    const delta = step.kind === "text" ? `data: ${JSON.stringify({ type: "response.output_text.delta", delta: step.text })}\n\n` : "";
    const body = `${delta}data: ${JSON.stringify({ type: "response.completed", response: { output, usage: { input_tokens: 100, output_tokens: 10 } } })}\n\n`;
    return { res: new Response(body, { status: 200 }), settle: async () => undefined };
  },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  script.length = 0;
  sent.length = 0;
  opened.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

const COST = { origin: "panel.assistant", tenantId: "t" } as never;

function toolkit() {
  const log: string[] = [];
  const tools = [
    {
      name: "ler",
      description: "lê",
      parameters: {
        type: "object",
        properties: { id: { type: ["string", "null"] }, tipo: { type: "string", enum: ["a", "b"] } },
        required: ["id", "tipo"],
        additionalProperties: false,
      },
      execute: async () => {
        log.push("ler");
        return { ok: 1 };
      },
    },
    {
      name: "negado",
      description: "sem permissão",
      parameters: { type: "object", properties: {} },
      execute: async () => {
        log.push("negado");
        return { erro: "sem_permissao", mensagem: "Você não tem acesso a este imóvel." };
      },
    },
  ];
  return { log, tools };
}

async function run(steps: Step[], extra: Record<string, unknown> = {}) {
  const { runAgent } = await import("@/lib/llm/gateway.server");
  script.push(...steps);
  const kit = toolkit();
  const switches: unknown[] = [];
  const deltas: string[] = [];
  const r = await runAgent({
    task: "internal",
    engine: "ai-core",
    cost: COST,
    instructions: "INSTR",
    input: [{ type: "message", role: "user", content: "pergunta" }],
    tools: kit.tools as never,
    maxSteps: 4,
    reasoningEffort: "max",
    onReserve: (s) => switches.push(s),
    onTextDelta: (d) => deltas.push(d),
    ...extra,
  });
  return { r, log: kit.log, switches, deltas };
}

async function failure(steps: Step[], extra: Record<string, unknown> = {}) {
  try {
    await run(steps, extra);
    return null;
  } catch (err) {
    return err as Error & { status?: number };
  }
}

describe("7.2.10-A3: falha recuperável do provedor troca para o reserva", () => {
  it.each([
    ["429", { kind: "status", status: 429 } as Step, "rate_limited"],
    ["503", { kind: "status", status: 503 } as Step, "provider_unavailable"],
    ["rede", { kind: "throw", error: new TypeError("fetch failed") } as Step, "network"],
  ])("%s: o Flash responde, com esforço traduzido, esquema do Gemini e preço do Flash", async (_n, fail, reason) => {
    const { r, switches, deltas } = await run([fail, { kind: "text", text: "respondi pelo reserva" }]);
    expect(r.text).toBe("respondi pelo reserva");
    expect(r.model).toBe(FLASH);
    expect(switches).toEqual([{ from: ASTRA, to: FLASH, reason, step: 1 }]);
    expect(r.reserveSwitches).toEqual(switches);
    const flash = sent[1]!;
    expect(flash.url).toMatch(/\/chat\/completions$/);
    expect(flash.body["model"]).toBe(FLASH);
    // max (L4) no Gemini = high: max/xhigh nunca chegam ao Gemini
    expect(flash.body["reasoning_effort"]).toBe("high");
    const fn = (flash.body["tools"] as Array<{ function: Record<string, unknown> }>)[0]!.function;
    expect(fn).not.toHaveProperty("strict");
    expect(fn["parameters"]).toEqual({
      type: "object",
      properties: { id: { type: "string", nullable: true }, tipo: { type: "string", enum: ["a", "b"] } },
      required: ["id", "tipo"],
      additionalProperties: false,
    });
    expect(opened.at(-1)).toEqual({ model: FLASH, wire: "chat" });
    // o texto do reserva (sem fluxo) chega à tela inteiro
    expect(deltas).toEqual(["respondi pelo reserva"]);
    const { estimateCostUsd } = await import("@/lib/llm/models");
    expect(r.usage.costUsd).toBeCloseTo(estimateCostUsd(FLASH, 50, 5), 10);
  });

  it("ferramenta já executada NÃO roda de novo: o reserva recebe o mesmo estado neutro e segue no resto do turno", async () => {
    const { r, log } = await run([
      { kind: "tools", calls: ["ler"] },
      { kind: "status", status: 429 },
      { kind: "tools", calls: ["ler", "negado"] },
      { kind: "text", text: "pronto" },
    ]);
    expect(r.text).toBe("pronto");
    // 1ª leitura no Astra; a 2ª (mesmos argumentos) vem do cache; "negado" roda uma vez
    expect(log).toEqual(["ler", "negado"]);
    const flashCalls = sent.filter((s) => s.body["model"] === FLASH);
    expect(flashCalls).toHaveLength(2); // a troca vale para o resto do turno
    const msgs = flashCalls[0]!.body["messages"] as Array<Record<string, unknown>>;
    expect(msgs.map((m) => m["role"])).toEqual(["system", "user", "assistant", "tool"]);
    expect(r.reserveSwitches).toHaveLength(1);
  });

  it("prazo da chamada estourado com orçamento restante: a repetição vai ao reserva", async () => {
    const o = await import("@/lib/assistant/orchestration");
    const { runAgent } = await import("@/lib/llm/gateway.server");
    script.push({ kind: "hang" }, { kind: "text", text: "pelo reserva" });
    const limits = [20, 2_000];
    const switches: unknown[] = [];
    const r = await runAgent({
      task: "internal",
      engine: "ai-core",
      cost: COST,
      instructions: "",
      input: [{ type: "message", role: "user", content: "p" }],
      tools: [],
      reasoningEffort: "max",
      onReserve: (s) => switches.push(s),
      orchestration: {
        policy: o.stepPolicy("max", { action: false }),
        budget: { callTimeoutMs: () => (limits.length ? limits.shift()! : 2_000) },
        synthesisInstructions: "",
        partialInstructions: "",
      },
    });
    expect(r.text).toBe("pelo reserva");
    expect(switches).toEqual([{ from: ASTRA, to: FLASH, reason: "timeout", step: 1 }]);
    // esforço de repetição (medium) traduzido para o Gemini
    expect(sent[1]!.body).toMatchObject({ model: FLASH, reasoning_effort: "medium" });
  });
});

describe("7.2.10-A3: prazo estourado (ajustes do parecer do GPT)", () => {
  async function orchestrated(steps: Step[], limits: Array<number | null>) {
    const o = await import("@/lib/assistant/orchestration");
    const { runAgent } = await import("@/lib/llm/gateway.server");
    script.push(...steps);
    const switches: unknown[] = [];
    const deltas: Array<[string, number]> = [];
    const r = await runAgent({
      task: "internal",
      engine: "ai-core",
      cost: COST,
      instructions: "",
      input: [{ type: "message", role: "user", content: "p" }],
      tools: [],
      reasoningEffort: "max",
      onReserve: (sw) => switches.push(sw),
      onTextDelta: (d, seq) => deltas.push([d, seq]),
      orchestration: {
        policy: o.stepPolicy("max", { action: false }),
        budget: { callTimeoutMs: () => (limits.length ? limits.shift()! : null) },
        synthesisInstructions: "",
        partialInstructions: "",
      },
    });
    return { r, switches, deltas };
  }

  it("texto parcial já na tela e depois o prazo estoura: NÃO vai ao Flash (repete no mesmo modelo, como na 7.2.2)", async () => {
    const { r, switches, deltas } = await orchestrated(
      [{ kind: "streamThenHang", text: "Começando a" }, { kind: "text", text: "resposta completa" }],
      [30, 2_000],
    );
    expect(switches).toEqual([]);
    expect(sent.map((x) => x.body["model"])).toEqual([ASTRA, ASTRA]);
    expect(sent.some((x) => x.url.endsWith("/chat/completions"))).toBe(false);
    expect(r.text).toBe("resposta completa");
    // o texto parcial veio num índice e a repetição noutro (a tela descarta o anterior)
    expect(deltas[0]![1]).toBeLessThan(deltas.at(-1)![1]);
  });

  it("prazo estoura sem orçamento para outra chamada: nenhuma troca registrada e nenhum pedido ao Flash", async () => {
    const { r, switches } = await orchestrated([{ kind: "hang" }], [20]);
    expect(switches).toEqual([]);
    expect(r).not.toHaveProperty("reserveSwitches");
    expect(sent.map((x) => x.body["model"])).toEqual([ASTRA]);
    expect(r.stop).toBe("sem_tempo");
  });
});

describe("7.2.10-A3: o que NUNCA aciona a reserva", () => {
  it.each([402, 400, 422, 401, 403, 404])("HTTP %i: erro sobe, um único modelo chamado", async (status) => {
    const err = await failure([{ kind: "status", status }]);
    expect(err?.name).toBe("AiGatewayError");
    expect(sent.map((s) => s.body["model"])).toEqual([ASTRA]);
  });

  it("resposta truncada (fluxo sem evento final): erro, sem reserva", async () => {
    const err = await failure([{ kind: "raw", body: 'data: {"type":"response.created"}\n\n' }]);
    expect(err).not.toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("falha do provedor depois que o texto já chegou à tela: sem reserva (nunca resposta duplicada)", async () => {
    const body =
      `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "Começando" })}\n\n` +
      `data: ${JSON.stringify({ type: "response.failed", response: { status: "failed" } })}\n\n`;
    const err = await failure([{ kind: "raw", body }]);
    expect(err).not.toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("recusa do livro de custos (orçamento esgotado): sobe igual, sem reserva", async () => {
    const { AiCostLedgerError } = await import("@/lib/ai-cost/metered-fetch.server");
    const err = await failure([{ kind: "throw", error: new AiCostLedgerError("budget_daily_exceeded") }]);
    expect(err?.name).toBe("AiCostLedgerError");
    expect(sent).toHaveLength(1);
  });

  it("cancelamento de quem chamou: sem reserva", async () => {
    const ctl = new AbortController();
    ctl.abort();
    const err = await failure([{ kind: "throw", error: new DOMException("abortado", "AbortError") }], { signal: ctl.signal });
    expect(err).not.toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("erro de negócio ou autorização (resultado de ferramenta) não é falha do provedor: mesmo modelo até o fim", async () => {
    const { r, log, switches } = await run([{ kind: "tools", calls: ["negado"] }, { kind: "text", text: "Você não tem acesso a esse imóvel." }]);
    expect(log).toEqual(["negado"]);
    expect(switches).toEqual([]);
    expect(r.model).toBe(ASTRA);
    expect(r).not.toHaveProperty("reserveSwitches");
    expect(sent.every((s) => s.body["model"] === ASTRA)).toBe(true);
  });

  it("o caminho antigo continua sem reserva nova (a chave desligada não muda nada)", async () => {
    const { runAgent } = await import("@/lib/llm/gateway.server");
    script.push({ kind: "status", status: 429 });
    await expect(
      runAgent({ task: "internal", cost: COST, instructions: "", input: [{ type: "message", role: "user", content: "p" }], tools: [], maxSteps: 1 }),
    ).rejects.toThrow();
    expect(sent.map((s) => s.body["model"])).toEqual([ASTRA]);
  });
});

describe("7.2.10-A3: política única", () => {
  it("só rede, 429 e 5xx trocam; nenhum outro código", async () => {
    const { LLM_ERROR_CODES } = await import("@/lib/ai-core/contracts");
    const { reserveReasonFor } = await import("@/lib/ai-core/reserve");
    const on = LLM_ERROR_CODES.filter((c) => reserveReasonFor(c) !== null);
    expect([...on].sort()).toEqual(["network", "provider_unavailable", "rate_limited"]);
  });
});
