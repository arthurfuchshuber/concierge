/**
 * Limitador de taxa em memória para rotas/funções públicas (hóspede anônimo).
 * Reinicia a cada deploy — suficiente para conter abuso e custo de API sem
 * pagar ida e volta ao banco a cada requisição.
 */

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/**
 * Teto de memória do limitador (Fase 4, 08/12/2026). Workers de vida longa acumulavam até 10.000 chaves
 * antes de qualquer limpeza. Agora, passando de `PUBLIC_RATE_PURGE_AT` chaves, o mapa é varrido e as janelas
 * vencidas (`resetAt <= now`) saem na mesma passada. A varredura tem custo linear, por isso só roda quando um
 * bucket NOVO entra; chaves já existentes e dentro da janela não pagam nada.
 */
export const PUBLIC_RATE_PURGE_AT = 2_000;

/** Remove as janelas vencidas; devolve quantas saíram. */
function purgeExpiredBuckets(now: number): number {
  let removed = 0;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) {
      buckets.delete(k);
      removed += 1;
    }
  }
  return removed;
}

export function allowPublicRate(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    if (buckets.size >= PUBLIC_RATE_PURGE_AT) purgeExpiredBuckets(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= max;
}

/** Só para testes: quantas chaves o limitador em memória guarda agora. */
export function __publicRateBucketCountForTests(): number {
  return buckets.size;
}

/** Só para testes: zera o limitador em memória. */
export function __resetPublicRateForTests(): void {
  buckets.clear();
}

/**
 * Versão COMPARTILHADA entre instâncias (contador no banco, atômico). Use nas rotas sensíveis a força bruta
 * (PIN, códigos). Se o banco não responder, cai no contador em memória — nunca fica sem proteção.
 */
export async function allowPublicRateShared(key: string, max: number, windowMs: number): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    }).rpc("public_rate_hit", { p_key: key, p_max: max, p_window_seconds: Math.ceil(windowMs / 1000) });
    if (error || typeof data !== "boolean") return allowPublicRate(key, max, windowMs);
    return data;
  } catch {
    return allowPublicRate(key, max, windowMs);
  }
}

/** IP do cliente a partir dos cabeçalhos de proxy (Cloudflare / padrão). */
export function clientIpFrom(request: Request): string {
  const h = request.headers;
  return (
    h.get("cf-connecting-ip") ||
    (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "anon"
  );
}

/** Atalho: limita por IP e devolve true quando a requisição deve ser barrada. */
export function tooManyRequests(
  request: Request,
  scope: string,
  max = 30,
  windowMs = 60_000,
): boolean {
  return !allowPublicRate(`${scope}:${clientIpFrom(request)}`, max, windowMs);
}

export function rateLimitedResponse() {
  return new Response(JSON.stringify({ error: "Muitas requisições. Tente novamente em instantes." }), {
    status: 429,
    headers: { "Content-Type": "application/json" },
  });
}

/* ------------------------------------------------------------------ *
 * Tetos diários de uso pago (custo de IA/serviços externos)
 *
 * Rotas públicas do guia chamam serviços pagos. O limite por minuto contém
 * rajada, mas não contém uso constante e distribuído ao longo do dia. Estes
 * tetos limitam o custo total por chave (sessão, imóvel, IP ou global) num
 * dia — quando estouram, a operação paga simplesmente não acontece.
 * ------------------------------------------------------------------ */

type DailyBucket = { day: string; count: number };
const dailyBuckets = new Map<string, DailyBucket>();

/** true quando ainda há orçamento do dia para essa chave (e consome 1). */
export function allowDailyBudget(key: string, max: number): boolean {
  const day = new Date().toISOString().slice(0, 10);
  const b = dailyBuckets.get(key);
  if (!b || b.day !== day) {
    dailyBuckets.set(key, { day, count: 1 });
    if (dailyBuckets.size > 20_000) {
      for (const [k, v] of dailyBuckets) if (v.day !== day) dailyBuckets.delete(k);
    }
    return true;
  }
  b.count += 1;
  return b.count <= max;
}

/**
 * Freio de custo padrão das rotas públicas pagas: teto por sessão do hóspede,
 * por imóvel e global no dia. Devolve false quando qualquer um estourar.
 */
export function allowPaidGuestUse(params: {
  scope: string;
  propertyId: string;
  sessionId?: string | null;
  perSession?: number;
  perProperty?: number;
  global?: number;
}): boolean {
  const { scope, propertyId } = params;
  const perSession = params.perSession ?? 30;
  const perProperty = params.perProperty ?? 200;
  const global = params.global ?? 3000;
  if (params.sessionId && !allowDailyBudget(`${scope}:s:${params.sessionId}`, perSession)) return false;
  if (!allowDailyBudget(`${scope}:p:${propertyId}`, perProperty)) return false;
  if (!allowDailyBudget(`${scope}:g`, global)) return false;
  return true;
}
