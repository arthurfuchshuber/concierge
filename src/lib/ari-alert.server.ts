/**
 * Alerta de envio ao Airbnb travado (26/12/2026), em `ai_system_events`. Uma pendência que não se resolve sozinha nunca
 * é encerrada em silêncio: registra um alerta e repete no máximo uma vez por dia, com o id do evento fixado por
 * pendência e dia (a chave da tabela recusa a repetição). Nunca lança.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const SEND_STUCK_EVENT = "airbnb.calendar_send_stuck";

export type StuckSend = {
  /** Identidade do que está travado: o alvo do recálculo ou a linha do envio. */
  key: string;
  since: number;
  propertyId?: string | null;
  channexPropertyId?: string | null;
  description: string;
  reason: string;
  metadata?: Record<string, unknown>;
};

/** Imóvel e conta donos da unidade; o gêmeo tem unidade própria e só aparece no par. */
async function ownerOf(
  sb: any,
  s: StuckSend,
): Promise<{ propertyId: string | null; tenantId: string | null }> {
  const raw = sb.from("property_listing_raw_data").select("property_id, owner_id");
  if (!s.propertyId && !s.channexPropertyId) return { propertyId: null, tenantId: null };
  const { data } = await (
    s.propertyId
      ? raw.eq("property_id", s.propertyId)
      : raw.eq("channex_property_id", s.channexPropertyId)
  ).limit(1);
  let row = data?.[0];
  if (!row && s.channexPropertyId)
    row = (
      await sb
        .from("channex_twin_links")
        .select("property_id, owner_id")
        .eq("twin_channex_property_id", s.channexPropertyId)
        .limit(1)
    ).data?.[0];
  return { propertyId: row?.property_id ?? s.propertyId ?? null, tenantId: row?.owner_id ?? null };
}

export async function alertStuckSend(sb: any, s: StuckSend, now = Date.now()): Promise<void> {
  try {
    const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
    const owner = await ownerOf(sb, s);
    await claimSystemEvent(sb, {
      id: eventIdOf(SEND_STUCK_EVENT, `${s.key}:${new Date(now).toISOString().slice(0, 10)}`),
      actorType: "CRON_JOB",
      eventType: SEND_STUCK_EVENT,
      eventCategory: "ERROR",
      severity: "error",
      result: "pending",
      entityType: "airbnb_calendar",
      entityId: s.key,
      tenantId: owner.tenantId,
      propertyId: owner.propertyId,
      description: s.description,
      reason: s.reason.slice(0, 500),
      metadata: { since: new Date(s.since).toISOString(), ...s.metadata },
    });
  } catch (e) {
    console.error("[airbnb] o alerta de envio travado não pôde ser gravado", s.key, e);
  }
}
