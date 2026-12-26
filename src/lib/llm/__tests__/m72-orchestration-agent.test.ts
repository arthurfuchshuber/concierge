/**
 * M7.2 · 7.2.2 + 7.2.4: o agente orquestrado (esforço por etapa, prazo por chamada, repetição só da geração,
 * síntese final e fechamento parcial). Transporte falso: nenhuma chamada externa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Step = { kind: "tool"; name?: string } | { kind: "text"; text: string } | { kind: "hang" } | { kind: "erro" };
const script: Step[] = [];
const sent: Array<Record<string, unknown>> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const step = script.shift() ?? { kind: "text", text: "fim" };
    if (step.kind === "erro") return { res: new Response("{}", { status: 400 }), settle: async () => undefined };
    if (step.kind === "hang") {
      return await new Promise((_, reject) => {
        const fail = () => reject(new DOMException("abortado", "AbortError"));
        if (init.signal?.aborted) fail();
        init.signal?.addEventListener("abort", fail);
      });
    }
    if (url.endsWith("/chat/completions")) {
      // 7.2.10-A3: o reserva (Gemini) responde no formato de chat
      const message =
        step.kind === "tool"
          ? { content: null, tool_calls: [{ id: `c${sent.length}`, type: "function", function: { name: step.name ?? "ler", arguments: "{}" } }] }
          : { content: step.text };
      const json = { choices: [{ message, finish_reason: step.kind === "tool" ? "tool_calls" : "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } };
      return { res: new Response(JSON.stringify(json), { status: 200 }), settle: async () => undefined };
    }
    const output =
      step.kind === "tool"
        ? [{ type: "function_call", name: step.name ?? "ler", call_id: `c${sent.length}`, arguments: "{}" }]
        : [{ type: "message", content: [{ type: "output_text", text: step.text }] }];
    const payload = { output, usage: { input_tokens: 10, output_tokens: 2 } };
    const delta =
      step.kind === "text" ? `data: ${JSON.stringify({ type: "response.output_text.delta", delta: step.text })}\n\n` : "";
    const body = `${delta}data: ${JSON.stringify({ type: "response.completed", response: payload })}\n\n`;
    return { res: new Response(body, { status: 200 }), settle: async () => undefined };
  },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  script.length = 0;
  sent.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

/** 7.2.10-A2: o mesmo roteiro roda no laço antigo e no laço da fundação comum (ai-core). */
let engine: "legacy" | "ai-core" = "legacy";
const COST = { origin: "panel.assistant", tenantId: "t" } as never;
let executed = 0;
const tool = {
  name: "ler",
  description: "",
  parameters: { type: "object", properties: {} },
  execute: async () => {
    executed += 1;
    return { ok: 1 };
  },
};
const prep = { ...tool, name: "preparar_x" };

/** Orçamento falso: cada chamada recebe `ms` de prazo; `null` na posição = sem tempo. */
function budget(limits: Array<number | null>, fallback: number | null = 2_000) {
  return { callTimeoutMs: () => (limits.length ? limits.shift()! : fallback) };
}

async function run(opts: {
  base: "low" | "medium" | "high" | "max";
  action?: boolean;
  limits?: Array<number | null>;
  fallback?: number | null;
  tools?: unknown[];
  maxSteps?: number;
  signal?: AbortSignal;
  calls?: Array<Record<string, unknown>>;
}) {
  const { runAgent } = await import("@/lib/llm/gateway.server");
  const o = await import("@/lib/assistant/orchestration");
  return runAgent({
    task: "internal",
    engine,
    cost: COST,
    instructions: "BASE",
    input: [{ type: "message", role: "user", content: "pergunta" }],
    tools: (opts.tools ?? [tool]) as never,
    maxSteps: opts.maxSteps ?? 8,
    reasoningEffort: opts.base,
    signal: opts.signal,
    onModelCall: opts.calls ? (c) => opts.calls!.push(c as never) : undefined,
    orchestration: {
      policy: o.stepPolicy(opts.base, { action: Boolean(opts.action) }),
      budget: budget(opts.limits ?? [], opts.fallback === undefined ? 2_000 : opts.fallback),
      synthesisInstructions: o.SYNTHESIS_INSTRUCTIONS,
      partialInstructions: o.PARTIAL_INSTRUCTIONS,
    },
  });
}

const efforts = () => sent.map((b) => (b["reasoning"] as { effort?: string } | undefined)?.effort ?? b["reasoning_effort"]);
const models = () => sent.map((b) => b["model"]);
/** Instruções do pedido nos dois formatos (Responses: `instructions`; chat do reserva: mensagem de sistema). */
const instr = (b: Record<string, unknown>) =>
  String(b["instructions"] ?? (b["messages"] as Array<{ role: string; content: unknown }> | undefined)?.find((m) => m.role === "system")?.content ?? "");
const choices = () => sent.map((b) => b["tool_choice"]);

beforeEach(() => {
  executed = 0;
});

describe.each(["legacy", "ai-core"] as const)("motor %s", (eng) => {
  beforeEach(() => {
    engine = eng;
  });

  describe("7.2.2: esforço por etapa", () => {
    it("pergunta max com ferramentas: 1ª no max, leitura em medium, síntese no max sem ferramentas", async () => {
      script.push({ kind: "tool" }, { kind: "text", text: "rascunho" }, { kind: "text", text: "final" });
      const r = await run({ base: "max" });
      expect(efforts()).toEqual(["max", "medium", "max"]);
      expect(choices()).toEqual(["auto", "auto", "none"]);
      expect(String(sent[2]["instructions"])).toContain("as consultas terminaram");
      expect(r.text).toBe("final");
      expect(r.synthesis).toBe("done");
      expect(r.partial).toBe(false);
      expect(executed).toBe(1);
    });

    it("pergunta max respondida direto, sem ferramentas: uma chamada só, no max (sem síntese)", async () => {
      script.push({ kind: "text", text: "direto" });
      const r = await run({ base: "max" });
      expect(efforts()).toEqual(["max"]);
      expect(r.text).toBe("direto");
      expect(r.synthesis).toBeNull();
    });

    it("pergunta high: leitura em medium e nenhuma síntese", async () => {
      script.push({ kind: "tool" }, { kind: "tool" }, { kind: "text", text: "ok" });
      const r = await run({ base: "high" });
      expect(efforts()).toEqual(["high", "medium", "medium"]);
      expect(r.synthesis).toBeNull();
    });

    it("pedido de ação: esforço original em todas as etapas e sem síntese", async () => {
      script.push({ kind: "tool", name: "preparar_x" }, { kind: "text", text: "cartão" });
      const r = await run({ base: "max", action: true, tools: [prep] });
      expect(efforts()).toEqual(["max", "max"]);
      expect(r.synthesis).toBeNull();
    });

    it("pergunta low/medium não muda", async () => {
      script.push({ kind: "tool" }, { kind: "text", text: "ok" });
      await run({ base: "low" });
      expect(efforts()).toEqual(["low", "low"]);
    });
  });

  describe("7.2.2: prazo por chamada e repetição só da geração", () => {
    it("1ª chamada estoura: repete UMA vez em medium e segue", async () => {
      const calls: Array<Record<string, unknown>> = [];
      script.push({ kind: "hang" }, { kind: "text", text: "veio" });
      const r = await run({ base: "max", limits: [20, 2_000], calls });
      expect(efforts()).toEqual(["max", "medium"]);
      expect(r.text).toBe("veio");
      expect(calls[0]).toMatchObject({ ok: false, timedOut: true, effort: "max" });
      expect(calls[1]).toMatchObject({ ok: true, effort: "medium" });
    });

    it("leitura estoura duas vezes: a ferramenta NÃO roda de novo e o turno fecha parcial", async () => {
      script.push({ kind: "tool" }, { kind: "hang" }, { kind: "hang" }, { kind: "text", text: "Confirmado: x" });
      const r = await run({ base: "max", limits: [2_000, 20, 20, 2_000] });
      expect(executed).toBe(1);
      expect(r.stop).toBe("chamada_lenta");
      expect(r.partial).toBe(true);
      expect(r.text).toBe("Confirmado: x");
      // a última chamada é o fechamento parcial: sem ferramentas e em esforço baixo
      expect(choices().at(-1)).toBe("none");
      expect(efforts().at(-1)).toBe("low");
      expect(instr(sent.at(-1)!)).toContain("Pendente:");
    });

    it("sem tempo para a próxima chamada: para sem chamar o modelo e sem texto (a parcial fixa fica com o caller)", async () => {
      script.push({ kind: "tool" });
      const r = await run({ base: "max", limits: [2_000], fallback: null });
      expect(sent).toHaveLength(1);
      expect(r.stop).toBe("sem_tempo");
      expect(r.partial).toBe(true);
      expect(r.text).toBe("");
      expect(r.toolCalls).toHaveLength(1);
    });

    it("síntese estoura: fica a resposta já escrita e o rastro diz que a síntese não coube", async () => {
      script.push({ kind: "tool" }, { kind: "text", text: "resposta medium" }, { kind: "hang" });
      const r = await run({ base: "max", limits: [2_000, 2_000, 20] });
      expect(r.text).toBe("resposta medium");
      expect(r.synthesis).toBe("skipped");
      expect(r.partial).toBe(false);
      // síntese não repete
      expect(sent).toHaveLength(3);
    });

    it("passos esgotados chamando ferramentas: fechamento parcial com o motivo 'passos'", async () => {
      script.push({ kind: "tool" }, { kind: "tool" }, { kind: "text", text: "parcial" });
      const r = await run({ base: "max", maxSteps: 2 });
      expect(r.stop).toBe("passos");
      expect(r.partial).toBe(true);
      expect(r.text).toBe("parcial");
    });

    it("cancelamento de quem chamou não vira repetição: o erro sobe", async () => {
      const ctl = new AbortController();
      script.push({ kind: "hang" });
      setTimeout(() => ctl.abort(), 20);
      await expect(run({ base: "max", signal: ctl.signal, limits: [5_000] })).rejects.toThrow();
      expect(sent).toHaveLength(1);
    });

    it("o texto de cada chamada (inclusive a repetição) chega com um índice novo, para a tela descartar o anterior", async () => {
      const { runAgent } = await import("@/lib/llm/gateway.server");
      const o = await import("@/lib/assistant/orchestration");
      const seqs: number[] = [];
      script.push({ kind: "hang" }, { kind: "tool" }, { kind: "text", text: "x" }, { kind: "text", text: "y" });
      await runAgent({
        task: "internal",
      engine,
        cost: COST,
        instructions: "",
        input: [{ type: "message", role: "user", content: "p" }],
        tools: [tool as never],
        reasoningEffort: "max",
        onTextDelta: (_d, s) => seqs.push(s),
        orchestration: {
          policy: o.stepPolicy("max", { action: false }),
          budget: budget([20, 2_000]),
          synthesisInstructions: "",
          partialInstructions: "",
        },
      });
      // repetição (2ª), leitura (3ª) e síntese (4ª): cada uma com índice próprio, sempre crescente
      expect(sent).toHaveLength(4);
      expect(seqs).toEqual([3, 4]);
    });
  });
});

/** Caso real de 26/12 (pergunta dos danos): a síntese respondeu em 2 s, sem texto, e o rastro dizia "sem tempo". */
describe("fim da síntese no laço da fundação comum", () => {
  beforeEach(() => {
    engine = "ai-core";
  });
  const last = (calls: Array<Record<string, unknown>>) => calls.at(-1)!;

  it("síntese sem texto: fica a resposta já escrita e o rastro diz que veio vazia", async () => {
    script.push({ kind: "tool" }, { kind: "text", text: "resposta medium" }, { kind: "text", text: "" });
    const calls: Array<Record<string, unknown>> = [];
    const r = await run({ base: "max", calls });
    expect(r).toMatchObject({ text: "resposta medium", synthesis: "empty", partial: false });
    expect(last(calls)).toMatchObject({ final: true, ok: true, emptyFinish: "stop" });
    expect(calls.slice(0, -1).some((c) => "emptyFinish" in c)).toBe(false);
  });

  it("síntese que pede ferramenta: a ferramenta não roda e o rastro guarda o pedido", async () => {
    script.push({ kind: "tool" }, { kind: "text", text: "resposta medium" }, { kind: "tool" });
    const calls: Array<Record<string, unknown>> = [];
    const r = await run({ base: "max", calls });
    expect(r).toMatchObject({ text: "resposta medium", synthesis: "empty" });
    expect(last(calls)).toMatchObject({ final: true, emptyFinish: "tool_calls" });
    expect(executed).toBe(1);
  });

  it("síntese com texto não ganha marca nenhuma", async () => {
    script.push({ kind: "tool" }, { kind: "text", text: "rascunho" }, { kind: "text", text: "final" });
    const calls: Array<Record<string, unknown>> = [];
    const r = await run({ base: "max", calls });
    expect(r).toMatchObject({ text: "final", synthesis: "done" });
    expect(calls.some((c) => "emptyFinish" in c)).toBe(false);
  });

  it("a chamada da síntese falha no provedor: motivo próprio, resposta preservada", async () => {
    script.push({ kind: "tool" }, { kind: "text", text: "resposta medium" }, { kind: "erro" });
    const r = await run({ base: "max" });
    expect(r).toMatchObject({ text: "resposta medium", synthesis: "failed" });
  });
});
