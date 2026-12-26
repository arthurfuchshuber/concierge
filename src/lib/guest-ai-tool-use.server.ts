/**
 * M7.5.36 2A: registro de TODA consulta externa que a IA do hóspede faz (busca web, clima, voo, lugares, trajeto).
 * Só inserção em `ai_system_events`, sem tabela nova. Fica FORA de `src/lib/guest-ai` (o módulo da IA não escreve no
 * banco): a geração injeta esta porta. Nunca lança: falha ao gravar não impede a resposta ao hóspede.
 *
 * O que fica: ferramenta, argumentos como a IA os pediu (a busca web já recusa dado pessoal antes de sair), hora,
 * estado, latência e o retorno resumido com os valores e a incerteza originais (o texto que o modelo recebeu, cortado
 * no teto). Nada de raciocínio do modelo nem de texto do hóspede.
 */
export const TOOL_USE_EVENT = "guest_ai.tool_use";
/** Ferramentas EXTERNAS; o portfólio é dado interno e não entra. */
export const EXTERNAL_TOOLS: ReadonlySet<string> = new Set([
  "search_web",
  "get_weather_forecast",
  "get_flight_status",
  "search_city_places",
  "calculate_property_distance",
]);
export const TOOL_RESULT_RECORD_CHARS = 1_500;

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

/** Endereços (só o domínio) das fontes que a busca devolveu, sem repetir. */
export function toolUseSources(result: string): string[] {
  const p = parse(result);
  const list = Array.isArray(p?.resultados) ? (p!.resultados as Array<Record<string, unknown>>) : [];
  return [...new Set(list.map((r) => (typeof r?.["fonte"] === "string" ? (r["fonte"] as string) : "")).filter(Boolean))].slice(0, 10);
}

export function toolUseMetadata(i: ToolUseInput): Record<string, unknown> {
  const p = parse(i.result);
  return {
    tool: i.tool,
    args: i.args,
    consulted_at: i.at.toISOString(),
    state: toolUseState(i),
    error: i.error,
    latency_ms: i.latencyMs,
    delivered_to_model: i.delivered,
    ...(typeof p?.quantidade === "number" ? { result_count: p.quantidade } : {}),
    ...(typeof p?.profundidade === "string" ? { depth: p.profundidade } : {}),
    sources: toolUseSources(i.result),
    result: i.result.slice(0, TOOL_RESULT_RECORD_CHARS),
    correlation: i.suggestionId,
    contract_version: 1,
  };
}

export async function recordToolUse(i: ToolUseInput): Promise<void> {
  if (!EXTERNAL_TOOLS.has(i.tool)) return;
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
