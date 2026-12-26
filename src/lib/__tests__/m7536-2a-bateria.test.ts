/**
 * M7.5.36 2A · bateria dos 11 casos do titular, SEM modelo: para cada caso, o que a IA recebe da ferramenta e o que
 * fica gravado. Comportamento e privacidade, nunca valor fixo de preço, horário ou previsão. O julgamento do modelo só
 * se prova com o teste real depois de publicar.
 */
import { describe, expect, it, vi } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestToolContext, ExternalHttp } from "@/lib/guest-ai/tools/contracts";
import { executeToolCalls, type ToolCallOutcome } from "@/lib/guest-ai/tools/executor";
import { createTurnGenerator } from "@/lib/guest-ai/turn/generator.server";
import { guestPrivateTerms, recordToolUses } from "@/lib/guest-ai/turn/generate.server";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { fakeMaps, PLACES_RESPONSE } from "@/lib/guest-ai/tools/__tests__/fake-maps";
import { toolUseMetadata, type ToolUseInput } from "@/lib/guest-ai-tool-use.server";

const GUEST = "Zuleica Marambaia";
const TERMS = guestPrivateTerms(GUEST);
const CTX: GuestToolContext = { origin: { lat: -25.5163, lng: -54.5854 }, city: "Foz do Iguaçu", region: "PR", country: "Brasil", surface: "guide_chat", privateTerms: TERMS, today: "2026-12-26" };
const signal = new AbortController().signal;
const ext = (body: unknown, ok = true): ExternalHttp => async () => ({ ok, status: ok ? 200 : 503, json: async () => body });
const maps = fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 300 }), drive: () => ({ meters: 900 }) }).http;
const search = (query: string) => ({ id: "c1", name: "search_web", arguments: JSON.stringify({ query, recency: "dia" }) });
const web = (items: Array<Record<string, unknown>>) => ({ success: true, data: { web: items } });

async function consult(call: { id: string; name: string; arguments: string }, external: ExternalHttp, delivered = true) {
  const [o] = await executeToolCalls([call], CTX, { http: maps, external, signal, remainingMs: () => 60_000 });
  const input: ToolUseInput = {
    tenantId: "t1", propertyId: "p1", conversationId: "c1", suggestionId: "s1", tool: o!.name, args: o!.args, ok: o!.ok, error: o!.error,
    latencyMs: o!.latencyMs, result: o!.content, sources: o!.sources ?? [], privateTerms: TERMS, delivered, at: new Date("2026-12-26T12:00:00Z"),
  };
  return { o: o as ToolCallOutcome, model: JSON.parse(o!.content) as Record<string, unknown>, meta: toolUseMetadata(input) };
}
const dump = (m: Record<string, unknown>) => JSON.stringify(m);

describe("M7.5.36 2A · bateria dos 11 casos (sem modelo)", () => {
  it("1 energia: resumos com data e fonte oficial ⇒ estado ok, quantidade, só resumo; gravados domínio e endereço sem consulta", async () => {
    const r = await consult(search("manutenção programada energia bairro Foz"), ext(web([{ title: "Aviso de desligamento programado", description: "Janela informada pela concessionária.", url: "https://exemplo-concessionaria.test/avisos/123?campanha=x#topo", date: "2026-12-26" }])));
    expect(r.model).toMatchObject({ estado: "ok", quantidade: 1, profundidade: "resumo" });
    expect(r.meta).toMatchObject({ state: "ok", result_count: 1, depth: "resumo", domains: ["exemplo-concessionaria.test"], sources: ["https://exemplo-concessionaria.test/avisos/123"], delivered_to_model: true });
    expect(dump(r.meta)).not.toMatch(/campanha|#topo/);
  });
  it("2 água: busca vazia ⇒ quantidade 0, nunca erro nem 'nada relevante'; o registro diz zero resultados", async () => {
    const r = await consult(search("falta de água bairro Foz"), ext(web([])));
    expect(r.model).toMatchObject({ ok: true, estado: "ok", quantidade: 0 });
    expect(dump(r.model)).not.toMatch(/nenhum_resultado_relevante|sem_resultado/);
    expect(r.meta).toMatchObject({ state: "ok", result_count: 0 });
  });
  it("3 horário de atração: busca fora do ar ⇒ 'falhou', sem fato nenhum, registrada como falha", async () => {
    const r = await consult(search("horário de funcionamento atração Foz"), ext({}, false));
    expect(r.model).toMatchObject({ ok: false, estado: "falhou" });
    expect(r.model).not.toHaveProperty("resultados");
    expect(r.meta).toMatchObject({ state: "falhou", delivered_to_model: true });
  });
  it("4 documentos de fronteira: consulta com o nome do hóspede ⇒ 'recusada'; nada sai à rede; só o motivo é gravado", async () => {
    const net = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const r = await consult(search(`documentos fronteira ${GUEST}`), net as never);
    expect(r.model).toMatchObject({ ok: false, estado: "recusada" });
    expect(net).not.toHaveBeenCalled();
    expect(r.meta).toMatchObject({ state: "recusada", args: "omitido", refusal: "private_term" });
    expect(dump(r.meta)).not.toMatch(/Zuleica|Marambaia|fronteira/i);
  });
  it("5 restaurante: lugares ⇒ registrado com os argumentos limpos e o retorno original", async () => {
    const r = await consult({ id: "c2", name: "search_city_places", arguments: JSON.stringify({ query: "pizzaria", category: "gastronomia" }) }, ext({}));
    expect(r.o.ok).toBe(true);
    expect(r.meta).toMatchObject({ tool: "search_city_places", state: "ok" });
    expect(JSON.parse(r.meta["args"] as string)).toEqual({ query: "pizzaria", category: "gastronomia" });
  });
  it("6 preço e disponibilidade: resumo sem data ⇒ a IA recebe 'sem_data' e o registro guarda como veio, sem valor inventado", async () => {
    const r = await consult(search("preço ingresso atração Foz"), ext(web([{ title: "Ingressos", description: "Consulte os valores no site oficial.", url: "https://exemplo-bilheteria.test/ingressos" }])));
    expect((r.model["resultados"] as Array<Record<string, unknown>>)[0]).toMatchObject({ data: "sem_data" });
    expect(String(r.meta["result"])).toContain("sem_data");
  });
  it("7 evento com data errada: a data do resumo é a que veio, sem correção; o registro guarda o mesmo valor", async () => {
    const r = await consult(search("show evento data Foz"), ext(web([{ title: "Show na cidade", description: "Apresentação em outra data.", url: "https://exemplo-show.test/ev", date: "2026-11-02" }])));
    expect((r.model["resultados"] as Array<Record<string, unknown>>)[0]).toMatchObject({ data: "2026-11-02" });
    expect(String(r.meta["result"])).toContain("2026-11-02");
  });
  it("8 chuva: previsão ⇒ probabilidade e unidades do retorno intactas no registro (a IA não aumenta a precisão)", async () => {
    const METEO = { timezone: "America/Sao_Paulo", current: { temperature_2m: 27.4, apparent_temperature: 29.1, weather_code: 2, wind_speed_10m: 9.6 }, daily: { time: ["2026-12-26", "2026-12-27"], weather_code: [61, 0], temperature_2m_max: [31.2, 30], temperature_2m_min: [20.4, 19.6], precipitation_probability_max: [70, 5] } };
    const r = await consult({ id: "c3", name: "get_weather_forecast", arguments: JSON.stringify({ days: 2 }) }, ext(METEO));
    expect(r.o.ok).toBe(true);
    expect(String(r.meta["result"])).toContain("chance_chuva_pct");
    expect(String(r.meta["result"])).toContain("70");
    expect(r.meta["result"]).toBe(r.o.content.slice(0, 1_500));
  });
  it("9 ônibus e trajeto: endereço com e-mail ou telefone no argumento ⇒ omitido no registro", async () => {
    const r = await consult({ id: "c4", name: "calculate_property_distance", arguments: JSON.stringify({ destination_address_or_coords: "Rodoviária contato fulano@exemplo.test (45) 99999-1234" }) }, ext({}));
    expect(JSON.parse(r.meta["args"] as string)).toEqual({ destination_address_or_coords: "omitido" });
    const ok = await consult({ id: "c5", name: "calculate_property_distance", arguments: JSON.stringify({ destination_address_or_coords: "Rodoviária de Foz do Iguaçu" }) }, ext({}));
    expect(JSON.parse(ok.meta["args"] as string)).toEqual({ destination_address_or_coords: "Rodoviária de Foz do Iguaçu" });
  });
  it("10 ponte e trânsito: resumo com telefone, e-mail ou o nome do hóspede ⇒ o registro tira o contato; o modelo recebe como veio", async () => {
    const r = await consult(search("trânsito ponte fronteira Foz"), ext(web([{ title: "Ponte", description: "Fale com a central (45) 99999-1234 ou central@exemplo.test.", url: "https://exemplo-trans.test/p" }])));
    expect(String(r.model["resultados"] ? JSON.stringify(r.model["resultados"]) : "")).toContain("99999");
    expect(dump(r.meta)).not.toMatch(/99999|central@/);
    expect(String(r.meta["result"])).toContain("[omitido]");
    const withName = await consult(search("trânsito ponte fronteira Foz"), ext(web([{ title: "Ponte", description: `Recado para ${GUEST} na ponte.`, url: "https://exemplo-trans.test/p" }])));
    expect(withName.meta["result"]).not.toMatch(/Zuleica|Marambaia/);
  });
  it("11 ingresso: o turno acaba logo depois da consulta ⇒ ela já está registrada, com entregue = falso", async () => {
    const used: Array<{ o: ToolCallOutcome; delivered: boolean }> = [];
    let remaining = 60_000;
    const usage = { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 };
    const call = search("preço ingresso atração Foz");
    const outcomes: ProviderOutcome[] = [{ kind: "ok", text: "", finishReason: "tool_calls", toolCalls: [call], usage, requestId: "r1" }];
    const seen: ProviderRequest[] = [];
    const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); return outcomes[seen.length - 1]!; } };
    const prompt: ComposedPrompt = { system: "x", messages: [{ role: "user", content: "Quanto custa o ingresso?" }], sourceIds: null, promptVersion: "t" };
    const g = createTurnGenerator({
      cost: TEST_COST, modelId: "openai/gpt-6-astra", maxOutputTokens: 4_096, minOutputTokens: 1_536, reasoningEffort: "auto",
      remainingMs: () => remaining, beforeNetwork: async () => true, traceId: "s-1", provider, log: () => {},
      loadToolContext: async () => CTX, toolHttp: maps, toolAvailability: { weather: false, flights: false, webSearch: true },
      toolExternal: (async () => { remaining = 0; return { ok: true, status: 200, json: async () => web([]) }; }) as never,
      onToolUse: (o) => used.push({ o, delivered: false }),
      onToolDelivered: (list) => { for (const u of used) if (list.includes(u.o)) u.delivered = true; },
    });
    await expect(g.generate(prompt, new AbortController().signal)).rejects.toBeDefined();
    expect(used).toHaveLength(1);
    expect(used[0]!.delivered).toBe(false);
    expect(used[0]!.o).toMatchObject({ name: "search_web", ok: true });
  });
});

describe("M7.5.36 2A · orçamento: resultado trocado por 'indisponível' fica registrado como não entregue", () => {
  it("procura o gasto em que a final só cabe sem os resultados (sem depender de preço fixo)", async () => {
    let found: { used: Array<{ o: ToolCallOutcome; delivered: boolean }>; swapped: boolean } | null = null;
    for (let tokens = 2_000; tokens <= 120_000 && !found; tokens += 250) {
      const used: Array<{ o: ToolCallOutcome; delivered: boolean }> = [];
      const usage = { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 };
      const seen: ProviderRequest[] = [];
      const outcomes: ProviderOutcome[] = [
        { kind: "ok", text: "", finishReason: "tool_calls", toolCalls: [search("preço ingresso atração Foz")], usage: { inputTokens: tokens, outputTokens: 300, totalTokens: tokens + 300 }, requestId: "r1" },
        { kind: "ok", text: JSON.stringify({ reply: "ok" }), finishReason: "stop", usage, requestId: "r2" },
      ];
      const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); return outcomes[seen.length - 1] ?? outcomes[1]!; } };
      const g = createTurnGenerator({
        cost: TEST_COST, maxTurnCostUsd: 0.5, modelId: "openai/gpt-6-astra", maxOutputTokens: 4_096, minOutputTokens: 1_536, reasoningEffort: "auto",
        remainingMs: () => 60_000, beforeNetwork: async () => true, traceId: "s-1", provider, log: () => {},
        loadToolContext: async () => CTX, toolHttp: maps, toolAvailability: { weather: false, flights: false, webSearch: true },
        toolExternal: ext(web([{ title: "Ingressos", description: "Valores no site oficial.", url: "https://exemplo-bilheteria.test/i" }])) as never,
        onToolUse: (o) => used.push({ o, delivered: false }),
        onToolDelivered: (list) => { for (const u of used) if (list.includes(u.o)) u.delivered = true; },
      });
      try {
        await g.generate({ system: "x", messages: [{ role: "user", content: "Quanto custa?" }], sourceIds: null, promptVersion: "t" }, new AbortController().signal);
      } catch {
        continue;
      }
      const tool = seen[1]?.messages.find((m) => m.role === "tool");
      if (tool && String(tool.content) === JSON.stringify({ ok: false, erro: "indisponivel" })) found = { used, swapped: true };
    }
    expect(found).not.toBeNull();
    expect(found!.used).toHaveLength(1);
    expect(found!.used[0]!.o.ok).toBe(true); // a consulta rodou
    expect(found!.used[0]!.delivered).toBe(false); // mas o modelo não a recebeu
  });
});

describe("M7.5.36 2A · o registro nunca atrasa a resposta além de 1,5 s", () => {
  it("gravador que não responde: o lote solta em 1,5 s; os dois registros do turno correm juntos", async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      const p = recordToolUses(() => new Promise<void>(() => {}), [{ tenantId: "t", propertyId: null, conversationId: "c", suggestionId: "s", tool: "search_web", args: "{}", ok: true, error: null, latencyMs: 1, result: "{}", delivered: true, at: new Date() }]).then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(1_499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      await p;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
