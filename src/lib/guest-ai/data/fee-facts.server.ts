/**
 * M7.6.4-F1 (17/12/2026) — leitor ESTREITO das taxas do anúncio (limpeza e animal) para os valores autorizados.
 * Fonte única: `property_listing_raw_data` do imóvel do turno validado. Colunas lidas: SÓ os caminhos
 * `standard_fees` e `listing_currency` de `raw_settings->pricing_setting`, o bloco de preços da leitura ao vivo do
 * Airbnb (`raw_settings->live_listing->pricing_settings`), mais `synced_at`, `sync_paused_at` e `not_found_at`. O valor
 * vigente é o de `effectiveListingSettings` (ao vivo por cima da cópia), o mesmo do Dossiê. Nunca `raw_settings`
 * inteiro; nunca outro imóvel.
 *
 * O bloco ao vivo vem inteiro porque, num caminho JSON até o campo, o banco devolve `null` tanto para campo ausente
 * quanto para nulo explícito, e os dois não são iguais: ausente ⇒ vale a cópia; nulo ⇒ taxa desconhecida (a cópia não
 * autoriza valor). Daqui saem só as duas chaves de `LIVE_KEYS`.
 *
 * Fail-closed: erro de leitura, mais de uma linha, anúncio removido, pausa, dado vencido ou documento inválido ⇒
 * `authorized: []` (nunca exceção para o turno). Quem decide o que é valor é o contrato `authorized-values.ts`
 * (allowlist de duas taxas, base exata `charge_type|charge_period`, moeda ISO 4217, frescor de 72 h).
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { feeFacts } from "@/lib/listing-commercial-facts";
import { effectiveListingSettings } from "@/lib/listing-writeback";
import { emitFeeValue, type AuthorizedValue } from "@/lib/authorized-values";
import { getGuestAiDb, type GuestAiDb } from "./client.server";

export type FeeAuthorization = {
  status: "ok" | "none" | "unavailable";
  authorized: ReadonlyArray<AuthorizedValue>;
};

const PS = "raw_settings->pricing_setting";
const LIVE_PS = "raw_settings->live_listing->pricing_settings";
export const FEE_SELECT = [
  "property_id",
  "synced_at",
  "sync_paused_at",
  "not_found_at",
  `standard_fees:${PS}->standard_fees`,
  `listing_currency:${PS}->>listing_currency`,
  `live_pricing:${LIVE_PS}`,
].join(", ");

export const AUTHORIZED_FEE_TYPES = ["PASS_THROUGH_CLEANING_FEE", "PASS_THROUGH_PET_FEE"] as const;

const NONE: FeeAuthorization = Object.freeze({ status: "none", authorized: Object.freeze([]) as ReadonlyArray<AuthorizedValue> });
const UNAVAILABLE: FeeAuthorization = Object.freeze({
  status: "unavailable",
  authorized: Object.freeze([]) as ReadonlyArray<AuthorizedValue>,
});

const LIVE_KEYS = ["standard_fees", "listing_currency"] as const;
/** As chaves de taxa PRESENTES na leitura ao vivo, com o valor que vieram (nulo inclusive). */
const livePricing = (v: unknown): Record<string, unknown> => {
  const block = v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(LIVE_KEYS.filter((k) => k in block).map((k) => [k, block[k]]));
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

export async function fetchFeeAuthorization(
  turn: ValidatedTurn,
  opts: { now: Date },
  deps?: { db?: GuestAiDb },
): Promise<FeeAuthorization> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const res = await db.from("property_listing_raw_data").select(FEE_SELECT).eq("property_id", turn.propertyId).limit(2);
    if (res.error || !Array.isArray(res.data)) return UNAVAILABLE;
    const rows = res.data as Array<Record<string, unknown>>;
    if (rows.length !== 1) return rows.length === 0 ? NONE : UNAVAILABLE; // mais de uma linha = ambíguo
    const r = rows[0];
    if (r["property_id"] !== turn.propertyId) return UNAVAILABLE;
    const syncedAt = str(r["synced_at"]);
    const syncPaused = r["sync_paused_at"] != null;
    const removed = r["not_found_at"] != null;
    if (removed) return NONE;
    const currency = str(r["listing_currency"]);
    const rawSettings = effectiveListingSettings({
      pricing_setting: { standard_fees: r["standard_fees"], ...(currency ? { listing_currency: currency } : {}) },
      live_listing: { pricing_settings: livePricing(r["live_pricing"]) },
    });
    const facts = feeFacts({ rawSettings, syncedAt, now: opts.now, syncPaused });
    const authorized: AuthorizedValue[] = [];
    for (const feeType of AUTHORIZED_FEE_TYPES) {
      const e = emitFeeValue({ propertyId: turn.propertyId, facts, feeType, syncedAt: syncedAt ?? "", now: opts.now, syncPaused });
      if (e.ok) authorized.push(e.value);
    }
    return authorized.length ? Object.freeze({ status: "ok" as const, authorized: Object.freeze(authorized) }) : NONE;
  } catch {
    return UNAVAILABLE;
  }
}
