/**
 * C.2 (Router Elástico) na Operational AI: rota inicial, escalonamento em fronteira segura, circuito, orçamento e
 * rastro. Transporte falso no nível do `meteredFetch` (nenhuma chamada externa). Chave `ASSISTANT_AI_ROUTER`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CircuitBreaker } from "@/lib/ai-core/router/breaker";

const ASTRA = "openai/gpt-6-astra";
const FLASH = "google/gemini-3.8-flash";

type Call = { name: string; args?: Record<string, unknown> };
type Step = { kind: "tools"; calls: Call[] } | { kind: "text"; text: string } | { kind: "status"; status: number } | { kind: "empty" };

const script: Step[] = [];
const sent: Array<{ url: string; body: Record<string, unknown> }> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    const step = script.shift() ?? { kind: "text", text: "fim" };
    if (step.kind === "status") return { res: new Response("erro", { status: step.status }), settle: async () => undefined };
    const n = sent.length;
    if (url.endsWith("/chat/completions")) {
      const message =
        step.kind === "tools"
          ? { content: null, tool_calls: step.calls.map((c, i) => ({ id: `g${n}_${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } })) }
          : { content: step.kind === "text" ? step.text : "" };
      const json = { choices: [{ message, finish_reason: step.kind === "tools" ? "tool_calls" : "stop" }], usage: { prompt_tokens: 50, completion_tokens: 5 } };
      return { res: new Response(JSON.stringify(json), { status: 200 }), settle: async () => undefined };
    }
    const output =
      step.kind === "tools"
        ? step.calls.map((c, i) => ({ type: "function_call", name: c.name, call_id: `c${n}_${i}`, arguments: JSON.stringify(c.args ?? {}) }))
        : [{ type: "message", content: [{ type: "output_text", text: step.kind === "text" ? step.text : "" }] }];
    const delta = step.kind === "text" ? `data: ${JSON.stringify({ type: "response.output_text.delta", delta: step.text })}\n\n` : "";
    const body = `${delta}data: ${JSON.stringify({ type: "response.completed", response: { output, usage: { input_tokens: 100, output_tokens: 10 } } })}\n\n`;
    return { res: new Response(body, { status: 200 }), settle: async () => undefined };
  },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  script.length = 0;
  sent.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

const COST = { origin: "panel.assistant", tenantId: "t" } as never;
const PROP = "3f1c2a9e-1111-4222-8333-944455556666";

function toolkit() {
  const log: string[] = [];
  const mk = (name: string, result: unknown) => ({
    name,
    description: name,
    parameters: { type: "object", properties: { imovel: { type: ["string", "null"] } }, required: ["imovel"], additionalProperties: false },
    execute: async () => {
      log.push(name);
      return result;
    },
  });
  const tools = [
    mk("listar_imoveis", { itens: [{ propertyId: PROP, nome: "105" }] }),
    mk("reservas_do_imovel", { total: 1 }),
    mk("agenda", { itens: [] }),
    mk("consultar_danos_portfolio", { itens: [] }),
    mk("exportar_relatorio_pdf", { url: "x" }),
    mk("negado", { codigo: "sem_permissao", erro: "sem acesso" }),
  ];
  return { log, tools };
}

type Ev = { kind: string; [k: string]: unknown };

async function run(
  steps: Step[],
  opts: { strong?: boolean; budget?: () => number | null; breaker?: CircuitBreaker; maxSteps?: number; message?: string; primaryModel?: string } = {},
) {
  const o = await import("@/lib/assistant/orchestration");
  const { runAgent } = await import("@/lib/llm/gateway.server");
  script.push(...steps);
  const kit = toolkit();
  const events: Ev[] = [];
  const calls: Array<Record<string, unknown>> = [];
  const breaker = opts.breaker ?? new CircuitBreaker({ onEvent: () => {} });
  const r = await runAgent({
    task: "internal",
    engine: "ai-core",
    cost: COST,
    instructions: "INSTR",
    input: [{ type: "message", role: "user", content: opts.message ?? "pergunta" }],
    tools: kit.tools as never,
    maxSteps: opts.maxSteps ?? 8,
    reasoningEffort: "high",
    onModelCall: (c) => calls.push({ ...c }),
    orchestration: {
      // "high": sem a síntese final da 7.2.2 (só na categoria máxima), para o roteiro ficar exato
      policy: o.stepPolicy("high", { action: false }),
      budget: { callTimeoutMs: opts.budget ?? (() => 90_000) },
      synthesisInstructions: "",
      partialInstructions: "",
    },
    router: {
      ...(opts.primaryModel ? { primaryModel: opts.primaryModel } : {}),
      category: "analitica",
      strong: opts.strong ?? false,
      contextTokens: 1000,
      initialContext: opts.message ?? "pergunta",
      breaker,
      onRoute: (e) => events.push(e as Ev),
    },
  });
  return { r, log: kit.log, events, calls, breaker };
}

const toolNames = (body: Record<string, unknown>) =>
  ((body["tools"] as Array<Record<string, unknown>>) ?? []).map((t) => (t["function"] as { name?: string } | undefined)?.name ?? (t["name"] as string)).sort();

describe("C.2 · rota inicial na Operational", () => {
  it("sem sinal forte: começa no Gemini, com o esforço traduzido pela tabela de níveis", async () => {
    const { r, events, calls } = await run([{ kind: "text", text: "ok" }]);
    expect(r.text).toBe("ok");
    expect(r.model).toBe(FLASH);
    expect(sent[0]!.url).toMatch(/\/chat\/completions$/);
    expect(sent[0]!.body["reasoning_effort"]).toBe("high");
    expect(events[0]).toEqual({ kind: "initial", model: FLASH, reason: "padrao" });
    expect(r.route).toEqual({ initial: { model: FLASH, reason: "padrao" }, decisions: [] });
    // AJ-07: rastro pedido × enviado por chamada
    expect(calls[0]).toMatchObject({ model: FLASH, level: "L3", sentEffort: "high" });
  });

  it("sinal forte com orçamento e circuito livre: começa no Astra", async () => {
    const { r } = await run([{ kind: "text", text: "ok" }], { strong: true });
    expect(r.model).toBe(ASTRA);
    expect(sent[0]!.url).toMatch(/\/responses$/);
    expect(r.route!.initial).toEqual({ model: ASTRA, reason: "forte" });
  });

  it("sinal forte sem orçamento para o Astra (AJ-03): o Gemini assume", async () => {
    const { r } = await run([{ kind: "text", text: "ok" }], { strong: true, budget: () => 20_000 });
    expect(r.model).toBe(FLASH);
    expect(r.route!.initial.reason).toBe("sem_orcamento_astra");
  });

  it("os dois circuitos abertos: falha técnica explícita (503), sem nenhuma chamada", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (const v of ["google", "openai"] as const) for (let i = 0; i < 3; i++) breaker.acquire(v)!.settle("fail");
    const events: Ev[] = [];
    let err: (Error & { status?: number }) | null = null;
    try {
      await run([], { breaker }).then((x) => events.push(...x.events));
    } catch (e) {
      err = e as Error & { status?: number };
    }
    expect(err?.status).toBe(503);
    expect(sent).toHaveLength(0);
  });

  it("sem orquestração (orçamento desconhecido = insuficiente, AJ-03): nenhuma chamada, fechamento sem_tempo", async () => {
    const { runAgent } = await import("@/lib/llm/gateway.server");
    const r = await runAgent({
      task: "internal",
      engine: "ai-core",
      cost: COST,
      instructions: "INSTR",
      input: [{ type: "message", role: "user", content: "p" }],
      tools: [],
      router: { category: "analitica", strong: true, contextTokens: 1, initialContext: "p", breaker: new CircuitBreaker({ onEvent: () => {} }) },
    });
    expect(sent).toHaveLength(0);
    expect(r).toMatchObject({ partial: true, stop: "sem_tempo", route: { initial: { model: null, reason: "sem_orcamento" } } });
  });

  it("Gemini com circuito aberto: começa no Astra (breaker_open:google)", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) breaker.acquire("google")!.settle("fail");
    const { r } = await run([{ kind: "text", text: "ok" }], { breaker });
    expect(r.model).toBe(ASTRA);
    expect(r.route!.initial.reason).toBe("breaker_open:google");
  });
});

describe("C.2 · escalonamento em fronteira segura", () => {
  it("ferramentas pesadas (peso 4) ⇒ a próxima chamada vai ao Astra, sem repetir ferramenta e com o mesmo conjunto de ferramentas", async () => {
    const { r, log } = await run([
      { kind: "tools", calls: [{ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }] },
      { kind: "text", text: "resposta do astra" },
    ]);
    expect(r.text).toBe("resposta do astra");
    expect(r.model).toBe(ASTRA);
    expect(log).toEqual(["consultar_danos_portfolio", "exportar_relatorio_pdf"]);
    expect(sent.map((s) => s.body["model"])).toEqual([FLASH, ASTRA]);
    expect(toolNames(sent[0]!.body)).toEqual(toolNames(sent[1]!.body));
    expect(r.route!.decisions).toEqual([
      { step: 1, from: FLASH, to: ASTRA, kind: "escalate", reasonCodes: ["peso_ferramentas"], score: 4 },
    ]);
    // estado neutro transferido: o Astra recebe a chamada e o resultado da ferramenta
    const input = sent[1]!.body["input"] as Array<Record<string, unknown>>;
    expect(input.some((i) => i["type"] === "function_call_output")).toBe(true);
  });

  it("no máximo 1 escalonamento: continua no Astra até o fim", async () => {
    const { r } = await run([
      { kind: "tools", calls: [{ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }] },
      { kind: "tools", calls: [{ name: "agenda" }] },
      { kind: "text", text: "fim" },
    ]);
    expect(sent.map((s) => s.body["model"])).toEqual([FLASH, ASTRA, ASTRA]);
    expect(r.route!.decisions.filter((d) => d.kind === "escalate")).toHaveLength(1);
  });

  it("sequência legítima de leituras simples não escala", async () => {
    const { r } = await run([
      { kind: "tools", calls: [{ name: "agenda", args: { imovel: "a" } }] },
      { kind: "tools", calls: [{ name: "reservas_do_imovel", args: { imovel: "b" } }] },
      { kind: "text", text: "fim" },
    ]);
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions).toEqual([]);
  });

  it("dependência comprovada + metade dos passos ⇒ escala", async () => {
    const { r } = await run(
      [
        { kind: "tools", calls: [{ name: "listar_imoveis", args: { imovel: null } }] },
        { kind: "tools", calls: [{ name: "reservas_do_imovel", args: { imovel: PROP } }] },
        { kind: "text", text: "fim" },
      ],
      { maxSteps: 4 },
    );
    expect(r.model).toBe(ASTRA);
    expect(r.route!.decisions[0]).toMatchObject({ kind: "escalate", step: 2, reasonCodes: ["passos_metade", "dependencia"], score: 4 });
  });

  it("a mesma leitura pedida 3 vezes na mesma resposta não é repetição efetiva: não escala", async () => {
    const same = { name: "agenda", args: { imovel: "a" } };
    const { r } = await run([{ kind: "tools", calls: [same, same, same] }, { kind: "text", text: "fim" }], { maxSteps: 8 });
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions).toEqual([]);
  });

  it("resposta vazia depois de ferramentas ⇒ escala e o Astra responde", async () => {
    const { r } = await run([{ kind: "tools", calls: [{ name: "consultar_danos_portfolio" }] }, { kind: "empty" }, { kind: "text", text: "agora sim" }]);
    expect(r.text).toBe("agora sim");
    expect(r.route!.decisions[0]).toMatchObject({ kind: "escalate", reasonCodes: ["resposta_vazia", "peso_ferramentas"], score: 5 });
  });

  it("resultado sem_permissao zera o sinal da ferramenta: não escala", async () => {
    const { r } = await run([{ kind: "tools", calls: [{ name: "negado" }] }, { kind: "text", text: "sem acesso" }]);
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions).toEqual([]);
  });

  it("sem orçamento para o Astra no meio do turno: não escala", async () => {
    const limits = [90_000, 20_000, 20_000, 20_000];
    const { r } = await run(
      [{ kind: "tools", calls: [{ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }] }, { kind: "text", text: "fim" }],
      { budget: () => limits.shift() ?? 20_000 },
    );
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions).toEqual([]);
  });

  it("Astra com circuito aberto: não escala, o Gemini conclui e o bloqueio fica no rastro", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) breaker.acquire("openai")!.settle("fail");
    const { r } = await run(
      [{ kind: "tools", calls: [{ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }] }, { kind: "text", text: "fim" }],
      { breaker },
    );
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions).toEqual([
      { step: 1, from: FLASH, to: FLASH, kind: "breaker", reasonCodes: ["breaker_open:openai", "peso_ferramentas"], score: 4 },
    ]);
  });
});

describe("C.2 · circuito e reserva por chamada", () => {
  it("429 no Gemini: conta 1 falha no circuito do Google e a reserva (A3) vai ao Astra", async () => {
    const { r, breaker } = await run([{ kind: "status", status: 429 }, { kind: "text", text: "pelo astra" }]);
    expect(r.text).toBe("pelo astra");
    expect(r.model).toBe(ASTRA);
    expect(r.reserveSwitches).toEqual([{ from: FLASH, to: ASTRA, reason: "rate_limited", step: 1 }]);
    expect(r.route!.decisions).toEqual([{ step: 1, from: FLASH, to: ASTRA, kind: "reserve", reasonCodes: ["rate_limited"], score: 0 }]);
    // duas falhas a mais abrem o circuito do Google (3 seguidas), o do OpenAI segue fechado
    breaker.acquire("google")!.settle("fail");
    breaker.acquire("google")!.settle("fail");
    expect(breaker.state("google")).toBe("open");
    expect(breaker.state("openai")).toBe("closed");
  });

  it("depois do escalonamento, falha recuperável do Astra volta ao Gemini (reserva), uma vez", async () => {
    const { r } = await run([
      { kind: "tools", calls: [{ name: "consultar_danos_portfolio" }, { name: "exportar_relatorio_pdf" }] },
      { kind: "status", status: 503 },
      { kind: "text", text: "pelo gemini" },
    ]);
    expect(r.text).toBe("pelo gemini");
    expect(r.model).toBe(FLASH);
    expect(r.route!.decisions.map((d) => d.kind)).toEqual(["escalate", "reserve"]);
  });

  it("erro que não é do provedor (400) não conta no circuito e não troca de modelo", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) {
      script.length = 0;
      sent.length = 0;
      await run([{ kind: "status", status: 400 }], { breaker }).catch(() => null);
    }
    expect(breaker.state("google")).toBe("closed");
  });
});

describe("Helium como principal do Painel (26/12/2026)", () => {
  const HELIUM = "google/gemini-helium";
  const models = () => sent.map((x) => x.body["model"]);

  it.each([400, 404, 422])("recusado (%s) depois de uma consulta: segue no 3.8, sem repetir ferramenta, e fica no rastro", async (status) => {
    const { r, log, calls, breaker } = await run(
      [{ kind: "tools", calls: [{ name: "agenda" }] }, { kind: "status", status }, { kind: "tools", calls: [{ name: "reservas_do_imovel" }] }, { kind: "text", text: "ok" }],
      { primaryModel: HELIUM },
    );
    expect(models()).toEqual([HELIUM, HELIUM, FLASH, FLASH]);
    expect(log).toEqual(["agenda", "reservas_do_imovel"]);
    expect(sent[2]!.body["messages"]).toEqual(sent[1]!.body["messages"]);
    expect(r.text).toBe("ok");
    expect(r.model).toBe(FLASH);
    expect(r.route).toEqual({
      initial: { model: HELIUM, reason: "padrao" },
      decisions: [{ step: 2, from: HELIUM, to: FLASH, kind: "reserve", reasonCodes: [`modelo_recusado:${status}`], score: 0 }],
    });
    expect(calls.map((c) => c["model"])).toEqual([HELIUM, FLASH, FLASH]);
    expect([breaker.state(HELIUM), breaker.state("google")]).toEqual(["closed", "closed"]);
  });

  it("circuito do Helium aberto: o turno já começa no 3.8, sem ir ao GPT", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) breaker.acquire(HELIUM)!.settle("fail");
    const { r } = await run([{ kind: "text", text: "ok" }], { primaryModel: HELIUM, breaker });
    expect(models()).toEqual([FLASH]);
    expect(r.route!.initial.model).toBe(FLASH);
  });

  it("queda do provedor (503) no Helium: a reserva continua sendo o GPT e só o circuito do Helium conta", async () => {
    const { breaker } = await run([{ kind: "status", status: 503 }, { kind: "text", text: "ok" }], { primaryModel: HELIUM });
    expect(models()).toEqual([HELIUM, ASTRA]);
    breaker.acquire(HELIUM)!.settle("fail");
    breaker.acquire(HELIUM)!.settle("fail");
    expect([breaker.state(HELIUM), breaker.state("google")]).toEqual(["open", "closed"]);
  });
});
