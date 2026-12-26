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

/**
 * REGRA DO TITULAR (26/12/2026): o guia e todas as funções dele só respondem a quem conferiu o código de uma
 * reserva ATIVA, sem "não compareceu". Porta única: relê a reserva a cada chamada pelo comprovante deste
 * navegador. A equipe em pré-visualização entra pelo token assinado do painel, que não é um visitante.
 */
export async function canUseGuide(
  admin: SupabaseClient,
  propertyId: string,
  slug: string,
  previewToken?: string | null,
): Promise<boolean> {
  const { getCookie } = await import("@tanstack/react-start/server");
  if (await hasGuideIdentification(admin, propertyId, slug, getCookie(guideIdentificationCookie(propertyId)))) return true;
  if (!previewToken) return false;
  const { issueGuidePreviewProof } = await import("@/lib/guide-preview.server");
  return (await issueGuidePreviewProof(slug, previewToken)) !== null;
}

/** Metadata required to render the identification form; never instructions or contacts. */
export function guideIdentificationShell(property: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const keys = ["id", "slug", "name", "tagline", "city", "country", "default_language", "guide_theme",
    "require_access_gate", "collect_arrival_time", "collect_vehicles", "vehicles_max", "collect_document",
    "document_scope", "checkin_time", "checkin_time_max", "checkout_time", "checkout_time_min"];
  return Object.fromEntries(keys.map((key) => {
    // A identificação vale para todo guia, qualquer que seja o valor gravado no imóvel.
    const value = key === "require_access_gate" ? true : property[key];
    return [key, typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : null];
  }));
}