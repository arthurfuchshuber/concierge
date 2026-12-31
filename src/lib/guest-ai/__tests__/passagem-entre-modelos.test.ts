/**
 * Base elástica na IA do hóspede (decisão do titular, 26/12/2026): o próprio modelo decide passar o caso ao outro.
 * Gerador, gateway e executor são os de produção; só o transporte é falso (nenhuma chamada externa). Oráculo:
 *  1. sem a chave, nenhum pedido muda; com ela, uma ida e uma volta por turno, com tudo o que já foi consultado;
 *  2. recusa (custo, prazo, fornecedor, equipe no comando, dados) nunca cala a IA: quem está com o caso conclui;
 *  3. quem recebeu falhou ou devolveu vazio ⇒ volta uma vez a quem passou; modelo fora do ar ⇒ o outro assume;
 *  4. consulta já respondida não roda de novo; o gasto soma os dois modelos e nunca passa do teto autorizado.
 */
import { describe, expect, it, vi } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { catalogSpec, MODEL_HELIUM, MODEL_RESERVA, MODEL_TITULAR } from "@/lib/ai-core/catalog";
import { HANDOFF_REFUSED_RESULT, HANDOFF_TOOL_NAME } from "@/lib/ai-core/elasticity";
import { failure } from "@/lib/ai-core/errors";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestToolContext } from "@/lib/guest-ai/tools/contracts";
import { fakeMaps, PLACES_RESPONSE } from "@/lib/guest-ai/tools/__tests__/fake-maps";
import { ElasticTurn, HANDOFF_TURN_CEILING_USD } from "@/lib/guest-ai/turn/elastic-turn";
import { attachVision, createTurnGenerator, MeasuredInput, messagesTokenBound, TurnGeneratorStop } from "@/lib/guest-ai/turn/generator.server";
import { guestElasticEnabled } from "@/lib/guest-ai/turn/router-flag";
import { turnMaxOutputTokens } from "@/lib/guest-ai/turn/contracts";

const CTX: GuestToolContext = {
  origin: { lat: -25.5163, lng: -54.5854 },
  city: "Foz do Iguaçu",
  region: "PR",
  country: "Brasil",
  surface: "guide_chat",
};
const usage = { inputTokens: 36_000, outputTokens: 300, totalTokens: 36_300 };
const say = (reply: string): ProviderOutcome => ({ kind: "ok", text: JSON.stringify({ reply }), finishReason: "stop", usage, requestId: "r" });
const empty: ProviderOutcome = { kind: "ok", text: "", finishReason: "stop", usage, requestId: "r" };
const down = (code: "provider_unavailable" | "bad_request"): ProviderOutcome => ({
  kind: "error",
  error: failure(code, code === "bad_request" ? 400 : 503),
  usage: null,
  requestId: null,
});
let seq = 0;
const ask = (...calls: Array<[string, Record<string, unknown>]>): ProviderOutcome => ({
  kind: "ok",
  text: "vou passar o caso",
  finishReason: "tool_calls",
  toolCalls: calls.map(([name, args]) => ({ id: `c${++seq}`, name, arguments: JSON.stringify(args) })),
  usage,
  requestId: "r",
});
const PASS: [string, Record<string, unknown>] = [HANDOFF_TOOL_NAME, { motivo: "caso difícil", falta_resolver: "conciliar" }];
const PLACES: [string, Record<string, unknown>] = ["search_city_places", { query: "farmácia", maxDistanceMeters: 2000 }];

async function run(
  script: ProviderOutcome[],
  o: {
    primary?: string;
    remaining?: () => number;
    reserve?: () => Promise<number | null>;
    teamTookOver?: () => Promise<boolean>;
    canUse?: () => boolean;
    elastic?: boolean;
    tools?: boolean;
    beforeNetwork?: () => Promise<boolean>;
    chars?: number;
    cap?: number;
  } = {},
) {
  const seen: ProviderRequest[] = [];
  const provider: LlmProvider = {
    id: "fake",
    async complete(req) {
      seen.push(req);
      return script.shift() ?? say("fim");
    },
  };
  const maps = fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) });
  const places = vi.fn(maps.http);
  const primary = o.primary ?? MODEL_RESERVA;
  const reserve = vi.fn(o.reserve ?? (async () => o.cap ?? HANDOFF_TURN_CEILING_USD));
  const elastic =
    o.elastic === false
      ? null
      : new ElasticTurn({
          primary: catalogSpec(primary)!,
          canUse: o.canUse ?? (() => true),
          teamTookOver: o.teamTookOver ?? (async () => false),
          reserve,
        });
  const prompt: ComposedPrompt = {
    system: "S".repeat(o.chars ?? 120_000),
    messages: [{ role: "user", content: "oi" }],
    sourceIds: null,
    promptVersion: "t",
  };
  const g = createTurnGenerator({
    cost: TEST_COST,
    modelId: primary,
    maxOutputTokens: turnMaxOutputTokens(primary),
    minOutputTokens: 1_536,
    reasoningEffort: "auto",
    remainingMs: o.remaining ?? (() => 70_000),
    beforeNetwork: o.beforeNetwork ?? (async () => true),
    traceId: "s-1",
    provider,
    log: () => {},
    ...(elastic ? { elastic } : {}),
    ...(o.tools === false ? {} : { loadToolContext: async () => CTX }),
    toolHttp: places as typeof maps.http,
    toolAvailability: { weather: false, flights: false, webSearch: false },
  });
  const out = await g.generate(prompt, new AbortController().signal).then(
    (text) => ({ text: (JSON.parse(text) as { reply: string }).reply, stop: null }),
    (e: unknown) => ({ text: null, stop: e instanceof TurnGeneratorStop ? e.code : String(e) }),
  );
  return {
    ...out,
    seen,
    models: seen.map((r) => r.spec.id),
    offered: seen.map((r) => (r.tools ?? []).some((t) => t.name === HANDOFF_TOOL_NAME) && r.toolChoice === "auto"),
    notes: elastic?.notes ?? [],
    declared: elastic?.offered ?? false,
    placesCalls: places.mock.calls.length,
    reserve,
    cost: g.telemetry().costUsd,
    lastTool: () => seen.at(-1)!.messages.filter((m) => m.role === "tool").at(-1)?.content,
  };
}

describe("chave", () => {
  it("desligada por padrão; ligada, não vale com um modelo fixado", () => {
    expect(guestElasticEnabled({})).toBe(false);
    expect(guestElasticEnabled({ GUEST_AI_ELASTIC: "off" })).toBe(false);
    expect(guestElasticEnabled({ GUEST_AI_ELASTIC: "on" })).toBe(true);
    expect(guestElasticEnabled({ GUEST_AI_ELASTIC: "on", GUEST_AI_MODEL: MODEL_TITULAR })).toBe(false);
    expect(guestElasticEnabled({ GUEST_AI_ELASTIC: "on", GUEST_AI_MODEL: MODEL_TITULAR, GUEST_AI_PRIMARY_MODEL: MODEL_HELIUM })).toBe(true);
  });
  it("sem a chave a ferramenta não existe", async () => {
    const r = await run([ask(PLACES), say("ok")], { elastic: false });
    expect(r.text).toBe("ok");
    expect(r.offered).toEqual([false, false]);
  });
});

describe("pedido recusado com ferramentas", () => {
  it("responde sem elas em vez de deixar o hóspede sem resposta", async () => {
    const refused: ProviderOutcome = { kind: "error", error: failure("invalid_request"), usage: null, requestId: null };
    const r = await run([refused, say("respondi")], { elastic: false });
    expect(r.text).toBe("respondi");
    expect(r.seen.map((q) => (q.tools ?? []).length > 0)).toEqual([true, false]);
  });
});

describe("o modelo decide passar", () => {
  it("quem recebe vê a consulta já feita e pode responder; o texto da passagem não segue adiante", async () => {
    const r = await run([ask(PLACES), ask(PASS), say("resolvido")]);
    expect(r.text).toBe("resolvido");
    expect(r.models).toEqual([MODEL_RESERVA, MODEL_RESERVA, MODEL_TITULAR]);
    const last = r.seen[2]!.messages;
    expect(last.filter((m) => m.role === "tool")).toHaveLength(2);
    expect(last.filter((m) => m.role === "assistant").at(-1)!.content).toBe("");
    expect(String(r.lastTool())).toContain("conciliar");
    expect(r.notes).toEqual(["passagem:google>openai"]);
    expect(r.reserve).toHaveBeenCalledTimes(1);
  });
  it("uma ida e uma volta; a terceira passagem é impossível", async () => {
    const r = await run([ask(PASS), ask(PASS), say("pronto")], { primary: MODEL_HELIUM });
    expect(r.text).toBe("pronto");
    expect(r.models).toEqual([MODEL_HELIUM, MODEL_TITULAR, MODEL_HELIUM]);
    expect(r.offered).toEqual([true, true, false]);
    expect(r.notes).toEqual(["passagem:google>openai", "passagem:openai>google"]);
  });
  it("sem nenhuma ferramenta de consulta, a passagem funciona igual", async () => {
    const r = await run([ask(PASS), ask(PASS), say("pronto")], { tools: false });
    expect([r.text, r.models.length, r.offered]).toEqual(["pronto", 3, [true, true, false]]);
  });
  it("consulta repetida por quem recebeu sai do que já foi respondido", async () => {
    const r = await run([ask(PLACES), ask(PASS), ask(["search_city_places", { maxDistanceMeters: 2000, query: "farmácia" }]), say("ok")]);
    const antes = await run([ask(PLACES), say("ok")]);
    expect(r.text).toBe("ok");
    expect(r.placesCalls).toBe(antes.placesCalls);
    const tools = r.seen.at(-1)!.messages.filter((m) => m.role === "tool");
    expect(tools.at(-1)!.content).toBe(tools[0]!.content);
  });
  it("consulta pedida junto com a passagem é entregue a quem recebe", async () => {
    const r = await run([ask(PLACES, PASS), say("ok")]);
    expect(r.models).toEqual([MODEL_RESERVA, MODEL_TITULAR]);
    expect(r.seen[1]!.messages.filter((m) => m.role === "tool")).toHaveLength(2);
  });
});

describe("recusa nunca cala a IA", () => {
  const casos: Array<[string, Parameters<typeof run>[1], string]> = [
    ["banco não autorizou ou SQL não aplicado", { reserve: async () => null }, "sem_orcamento"],
    ["banco com erro", { reserve: async () => Promise.reject(new Error("x")) }, "sem_orcamento"],
    ["equipe assumiu enquanto a IA pensava", { teamTookOver: async () => true }, "situacao_mudou"],
    ["releitura da equipe falhou", { teamTookOver: async () => Promise.reject(new Error("x")) }, "situacao_mudou"],
    ["teto autorizado não comporta as duas chamadas", { cap: 0.2 }, "sem_orcamento"],
  ];
  it.each(casos)("%s", async (_nome, o, motivo) => {
    const r = await run([ask(PASS), say("concluí")], o);
    expect(r.text).toBe("concluí");
    expect(r.models).toEqual([MODEL_RESERVA, MODEL_RESERVA]);
    expect(r.lastTool()).toBe(JSON.stringify(HANDOFF_REFUSED_RESULT));
    expect(r.offered).toEqual([true, false]);
    expect(r.notes).toEqual([`passagem_recusada:google:${motivo}`]);
  });
  it("pedido sem os dois campos é recusado sem reservar nada", async () => {
    const r = await run([ask([HANDOFF_TOOL_NAME, { motivo: "x" }]), say("concluí")]);
    expect([r.text, r.reserve.mock.calls.length]).toEqual(["concluí", 0]);
  });
  it("a oferta fica marcada mesmo sem pedido; sem oferta, não", async () => {
    const offered = await run([say("a")]);
    expect([offered.declared, offered.notes]).toEqual([true, []]);
    expect((await run([say("a")], { remaining: () => 40_000 })).declared).toBe(false);
  });
  it("sem tempo ou com o GPT indisponível, a ferramenta nem é oferecida", async () => {
    expect((await run([say("a")], { remaining: () => 40_000 })).offered).toEqual([false]);
    expect((await run([say("a")], { canUse: () => false })).offered).toEqual([false]);
  });
  it("o prazo encolheu entre a oferta e o pedido", async () => {
    let left = 70_000;
    const r = await run([ask(PASS), say("concluí")], { remaining: () => (left -= 6_000) });
    expect([r.text, r.notes]).toEqual(["concluí", ["passagem_recusada:google:sem_tempo"]]);
  });
});

describe("continuidade", () => {
  it.each([
    ["erro 400 de quem recebeu", [down("bad_request")], "falha_de_quem_recebeu"],
    ["resposta vazia de quem recebeu", [empty], "resposta_vazia"],
  ] as const)("%s: volta uma vez a quem passou, com o mesmo pedido", async (_n, meio, motivo) => {
    const r = await run([ask(PASS), ...meio, say("concluí")]);
    expect(r.text).toBe("concluí");
    expect(r.models).toEqual([MODEL_RESERVA, MODEL_TITULAR, MODEL_RESERVA]);
    expect(r.offered.at(-1)).toBe(false);
    expect(r.notes).toEqual(["passagem:google>openai", `passagem_devolvida:${motivo}`]);
  });
  it("Gemini fora do ar: o GPT assume, sem segunda passagem", async () => {
    const r = await run([down("provider_unavailable"), down("provider_unavailable"), say("assumi")]);
    expect(r.text).toBe("assumi");
    expect(r.models).toEqual([MODEL_RESERVA, MODEL_RESERVA, MODEL_TITULAR]);
    expect(r.offered.at(-1)).toBe(false);
    expect(r.notes).toEqual(["passagem:google>openai:provider_unavailable"]);
  });
  it("Gemini fora do ar e o socorro recusado: falha como hoje, com o motivo no rastro", async () => {
    const r = await run([down("provider_unavailable"), down("provider_unavailable")], { reserve: async () => null });
    expect([r.stop, r.models.includes(MODEL_TITULAR)]).toEqual(["gateway_failed", false]);
    expect(r.notes).toEqual(["passagem_recusada:google:sem_orcamento"]);
  });
  it("sem a chave, a falha continua sendo falha", async () => {
    const r = await run([down("provider_unavailable"), down("provider_unavailable")], { elastic: false });
    expect(r.stop).toBe("gateway_failed");
  });
  it("mensagem nova depois da passagem: o GPT não é chamado", async () => {
    let n = 0;
    const r = await run([ask(PASS), say("nunca")], { beforeNetwork: async () => ++n < 2 });
    expect([r.stop, r.models]).toEqual(["superseded", [MODEL_RESERVA]]);
  });
});

describe("custo", () => {
  it("a margem de 30% vale para o texto medido; as fotos somam sempre o próprio limite", () => {
    const base = [{ role: "user" as const, content: "olha" }];
    const foto = { ref: "f1", at: null, dataUrl: "data:image/png;base64,AA==", tokenBound: 3_000 };
    const a = attachVision(base, { images: [foto, foto], failed: [] } as never, 10, () => true);
    expect([a.sent, a.imageBound]).toEqual([2, 6_000]);
    const m = new MeasuredInput(a.imageBound);
    expect(m.bound(a.messages)).toBe(6_000 + messagesTokenBound(a.messages));
    m.record(10_000, a.messages);
    expect(m.bound(a.messages)).toBe(6_000 + 13_000 + messagesTokenBound([]));
  });
  it("a mediana e o p90 reais cabem no teto autorizado; o gasto soma os dois modelos", async () => {
    for (const inputTokens of [36_000, 53_000]) {
      const big = { inputTokens, outputTokens: 300, totalTokens: inputTokens + 300 };
      const com = (o: ProviderOutcome): ProviderOutcome => ({ ...o, usage: big }) as ProviderOutcome;
      const r = await run([com(ask(PASS)), com(say("ok"))], { chars: Math.round(inputTokens * 3.5) });
      expect(r.models).toEqual([MODEL_RESERVA, MODEL_TITULAR]);
      expect(r.cost).toBeGreaterThan(0.3);
      expect(r.cost).toBeLessThan(HANDOFF_TURN_CEILING_USD);
    }
  });
});
