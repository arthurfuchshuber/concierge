/**
 * M7.5.36 2A: registro de TODA consulta externa que a IA do hóspede faz (busca web, clima, voo, lugares, trajeto).
 * Só inserção em `ai_system_events`, sem tabela nova. Fica FORA de `src/lib/guest-ai` (o módulo da IA não escreve no
 * banco): a geração injeta esta porta. Nunca lança: falha ao gravar não impede a resposta ao hóspede.
 *
 * O que fica: ferramenta, argumentos como a IA os pediu (a busca web já recusa dado pessoal antes de sair), hora,
 * estado, latência e o retorno resumido com os valores e a incerteza originais (o texto que o modelo recebeu, cortado
 * no teto). Nada de raciocínio do modelo nem de texto do hóspede.
 */
import { looksSecret } from "@/lib/guest-ai/tools/web-search";

export const TOOL_USE_EVENT = "guest_ai.tool_use";
/** Ferramentas EXTERNAS; o portfólio é dado interno e não entra. */
export const EXTERNAL_TOOLS: ReadonlySet<string> = new Set([
  "search_web",
  "read_search_page",
  "get_weather_forecast",
  "get_flight_status",
  "search_city_places",
  "calculate_property_distance",
  "get_transit_route",
]);
/** M7.5.126 · consultas internas que registram SÓ o uso e a contagem (para conferir em uso real), nunca o conteúdo. */
export const COUNTED_TOOLS: ReadonlySet<string> = new Set(["consultar_imovel_portfolio", "consultar_conversas_do_hospede", "consultar_relatos_do_entorno"]);
export const TOOL_RESULT_RECORD_CHARS = 1_500;

const OMITTED = "omitido";
const EMAIL = /[^\s@"]+@[^\s@"]+\.[^\s@"]+/g;
// telefone (com ou sem DDI/DDD) e CPF; datas, preços e horários não casam
const PHONE = /(?:\+?\d{2,3}[\s.-]?)?\(?\d{2}\)?[\s.-]?\d{4,5}[\s.-]?\d{4}(?!\d)/g;
const CPF = /\d{3}\.\d{3}\.\d{3}-\d{2}/g;
const LONG_DIGITS = /\d(?:[\s.\-/]?\d){6,}/;
const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function hasPrivateTerm(text: string, terms: readonly string[]): boolean {
  const ft = ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return terms.some((t) => {
    const f = fold(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return f.length >= 3 && ft.includes(` ${f} `);
  });
}

/** Mesmo crivo da busca: e-mail, número longo, segredo ou termo privado do turno. `true` = não pode ser gravado. */
export function isUnsafeToRecord(text: string, terms: readonly string[]): boolean {
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(text)) return true;
  if (LONG_DIGITS.test(text)) return true;
  if (looksSecret(text)) return true;
  return hasPrivateTerm(text, terms);
}

/** Argumentos para o registro: cada valor de texto passa pelo crivo; o que não passa vira "omitido". */
export function sanitizeArgs(args: string, terms: readonly string[]): string {
  try {
    const v = JSON.parse(args) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return OMITTED;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = typeof val === "string" ? (isUnsafeToRecord(val, terms) ? OMITTED : val) : typeof val === "number" || typeof val === "boolean" || val === null ? val : OMITTED;
    }
    return JSON.stringify(out);
  } catch {
    return OMITTED;
  }
}

/** Retorno resumido para o registro: contato e documento saem, termo privado ou segredo omitem tudo. */
export function sanitizeResult(result: string, terms: readonly string[]): string {
  if (looksSecret(result)) return OMITTED;
  let out = result;
  // nome comum do hóspede (ex.: sobrenome que também é nome de rua) não apaga o retorno público: só o termo vira "[omitido]"
  for (const t of terms) {
    const trimmed = t.trim();
    if (trimmed.length < 3) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), "[omitido]");
  }
  // variante que a troca simples não alcança (acento, caixa diferente): na dúvida, omite tudo
  if (hasPrivateTerm(out, terms)) return OMITTED;
  return out.replace(EMAIL, "[omitido]").replace(CPF, "[omitido]").replace(PHONE, "[omitido]");
}

function safeDecode(u: string): string | null {
  try {
    return decodeURIComponent(u);
  } catch {
    return null; // "%" malformado: não dá para conferir o endereço, então só ele é descartado
  }
}

/** Endereço da fonte para o registro: já sem consulta e fragmento; some se tiver e-mail, segredo ou termo privado. */
export function sanitizeSources(urls: readonly string[], terms: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of urls) {
    let u: string;
    try {
      const p = new URL(raw);
      u = `${p.protocol}//${p.host}${p.pathname}`;
    } catch {
      continue;
    }
    const decoded = safeDecode(u);
    if (decoded === null) continue;
    if (u.length > 300 || /@/.test(u) || looksSecret(u) || hasPrivateTerm(decoded.replace(/[/_.-]+/g, " "), terms)) continue;
    if (!out.includes(u)) out.push(u);
    if (out.length >= 5) break;
  }
  return out;
}

export interface ToolUseInput {
  tenantId: string;
  propertyId: string | null;
  conversationId: string;
  suggestionId: string;
  tool: string;
  args: string;
  ok: boolean;
  error: string | null;
  latencyMs: number;
  result: string;
  /** Endereços das fontes (a ferramenta os entrega por fora do que o modelo recebe). */
  sources?: readonly string[];
  /** Termos privados do turno (nome do hóspede): nunca gravados em argumento, retorno ou endereço. */
  privateTerms?: readonly string[];
  /** Falso quando o resultado não coube e o modelo recebeu `indisponivel` no lugar. */
  delivered: boolean;
  at: Date;
}

type Parsed = { estado?: unknown; quantidade?: unknown; profundidade?: unknown; resultados?: unknown } | null;
const parse = (s: string): Parsed => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? (v as Parsed) : null;
  } catch {
    return null;
  }
};

/** Estado observável: o que a ferramenta disse (`estado`), senão ok/falhou. */
export function toolUseState(i: Pick<ToolUseInput, "ok" | "result">): string {
  const p = parse(i.result);
  if (typeof p?.estado === "string") return p.estado;
  return i.ok ? "ok" : "falhou";
}

/** Domínios das fontes que a busca devolveu, sem repetir (o retorno ao modelo traz só o domínio). */
export function toolUseSources(result: string): string[] {
  const p = parse(result);
  const list = Array.isArray(p?.resultados) ? (p!.resultados as Array<Record<string, unknown>>) : [];
  return [...new Set(list.map((r) => (typeof r?.["fonte"] === "string" ? (r["fonte"] as string) : "")).filter(Boolean))].slice(0, 10);
}

export function toolUseMetadata(i: ToolUseInput): Record<string, unknown> {
  if (COUNTED_TOOLS.has(i.tool)) {
    const r = parse(i.result) as { itens?: unknown; mensagens?: unknown } | null;
    const list = Array.isArray(r?.itens) ? r.itens : Array.isArray(r?.mensagens) ? r.mensagens : null;
    return { tool: i.tool, consulted_at: i.at.toISOString(), state: toolUseState(i), error: i.error, latency_ms: i.latencyMs, delivered_to_model: i.delivered, ...(list ? { result_count: list.length } : {}), correlation: i.suggestionId, contract_version: 1 };
  }
  const terms = i.privateTerms ?? [];
  const p = parse(i.result);
  const state = toolUseState(i);
  const refused = state === "recusada";
  return {
    tool: i.tool,
    // busca recusada por dado pessoal: só o motivo; o texto recusado nunca é gravado
    args: refused ? OMITTED : sanitizeArgs(i.args, terms),
    ...(refused ? { refusal: typeof (p as { motivo?: unknown } | null)?.motivo === "string" ? (p as { motivo: string }).motivo : "recusada" } : {}),
    consulted_at: i.at.toISOString(),
    state,
    error: i.error,
    latency_ms: i.latencyMs,
    delivered_to_model: i.delivered,
    ...(typeof p?.quantidade === "number" ? { result_count: p.quantidade } : {}),
    ...(typeof p?.profundidade === "string" ? { depth: p.profundidade } : {}),
    sources: sanitizeSources(i.sources ?? [], terms),
    domains: toolUseSources(i.result),
    result: sanitizeResult(i.result, terms).slice(0, TOOL_RESULT_RECORD_CHARS),
    correlation: i.suggestionId,
    contract_version: 1,
  };
}

export async function recordToolUse(i: ToolUseInput): Promise<void> {
  if (!EXTERNAL_TOOLS.has(i.tool) && !COUNTED_TOOLS.has(i.tool)) return;
  try {
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await logSystemEvent(supabaseAdmin as never, {
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: TOOL_USE_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "property_chat_conversation",
      entityId: i.conversationId,
      source: "guest_ai",
      severity: i.ok ? "info" : "notice",
      conversationId: i.conversationId,
      propertyId: i.propertyId,
      correlationId: i.suggestionId,
      metadata: toolUseMetadata(i),
    });
  } catch {
    // sem registro: a resposta ao hóspede segue
  }
}
