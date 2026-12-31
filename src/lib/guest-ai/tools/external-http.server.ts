/**
 * Transporte dos provedores externos das ferramentas da IA Guest (Etapa 3, 08/11/2026): clima (Open-Meteo,
 * público, sem chave), voos (AviationStack, `AVIATIONSTACK_API_KEY`) e busca web (Firecrawl pelo conector do
 * Lovable, `LOVABLE_API_KEY` + `FIRECRAWL_API_KEY`, só nos cabeçalhos; Frente 2, 01/12/2026). Junto com `google-maps.server.ts`, é
 * o único ponto de rede de `guest-ai/tools/`. Mesmo padrão de Places/Routes, mais:
 *  - chave só no pedido (AviationStack exige `access_key` na consulta): nunca em log, erro ou resultado;
 *  - corpo de resposta de erro nunca lido (só o status);
 *  - CACHE CURTO em memória por consulta (clima 10 min, voos 2 min; até 200 entradas);
 *  - DISJUNTOR por provedor: 3 falhas seguidas abrem por 60 s (nesse tempo a ferramenta responde
 *    `indisponivel` sem ir à rede);
 *  - sem segredo configurado, a ferramenta de voos nem é oferecida ao modelo (`externalToolAvailability`) e,
 *    se chamada, responde `indisponivel` (sem quebrar o turno);
 *  - todo pedido carrega o `signal` (o executor corta em 6 s).
 */
import { GOOGLE_SEARCH_MAX_OUTPUT_TOKENS, GOOGLE_SEARCH_MODEL, googleSearchKey } from "./google-search";
import { meteredFetch, requestBytes } from "@/lib/ai-cost/metered-fetch.server";
import type { AiCostLedger } from "@/lib/ai-cost/ledger";
import type { ExternalHttp, ExternalProvider, ToolAvailability } from "./contracts";

const BASE: Record<ExternalProvider, () => string> = {
  open_meteo: () => "https://api.open-meteo.com",
  aviationstack: () => process.env["AVIATIONSTACK_BASE_URL"] || "https://api.aviationstack.com",
  firecrawl: () => "https://connector-gateway.lovable.dev/firecrawl",
  google_search: () => "https://generativelanguage.googleapis.com",
};
export const EXTERNAL_CACHE_TTL_MS: Record<ExternalProvider, number> = {
  // 10/11/2026: previsão muda devagar (60 min); status de voo muda mais rápido, mas 10 min evita consultas repetidas
  open_meteo: 60 * 60_000,
  aviationstack: 10 * 60_000,
  // busca web: 15 min (trânsito e notícias mudam; repetir a mesma consulta em minutos não traz nada novo)
  firecrawl: 15 * 60_000,
  google_search: 15 * 60_000,
};
const CACHE_MAX = 200;
export const BREAKER_FAILURES = 3;
export const BREAKER_OPEN_MS = 60_000;

function aviationKey(): string | null {
  const v = process.env["AVIATIONSTACK_API_KEY"];
  return typeof v === "string" && v ? v : null;
}

/** Cabeçalhos do conector Firecrawl (ambos os segredos), ou `null` sem configuração. Nunca vão a log. */
function firecrawlHeaders(): Record<string, string> | null {
  const gw = process.env["LOVABLE_API_KEY"];
  const fc = process.env["FIRECRAWL_API_KEY"];
  if (typeof gw !== "string" || !gw || typeof fc !== "string" || !fc) return null;
  return { Authorization: `Bearer ${gw}`, "X-Connection-Api-Key": fc, "Content-Type": "application/json" };
}

export function externalToolAvailability(): ToolAvailability {
  return { weather: true, flights: aviationKey() !== null, webSearch: firecrawlHeaders() !== null || googleSearchKey() !== null };
}

export class ExternalUnavailable extends Error {
  constructor(code: string) {
    super(code);
    this.name = "ExternalUnavailable";
  }
}

type Fetch = (url: string, init: { signal: AbortSignal; method?: "GET" | "POST"; body?: string; headers?: Record<string, string> }) => Promise<Response>;

/** Fábrica (testável): cada instância tem o seu cache e disjuntor. */
export function createExternalHttp(opts: { fetch?: Fetch; now?: () => number; ledger?: AiCostLedger } = {}): ExternalHttp & {
  reset(): void;
} {
  const doFetch: Fetch = opts.fetch ?? ((u, i) => fetch(u, i));
  const now = opts.now ?? (() => Date.now());
  let cache = new Map<string, { until: number; at: number; body: unknown }>();
  const breaker = new Map<ExternalProvider, { fails: number; openUntil: number }>();

  const http = (async (provider, path, init) => {
    const key = `${provider}:${path}:${init.body ?? ""}`;
    const hit = cache.get(key);
    if (hit && hit.until > now() && !init.fresh) return { ok: true, status: 200, json: async () => hit.body, ageMs: Math.max(0, now() - hit.at) };
    const b = breaker.get(provider) ?? { fails: 0, openUntil: 0 };
    if (b.openUntil > now()) throw new ExternalUnavailable("breaker_open");

    let url = `${BASE[provider]()}${path}`;
    if (provider === "aviationstack") {
      const k = aviationKey();
      if (!k) throw new ExternalUnavailable("config_missing");
      url += `${path.includes("?") ? "&" : "?"}access_key=${encodeURIComponent(k)}`;
    }
    let headers: Record<string, string> | undefined;
    if (provider === "firecrawl") {
      const h = firecrawlHeaders();
      if (!h) throw new ExternalUnavailable("config_missing");
      headers = h;
    }
    if (provider === "google_search") {
      const k = googleSearchKey();
      if (!k) throw new ExternalUnavailable("config_missing");
      headers = { "x-goog-api-key": k, "Content-Type": "application/json" };
    }
    const fail = () => {
      const fails = b.fails + 1;
      breaker.set(provider, { fails, openUntil: fails >= BREAKER_FAILURES ? now() + BREAKER_OPEN_MS : 0 });
    };
    let res: Response;
    try {
      const request: Parameters<Fetch>[1] =
        init.body !== undefined ? { signal: init.signal, method: "POST", body: init.body, headers } : headers ? { signal: init.signal, headers } : { signal: init.signal };
      if (provider === "google_search") {
        // é uma chamada a um modelo: aberta e liquidada no livro de custos; sem registro, não sai
        if (!init.cost || init.body === undefined) throw new ExternalUnavailable("config_missing");
        const call = {
          cost: init.cost,
          model: `google/${GOOGLE_SEARCH_MODEL}`,
          route: "google-direct",
          wire: "responses" as const,
          maxOutputTokens: GOOGLE_SEARCH_MAX_OUTPUT_TOKENS,
          inputTokenBound: requestBytes(init.body),
        };
        res = (await meteredFetch(url, request, call, { fetchImpl: doFetch as unknown as typeof fetch, ...(opts.ledger ? { ledger: opts.ledger } : {}) })).res;
      } else res = await doFetch(url, request);
    } catch (e) {
      if (!init.signal.aborted) fail();
      throw e instanceof ExternalUnavailable ? e : new ExternalUnavailable("network");
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      if (res.status >= 500 || res.status === 429) fail();
      return { ok: false, status: res.status, json: async () => null };
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      fail();
      return { ok: false, status: 502, json: async () => null };
    }
    // AviationStack responde erro de conta/limite com 200 e `{ error }`: falha, sem cache
    if (body && typeof body === "object" && "error" in (body as Record<string, unknown>)) {
      fail();
      return { ok: false, status: 502, json: async () => null };
    }
    breaker.set(provider, { fails: 0, openUntil: 0 });
    if (cache.size >= CACHE_MAX) cache = new Map([...cache].slice(1)); // descarta a entrada mais antiga
    cache.set(key, { until: now() + EXTERNAL_CACHE_TTL_MS[provider], at: now(), body });
    return { ok: true, status: res.status, json: async () => body, ageMs: 0 };
  }) as ExternalHttp & { reset(): void };
  http.reset = () => {
    cache.clear();
    breaker.clear();
  };
  return http;
}

/** Transporte de produção (cache e disjuntor por instância do servidor). */
export const productionExternalHttp = createExternalHttp();
