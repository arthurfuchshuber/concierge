/**
 * M7.5.36 etapa 2A (parecer do GPT, 26/12): a busca devolve só FATOS observáveis (estado, quantidade, profundidade),
 * a recusa e a falha nunca valem como "nada encontrado", resumo nunca é dado como página lida, e cada consulta chega
 * ao registro. Modelo e busca FALSOS: prova o encanamento, não o julgamento do modelo.
 */
import { describe, expect, it } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import type { ComposedPrompt } from "@/lib/guest-ai/orchestrator/contracts";
import { createTurnGenerator } from "@/lib/guest-ai/turn/generator.server";
import type { GuestToolContext } from "@/lib/guest-ai/tools/contracts";
import type { ToolCallOutcome } from "@/lib/guest-ai/tools/executor";
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { fakeMaps, PLACES_RESPONSE } from "./fake-maps";

const CTX: GuestToolContext = { origin: { lat: -25.5163, lng: -54.5854 }, city: "Foz do Iguaçu", region: "PR", country: "Brasil", surface: "guide_chat", privateTerms: ["Ana"] };
const prompt = (): ComposedPrompt => ({ system: "Você é o concierge.", messages: [{ role: "user", content: "Vai faltar um serviço no bairro?" }], sourceIds: null, promptVersion: "t" });
const usage = { inputTokens: 2_000, outputTokens: 300, totalTokens: 2_300 };
const finalTurn: ProviderOutcome = { kind: "ok", text: JSON.stringify({ reply: "ok" }), finishReason: "stop", usage, requestId: "r" };

type Ext = (p: string, path: string, init: { body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

async function run(query: string, external: Ext) {
  const seen: ProviderRequest[] = [];
  const used: Array<{ o: ToolCallOutcome; delivered: boolean }> = [];
  const call = { id: "cw", name: "search_web", arguments: JSON.stringify({ query, recency: "dia" }) };
  const outcomes: ProviderOutcome[] = [{ kind: "ok", text: "", finishReason: "tool_calls", toolCalls: [call], usage, requestId: "r1" }, finalTurn];
  const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); return outcomes[seen.length - 1] ?? finalTurn; } };
  const g = createTurnGenerator({
    cost: TEST_COST, modelId: "openai/gpt-6-astra", maxOutputTokens: 4_096, minOutputTokens: 1_536, reasoningEffort: "auto",
    remainingMs: () => 60_000, beforeNetwork: async () => true, traceId: "s-1", provider, log: () => {},
    loadToolContext: async () => CTX,
    toolHttp: fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) }).http,
    toolAvailability: { weather: false, flights: false, webSearch: true },
    toolExternal: external as never,
    onToolUse: (o) => used.push({ o, delivered: false }),
    onToolDelivered: (list) => {
      for (const u of used) if (list.includes(u.o)) u.delivered = true;
    },
  });
  await g.generate(prompt(), new AbortController().signal);
  const toolMsg = seen[1]!.messages.at(-1)!.content as string;
  return { model: JSON.parse(toolMsg) as Record<string, unknown>, raw: toolMsg, used };
}

const ok = (body: unknown): Ext => async () => ({ ok: true, status: 200, json: async () => body });
const down: Ext = async () => ({ ok: false, status: 503, json: async () => ({}) });
const SUMMARIES = { success: true, data: { web: [
  { title: "Aviso de manutenção programada", description: "Concessionária informa desligamento no dia 28.", url: "https://exemplo-oficial.test/aviso", date: "2026-12-26" },
  { title: "Relato de moradores", description: "Moradores falam de queda.", url: "https://noticias.test/x" },
] } };

describe("M7.5.36 2A · o retorno da busca é só fato observável", () => {
  it("busca vazia: estado ok, quantidade 0, só resumo; nada de 'nenhum resultado relevante' nem de erro", async () => {
    const r = await run("manutenção energia bairro Foz", ok({ success: true, data: { web: [] } }));
    expect(r.model).toMatchObject({ ok: true, estado: "ok", quantidade: 0, profundidade: "resumo", resultados: [] });
    expect(r.raw).not.toContain("nenhum_resultado_relevante");
    expect(r.raw).not.toContain("sem_resultado");
  });
  it("busca que falhou diz 'falhou' e não traz nenhum fato do assunto", async () => {
    const r = await run("manutenção energia bairro Foz", down);
    expect(r.model).toMatchObject({ ok: false, estado: "falhou" });
    expect(r.model).not.toHaveProperty("quantidade");
    expect(r.model).not.toHaveProperty("resultados");
  });
  it("busca recusada (dado pessoal na consulta) diz 'recusada' e nada sai à rede", async () => {
    let net = 0;
    const r = await run("Ana manutenção energia Foz", async () => (net++, { ok: true, status: 200, json: async () => ({}) }));
    expect(r.model).toMatchObject({ ok: false, estado: "recusada" });
    expect(net).toBe(0);
  });
  it("com resumos: quantidade confere, profundidade é 'resumo' e nunca se declara página lida", async () => {
    const r = await run("manutenção energia bairro Foz", ok(SUMMARIES));
    expect(r.model).toMatchObject({ ok: true, estado: "ok", quantidade: 2, profundidade: "resumo" });
    expect(r.raw).not.toMatch(/pagina_lida|página lida|lida_na_fonte|"profundidade":"pagina"/);
    const items = r.model["resultados"] as Array<Record<string, unknown>>;
    expect(items.map((i) => i["fonte"])).toEqual(["exemplo-oficial.test", "noticias.test"]);
    expect(items[1]!["data"]).toBe("sem_data");
  });
  it("a descrição da ferramenta não manda dizer 'não encontrou' e explica que zero ou falha não provam nada", async () => {
    const { searchWeb } = await import("@/lib/guest-ai/tools/web-search");
    const d = searchWeb.spec.description;
    expect(d).not.toMatch(/diga que não encontrou/i);
    expect(d).toMatch(/zero não prova/);
    expect(d).toMatch(/falhou ou foi recusada não diz nada/);
  });
});

describe("M7.5.36 2A · o roteiro troca as frases conflitantes pelo princípio de evidência", () => {
  it("diz o limite da confirmação com naturalidade, sem promessa de avisar e sem a frase antiga", async () => {
    const { buildSystemPrompt } = await import("@/lib/guest-ai/system-prompt");
    const p = buildSystemPrompt("guide_chat", undefined, { phase: "in_stay" });
    expect(p).toContain("explique com naturalidade até onde conseguiu confirmar");
    expect(p).toContain("nunca prometa avisar depois");
    expect(p).toContain("não prova nada sobre o assunto: diga com naturalidade o que não conseguiu confirmar");
    expect(p).not.toContain("sem afirmar que pesquisou");
    expect(p).not.toContain("siga com o que sabe, sem inventar");
    // eventos: o bloco é indício e o que está fora dele se pesquisa; afirmar só com fonte oficial confirmando
    expect(p).toContain("Evento que não está no bloco também se pesquisa");
    expect(p).toContain("quando o organizador, o local ou o órgão oficial os confirmar");
    expect(p).not.toMatch(/fora dele, diga que não tem informação/);
    const para = p.slice(p.indexOf("Busca na web (search_web)")).split("\n")[0]!;
    expect(para.length).toBeLessThanOrEqual(1400);
  });
});

describe("M7.5.36 2A · cada consulta chega ao registro, e o registro só observa", () => {
  it("o gerador entrega ao registro a ferramenta, os argumentos, o estado e se o modelo recebeu o resultado", async () => {
    const r = await run("manutenção energia bairro Foz", ok(SUMMARIES));
    expect(r.used).toHaveLength(1);
    const { o, delivered } = r.used[0]!;
    expect(o).toMatchObject({ name: "search_web", ok: true });
    expect(JSON.parse(o.args)).toEqual({ query: "manutenção energia bairro Foz", recency: "dia" });
    expect(o.content).toContain("exemplo-oficial.test");
    expect(delivered).toBe(true);
    // o endereço da fonte vai ao registro por fora, sem consulta nem fragmento, e nunca ao modelo
    expect(o.sources).toEqual(["https://exemplo-oficial.test/aviso", "https://noticias.test/x"]);
    expect(o.content).not.toContain("https://");
  });
  it("o endereço da fonte chega sem parâmetros de consulta nem fragmento", async () => {
    const r = await run("manutenção energia bairro Foz", ok({ success: true, data: { web: [{ title: "Aviso", description: "x", url: "https://exemplo-oficial.test/aviso?utm_source=a&token=segredo#parte", date: "2026-12-26" }] } }));
    expect(r.used[0]!.o.sources).toEqual(["https://exemplo-oficial.test/aviso"]);
    expect(r.raw).not.toContain("utm_source");
    expect(r.raw).not.toContain("segredo");
  });
  it("busca recusada e busca que falhou também são registradas, com o estado", async () => {
    const failed = await run("manutenção energia bairro Foz", down);
    expect(JSON.parse(failed.used[0]!.o.content)).toMatchObject({ estado: "falhou" });
    const refused = await run("Ana manutenção energia Foz", ok({}));
    expect(JSON.parse(refused.used[0]!.o.content)).toMatchObject({ estado: "recusada" });
  });
  it("um registro que lança não derruba o turno nem muda o que o modelo recebe", async () => {
    const seen: ProviderRequest[] = [];
    const call = { id: "cw", name: "search_web", arguments: JSON.stringify({ query: "manutenção energia bairro Foz", recency: "dia" }) };
    const outcomes: ProviderOutcome[] = [{ kind: "ok", text: "", finishReason: "tool_calls", toolCalls: [call], usage, requestId: "r1" }, finalTurn];
    const provider: LlmProvider = { id: "fake", async complete(req) { seen.push(req); return outcomes[seen.length - 1] ?? finalTurn; } };
    const g = createTurnGenerator({
      cost: TEST_COST, modelId: "openai/gpt-6-astra", maxOutputTokens: 4_096, minOutputTokens: 1_536, reasoningEffort: "auto",
      remainingMs: () => 60_000, beforeNetwork: async () => true, traceId: "s-1", provider, log: () => {},
      loadToolContext: async () => CTX,
      toolHttp: fakeMaps({ places: PLACES_RESPONSE, walk: () => ({ meters: 1 }), drive: () => ({ meters: 1 }) }).http,
      toolAvailability: { weather: false, flights: false, webSearch: true },
      toolExternal: ok(SUMMARIES) as never,
      onToolUse: () => {
        throw new Error("registro fora do ar");
      },
      onToolDelivered: () => {
        throw new Error("registro fora do ar");
      },
    });
    await expect(g.generate(prompt(), new AbortController().signal)).resolves.toContain("ok");
    expect(JSON.parse(seen[1]!.messages.at(-1)!.content as string)).toMatchObject({ ok: true, quantidade: 2 });
  });
});
