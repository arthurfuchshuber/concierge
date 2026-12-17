/**
 * C.2 (Router Elástico) — política, sinais, seleção de nível e circuito (puros, sem rede).
 * Desenho: auditoria/c2/DESENHO-C2-ROUTER.md (revisão 3, aprovada pelo GPT em 16/12/2026).
 */
import { describe, expect, it } from "vitest";
import { catalogSpec, MODEL_RESERVA, MODEL_TITULAR, NATIVE_EFFORTS } from "@/lib/ai-core/catalog";
import {
  capRouteTrace,
  ESCALATE_MIN_MS,
  initialRoute,
  ROUTE_TRACE_MAX_BYTES,
  ROUTER_ESCALATION_MODEL,
  ROUTER_POLICY_VERSION,
  ROUTER_PRIMARY_MODEL,
  type RouteTrace,
} from "@/lib/ai-core/router/policy";
import {
  ExecutionTracker,
  estimateContextTokens,
  guestStrong,
  identifierValues,
  operationalStrong,
  scoreEscalates,
  toolWeight,
} from "@/lib/ai-core/router/signals";
import { effortForModel, levelForEffort, levelTraceFor } from "@/lib/ai-core/router/select";
import {
  BREAKER_IDLE_RESET_MS,
  BREAKER_OPEN_MS,
  BREAKER_PROBE_TTL_MS,
  CircuitBreaker,
  verdictFor,
  type BreakerEvent,
} from "@/lib/ai-core/router/breaker";
import { categoryOf, classifyMessage, reasoningFor } from "@/lib/assistant/reasoning";
import { criticalKindOf, isCriticalGuestText } from "@/lib/guest-ai/turn/contracts";

const G = catalogSpec(MODEL_RESERVA)!;
const O = catalogSpec(MODEL_TITULAR)!;

describe("C.2 · B1: política e rota inicial (AJ-01 + AJ-03)", () => {
  it("primário = Gemini, escalonamento = Astra, versão c2.v1", () => {
    expect(ROUTER_PRIMARY_MODEL).toBe(MODEL_RESERVA);
    expect(G.vendor).toBe("google");
    expect(ROUTER_ESCALATION_MODEL).toBe(MODEL_TITULAR);
    expect(O.vendor).toBe("openai");
    expect(ROUTER_POLICY_VERSION).toBe("c2.v1");
  });

  const route = (strong: boolean, g: boolean, o: boolean, budgetMs: number | null = 120_000) =>
    initialRoute({ strong, primary: G, escalation: O, canUse: (v) => (v === "google" ? g : o), budgetMs });

  it("tabela do AJ-01", () => {
    expect(route(true, true, true)).toEqual({ model: O, reason: "forte" });
    expect(route(true, true, false)).toEqual({ model: G, reason: "breaker_open:openai" });
    expect(route(true, false, true)).toEqual({ model: O, reason: "forte" });
    expect(route(false, false, true)).toEqual({ model: O, reason: "breaker_open:google" });
    expect(route(false, true, true)).toEqual({ model: G, reason: "padrao" });
    expect(route(false, true, false)).toEqual({ model: G, reason: "padrao" });
    expect(route(true, false, false)).toEqual({ model: null, reason: "ambos_indisponiveis" });
    expect(route(false, false, false)).toEqual({ model: null, reason: "ambos_indisponiveis" });
  });

  it("AJ-03: o Astra só começa com 25 s; sem isso o Gemini assume; nenhum disponível com orçamento = sem chamada", () => {
    expect(route(true, true, true, ESCALATE_MIN_MS - 1)).toEqual({ model: G, reason: "sem_orcamento_astra" });
    expect(route(true, true, true, ESCALATE_MIN_MS)).toEqual({ model: O, reason: "forte" });
    expect(route(false, false, true, ESCALATE_MIN_MS - 1)).toEqual({ model: null, reason: "sem_orcamento" });
    expect(route(false, true, true, 0)).toEqual({ model: null, reason: "sem_orcamento" });
  });

  it("AJ-03 (parecer final): orçamento nulo = insuficiente, nunca chamada sem prazo", () => {
    expect(route(true, true, true, null)).toEqual({ model: null, reason: "sem_orcamento" });
    expect(route(false, true, true, null)).toEqual({ model: null, reason: "sem_orcamento" });
    expect(route(false, false, true, null)).toEqual({ model: null, reason: "sem_orcamento" });
  });

  it("AJ-06: rastro com teto de 4 itens e 2 KB, corta e marca", () => {
    const d = { step: 1, from: "a", to: "b", kind: "escalate" as const, reasonCodes: ["x".repeat(300)], score: 4 };
    const t: RouteTrace = {
      v: ROUTER_POLICY_VERSION,
      correlationId: "q1",
      primary: MODEL_RESERVA,
      initial: { model: MODEL_RESERVA, level: "L2", category: "lookup", reason: "padrao" },
      decisions: Array.from({ length: 9 }, () => d),
      breaker: Array.from({ length: 9 }, () => "breaker_open:openai"),
    };
    const c = capRouteTrace(t);
    expect(c.decisions.length).toBeLessThanOrEqual(4);
    expect(c.breaker.length).toBeLessThanOrEqual(4);
    expect(c.truncated).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(c)).length).toBeLessThanOrEqual(ROUTE_TRACE_MAX_BYTES);
    const small = { ...t, decisions: [], breaker: [] };
    expect(capRouteTrace(small)).toEqual(small);
  });
});

describe("C.2 · categorias: uma fonte só (paridade com o classificador de origem)", () => {
  const corpus = [
    "oi",
    "obrigado",
    "Qual é o número do apartamento da Lívia, por gentileza?",
    "que horas é o checkout?",
    "como faço para anexar um vídeo?",
    "por que a limpeza mudou de dia? compare com a semana passada",
    "resuma as pendências de danos com imóvel, hóspede, checkout, item e preço de mercado",
    "crie uma pendência de manutenção no 105",
    "apague a pendência do chuveiro",
    "o hóspede pediu reembolso",
    "qual o melhor restaurante perto do 302?",
  ];
  it("categoria e esforço saem da mesma classificação", () => {
    for (const m of corpus) {
      for (const isAction of [false, true]) {
        const c = classifyMessage(m, { isAction });
        expect(c.effort).toBe(reasoningFor(m, { isAction }));
        expect(c.category).toBe(categoryOf(m, { isAction }));
      }
    }
    expect(categoryOf("oi")).toBe("trivial");
    expect(categoryOf("que horas é o checkout?")).toBe("lookup");
    expect(categoryOf("como faço para anexar um vídeo?")).toBe("informativa");
    expect(categoryOf("por que a limpeza mudou de dia? compare com a semana passada")).toBe("analitica");
    expect(categoryOf("crie uma pendência de manutenção no 105")).toBe("acao");
  });
  it("Guest: criticalKindOf é a mesma regra do isCriticalGuestText", () => {
    const g = ["Deu curto-circuito na tomada", "Vou cancelar a reserva, inaceitável", "Qual a senha do Wi-Fi?", "", "cheiro de gás"];
    for (const t of g) expect(criticalKindOf(t) !== null).toBe(isCriticalGuestText(t));
    expect(criticalKindOf("Deu curto-circuito na tomada")).toBe("incidente");
    expect(criticalKindOf("Vou cancelar a reserva")).toBe("conflito");
    expect(criticalKindOf(null)).toBeNull();
    expect(guestStrong("incidente")).toBe(true);
    expect(guestStrong("rotina")).toBe(false);
  });
  it("forte na Operational: análise com contexto grande; ação nunca é forte sozinha", () => {
    expect(operationalStrong("analitica", 60_001)).toBe(true);
    expect(operationalStrong("analitica", 60_000)).toBe(false);
    expect(operationalStrong("acao", 200_000)).toBe(false);
    expect(estimateContextTokens(36, 1)).toBe(10 + 1290);
  });
});

describe("C.2 · B2.2: sinais de execução sem falso positivo (AJ-02)", () => {
  const ev = (t: ExecutionTracker, over: Partial<Parameters<ExecutionTracker["evaluate"]>[0]> = {}) =>
    t.evaluate({ emptyAnswer: false, steps: 1, maxSteps: 8, contextTokens: 1000, ...over });

  it("acerto de cache (2ª chamada idêntica) vale 0; a 3ª é repetição efetiva (+2)", () => {
    const t = new ExecutionTracker("pergunta");
    t.recordRound([{ name: "listar_pendencias", args: { a: 1 }, result: { ok: 1 } }]);
    t.recordRound([{ name: "listar_pendencias", args: { a: 1 }, result: { ok: 1 } }]);
    expect(ev(t).reasonCodes).not.toContain("repeticao_efetiva");
    t.recordRound([{ name: "listar_pendencias", args: { a: 1 }, result: { ok: 1 } }]);
    expect(ev(t).reasonCodes).toContain("repeticao_efetiva");
  });

  it("três chamadas idênticas na MESMA rodada não são repetição efetiva (0 ponto)", () => {
    const t = new ExecutionTracker("pergunta");
    const same = { name: "listar_pendencias", args: { a: 1 }, result: { ok: 1 } };
    t.recordRound([same, same, same]);
    expect(ev(t).reasonCodes).not.toContain("repeticao_efetiva");
    t.recordRound([same, same]);
    expect(ev(t).reasonCodes).not.toContain("repeticao_efetiva");
    t.recordRound([same]);
    expect(ev(t).reasonCodes).toContain("repeticao_efetiva");
  });

  it("sequência legítima de ferramentas diferentes sem prova = sequencia, 0 ponto, não escala", () => {
    const t = new ExecutionTracker("como está a operação?");
    t.recordRound([{ name: "listar_imoveis", args: {}, result: { total: 3 } }]);
    t.recordRound([{ name: "listar_pendencias", args: { status: "aberta" }, result: { total: 2 } }]);
    t.recordRound([{ name: "agenda", args: { dia: "hoje" }, result: { itens: [] } }]);
    const s = ev(t);
    expect(s.sequencia).toBe(true);
    expect(s.reasonCodes).not.toContain("dependencia");
    expect(s.score).toBe(0);
    expect(scoreEscalates(s)).toBe(false);
  });

  it("dependência comprovada: argumento posterior traz valor que veio do resultado anterior (+2)", () => {
    const t = new ExecutionTracker("danos do 105");
    t.recordRound([{ name: "listar_imoveis", args: {}, result: { itens: [{ propertyId: "3f1c2a9e-1111-4222-8333-944455556666", nome: "105" }] } }]);
    t.recordRound([{ name: "reservas_do_imovel", args: { imovel: "3f1c2a9e-1111-4222-8333-944455556666" }, result: { codigo_reserva: "HMTESTE007" } }]);
    const s = ev(t);
    expect(s.reasonCodes).toContain("dependencia");
    expect(s.sequencia).toBe(false);
  });

  it("valor que já estava na mensagem do usuário não prova dependência", () => {
    const t = new ExecutionTracker("reserva HMTESTE007");
    t.recordRound([{ name: "listar_imoveis", args: {}, result: { codigo: "HMTESTE007" } }]);
    t.recordRound([{ name: "reservas_do_imovel", args: { codigo: "HMTESTE007" }, result: {} }]);
    expect(ev(t).reasonCodes).not.toContain("dependencia");
  });

  it("pesos (teto 4), ambiguidade, contexto, resposta vazia, passos e falhas", () => {
    expect(toolWeight("consultar_danos_portfolio")).toBe(2);
    expect(toolWeight("exportar_relatorio_pdf")).toBe(2);
    expect(toolWeight("preparar_criar_pendencia")).toBe(1);
    expect(toolWeight("data_de_hoje")).toBe(0);
    const t = new ExecutionTracker("x");
    t.recordRound([
      { name: "consultar_danos_portfolio", args: {}, result: {} },
      { name: "exportar_relatorio_pdf", args: {}, result: {} },
      { name: "compilar_dossie_disputa", args: {}, result: { candidatos: [1, 2] } },
    ]);
    const s = ev(t, { emptyAnswer: true, steps: 4, contextTokens: 70_000 });
    expect(s.reasonCodes).toEqual(["resposta_vazia", "passos_metade", "peso_ferramentas", "ambiguidade", "contexto"]);
    expect(s.score).toBe(3 + 2 + 4 + 1 + 2);
    t.recordRecoverableFailure();
    t.recordRecoverableFailure();
    t.recordRecoverableFailure();
    expect(ev(t).reasonCodes).toContain("falha_recuperavel");
    expect(ev(t).score).toBe(4 + 1 + 2);
  });

  it("código que nunca escala (sem_permissao etc.) zera peso e ambiguidade daquela chamada", () => {
    const t = new ExecutionTracker("x");
    t.recordRound([{ name: "consultar_danos_portfolio", args: {}, result: { codigo: "sem_permissao", candidatos: [1, 2] } }]);
    const s = ev(t);
    expect(s.score).toBe(0);
    expect(scoreEscalates(s)).toBe(false);
  });

  it("identificadores: uuid, código de reserva, número com 4+ dígitos e campos *id", () => {
    const v = identifierValues({ id: 7, propertyId: "abc12", nested: [{ texto: "reserva HMTESTE008 no valor 12345" }], curto: 12 });
    expect(v.has("7")).toBe(true);
    expect(v.has("abc12")).toBe(true);
    expect(v.has("hmteste008")).toBe(true);
    expect(v.has("12345")).toBe(true);
    expect(v.has("12")).toBe(false);
  });
});

describe("C.2 · B3: nível e esforço por fornecedor (AJ-07)", () => {
  it("tabela de levels.ts; max nunca chega ao Gemini; auto não envia", () => {
    const table: Array<[string, string, string]> = [
      ["L0", "low", "low"],
      ["L1", "low", "medium"],
      ["L2", "medium", "medium"],
      ["L3", "high", "high"],
      ["L4", "high", "max"],
    ];
    for (const [lvl, g, o] of table) {
      expect(effortForModel(G, lvl as never)).toBe(g);
      expect(effortForModel(O, lvl as never)).toBe(o);
      expect(NATIVE_EFFORTS.google).toContain(effortForModel(G, lvl as never));
      expect(NATIVE_EFFORTS.openai).toContain(effortForModel(O, lvl as never));
    }
    expect(effortForModel(G, "auto")).toBe("auto");
    expect(levelForEffort("max")).toBe("L4");
    expect(levelForEffort("xhigh")).toBe("L4");
    expect(levelForEffort("medium")).toBe("L2");
    expect(levelTraceFor(G, "L4")).toEqual({ requested: "L4", sent: "high", vendor: "google" });
  });
});

describe("C.2 · B5: circuito por fornecedor (AJ-05)", () => {
  const make = () => {
    let t = 1_000_000;
    const events: Array<[string, BreakerEvent]> = [];
    const b = new CircuitBreaker({ now: () => t, onEvent: (v, e) => events.push([v, e]) });
    return { b, events, tick: (ms: number) => (t += ms) };
  };
  const fail = (b: CircuitBreaker, v: "google" | "openai") => b.acquire(v)!.settle("fail");
  const ok = (b: CircuitBreaker, v: "google" | "openai") => b.acquire(v)!.settle("ok");

  it("veredito: rede/429/5xx/prazo contam; cancelamento, 400, auth, crédito, 404, inválida e truncada não", () => {
    for (const c of ["network", "rate_limited", "provider_unavailable", "timeout"] as const) expect(verdictFor(c)).toBe("fail");
    for (const c of ["aborted", "bad_request", "auth", "billing", "model_unavailable", "invalid_response", "truncated_response"] as const)
      expect(verdictFor(c)).toBe("ignore");
    expect(verdictFor("aborted", true)).toBe("fail");
    expect(verdictFor("ok")).toBe("ok");
  });

  it("abre com 3 falhas seguidas; fica aberto 30 s; uma prova por vez; sucesso fecha", () => {
    const { b, events, tick } = make();
    fail(b, "openai");
    fail(b, "openai");
    expect(b.state("openai")).toBe("closed");
    fail(b, "openai");
    expect(b.state("openai")).toBe("open");
    expect(b.canUse("openai")).toBe(false);
    expect(b.acquire("openai")).toBeNull();
    expect(b.canUse("google")).toBe(true); // por fornecedor
    tick(BREAKER_OPEN_MS);
    expect(b.state("openai")).toBe("half_open");
    expect(b.canUse("openai")).toBe(true);
    const probe = b.acquire("openai")!;
    expect(probe.probe).toBe(true);
    expect(b.canUse("openai")).toBe(false); // vaga ocupada: a prova exclusiva nunca é contornada
    expect(b.acquire("openai")).toBeNull();
    probe.settle("ok");
    expect(b.state("openai")).toBe("closed");
    expect(events.map((e) => e[1])).toEqual(["abriu", "bloqueou", "prova", "bloqueou", "fechou"]);
  });

  it("prova que falha reabre; cancelamento libera a vaga sem contar; prova presa expira em 20 s", () => {
    const { b, tick } = make();
    for (let i = 0; i < 3; i++) fail(b, "google");
    tick(BREAKER_OPEN_MS);
    b.acquire("google")!.settle("fail");
    expect(b.state("google")).toBe("open");
    tick(BREAKER_OPEN_MS);
    b.acquire("google")!.settle("ignore");
    expect(b.state("google")).toBe("half_open");
    expect(b.canUse("google")).toBe(true);
    b.acquire("google"); // presa: nunca liquidada
    expect(b.canUse("google")).toBe(false);
    tick(BREAKER_PROBE_TTL_MS);
    expect(b.canUse("google")).toBe(true);
  });

  it("taxa ≥ 50% com 6+ eventos na janela abre; liquidação é idempotente; 10 min parado volta a fechado", () => {
    const { b, tick } = make();
    ok(b, "openai");
    fail(b, "openai");
    ok(b, "openai");
    fail(b, "openai");
    ok(b, "openai");
    expect(b.state("openai")).toBe("closed");
    const p = b.acquire("openai")!;
    p.settle("fail");
    p.settle("fail");
    expect(b.state("openai")).toBe("open");
    tick(BREAKER_IDLE_RESET_MS);
    expect(b.state("openai")).toBe("closed");
  });

  it("ignore não conta e não quebra a sequência de falhas", () => {
    const { b } = make();
    fail(b, "openai");
    b.acquire("openai")!.settle("ignore");
    fail(b, "openai");
    expect(b.state("openai")).toBe("closed");
    fail(b, "openai");
    expect(b.state("openai")).toBe("open");
  });
});

describe("C.2 · chaves e rastro", () => {
  it("effortFor: com o Gemini primário, max/xhigh nunca chegam a ele; no Astra primário nada muda (A2)", async () => {
    const { effortFor } = await import("@/lib/ai-core/tool-agent");
    expect(effortFor(G, G, "max")).toBe("high");
    expect(effortFor(G, G, "xhigh")).toBe("high");
    expect(effortFor(G, G, "medium")).toBe("medium");
    expect(effortFor(G, G, "auto")).toBe("auto");
    expect(effortFor(O, G, "max")).toBe("max");
    expect(effortFor(O, O, "xhigh")).toBe("xhigh");
  });

  it("ASSISTANT_AI_ROUTER só vale com ASSISTANT_AI_CORE; tudo desligado por padrão", async () => {
    const { assistantRouterEnabled } = await import("@/lib/assistant/ai-core-flag");
    expect(assistantRouterEnabled({})).toBe(false);
    expect(assistantRouterEnabled({ ASSISTANT_AI_ROUTER: "on" })).toBe(false);
    expect(assistantRouterEnabled({ ASSISTANT_AI_CORE: "on" })).toBe(false);
    expect(assistantRouterEnabled({ ASSISTANT_AI_CORE: "on", ASSISTANT_AI_ROUTER: "on" })).toBe(true);
    expect(assistantRouterEnabled({ ASSISTANT_AI_CORE: "1", ASSISTANT_AI_ROUTER: "true" })).toBe(true);
    expect(assistantRouterEnabled({ ASSISTANT_AI_CORE: "on", ASSISTANT_AI_ROUTER: "off" })).toBe(false);
  });

  it("GUEST_AI_ROUTER: desligado por padrão; modelo fixado ou roteamento desligado prevalecem", async () => {
    const { guestRouterEnabled } = await import("@/lib/guest-ai/turn/router-flag");
    expect(guestRouterEnabled({})).toBe(false);
    expect(guestRouterEnabled({ GUEST_AI_ROUTER: "on" })).toBe(true);
    expect(guestRouterEnabled({ GUEST_AI_ROUTER: "on", GUEST_AI_MODEL: MODEL_TITULAR })).toBe(false);
    expect(guestRouterEnabled({ GUEST_AI_ROUTER: "on", GUEST_AI_MODEL_TIERING: "off" })).toBe(false);
  });

  it("meta.turn.route: só com o router, dentro do objeto do turno, com teto, sem apagar os outros campos", async () => {
    const { TurnTrace } = await import("@/lib/assistant/turn-trace");
    const plain = new TurnTrace(() => 0);
    plain.effort = "high";
    expect(plain.toMeta("completed")).not.toHaveProperty("route");
    const t = new TurnTrace(() => 0);
    t.effort = "high";
    t.questionId = "q1";
    t.engine = "ai-core";
    t.modelCall({ step: 1, final: false, ms: 5, ok: true, inputTokens: 1, outputTokens: 1, effort: "high", model: MODEL_RESERVA, level: "L3", sentEffort: "high" });
    t.route = {
      v: ROUTER_POLICY_VERSION,
      correlationId: "q1",
      primary: MODEL_RESERVA,
      initial: { model: MODEL_RESERVA, level: "L3", category: "informativa", reason: "padrao" },
      decisions: Array.from({ length: 6 }, (_, i) => ({ step: i, from: MODEL_RESERVA, to: MODEL_TITULAR, kind: "escalate" as const, reasonCodes: ["peso_ferramentas"], score: 4 })),
      breaker: [],
    };
    const m = t.toMeta("completed");
    expect(m).toMatchObject({ state: "completed", questionId: "q1", effort: "high", engine: "ai-core" });
    const route = m["route"] as RouteTrace;
    expect(route.v).toBe("c2.v1");
    expect(route.correlationId).toBe("q1");
    expect(route.decisions).toHaveLength(4);
    expect(route.truncated).toBe(true);
    expect((m["modelCalls"] as unknown[])[0]).toMatchObject({ model: MODEL_RESERVA, level: "L3", sentEffort: "high" });
    // sem texto da conversa no rastro
    expect(JSON.stringify(route)).not.toMatch(/pergunta|resposta/);
  });
});
