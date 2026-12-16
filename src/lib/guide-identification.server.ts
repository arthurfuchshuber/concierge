import type { SupabaseClient } from "@supabase/supabase-js";

export const GUIDE_IDENTIFICATION_PURPOSE = "guide-stay-access";
export const guideIdentificationCookie = (propertyId: string) => `sg-identified-${propertyId}`;

/** Only a completed form, still linked to an eligible official stay, unlocks content. */
export async function hasGuideIdentification(
  admin: SupabaseClient,
  propertyId: string,
  slug: string,
  token: string | null | undefined,
): Promise<boolean> {
  if (!token) return false;
  const { verifyGuestToken, lookupReservationByCode } = await import("@/lib/guest-access.server");
  const proof = await verifyGuestToken<{ p: string; l: string; exp: number }>(GUIDE_IDENTIFICATION_PURPOSE, token);
  if (!proof || proof.p !== propertyId || !proof.l || !Number.isFinite(proof.exp) || proof.exp <= Date.now()) return false;
  const { data: log, error } = await admin.from("guide_access_logs")
    .select("id, reservation_code")
    .eq("id", proof.l).eq("property_id", propertyId).maybeSingle();
  if (error || !log?.reservation_code) return false;
  const reservation = await lookupReservationByCode(slug, propertyId, log.reservation_code);
  return reservation.ok;
}

/** Metadata required to render the identification form; never instructions or contacts. */
export function guideIdentificationShell(property: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const keys = ["id", "slug", "name", "tagline", "city", "country", "default_language", "guide_theme",
    "require_access_gate", "collect_arrival_time", "collect_vehicles", "vehicles_max", "collect_document",
    "document_scope", "checkin_time", "checkin_time_max", "checkout_time", "checkout_time_min"];
  return Object.fromEntries(keys.map((key) => {
    const value = property[key];
    return [key, typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : null];
  }));
}