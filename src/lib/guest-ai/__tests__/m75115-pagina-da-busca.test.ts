/** 31/12/2026 · a busca pode abrir UMA página que ela mesma devolveu; o modelo nunca escreve um endereço. */
import { afterEach, describe, expect, it } from "vitest";
import { executeToolCalls } from "@/lib/guest-ai/tools/executor";
import { toolSpecsFor } from "@/lib/guest-ai/tools/registry";
import type { GuestToolContext } from "@/lib/guest-ai/tools/contracts";

const ctx = (over: Partial<GuestToolContext> = {}): GuestToolContext => ({
  origin: null,
  city: "Cidade Exemplo",
  region: "PR",
  country: "BR",
  surface: "airbnb",
  today: "2026-12-31",
  searchPages: new Map(),
  ...over,
});
const sent: string[] = [];
const external = (async (_p: string, path: string, init: { body?: string }) => {
  sent.push(`${path} ${init.body}`);
  const body =
    path === "/v2/search"
      ? { data: { web: [{ url: "https://www.servico.exemplo.br/aviso?utm=1", title: "Aviso", description: "Resumo do aviso." }] } }
      : { data: { markdown: "# Aviso\nReparo na rede com previsão até 18h.", metadata: { title: "Aviso oficial" } } };
  return { ok: true, status: 200, json: async () => body, ageMs: 0 };
}) as never;
const run = async (c: GuestToolContext, name: string, args: object, counts = new Map<string, number>()) =>
  (await executeToolCalls([{ id: "1", name, arguments: JSON.stringify(args) }], c, { external, http: external, signal: new AbortController().signal, remainingMs: () => 120_000, callCounts: counts }))[0]!;

afterEach(() => {
  sent.length = 0;
  delete process.env["GUEST_AI_OFFICIAL_PAGE"];
});

describe("leitura da página devolvida pela busca", () => {
  const names = (c: GuestToolContext) => toolSpecsFor(c, { weather: false, flights: false, webSearch: true }).map((s) => s.name);

  it("abre o endereço que a busca devolveu, pelo domínio", async () => {
    const c = ctx();
    await run(c, "search_web", { query: "aviso de reparo na rede", recency: "dia" });
    const r = await run(c, "read_search_page", { fonte: "servico.exemplo.br" });
    expect(r.ok).toBe(true);
    expect(JSON.parse(r.content)).toMatchObject({ profundidade: "pagina", dominio: "servico.exemplo.br", titulo: "Aviso oficial" });
    expect(sent[1]).toContain("/v2/scrape");
    expect(sent[1]).toContain("servico.exemplo.br/aviso?utm=1");
  });

  it("recusa domínio que a busca não devolveu, sem sair à rede", async () => {
    const r = await run(ctx(), "read_search_page", { fonte: "outro.exemplo.com" });
    expect(r.ok).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("uma página por turno", async () => {
    const c = ctx();
    const counts = new Map<string, number>();
    await run(c, "search_web", { query: "aviso de reparo na rede", recency: "dia" }, counts);
    await run(c, "read_search_page", { fonte: "servico.exemplo.br" }, counts);
    expect((await run(c, "read_search_page", { fonte: "servico.exemplo.br" }, counts)).error).toBe("limite_atingido");
  });

  it("chave off tira a ferramenta", () => {
    expect(names(ctx())).toContain("read_search_page");
    process.env["GUEST_AI_OFFICIAL_PAGE"] = "off";
    expect(names(ctx())).not.toContain("read_search_page");
  });
});
