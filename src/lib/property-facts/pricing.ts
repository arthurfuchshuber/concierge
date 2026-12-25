// M3.46-X: `listing.pricing.v1`, as taxas e modalidades DECLARADAS no anúncio. PURO.
// Nunca soma, nunca total, nunca diária de uma data. Confirmado aqui não é autorizado a informar: quem autoriza um
// valor ao hóspede é `authorized-values.ts`. Os campos legados `cleaning_fee` e `security_deposit` não são lidos
// (caução só pela modalidade `PASS_THROUGH_SECURITY_DEPOSIT`).

import {
  feeFacts,
  KNOWN_FEE_TYPES,
  type FeeFact,
  type FeeState,
} from "@/lib/listing-commercial-facts";
import {
  intFrom,
  invalid,
  listingView,
  type ContractFact,
  type FactState,
  type ListingReading,
  type Parsed,
} from "./contract";

export const PRICING_CONTRACT = "listing.pricing.v1";

export type DeclaredAmount = { amount: number; currency: string };
export type DeclaredFee = {
  /** 0 = taxa declarada como zero (não é ausência de taxa). */
  amount: number;
  /** Só falta quando o valor é zero e o anúncio não informa a moeda. */
  currency: string | null;
  amountType: string | null;
  chargeType: string | null;
  chargePeriod: string | null;
  feeUnitType: string | null;
  offline: boolean | null;
};
export type ListingFee = {
  /** Identificador EXATO da modalidade, como veio da fonte. */
  feeType: string;
  fact: ContractFact<DeclaredFee>;
};

export type ListingPricing = {
  contract: typeof PRICING_CONTRACT;
  currency: ContractFact<string>;
  /** `confirmed` = a lista de taxas foi lida inteira; as taxas provadas seguem uma a uma em `fees`. */
  feesReading: { state: FactState; evidence: string[] };
  fees: ListingFee[];
  guestsIncluded: ContractFact<number>;
  /** Por hóspede acima dos incluídos, por noite. */
  extraGuestPerNight: ContractFact<DeclaredAmount>;
  /** Diária base do cadastro do anúncio: SÓ referência, nunca o preço de uma data. */
  baseNightlyReference: ContractFact<DeclaredAmount & { usage: "reference_only" }>;
};

/** Tradução total dos estados de `feeFacts`, que não mudam. */
const FEE_STATE: Record<FeeState, FactState> = {
  declared_value: "confirmed",
  declared_zero: "confirmed",
  absent: "absent",
  unknown: "unknown",
  not_synced: "stale",
};

const CURRENCY = /^[A-Z]{3}$/;
const currencyOf = (v: unknown): Parsed<string> =>
  typeof v === "string" && CURRENCY.test(v) ? { ok: true, value: v } : invalid;

export function listingPricing(reading: ListingReading): ListingPricing {
  const view = listingView(reading);
  const currency = view.read("pricing_setting", "listing_currency", currencyOf);
  const feesSource = view.sourceOf("pricing_setting", "standard_fees");
  const base = (feeType: string) => ({
    source: `${feesSource}[${feeType}]`,
    observedAt: view.observedAt,
  });

  const toFact = (f: FeeFact): ContractFact<DeclaredFee> => {
    const state = FEE_STATE[f.state];
    if (state !== "confirmed" || f.amount === undefined)
      return {
        ...base(f.feeType),
        // a mesma modalidade declarada duas vezes: a fonte se contradiz
        state: f.evidence.includes("duplicated_modality")
          ? "conflict"
          : state === "confirmed"
            ? "unknown"
            : state,
        evidence: f.evidence,
      };
    return {
      ...base(f.feeType),
      state,
      evidence: f.evidence,
      value: {
        amount: f.amount,
        currency: f.currency ?? null,
        amountType: f.amountType ?? null,
        chargeType: f.chargeType ?? null,
        chargePeriod: f.chargePeriod ?? null,
        feeUnitType: f.feeUnitType ?? null,
        offline: f.offline ?? null,
      },
    };
  };

  const readFees = (): Pick<ListingPricing, "fees" | "feesReading"> => {
    if (view.blocked) {
      const { state, why } = view.blocked;
      return {
        feesReading: { state, evidence: [why] },
        fees: KNOWN_FEE_TYPES.map((feeType) => ({
          feeType,
          fact: { ...base(feeType), state, evidence: [why] },
        })),
      };
    }
    const facts = feeFacts({
      rawSettings: view.settings,
      syncedAt: reading.syncedAt,
      now: reading.now,
    });
    return {
      feesReading: {
        state: facts.overall === "ok" ? "confirmed" : "unknown",
        evidence: facts.evidence,
      },
      fees: facts.fees.map((f) => ({ feeType: f.feeType, fact: toFact(f) })),
    };
  };

  const amount = (v: unknown): Parsed<DeclaredAmount> => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return invalid;
    if (currency.state !== "confirmed")
      return { ok: false, state: "unknown", why: "missing_currency" };
    return { ok: true, value: { amount: v, currency: currency.value } };
  };
  const reference = (v: unknown): Parsed<DeclaredAmount & { usage: "reference_only" }> => {
    const p = amount(v);
    if (!p.ok) return { ok: false, state: p.state, why: p.why };
    return p.value.amount > 0
      ? { ok: true, value: { ...p.value, usage: "reference_only" } }
      : invalid;
  };

  return {
    contract: PRICING_CONTRACT,
    currency,
    ...readFees(),
    guestsIncluded: view.read("pricing_setting", "guests_included", intFrom(1)),
    extraGuestPerNight: view.read("pricing_setting", "price_per_extra_person", amount),
    baseNightlyReference: view.read("pricing_setting", "default_daily_price", reference),
  };
}
