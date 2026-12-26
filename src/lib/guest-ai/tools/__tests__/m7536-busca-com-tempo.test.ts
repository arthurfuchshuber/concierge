/**
 * M7.5.36 (25/12/2026): a busca web só é oferecida e só roda se o prazo restante comporta a busca MAIS uma geração
 * completa (reserva da final que já existe, 6 s, estendida em 24 s, e uma janela de 6 s para a busca = 36 s brutos).
 * Sem tempo: conduz com o que tem e não diz que pesquisou. Canais de turno longo não perdem a busca para sempre.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import { createTurnGenerator, TURN_FINAL_CALL_RESERVE_MS } from "@/lib/guest-ai/turn/generator.server";
import { AUTONOMOUS_DEADLINE_MS } from "@/lib/guest-ai/turn/generate.server";
import { LONG_TURN } from "@/lib/guest-ai/turn/contracts";
import {
  WEB_SEARCH_EXTRA_RESERVE_MS,
  WEB_SEARCH_MIN_WINDOW_MS,
  webSearchFitsTime,
  type GuestToolContext,
} from "@/lib/guest-ai/tools/contracts";
import { executeToolCalls } from "@/lib/guest-ai/tools/executor";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { fakeMaps, PLACES_RESPONSE } from "./fake-maps";

const CTX: GuestToolContext = {
  origin: { lat: -25.5163, lng: -54.5854 },
  city: "Foz do Iguaçu",
  region: "PR",
  country: "Brasil",
  surface: "guide_chat",
};
const prompt = (): ComposedPrompt => ({ system: "Você é o concierge.", messages: [{ role: "user", content: "Estamos sem um serviço aqui. O que houve?" }], sourceIds: null, promptVersion: "t" });
const usage = { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 };
const finalTurn: ProviderOutcome = { kind: "ok", text: JSON.stringify({ reply: "ok" }), finishReason: "stop", usage, requestId: "r" };

function offeredWith(remaining: number) {
  const seen: ProviderRequest[] = [];
  const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); return finalTurn; } };
  const g = createTurnGenerator({
    cost: TEST_COST,
    modelId: "openai/gpt-6-astra",
    maxOutputTokens: 4_096,
    minOutputTokens: 1_536,
    reasoningEffort: "auto",
    remainingMs: () => remaining,
    beforeNetwork: async () => true,
    traceId: "s-1",
    provider,
    log: () => {},
    loadToolContext: async () => CTX,
    toolHttp: fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) }).http,
    toolAvailability: { weather: true, flights: false, webSearch: true },
  });
  return g.generate(prompt(), new AbortController().signal).then(() => seen[0]!.tools!.map((t) => t.name));
}

describe("M7.5.36 · busca web só com tempo para uma geração completa", () => {
  beforeEach(() => {
    vi.stubEnv("AVIATIONSTACK_API_KEY", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("a conta: 6 s da final + 24 s extras + 6 s de janela = 36 s brutos", () => {
    expect(TURN_FINAL_CALL_RESERVE_MS + WEB_SEARCH_EXTRA_RESERVE_MS + WEB_SEARCH_MIN_WINDOW_MS).toBe(36_000);
    expect(webSearchFitsTime(30_000)).toBe(true);
    expect(webSearchFitsTime(29_999)).toBe(false);
    expect(webSearchFitsTime(Number.NaN)).toBe(false);
    expect(webSearchFitsTime(-5)).toBe(false);
  });

  it("com 36 s ou mais a busca é oferecida; com menos, as outras ferramentas seguem e a busca não", async () => {
    expect(await offeredWith(36_000)).toContain("search_web");
    const short = await offeredWith(35_999);
    expect(short).not.toContain("search_web");
    expect(short).toContain("search_city_places");
  });

  it("pelo gerador: oferecida com 36 s, na execução 35.999 ms brutos recusam (nada sai à rede) e 36.000 ms aceitam", async () => {
    const run = async (atExecution: number) => {
      let remaining = 36_000; // a busca é OFERECIDA com 36 s; o tempo que sobra na hora de executar é que decide
      let net = 0;
      const external = (async () => (net += 1, { ok: true, status: 200, json: async () => ({ success: true, data: { web: [] } }) })) as never;
      const seen: ProviderRequest[] = [];
      const call = { id: "cw", name: "search_web", arguments: JSON.stringify({ query: "assunto e lugar", recency: "dia" }) };
      const outcomes: ProviderOutcome[] = [{ kind: "ok", text: "", finishReason: "tool_calls", toolCalls: [call], usage, requestId: "r1" }, finalTurn];
      const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); const o = outcomes[seen.length - 1] ?? finalTurn; remaining = atExecution; return o; } };
      const g = createTurnGenerator({
        cost: TEST_COST, modelId: "openai/gpt-6-astra", maxOutputTokens: 4_096, minOutputTokens: 1_536, reasoningEffort: "auto",
        remainingMs: () => remaining, beforeNetwork: async () => true, traceId: "s-1", provider, log: () => {},
        loadToolContext: async () => CTX,
        toolHttp: fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) }).http,
        toolAvailability: { weather: false, flights: false, webSearch: true },
        toolExternal: external,
      });
      await g.generate(prompt(), new AbortController().signal);
      const result = JSON.parse(seen[1]!.messages.at(-1)!.content as string) as { ok?: boolean; erro?: string };
      return { net, result };
    };
    const refused = await run(35_999);
    expect(refused.net).toBe(0);
    expect(refused.result).toEqual({ ok: false, erro: "tempo_esgotado", estado: "falhou" });
    const accepted = await run(36_000);
    expect(accepted.net).toBe(1);
  });

  it("canais de turno longo (guia e Airbnb, 80 s) mantêm a busca; só o prazo curto de 26 s nunca teria", () => {
    // leituras antes do modelo levam segundos: com 80 s a janela de 36 s segue aberta bem depois do começo
    for (const elapsed of [0, 5_000, 15_000, 40_000]) expect(webSearchFitsTime(LONG_TURN.deadlineMs - elapsed - TURN_FINAL_CALL_RESERVE_MS)).toBe(true);
    expect(webSearchFitsTime(LONG_TURN.deadlineMs - 44_001 - TURN_FINAL_CALL_RESERVE_MS)).toBe(false);
    expect(webSearchFitsTime(AUTONOMOUS_DEADLINE_MS - 0 - TURN_FINAL_CALL_RESERVE_MS)).toBe(false);
  });

  it("no executor, sem tempo a busca volta como tempo_esgotado sem sair à rede; outra ferramenta roda normalmente", async () => {
    let netCalls = 0;
    const external = { search: async () => (netCalls += 1, { ok: true }) } as never;
    const signal = new AbortController().signal;
    const web = { id: "w", name: "search_web", arguments: JSON.stringify({ query: "assunto e lugar", recency: "dia" }) };
    const noTime = await executeToolCalls([web], CTX, { http: null as never, external, signal, remainingMs: () => 29_999 });
    expect(noTime[0]).toMatchObject({ ok: false, error: "tempo_esgotado" });
    expect(netCalls).toBe(0);
    const places = { id: "p", name: "search_city_places", arguments: JSON.stringify({ query: "pizzaria", category: "gastronomia" }) };
    const maps = fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) });
    const other = await executeToolCalls([places], CTX, { http: maps.http, external, signal, remainingMs: () => 5_000 });
    expect(other[0]!.ok).toBe(true);
  });
});
