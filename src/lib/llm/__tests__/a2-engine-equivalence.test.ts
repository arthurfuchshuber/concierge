/**
 * 7.2.10-A2: o agente do Assistente do Painel no laço antigo e no laço da fundação comum (ai-core), com o MESMO
 * modelo (Astra), dá o mesmo resultado: texto, ferramentas (mesmas, mesmos argumentos, mesma ordem), passos,
 * consumo, custo, fluxo de texto, medição, erros e autorização (as ferramentas são as mesmas funções do caller).
 * Transporte falso no nível do `meteredFetch`: nenhuma chamada externa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { name: string; args?: Record<string, unknown> };
type Step =
  | { kind: "tools"; calls: Call[]; preamble?: string }
  | { kind: "text"; text: string }
  | { kind: "status"; status: number }
  | { kind: "throw"; error: Error };

const script: Step[] = [];
const sent: Array<Record<string, unknown>> = [];
const opened: Array<Record<string, unknown>> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (_url: string, init: RequestInit, call: Record<string, unknown>) => {
    sent.push(JSON.parse(String(init.body)));
    opened.push({ model: call["model"], wire: call["wire"], origin: (call["cost"] as { origin?: string })?.origin });
    const step = script.shift() ?? { kind: "text", text: "fim" };
    if (step.kind === "throw") throw step.error;
    if (step.kind === "status") return { res: new Response("erro", { status: step.status }), settle: async () => undefined };
    const n = sent.length;
    const output =
      step.kind === "tools"
        ? [
            ...(step.preamble ? [{ type: "message", content: [{ type: "output_text", text: step.preamble }] }] : []),
            ...step.calls.map((c, i) => ({
              type: "function_call",
              name: c.name,
              call_id: `c${n}_${i}`,
              arguments: JSON.stringify(c.args ?? {}),
            })),
          ]
        : [{ type: "message", content: [{ type: "output_text", text: step.text }] }];
    const payload = { output, usage: { input_tokens: 100 * n, output_tokens: 7 * n } };
    const text = step.kind === "text" ? step.text : (step.preamble ?? "");
    const deltas = text
      ? text
          .split(" ")
          .map((w, i) => `data: ${JSON.stringify({ type: "response.output_text.delta", delta: (i ? " " : "") + w })}\n\n`)
          .join("")
      : "";
    const body = `${deltas}data: ${JSON.stringify({ type: "response.completed", response: payload })}\n\n`;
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

describe("normalização de durationMs (só para a comparação entre motores)", () => {
  it("aceita duração válida e recusa ausente, negativa, NaN ou texto", () => {
    expect(withoutDurations({ toolCalls: [{ name: "a", durationMs: 0 }, { name: "b", durationMs: 3 }] })).toEqual({
      toolCalls: [{ name: "a", durationMs: "medido" }, { name: "b", durationMs: "medido" }],
    });
    for (const bad of [undefined, -1, Number.NaN, "1", Number.POSITIVE_INFINITY])
      expect(() => withoutDurations({ toolCalls: [{ name: "a", durationMs: bad }] })).toThrow(/durationMs inválido/);
  });
});

const COST = { origin: "panel.assistant", tenantId: "t" } as never;

/** Ferramentas com registro de execução: a autorização mora dentro delas (fechamento do caller). */
function toolkit() {
  const log: string[] = [];
  const mk = (name: string, impl?: (a: Record<string, unknown>) => unknown) => ({
    name,
    description: `ferramenta ${name}`,
    parameters: { type: "object", properties: { id: { type: "string" } }, required: [] },
    execute: async (a: Record<string, unknown>) => {
      log.push(`${name}:${JSON.stringify(a)}`);
      return impl ? impl(a) : { name, a };
    },
  });
  return {
    log,
    tools: [
      mk("ler"),
      mk("preparar_x"),
      mk("negado", () => ({ error: "Sem permissão para este imóvel." })),
      mk("quebra", () => {
        throw new Error("falhou lá dentro");
      }),
    ],
  };
}

type Engine = "legacy" | "ai-core";

/**
 * `durationMs` de cada ferramenta é tempo de relógio (Date.now): oscila 0/1 ms entre os motores e fazia o `toEqual`
 * falhar de vez em quando na CI. Primeiro EXIGE que toda chamada tenha duração numérica, finita e ≥ 0 (valor inválido
 * igual nos dois motores não passa); depois troca o valor por um marcador fixo para não comparar o relógio.
 */
function withoutDurations(run: unknown): unknown {
  const r = run as { toolCalls?: Array<Record<string, unknown>> } | null;
  if (!r || !Array.isArray(r.toolCalls)) return run;
  return {
    ...r,
    toolCalls: r.toolCalls.map((c) => {
      const { durationMs, ...rest } = c;
      expect(typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs >= 0, `durationMs inválido: ${String(durationMs)}`).toBe(true);
      return { ...rest, durationMs: "medido" };
    }),
  };
}

async function runBoth(steps: Step[], extra: Record<string, unknown> = {}) {
  const { runAgent } = await import("@/lib/llm/gateway.server");
  const out: Record<Engine, { run: unknown; log: string[]; deltas: Array<[string, number]>; calls: unknown[]; bodies: Array<Record<string, unknown>>; opened: unknown[] }> = {} as never;
  for (const engine of ["legacy", "ai-core"] as const) {
    script.length = 0;
    sent.length = 0;
    opened.length = 0;
    script.push(...steps.map((s) => ({ ...s })));
    const kit = toolkit();
    const deltas: Array<[string, number]> = [];
    const calls: unknown[] = [];
    const run = await runAgent({
      task: "internal",
      engine,
      cost: COST,
      instructions: "INSTR",
      input: [
        { type: "message", role: "user", content: "antes" },
        { type: "message", role: "assistant", content: "resposta antiga" },
        { type: "message", role: "user", content: "pergunta" },
      ],
      tools: kit.tools as never,
      maxSteps: 4,
      reasoningEffort: "max",
      onTextDelta: (d, s) => deltas.push([d, s]),
      onModelCall: (c) => calls.push({ ...c, ms: 0 }),
      ...extra,
    });
    out[engine] = { run: withoutDurations(run), log: kit.log, deltas, calls, bodies: [...sent], opened: [...opened] };
  }
  return out;
}

/** Partes do pedido que precisam ser iguais nos dois motores (o formato do estado entre rodadas muda, por desenho). */
const shape = (b: Record<string, unknown>) => ({
  model: b["model"],
  instructions: b["instructions"],
  stream: b["stream"],
  store: b["store"],
  effort: (b["reasoning"] as { effort?: string } | undefined)?.effort,
  tool_choice: b["tool_choice"],
  tools: b["tools"],
  max_output_tokens: b["max_output_tokens"],
});

describe("7.2.10-A2: equivalência dos dois motores com o mesmo modelo", () => {
  it("resposta direta: mesmo texto, consumo, custo, fluxo e medição", async () => {
    const r = await runBoth([{ kind: "text", text: "tudo certo por aqui" }]);
    expect(r["ai-core"].run).toEqual(r.legacy.run);
    expect(r["ai-core"].deltas).toEqual(r.legacy.deltas);
    expect(r["ai-core"].calls).toEqual(r.legacy.calls);
    expect(r["ai-core"].bodies.map(shape)).toEqual(r.legacy.bodies.map(shape));
    expect(r["ai-core"].opened).toEqual(r.legacy.opened);
  });

  it("ferramentas em paralelo, cache de leitura, preparar_ fora do cache, recusa e falha da ferramenta", async () => {
    const steps: Step[] = [
      {
        kind: "tools",
        preamble: "vou olhar",
        calls: [
          { name: "ler", args: { id: "a" } },
          { name: "negado", args: { id: "b" } },
          { name: "quebra" },
          { name: "desconhecida" },
        ],
      },
      { kind: "tools", calls: [{ name: "ler", args: { id: "a" } }, { name: "preparar_x", args: { id: "c" } }, { name: "preparar_x", args: { id: "c" } }] },
      { kind: "text", text: "pronto com tudo" },
    ];
    const r = await runBoth(steps);
    expect(r["ai-core"].run).toEqual(r.legacy.run);
    // mesmas execuções reais, mesma ordem: a leitura repetida veio do cache, o preparar_ rodou as duas vezes
    expect(r["ai-core"].log).toEqual(r.legacy.log);
    expect(r.legacy.log.filter((l) => l.startsWith("ler"))).toHaveLength(1);
    expect(r.legacy.log.filter((l) => l.startsWith("preparar_x"))).toHaveLength(2);
    expect(r["ai-core"].deltas).toEqual(r.legacy.deltas);
    expect(r["ai-core"].calls).toEqual(r.legacy.calls);
    expect(r["ai-core"].bodies.map(shape)).toEqual(r.legacy.bodies.map(shape));
  });

  it("o resultado de cada ferramenta volta ao modelo igual (mesmo texto, mesmo teto de 20 mil caracteres com aviso)", async () => {
    const r = await runBoth([{ kind: "tools", calls: [{ name: "ler", args: { id: "x".repeat(30_000) } }] }, { kind: "text", text: "ok" }]);
    const outputsOf = (b: Record<string, unknown>) =>
      (b["input"] as Array<Record<string, unknown>>).filter((i) => i["type"] === "function_call_output").map((i) => i["output"]);
    expect(outputsOf(r["ai-core"].bodies[1]!)).toEqual(outputsOf(r.legacy.bodies[1]!));
    // 7.2.8: o corte cego no meio do JSON deu lugar a um resultado válido, dentro do teto e com o aviso do corte
    const output = String(outputsOf(r.legacy.bodies[1]!)[0]);
    expect(output.length).toBeLessThanOrEqual(20_000);
    expect(JSON.parse(output)).toMatchObject({ truncado: true });
  });

  it("passos esgotados sem texto: a mesma rodada final de resumo, sem ferramentas e em esforço baixo", async () => {
    const steps: Step[] = [
      { kind: "tools", calls: [{ name: "ler", args: { id: "1" } }] },
      { kind: "tools", calls: [{ name: "ler", args: { id: "2" } }] },
      { kind: "text", text: "achei isso, falta aquilo?" },
    ];
    const r = await runBoth(steps, { maxSteps: 2 });
    expect(r["ai-core"].run).toEqual(r.legacy.run);
    expect(r["ai-core"].bodies.map(shape)).toEqual(r.legacy.bodies.map(shape));
    expect(shape(r.legacy.bodies[2]!)).toMatchObject({ tool_choice: "none", effort: "low" });
  });

  it("esforço 'auto' não fixa o raciocínio nos dois motores", async () => {
    const r = await runBoth([{ kind: "text", text: "x" }], { reasoningEffort: "auto" });
    expect(shape(r.legacy.bodies[0]!).effort).toBeUndefined();
    expect(shape(r["ai-core"].bodies[0]!).effort).toBeUndefined();
  });

  it("ferramentas no contrato estrito nos dois motores", async () => {
    const r = await runBoth([{ kind: "text", text: "x" }]);
    const t = (r["ai-core"].bodies[0]!["tools"] as Array<Record<string, unknown>>)[0]!;
    expect(t["strict"]).toBe(true);
    expect((t["parameters"] as { required: string[] }).required).toEqual(["id"]);
  });
});

describe("7.2.10-A2: erros iguais nos dois motores", () => {
  async function errorOf(engine: Engine, steps: Step[]) {
    const { runAgent } = await import("@/lib/llm/gateway.server");
    script.length = 0;
    sent.length = 0;
    script.push(...steps);
    try {
      await runAgent({
        task: "internal",
        engine,
        cost: COST,
        instructions: "",
        input: [{ type: "message", role: "user", content: "p" }],
        tools: [],
        maxSteps: 1,
      });
      return null;
    } catch (err) {
      return { name: (err as Error).name, message: (err as Error).message, status: (err as { status?: number }).status };
    }
  }

  // 429 e 5xx: no ai-core acionam a reserva (7.2.10-A3, `a3-reserve.test.ts`); os demais seguem iguais
  it.each([402, 400, 401, 404])("HTTP %i vira o mesmo erro do gateway", async (status) => {
    expect(await errorOf("ai-core", [{ kind: "status", status }])).toEqual(await errorOf("legacy", [{ kind: "status", status }]));
  });

  it("falha do livro de custos (ou da rede) sobe igual, sem virar erro genérico", async () => {
    const { AiCostLedgerError } = await import("@/lib/ai-cost/metered-fetch.server");
    const a = await errorOf("legacy", [{ kind: "throw", error: new AiCostLedgerError("budget_daily_exceeded") }]);
    const b = await errorOf("ai-core", [{ kind: "throw", error: new AiCostLedgerError("budget_daily_exceeded") }]);
    expect(b).toEqual(a);
    expect(a?.name).toBe("AiCostLedgerError");
  });
});

describe("7.2.10-A2: entrada com imagem e chave", () => {
  it("texto e imagem do usuário chegam ao modelo no mesmo formato", async () => {
    const img = "data:image/png;base64,AAAA";
    const r = await runBoth([{ kind: "text", text: "vi a foto" }], {
      input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "olha" }, { type: "input_image", image_url: img }] }],
    });
    const msg = (b: Record<string, unknown>) => (b["input"] as Array<Record<string, unknown>>)[0];
    expect(msg(r["ai-core"].bodies[0]!)).toEqual({
      type: "message",
      role: "user",
      content: [{ type: "input_text", text: "olha" }, { type: "input_image", image_url: img }],
    });
    expect(msg(r.legacy.bodies[0]!)).toMatchObject({ role: "user" });
  });

  it("entrada que não é mensagem é recusada no ai-core (nunca vira pedido malformado)", async () => {
    const { agentInputToMessages } = await import("@/lib/llm/gateway.server");
    expect(() => agentInputToMessages([{ type: "function_call", name: "x" }])).toThrow(/não suportada/);
  });

  it("a chave do Assistente nasce DESLIGADA e só liga com valor explícito", async () => {
    const { assistantAgentEngine } = await import("@/lib/assistant/ai-core-flag");
    expect(assistantAgentEngine({})).toBe("legacy");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: "" })).toBe("legacy");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: "off" })).toBe("legacy");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: "talvez" })).toBe("legacy");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: "on" })).toBe("ai-core");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: " TRUE " })).toBe("ai-core");
    expect(assistantAgentEngine({ ASSISTANT_AI_CORE: "1" })).toBe("ai-core");
  });
});
