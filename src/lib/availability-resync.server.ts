/**
 * NOVA TENTATIVA DO RECÁLCULO DE DISPONIBILIDADE (26/12/2026).
 *
 * Quando falta uma leitura (banco, janela do anúncio, reservas da plataforma), o recálculo falha fechado: não abre
 * nenhuma data. A pendência fica em `fila_webhooks_channex` com `evento = 'availability_resync'` (uma por alvo, com a
 * falha em `erro`) e o cron de 1 minuto refaz o recálculo com espera crescente. `processarFilaChannex` ignora esse
 * evento: as 5 tentativas de lá se esgotariam em segundos numa rajada de avisos.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const RESYNC_EVENT = "availability_resync";
const MIN = 60_000;
const GIVE_UP_MS = 48 * 60 * MIN;

/** Alvo do recálculo: imóvel do ConciergeIA, unidade na plataforma ou, sem nenhum dos dois, todos os anúncios. */
export type ResyncTarget = { propertyId?: string | null; channexPropertyId?: string | null };
const targetKey = (t: ResyncTarget) =>
  t.propertyId
    ? `imovel:${t.propertyId}`
    : t.channexPropertyId
      ? `unidade:${t.channexPropertyId}`
      : "todos";

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** 1, 3, 7, 15 e 31 minutos depois da criação; daí em diante, a cada 30 minutos. */
export function resyncDue(createdAtMs: number, attempts: number, now: number): boolean {
  const afterMin = attempts < 5 ? 2 ** (attempts + 1) - 1 : 31 + 30 * (attempts - 4);
  return now - createdAtMs >= afterMin * MIN;
}

/** Registra a falha e agenda a nova tentativa. Nunca lança: quem chama já está tratando uma falha. */
export async function scheduleAvailabilityResync(
  target: ResyncTarget,
  reason: string,
): Promise<void> {
  const key = targetKey(target);
  console.error("[disponibilidade] recálculo incompleto; nova tentativa agendada", key, reason);
  try {
    const sb = await db();
    const { data: open } = await sb
      .from("fila_webhooks_channex")
      .select("id")
      .eq("evento", RESYNC_EVENT)
      .eq("processado", false)
      .eq("payload->>target", key)
      .limit(1);
    if (open?.length) return;
    const { error } = await sb.from("fila_webhooks_channex").insert({
      evento: RESYNC_EVENT,
      payload: {
        event: RESYNC_EVENT,
        target: key,
        target_property: target.propertyId ?? null,
        target_unit: target.channexPropertyId ?? null,
      },
      erro: reason.slice(0, 500),
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[disponibilidade] a nova tentativa não pôde ser agendada", key, e);
  }
}

/** Refaz os recálculos pendentes que já venceram a espera (cron de 1 minuto). */
export async function runAvailabilityResyncs(
  now = Date.now(),
): Promise<{ done: number; failed: number }> {
  const sb = await db();
  const { data, error } = await sb
    .from("fila_webhooks_channex")
    .select("id, payload, tentativas, created_at")
    .eq("evento", RESYNC_EVENT)
    .eq("processado", false)
    .order("id", { ascending: true })
    .limit(50);
  if (error) throw new Error(error.message);
  let done = 0;
  let failed = 0;
  for (const item of (data ?? []) as any[]) {
    const created = Date.parse(item.created_at);
    const attempts = item.tentativas ?? 0;
    if (!resyncDue(created, attempts, now)) continue;
    let reason: string | null = null;
    try {
      const { target_property: propertyId, target_unit: unit } = item.payload ?? {};
      if (propertyId) {
        const { pushPropertyAvailability } = await import("@/lib/manual-blocks.server");
        if (!(await pushPropertyAvailability(propertyId, null)).ok)
          reason = "recálculo ainda incompleto";
      } else {
        const { syncPilotAvailability } = await import("@/lib/channex-mapping.server");
        const out = (await syncPilotAvailability(null, unit ?? null)) as Array<{
          ok?: boolean;
          error?: string;
        }>;
        const bad = out.find((r) => !r.ok);
        if (bad) reason = bad.error ?? "recálculo ainda incompleto";
      }
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
    const giveUp = reason !== null && now - created > GIVE_UP_MS;
    if (giveUp)
      console.error(
        "[disponibilidade] recálculo abandonado após 48 h",
        item.payload?.target,
        reason,
      );
    if (reason === null) done++;
    else failed++;
    const closed = reason === null || giveUp;
    await sb
      .from("fila_webhooks_channex")
      .update({
        processado: closed,
        processado_em: closed ? new Date(now).toISOString() : null,
        tentativas: attempts + (reason === null ? 0 : 1),
        erro: reason?.slice(0, 500) ?? null,
      })
      .eq("id", item.id);
  }
  return { done, failed };
}
