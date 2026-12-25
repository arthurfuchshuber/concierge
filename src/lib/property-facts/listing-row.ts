// M3.1: projeção ESTREITA de `property_listing_raw_data` para os contratos do anúncio. PURA: quem consulta é o
// carregador de cada IA, com o cliente e a autoridade dela. Nunca `raw_settings` inteiro.

import { asObj, type ListingReading } from "./contract";

const LIVE = "raw_settings->live_listing";
export const LISTING_CONTRACT_COLUMNS = [
  "synced_at",
  "sync_paused_at",
  "not_found_at",
  "availability_rule:raw_settings->availability_rule",
  "pricing_setting:raw_settings->pricing_setting",
  "instant_booking:raw_settings->booking_setting->instant_booking_allowed_category",
  "guest_controls:raw_settings->booking_setting->guest_controls",
  `live_availability:${LIVE}->availability_rules`,
  `live_pricing:${LIVE}->pricing_settings`,
  `live_instant_booking:${LIVE}->booking_settings->instant_booking_allowed_category`,
  `live_guest_controls:${LIVE}->booking_settings->guest_controls`,
] as const;

const present = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Remonta, da linha projetada, a leitura que os contratos recebem. */
export function listingReadingFromRow(row: Record<string, unknown>, now: Date): ListingReading {
  const liveAvailability = asObj(row["live_availability"]);
  const livePricing = asObj(row["live_pricing"]);
  // Do bloco de reserva só vêm dois campos, e no caminho até o campo o banco não distingue ausente de nulo. Havendo
  // leitura ao vivo do anúncio, o que ela não traz fica desconhecido: a cópia não responde no lugar.
  const hasLive = Boolean(
    liveAvailability || livePricing || row["live_instant_booking"] || row["live_guest_controls"],
  );
  return {
    now,
    syncedAt: typeof row["synced_at"] === "string" ? row["synced_at"] : null,
    syncPaused: row["sync_paused_at"] != null,
    removed: row["not_found_at"] != null,
    rawSettings: present({
      availability_rule: row["availability_rule"],
      pricing_setting: row["pricing_setting"],
      booking_setting: {
        instant_booking_allowed_category: row["instant_booking"] ?? null,
        guest_controls: row["guest_controls"] ?? null,
      },
      live_listing: hasLive
        ? present({
            availability_rules: liveAvailability ?? undefined,
            pricing_settings: livePricing ?? undefined,
            booking_settings: {
              instant_booking_allowed_category: row["live_instant_booking"] ?? null,
              guest_controls: row["live_guest_controls"] ?? null,
            },
          })
        : undefined,
    }),
  };
}
