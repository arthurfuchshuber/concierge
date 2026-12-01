/**
 * Ferramenta `search_web` — busca web em TEMPO REAL (Frente 2, 01/12/2026).
 *
 * Para o que vai além do dossiê e das outras ferramentas: trânsito em rodovias perto do imóvel, notícia urgente
 * da cidade, maré, condição de praia ou trilha, funcionamento de um serviço público. Provedor: Firecrawl pelo
 * conector do Lovable (POST `/v2/search`), mesmo transporte das demais (`external-http.server.ts`: chave só no
 * cabeçalho, cache curto, disjuntor, corpo de erro nunca lido).
 *
 * PRIVACIDADE (a consulta sai do sistema para um buscador de terceiros):
 *  - a consulta é texto do modelo ⇒ DADO NÃO CONFIÁVEL. É recusada (`argumentos_invalidos`) se tiver e-mail,
 *    link, sequência de 5+ dígitos (telefone, CPF, código de reserva, senha numérica), qualquer trecho que a
 *    varredura de segredos não aprove, ou um termo privado do turno (nome do hóspede, `privateTerms`);
 *  - o resultado volta sintetizado: título, trecho, data quando o provedor informa e só o domínio da fonte (sem
 *    link nem HTML), dentro do teto de caracteres do executor.
 *
 * VERDADE: cada item traz `data` (ou `sem_data`) e o resultado traz `consultado_em`. A descrição da ferramenta
 * manda tratar como atual só o que tem data recente; notícia antiga nunca é apresentada como presente.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { GuestTool, ToolResult } from "./contracts";

export const WEB_SEARCH_MAX_RESULTS = 5;
export const WEB_SEARCH_QUERY_MAX_CHARS = 160;
const SNIPPET_MAX_CHARS = 280;
const TITLE_MAX_CHARS = 140;

export const WEB_RECENCY = ["dia", "semana", "mes", "qualquer"] as const;
export type WebRecency = (typeof WEB_RECENCY)[number];
const TBS: Record<WebRecency, string | null> = { dia: "qdr:d", semana: "qdr:w", mes: "qdr:m", qualquer: null };

export interface WebSearchArgs {
  query: string;
  recency: WebRecency;
}

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Motivo fixo da recusa da consulta (só para teste/diagnóstico; nunca vai ao modelo). */
export type QueryRefusal = "length" | "email" | "link" | "long_number" | "secret" | "private_term";

/**
 * A consulta pode sair para o buscador? Pura. `null` = pode. Termos privados com menos de 3 letras são ignorados
 * (não identificam ninguém e travariam buscas comuns).
 */
export function refuseWebQuery(query: string, privateTerms: readonly string[] = []): QueryRefusal | null {
  const q = query.trim();
  if (q.length < 3 || q.length > WEB_SEARCH_QUERY_MAX_CHARS) return "length";
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(q)) return "email";
  if (/\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|br|net|org|io)\b/i.test(q)) return "link";
  if (/\d(?:[\s.\-/]?\d){4,}/.test(q)) return "long_number";
  const scan = SECRET_SCRUBBER.scan(q);
  if (scan.status !== "safe") return "secret";
  const fq = ` ${fold(q).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  for (const term of privateTerms) {
    const ft = fold(term).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (ft.length >= 3 && fq.includes(` ${ft} `)) return "private_term";
  }
  return null;
}

/** Texto limpo: sem HTML, sem markdown de link, espaços normalizados, cortado sem quebrar palavra. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;/g, (m) => ({ "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&#39;": "'" })[m] ?? " ")
    .replace(/[*_`#>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return null;
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max * 0.6)))}…`;
}

function host(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/** Data do item quando o provedor informa (ISO ou texto curto como "2 horas atrás"); senão `null`. */
function itemDate(item: Record<string, unknown>): string | null {
  const meta = (item["metadata"] ?? {}) as Record<string, unknown>;
  for (const v of [item["date"], item["publishedDate"], meta["publishedTime"], meta["article:published_time"], meta["modifiedTime"]]) {
    const t = cleanText(v, 40);
    if (t) return t;
  }
  return null;
}

/** Converte a resposta do Firecrawl (`data` lista, ou `data.web`/`data.news`); `null` sem nenhum item útil. */
export function parseWebSearch(body: unknown): Array<{ titulo: string; trecho: string | null; data: string; fonte: string | null }> | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || b["success"] === false) return null;
  const d = b["data"] as unknown;
  const lists: unknown[] = Array.isArray(d)
    ? d
    : d && typeof d === "object"
      ? [...(Array.isArray((d as Record<string, unknown>)["news"]) ? ((d as Record<string, unknown>)["news"] as unknown[]) : []), ...(Array.isArray((d as Record<string, unknown>)["web"]) ? ((d as Record<string, unknown>)["web"] as unknown[]) : [])]
      : [];
  const seen = new Set<string>();
  const out: Array<{ titulo: string; trecho: string | null; data: string; fonte: string | null }> = [];
  for (const raw of lists) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const titulo = cleanText(item["title"], TITLE_MAX_CHARS);
    if (!titulo) continue;
    const trecho = cleanText(item["description"] ?? item["snippet"], SNIPPET_MAX_CHARS);
    const key = fold(`${titulo}|${host(item["url"]) ?? ""}`);
    if (seen.has(key)) continue;
    seen.add(key);
    // trecho com cara de segredo (código, chave) não volta ao modelo
    if (trecho && SECRET_SCRUBBER.scan(trecho).status === "blocked") continue;
    out.push({ titulo, trecho, data: itemDate(item) ?? "sem_data", fonte: host(item["url"]) });
    if (out.length >= WEB_SEARCH_MAX_RESULTS) break;
  }
  return out.length ? out : null;
}

function isBrazil(country: string | null): boolean {
  const c = fold(country ?? "").trim();
  return !c || c === "brasil" || c === "brazil" || c === "br";
}

export const searchWeb: GuestTool<WebSearchArgs> = {
  spec: {
    name: "search_web",
    description:
      "Busca na web em tempo real, para o que o dossiê e as outras ferramentas não cobrem: trânsito em rodovias perto do imóvel, notícia urgente da cidade, maré, condição de praia ou trilha, funcionamento de serviço público. Escreva a consulta com o lugar (cidade, rodovia, bairro), nunca com nome, telefone, e-mail, código ou qualquer dado do hóspede ou da reserva. Cada resultado traz a data quando a fonte informa: só trate como atual o que tem data recente; sem data ou antigo, não apresente como fato de agora. Sem resultado útil, diga que não encontrou informação confiável.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 3, maxLength: WEB_SEARCH_QUERY_MAX_CHARS, description: "Consulta curta com o lugar (ex.: trânsito BR-277 Foz do Iguaçu hoje)." },
        recency: { type: "string", enum: [...WEB_RECENCY], description: "Janela de tempo dos resultados: dia (trânsito, alerta), semana (notícia), mes ou qualquer (informação estável)." },
      },
      required: ["query", "recency"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r !== "object") return null;
    const q = typeof r["query"] === "string" ? r["query"].replace(/\s+/g, " ").trim() : "";
    const rec = r["recency"];
    if (q.length < 3 || q.length > WEB_SEARCH_QUERY_MAX_CHARS) return null;
    if (typeof rec !== "string" || !(WEB_RECENCY as readonly string[]).includes(rec)) return null;
    return { query: q, recency: rec as WebRecency };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    if (refuseWebQuery(args.query, ctx.privateTerms ?? []) !== null) return { ok: false, erro: "argumentos_invalidos" };
    if (!deps.external) return { ok: false, erro: "indisponivel" };
    const tbs = TBS[args.recency];
    const body = JSON.stringify({
      query: args.query,
      limit: WEB_SEARCH_MAX_RESULTS,
      lang: "pt",
      ...(isBrazil(ctx.country) ? { country: "br" } : {}),
      ...(tbs ? { tbs } : {}),
    });
    const res = await deps.external("firecrawl", "/v2/search", { signal: deps.signal, body });
    if (!res.ok) return { ok: false, erro: "indisponivel" };
    const resultados = parseWebSearch(await res.json());
    if (!resultados) return { ok: false, erro: "sem_resultado" };
    return {
      ok: true,
      fonte: "busca_web",
      consultado_em: ctx.today ?? null,
      janela: args.recency,
      resultados,
    };
  },
};
