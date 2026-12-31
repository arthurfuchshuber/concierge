/** Busca com o Google (titular, 31/12): só com a chave, com fonte citada, sem dado privado, e com volta à busca de sempre. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { googleSearchBody, parseGoogleSearch } from "@/lib/guest-ai/tools/google-search";
import { searchWeb } from "@/lib/guest-ai/tools/web-search";
import type { ExternalHttp, GuestToolContext, ToolExecDeps } from "@/lib/guest-ai/tools/contracts";

const CTX = { city: "Foz do Iguaçu", region: "PR", country: "Brasil", today: "2026-12-31", privateTerms: ["Leonardo"] } as unknown as GuestToolContext;
const GOOGLE = {
  steps: [
    { type: "google_search_result", search_suggestions: "<div/>" },
    {
      type: "model_output",
      content: [{ type: "text", text: "Sem prazo oficial para a normalização.", annotations: [{ type: "url_citation", url: "https://exemplo.test/r/1", title: "copel.com" }] }],
    },
  ],
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const web = { success: true, data: [{ title: "Aviso", description: "texto", url: "https://exemplo.test/a" }] };

function run(google: () => unknown, query = "previsão de energia em Foz") {
  const calls: string[] = [];
  const external: ExternalHttp = async (provider) => {
    calls.push(provider);
    return (provider === "google_search" ? google() : ok(web)) as Awaited<ReturnType<ExternalHttp>>;
  };
  const ctx = { ...CTX, searchPages: new Map<string, string>() };
  const deps = { external, signal: new AbortController().signal } as unknown as ToolExecDeps;
  return searchWeb.execute({ query, recency: "dia" }, ctx, deps).then((r) => ({ r: r as Record<string, unknown>, calls, ctx }));
}

afterEach(() => vi.unstubAllEnvs());

describe("busca com o Google", () => {
  it("sem a chave, nada muda", async () => {
    vi.stubEnv("GOOGLE_SEARCH_AI_KEY", "");
    const { r, calls } = await run(() => ok(GOOGLE));
    expect([r["fonte"], calls]).toEqual(["busca_web", ["firecrawl"]]);
  });
  it("com a chave, entrega síntese com fontes e deixa a fonte disponível para leitura", async () => {
    vi.stubEnv("GOOGLE_SEARCH_AI_KEY", "k");
    const { r, calls, ctx } = await run(() => ok(GOOGLE));
    expect(calls).toEqual(["google_search"]);
    expect([r["fonte"], r["sintese"], r["fontes"]]).toEqual(["busca_google", "Sem prazo oficial para a normalização.", ["copel.com"]]);
    expect(ctx.searchPages.get("copel.com")).toBe("https://exemplo.test/r/1");
  });
  it.each([
    ["erro", () => ({ ok: false, status: 429, json: async () => null })],
    ["queda", () => { throw new Error("rede"); }],
    ["sem fonte citada", () => ok({ steps: [{ type: "model_output", content: [{ type: "text", text: "acho que sim" }] }] })],
  ])("%s ⇒ volta à busca de sempre", async (_n, google) => {
    vi.stubEnv("GOOGLE_SEARCH_AI_KEY", "k");
    const { r, calls } = await run(google);
    expect([r["fonte"], calls]).toEqual(["busca_web", ["google_search", "firecrawl"]]);
  });
  it("dado privado nunca sai", async () => {
    vi.stubEnv("GOOGLE_SEARCH_AI_KEY", "k");
    const { r, calls } = await run(() => ok(GOOGLE), "reserva do Leonardo");
    expect([r["ok"], calls]).toEqual([false, []]);
    expect(googleSearchBody("clima", "Foz", "2026-12-31")).not.toContain("Leonardo");
  });
  it("resposta ilegível não vale", () => {
    expect(parseGoogleSearch({})).toBeNull();
  });
});
