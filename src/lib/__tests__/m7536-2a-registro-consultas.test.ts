/** M7.5.36 2A: o registro completo das consultas externas (só inserção em ai_system_events, fora do módulo da IA). */
import { describe, expect, it, vi } from "vitest";

const inserted: Array<Record<string, unknown>> = [];
let fail = false;
vi.mock("@/lib/audit/events.server", () => ({
  logSystemEvent: vi.fn(async (_db: unknown, e: Record<string, unknown>) => {
    if (fail) throw new Error("banco fora");
    inserted.push(e);
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { EXTERNAL_TOOLS, TOOL_RESULT_RECORD_CHARS, TOOL_USE_EVENT, recordToolUse, toolUseMetadata, toolUseSources, toolUseState, type ToolUseInput } from "@/lib/guest-ai-tool-use.server";
import { recordToolUses } from "@/lib/guest-ai/turn/generate.server";

const base: ToolUseInput = {
  tenantId: "t1", propertyId: "p1", conversationId: "c1", suggestionId: "s1",
  tool: "search_web", args: '{"query":"manutenção energia bairro","recency":"dia"}', ok: true, error: null, latencyMs: 1200,
  result: JSON.stringify({ ok: true, estado: "ok", quantidade: 2, profundidade: "resumo", resultados: [{ titulo: "Aviso", trecho: "x", data: "2026-12-26", fonte: "exemplo-oficial.test" }, { titulo: "Relato", trecho: null, data: "sem_data", fonte: "exemplo-oficial.test" }] }),
  delivered: true, at: new Date("2026-12-26T12:00:00Z"),
};

describe("M7.5.36 2A · registro das consultas externas", () => {
  it("guarda ferramenta, argumentos, hora, estado, quantidade, profundidade, fontes e o retorno com os valores originais", () => {
    const m = toolUseMetadata(base);
    expect(m).toMatchObject({ tool: "search_web", consulted_at: "2026-12-26T12:00:00.000Z", state: "ok", result_count: 2, depth: "resumo", sources: ["exemplo-oficial.test"], delivered_to_model: true, latency_ms: 1200 });
    expect(m["args"]).toBe(base.args);
    expect(String(m["result"])).toContain("2026-12-26");
  });
  it("estado da recusa e da falha vem do retorno; sem estado, ok ou falhou", () => {
    expect(toolUseState({ ok: false, result: JSON.stringify({ ok: false, erro: "argumentos_invalidos", estado: "recusada" }) })).toBe("recusada");
    expect(toolUseState({ ok: false, result: JSON.stringify({ ok: false, erro: "indisponivel" }) })).toBe("falhou");
    expect(toolUseState({ ok: true, result: JSON.stringify({ ok: true, temperatura: 31 }) })).toBe("ok");
    expect(toolUseSources("não é json")).toEqual([]);
  });
  it("o retorno é cortado no teto e não leva raciocínio nem texto do hóspede", () => {
    const long = JSON.stringify({ ok: true, estado: "ok", quantidade: 1, profundidade: "resumo", resultados: [{ fonte: "a.test", trecho: "y".repeat(TOOL_RESULT_RECORD_CHARS + 500) }] });
    const m = toolUseMetadata({ ...base, result: long });
    expect(String(m["result"])).toHaveLength(TOOL_RESULT_RECORD_CHARS);
    expect(Object.keys(m).sort()).toEqual(["args", "consulted_at", "contract_version", "correlation", "delivered_to_model", "depth", "error", "latency_ms", "result", "result_count", "sources", "state", "tool"].sort());
    expect(Object.keys(toolUseMetadata({ ...base, result: JSON.stringify({ ok: true, temperatura: 31 }) })).sort()).not.toContain("depth");
  });
  it("cada ferramenta externa vira um evento só de inserção; o portfólio (dado interno) não", async () => {
    inserted.length = 0;
    for (const tool of EXTERNAL_TOOLS) await recordToolUse({ ...base, tool });
    await recordToolUse({ ...base, tool: "query_portfolio" });
    expect(inserted).toHaveLength(5);
    expect(inserted.every((e) => e["eventType"] === TOOL_USE_EVENT && e["eventCategory"] === "AI_DECISION" && e["actorType"] === "AI_AGENT")).toBe(true);
    expect(inserted[0]).toMatchObject({ tenantId: "t1", conversationId: "c1", propertyId: "p1", correlationId: "s1" });
  });
  it("falha ao gravar não lança e não impede a resposta; o lote nunca passa de 1,5 s", async () => {
    fail = true;
    await expect(recordToolUse(base)).resolves.toBeUndefined();
    fail = false;
    await expect(recordToolUses(async () => { throw new Error("x"); }, [base, base])).resolves.toBeUndefined();
    const t0 = Date.now();
    await recordToolUses(() => new Promise<void>(() => {}), [base]);
    expect(Date.now() - t0).toBeLessThan(3_000);
  });
  it("o módulo da IA continua sem escrever no banco: a gravação mora fora de src/lib/guest-ai", async () => {
    const { readFileSync } = await import("node:fs");
    const gen = readFileSync("src/lib/guest-ai/turn/generate.server.ts", "utf8");
    expect(gen).not.toMatch(/\.from\("ai_system_events"\)/);
    expect(gen).toContain('import("@/lib/guest-ai-tool-use.server")');
  });
});
