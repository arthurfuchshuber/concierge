/**
 * M7.5.36B · retomar um assunto externo: `atualizar: true` ignora o resultado guardado e o retorno diz a idade da consulta.
 * Sem rede e sem modelo.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createExternalHttp } from "@/lib/guest-ai/tools/external-http.server";
import { searchWeb } from "@/lib/guest-ai/tools/web-search";
import type { ExternalHttp, GuestToolContext } from "@/lib/guest-ai/tools/contracts";

const CTX: GuestToolContext = { origin: { lat: -25.5, lng: -54.5 }, city: "Foz do Iguaçu", region: "PR", country: "Brasil", surface: "guide_chat", privateTerms: [] };
const BODY = { data: { web: [{ title: "Aviso da concessionária", description: "Obras na rodovia.", url: "https://exemplo-concessionaria.test/aviso" }] } };
const signal = () => new AbortController().signal;

describe("M7.5.36B · reconsulta ao retomar o assunto", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("o transporte: `fresh` ignora o cache, e a idade vem em ms", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "gw");
    vi.stubEnv("FIRECRAWL_API_KEY", "fc");
    let t = 0;
    const fetch = vi.fn(async () => new Response(JSON.stringify(BODY), { status: 200 }));
    const http = createExternalHttp({ fetch, now: () => t });
    const a = await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"a"}' });
    expect(a.ageMs).toBe(0);
    t = 7 * 60_000;
    const b = await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"a"}' });
    expect(fetch).toHaveBeenCalledTimes(1); // padrão: continua usando o guardado
    expect(b.ageMs).toBe(7 * 60_000);
    const c = await http("firecrawl", "/v2/search", { signal: signal(), body: '{"query":"a"}', fresh: true });
    expect(fetch).toHaveBeenCalledTimes(2); // retomada: busca de novo
    expect(c.ageMs).toBe(0);
  });

  it("a ferramenta: aceita `atualizar`, repassa `fresh` e devolve idade_da_consulta_min", async () => {
    const seen: Array<{ fresh?: boolean }> = [];
    const ext: ExternalHttp = async (_p, _path, init) => {
      seen.push({ fresh: init.fresh });
      return { ok: true, status: 200, json: async () => BODY, ageMs: init.fresh ? 0 : 12 * 60_000 };
    };
    expect(searchWeb.parse({ query: "obras na rodovia Foz", recency: "dia", atualizar: true })).toMatchObject({ atualizar: true });
    expect(searchWeb.parse({ query: "obras na rodovia Foz", recency: "dia", atualizar: "sim" })).not.toHaveProperty("atualizar");
    const guardado = await searchWeb.execute({ query: "obras na rodovia Foz", recency: "dia" }, CTX, { http: undefined as never, external: ext, signal: signal() });
    const novo = await searchWeb.execute({ query: "obras na rodovia Foz", recency: "dia", atualizar: true }, CTX, { http: undefined as never, external: ext, signal: signal() });
    expect(seen).toEqual([{ fresh: undefined }, { fresh: true }]);
    expect(guardado).toMatchObject({ ok: true, idade_da_consulta_min: 12 });
    expect(novo).toMatchObject({ ok: true, idade_da_consulta_min: 0 });
  });

  it("resultado guardado há 10 segundos não sai como 0 (buscado agora): a idade é de no mínimo 1 minuto", async () => {
    const ext: ExternalHttp = async () => ({ ok: true, status: 200, json: async () => BODY, ageMs: 10_000 });
    const r = await searchWeb.execute({ query: "obras na rodovia Foz", recency: "dia" }, CTX, { http: undefined as never, external: ext, signal: signal() });
    expect(r).toMatchObject({ ok: true, idade_da_consulta_min: 1 });
  });

  it("reconsulta que falha ou volta vazia: estado diz isso e nada autoriza tratar a conclusão velha como atual", async () => {
    const run = (ext: ExternalHttp) => searchWeb.execute({ query: "obras na rodovia Foz", recency: "dia", atualizar: true }, CTX, { http: undefined as never, external: ext, signal: signal() });
    const falha = await run(async () => ({ ok: false, status: 502, json: async () => null }));
    expect(falha).toMatchObject({ ok: false, estado: "falhou" });
    expect(falha).not.toHaveProperty("idade_da_consulta_min");
    const vazio = await run(async () => ({ ok: true, status: 200, json: async () => ({ data: { web: [] } }), ageMs: 0 }));
    expect(vazio).toMatchObject({ ok: true, estado: "ok", quantidade: 0, idade_da_consulta_min: 0 });
  });

  it("roteiro: a retomada manda buscar de novo, sem tratar a fala anterior como evidência nem ausência de resultado como 'nada mudou'", async () => {
    const { buildSystemPrompt } = await import("@/lib/guest-ai/system-prompt");
    const p = buildSystemPrompt("guide_chat", undefined, { phase: "in_stay" });
    expect(p).toContain("busque de novo (atualizar): a fala anterior é histórico, não evidência; diga a situação que a fonte mostra agora, ou que não conseguiu confirmar agora");
    expect(p).toContain("nem que o fato não existe nem que nada mudou");
    expect(p).not.toMatch(/diga o que mudou ou que segue igual/);
  });
});
