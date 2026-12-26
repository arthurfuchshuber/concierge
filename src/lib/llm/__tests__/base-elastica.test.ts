/**
 * Base elástica (decisão do titular, 26/12/2026): cada modelo decide quanto pensar e quando passar ao outro. Agente,
 * laço e tradução para o fornecedor são os de produção; só o transporte é falso (nenhuma chamada externa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CircuitBreaker } from "@/lib/ai-core/router/breaker";
import {
  HANDOFF_TOOL,
  HANDOFF_TOOL_NAME,
  HandoffLedger,
  parseHandoffArgs,
} from "@/lib/ai-core/elasticity";
import { catalogSpec } from "@/lib/ai-core/catalog";
import { streamTextBuffer } from "@/lib/assistant/stream-text";
import { AiCostLedgerError } from "@/lib/ai-cost/metered-fetch.server";

const ASTRA = "openai/gpt-6-astra";
const FLASH = "google/gemini-3.8-flash";
const HELIUM = "google/gemini-helium";

type Call = { name: string; args?: Record<string, unknown> };
type Step =
  | { kind: "tools"; calls: Call[]; text?: string }
  | { kind: "text"; text: string }
  | { kind: "status"; status: number }
  | { kind: "ledger" };

const script: Step[] = [];
const sent: Array<Record<string, unknown>> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    const step = script.shift() ?? { kind: "text", text: "fim" };
    const settle = async () => undefined;
    if (step.kind === "ledger") throw new AiCostLedgerError("budget_daily_exceeded");
    if (step.kind === "status")
      return { res: new Response("erro", { status: step.status }), settle };
    const n = sent.length;
    const text = step.text ?? "";
    const calls = step.kind === "tools" ? step.calls : [];
    if (url.endsWith("/chat/completions")) {
      const message = {
        content: text,
        ...(calls.length
          ? {
              tool_calls: calls.map((c, i) => ({
                id: `g${n}_${i}`,
                type: "function",
                function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
              })),
            }
          : {}),
      };
      return {
        res: new Response(
          JSON.stringify({
            choices: [{ message, finish_reason: calls.length ? "tool_calls" : "stop" }],
            usage: { prompt_tokens: 50, completion_tokens: 5 },
          }),
        ),
        settle,
      };
    }
    const output = [
      ...(text ? [{ type: "message", content: [{ type: "output_text", text }] }] : []),
      ...calls.map((c, i) => ({
        type: "function_call",
        name: c.name,
        call_id: `c${n}_${i}`,
        arguments: JSON.stringify(c.args ?? {}),
      })),
    ];
    return {
      res: new Response(
        `data: ${JSON.stringify({ type: "response.completed", response: { output, usage: { input_tokens: 100, output_tokens: 10 } } })}\n\n`,
      ),
      settle,
    };
  },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  script.length = 0;
  sent.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

const PASS: Call = {
  name: HANDOFF_TOOL_NAME,
  args: { motivo: "conta difícil", falta_resolver: "conciliar os valores" },
};
const pass = (...before: Call[]): Step => ({ kind: "tools", calls: [...before, PASS] });
const use = (...calls: Call[]): Step => ({ kind: "tools", calls });
const say = (text: string): Step => ({ kind: "text", text });

async function run(
  steps: Step[],
  opts: {
    budget?: () => number | null;
    breaker?: CircuitBreaker;
    maxSteps?: number;
    modelDecides?: boolean;
    primaryModel?: string;
    message?: string;
  } = {},
) {
  const { ELASTIC_STEP_POLICY } = await import("@/lib/assistant/orchestration");
  const { runAgent } = await import("@/lib/llm/gateway.server");
  script.push(...steps);
  const log: string[] = [];
  const deltas: string[] = [];
  const live = streamTextBuffer(); // o mesmo acumulador da tela do Painel
  let shown = "";
  const tool = (name: string, result: unknown) => ({
    name,
    description: name,
    parameters: {
      type: "object",
      properties: { imovel: { type: ["string", "null"] } },
      required: ["imovel"],
      additionalProperties: false,
    },
    execute: async () => (log.push(name), result),
  });
  const r = await runAgent({
    task: "internal",
    engine: "ai-core",
    cost: { origin: "panel.assistant", tenantId: "t" } as never,
    instructions: "INSTR",
    input: [{ type: "message", role: "user", content: opts.message ?? "pergunta" }],
    tools: [
      tool("agenda", { itens: ["limpeza 10h"] }),
      tool("consultar_danos_portfolio", { itens: [] }),
      tool("exportar_relatorio_pdf", { url: "x" }),
      tool("preparar_bloqueio_manual", { ok: true }),
    ] as never,
    maxSteps: opts.maxSteps ?? 8,
    reasoningEffort: "auto",
    onTextDelta: (d, step) => {
      deltas.push(d);
      shown = live({ text: d, step });
    },
    orchestration: {
      policy: ELASTIC_STEP_POLICY,
      budget: { callTimeoutMs: opts.budget ?? (() => 90_000) },
      synthesisInstructions: "",
      partialInstructions: "",
    },
    router: {
      category: "modelo_decide",
      strong: false,
      contextTokens: 200_000,
      initialContext: "pergunta",
      modelDecides: opts.modelDecides ?? true,
      ...(opts.primaryModel ? { primaryModel: opts.primaryModel } : {}),
      breaker: opts.breaker ?? new CircuitBreaker({ onEvent: () => {} }),
    },
  });
  return {
    r,
    log,
    deltas,
    shown: () => shown,
    moves: r.route!.decisions.map((d) => [d.kind, d.reasonCodes[0]]),
  };
}

const models = () => sent.map((b) => b["model"]);
const toolNames = (b: Record<string, unknown>) =>
  ((b["tools"] as Array<Record<string, unknown>>) ?? []).map((t) =>
    String((t["function"] as { name?: string } | undefined)?.name ?? t["name"]),
  );
const offered = () => sent.map((b) => toolNames(b).includes(HANDOFF_TOOL_NAME));

describe("quanto pensar: o modelo decide", () => {
  it("nenhum dos dois modelos recebe esforço fixado, em nenhuma etapa", async () => {
    await run([use({ name: "agenda" }), pass(), use({ name: "agenda" }), say("ok")]);
    expect(models()).toEqual([FLASH, FLASH, ASTRA, ASTRA]);
    for (const b of sent) {
      expect(b).not.toHaveProperty("reasoning_effort");
      expect((b["reasoning"] as { effort?: string } | undefined)?.effort).toBeUndefined();
    }
  });

  it("o texto da mensagem não muda esforço, ferramentas nem modelo", async () => {
    const shape = async (message: string) => {
      sent.length = 0;
      await run([say("ok")], { message });
      return {
        model: sent[0]!["model"],
        tools: toolNames(sent[0]!),
        effort: sent[0]!["reasoning_effort"],
      };
    };
    const base = await shape("oi");
    for (const m of [
      "exclua todas as pendências",
      "por que o hóspede pediu reembolso?",
      "analise e compare tudo",
    ])
      expect(await shape(m)).toEqual(base);
  });

  it("ferramenta pesada e contexto grande não trocam mais o modelo: só ele decide", async () => {
    const { moves } = await run([
      use({ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }),
      say("ok"),
    ]);
    expect(models()).toEqual([FLASH, FLASH]);
    expect(moves).toEqual([]);
  });
});

describe("quando passar: o modelo decide", () => {
  it("o Gemini passa e o GPT responde, com o que já foi consultado e o recado", async () => {
    const { r, log, moves } = await run([use({ name: "agenda" }), pass(), say("resposta do GPT")]);
    expect(r.text).toBe("resposta do GPT");
    expect(r.model).toBe(ASTRA);
    expect(log).toEqual(["agenda"]);
    expect(moves).toEqual([["handoff", "modelo_decidiu"]]);
    const input = JSON.stringify(sent[2]!["input"]);
    expect(input).toContain("limpeza 10h");
    expect(input).toContain("conciliar os valores");
  });

  it("o GPT devolve, o Gemini conclui, e não existe terceira passagem", async () => {
    const { r, moves } = await run([pass(), pass(), pass(), say("resposta final")]);
    expect(models()).toEqual([FLASH, ASTRA, FLASH, FLASH]);
    expect(offered()).toEqual([true, true, false, false]);
    expect(moves.slice(0, 2)).toEqual([
      ["handoff", "modelo_decidiu"],
      ["handback", "modelo_decidiu"],
    ]);
    expect(moves[2]).toEqual(["handoff_refused", "ja_usada"]);
    expect(r.text).toBe("resposta final");
  });

  it("consulta pedida junto com a passagem termina antes, e quem recebe não a refaz", async () => {
    const { log } = await run([
      pass({ name: "agenda", args: { imovel: null } }),
      use({ name: "agenda", args: { imovel: null } }),
      say("ok"),
    ]);
    expect(log).toEqual(["agenda"]);
    expect(JSON.stringify(sent[1]!["input"])).toContain("limpeza 10h");
  });

  it("ação já preparada não roda de novo depois da passagem", async () => {
    const act = { name: "preparar_bloqueio_manual", args: { imovel: "105" } };
    const { log } = await run([use(act), pass(), use(act), say("ok")]);
    expect(log).toEqual(["preparar_bloqueio_manual"]);
  });

  it("a mesma ação com as propriedades em outra ordem não roda de novo, antes nem depois da passagem", async () => {
    const act = (args: Record<string, unknown>) => ({ name: "preparar_bloqueio_manual", args });
    const a = act({ imovel: "105", periodo: { de: "10", ate: "12" } });
    const b = act({ periodo: { ate: "12", de: "10" }, imovel: "105" });
    expect((await run([use(a), pass(), use(b), say("ok")])).log).toEqual([
      "preparar_bloqueio_manual",
    ]);
    expect((await run([pass(), use(a), pass(), use(b), say("ok")])).log).toEqual([
      "preparar_bloqueio_manual",
    ]);
    // consulta: a leitura já feita é reaproveitada mesmo sem passagem
    const q = (args: Record<string, unknown>) => ({ name: "agenda", args });
    const lida = await run([
      use(q({ imovel: "105", dia: "1" })),
      use(q({ dia: "1", imovel: "105" })),
      say("ok"),
    ]);
    expect(lida.log).toEqual(["agenda"]);
    // argumento diferente continua sendo outra ação
    expect((await run([use(a), pass(), use(act({ imovel: "106" })), say("ok")])).log).toHaveLength(
      2,
    );
  });

  it("a tela descarta o texto escrito antes de uma consulta ou da passagem", async () => {
    const { shown } = await run([
      { kind: "tools", calls: [{ name: "agenda" }], text: "vou olhar a agenda" },
      pass(),
      say("resposta final"),
    ]);
    expect(shown()).toBe("resposta final");
  });

  it("a passagem é bastidor: não vai às ferramentas do turno, à tela nem à resposta", async () => {
    const { r, deltas } = await run([
      { kind: "tools", calls: [PASS], text: "vou passar ao outro modelo" },
      say(""),
    ]);
    expect(r.toolCalls).toEqual([]);
    expect(deltas.join("")).not.toContain("outro modelo");
    expect(r.text).not.toContain("outro modelo");
    expect(JSON.stringify(r.route)).not.toContain("conciliar");
  });
});

describe("a recusa nunca cala a IA", () => {
  const breakerOpen = (v: "google" | "openai") => {
    const b = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) b.acquire(v)!.settle("fail");
    return b;
  };

  it.each([
    ["sem tempo para o GPT", "sem_tempo", { budget: () => 44_999 }],
    ["GPT fora do ar", "fornecedor_indisponivel", { breaker: breakerOpen("openai") }],
  ] as const)("%s: o Gemini conclui e a ferramenta sai", async (_n, reason, opts) => {
    const { r, moves } = await run([pass(), say("conclusão do Gemini")], opts);
    expect(models()).toEqual([FLASH, FLASH]);
    expect(offered()).toEqual([true, false]);
    expect(moves).toEqual([["handoff_refused", reason]]);
    expect(r.text).toBe("conclusão do Gemini");
  });

  it("pedido sem os dois campos: recusa e segue", async () => {
    const { r, moves } = await run([
      use({ name: HANDOFF_TOOL_NAME, args: { modelo: ASTRA } }),
      say("ok"),
    ]);
    expect(moves).toEqual([["handoff_refused", "dados_invalidos"]]);
    expect(r.text).toBe("ok");
  });

  it("o orçamento barra o GPT depois da passagem: volta ao Gemini, que responde", async () => {
    const { r, moves } = await run([pass(), { kind: "ledger" }, say("conclusão do Gemini")]);
    expect(models()).toEqual([FLASH, ASTRA, FLASH]);
    expect(moves.at(-1)).toEqual(["handoff_refused", "sem_orcamento"]);
    expect(r.text).toBe("conclusão do Gemini");
    expect(offered()[2]).toBe(false);
  });

  it.each([[503], [400]])(
    "o GPT falha (%i) logo depois da passagem: o Gemini responde",
    async (status) => {
      const { r } = await run([pass(), { kind: "status", status }, say("conclusão do Gemini")]);
      expect(models()).toEqual([FLASH, ASTRA, FLASH]);
      expect(r.text).toBe("conclusão do Gemini");
    },
  );

  it("o GPT recebe e responde vazio: volta uma vez ao Gemini, que responde", async () => {
    const { r, moves } = await run([pass(), say(" "), say("conclusão do Gemini")]);
    expect(models()).toEqual([FLASH, ASTRA, FLASH]);
    expect(moves.at(-1)).toEqual(["handoff_refused", "resposta_vazia"]);
    expect(offered()[2]).toBe(false);
    expect(r.text).toBe("conclusão do Gemini");
  });

  it("os dois vazios: devolve uma vez só, sem laço", async () => {
    await run([pass(), say(""), say("")]);
    expect(models().slice(0, 3)).toEqual([FLASH, ASTRA, FLASH]);
    expect(models().length).toBeLessThanOrEqual(4);
  });

  it("o Gemini cai depois da devolução: o GPT assume", async () => {
    const { r } = await run([
      pass(),
      pass(),
      { kind: "status", status: 503 },
      say("conclusão do GPT"),
    ]);
    expect(models()).toEqual([FLASH, ASTRA, FLASH, ASTRA]);
    expect(r.text).toBe("conclusão do GPT");
  });

  it("na última chamada a passagem não é oferecida", async () => {
    await run([use({ name: "agenda" }), say("ok")], { maxSteps: 2 });
    expect(offered()).toEqual([true, false]);
  });
});

describe("rede de segurança e chave", () => {
  it("Gemini fora do ar: o GPT responde e a passagem fica gasta", async () => {
    const { r } = await run([{ kind: "status", status: 503 }, say("GPT")]);
    expect(models()).toEqual([FLASH, ASTRA]);
    expect(r.text).toBe("GPT");
  });

  it("resposta vazia depois de consultar: vai ao GPT, sem segunda passagem", async () => {
    const { r } = await run([use({ name: "agenda" }), say(""), say("GPT")]);
    expect(models()).toEqual([FLASH, FLASH, ASTRA]);
    expect(offered()[2]).toBe(false);
    expect(r.text).toBe("GPT");
  });

  it("desligada: a ferramenta não existe e os sinais da C.2 continuam valendo", async () => {
    const { moves } = await run(
      [use({ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }), say("ok")],
      { modelDecides: false },
    );
    expect(offered()).toEqual([false, false]);
    expect(moves[0]![0]).toBe("escalate");
  });

  it("a chave só vale com o roteador ligado", async () => {
    const { assistantElasticEnabled: on } = await import("@/lib/assistant/ai-core-flag");
    expect(on({})).toBe(false);
    expect(on({ ASSISTANT_AI_ELASTIC: "on" })).toBe(false);
    expect(on({ ASSISTANT_AI_CORE: "on", ASSISTANT_AI_ROUTER: "on" })).toBe(false);
    expect(
      on({ ASSISTANT_AI_CORE: "on", ASSISTANT_AI_ROUTER: "on", ASSISTANT_AI_ELASTIC: "on" }),
    ).toBe(true);
  });
});

describe("contrato da passagem", () => {
  it("só motivo e o que falta; nada escolhe modelo, esforço ou orçamento", () => {
    expect(Object.keys((HANDOFF_TOOL.parameters as { properties: object }).properties)).toEqual([
      "motivo",
      "falta_resolver",
    ]);
    expect(parseHandoffArgs('{"motivo":"a","falta_resolver":"b","modelo":"x"}')).toEqual({
      motivo: "a",
      falta_resolver: "b",
    });
    for (const bad of [
      "",
      "[]",
      "null",
      "{",
      '{"motivo":"a"}',
      '{"motivo":1,"falta_resolver":"b"}',
    ])
      expect(parseHandoffArgs(bad)).toBeNull();
    expect(
      parseHandoffArgs(JSON.stringify({ motivo: "x".repeat(5000), falta_resolver: "b" }))!.motivo,
    ).toHaveLength(600);
  });

  it("prazo desconhecido nunca libera a passagem", () => {
    const l = new HandoffLedger();
    const base = { target: catalogSpec(ASTRA)!, stepsLeft: 3, canUse: () => true };
    expect(l.refusal({ ...base, budgetMs: null })).toBe("sem_tempo");
    expect(l.refusal({ ...base, budgetMs: 45_000 })).toBeNull();
  });
});

describe("com o Helium como principal", () => {
  it("o Helium passa ao Astra, o Astra devolve e o Helium conclui", async () => {
    const { r, moves } = await run([use({ name: "agenda" }), pass(), pass(), say("pronto")], { primaryModel: HELIUM });
    expect(r.text).toBe("pronto");
    expect(models()).toEqual([HELIUM, HELIUM, ASTRA, HELIUM]);
    expect(moves.map((m) => m[0])).toEqual(["handoff", "handback"]);
  });

  it("recusado na volta, segue no 3.8 sem repetir a consulta nem voltar ao Astra", async () => {
    const { r, log, moves } = await run(
      [use({ name: "agenda" }), pass(), pass(), { kind: "status", status: 400 }, say("pronto")],
      { primaryModel: HELIUM },
    );
    expect(r.text).toBe("pronto");
    expect(models()).toEqual([HELIUM, HELIUM, ASTRA, HELIUM, FLASH]);
    expect(log).toEqual(["agenda"]);
    expect(moves.at(-1)).toEqual(["reserve", "modelo_recusado:400"]);
  });

  it("recusado no começo, o 3.8 vira o principal e a passagem continua valendo", async () => {
    const { r } = await run([{ kind: "status", status: 404 }, pass(), pass(), say("pronto")], { primaryModel: HELIUM });
    expect(r.text).toBe("pronto");
    expect(models()).toEqual([HELIUM, FLASH, ASTRA, FLASH]);
  });

  it("o circuito aberto do 3.8 não impede a volta ao Helium", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 10; i += 1) breaker.acquire("google")?.settle("fail");
    expect(breaker.canUse("google")).toBe(false);
    const { r } = await run([pass(), pass(), say("pronto")], { primaryModel: HELIUM, breaker });
    expect(r.text).toBe("pronto");
    expect(models()).toEqual([HELIUM, ASTRA, HELIUM]);
  });
});
