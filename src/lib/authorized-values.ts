// M7.6.4-C: contrato de VALORES AUTORIZADOS (puro, sem IA, sem banco, sem rede, sem relógio global).
// Decisão do titular (17/12/2026): a IA do hóspede pode informar taxas e diárias, mas só se não houver chance de erro.
// Aqui o CÓDIGO prova o valor e o autoriza para um uso fechado; a IA só transcreve `phrase`. Nada é calculado pela IA.
// Nenhuma IA consome este módulo ainda (validador = etapa D, roteiro = etapa F, injeção = M7.6.1).
// Falha fechada: qualquer dúvida (leitura incompleta, moeda, base, escopo, frescor, ambiguidade) = nenhum valor emitido.

import {
  SYNC_STALE_AFTER_HOURS,
  isSyncFresh,
  type FeeFact,
  type FeeFacts,
} from "./listing-commercial-facts";

export const AUTHORIZED_VALUE_CONTRACT_VERSION = 1;

export type ValueSource =
  "listing_fee" | "calendar_rate" | "reservation_snapshot" | "official_total";
export type ValueCategory = "nightly" | "fee" | "reservation" | "official_total";
export type ValueBasis =
  | "per_night"
  | "per_booking"
  | "per_person_per_night"
  | "per_person_per_booking"
  | "per_pet_per_night"
  | "per_pet_per_booking"
  | "none";
export type AmountKind =
  "reservation_total" | "paid_amount" | "balance_due" | "host_payout" | "public_rate";

/** Usos fechados: cada um tem frase-modelo própria, produzida só por código. */
export type AllowedUsage =
  "fee_unit" | "nightly_rate" | "nightly_average" | "reservation_amount" | "official_total";

/** Combinações permitidas (tabela FECHADA). Qualquer outra é rejeitada, nunca interpretada. */
const ALLOWED: ReadonlyArray<{
  source: ValueSource;
  category: ValueCategory;
  usage: AllowedUsage;
  bases: ReadonlyArray<ValueBasis>;
}> = [
  {
    source: "listing_fee",
    category: "fee",
    usage: "fee_unit",
    bases: [
      "per_night",
      "per_booking",
      "per_person_per_night",
      "per_person_per_booking",
      "per_pet_per_night",
      "per_pet_per_booking",
    ],
  },
  { source: "calendar_rate", category: "nightly", usage: "nightly_rate", bases: ["per_night"] },
  { source: "calendar_rate", category: "nightly", usage: "nightly_average", bases: ["per_night"] },
  {
    source: "reservation_snapshot",
    category: "reservation",
    usage: "reservation_amount",
    bases: ["none"],
  },
  {
    source: "official_total",
    category: "official_total",
    usage: "official_total",
    bases: ["none"],
  },
];

export type ValueScope = {
  propertyId: string;
  /** Noites cobertas (YYYY-MM-DD, ordenadas) quando o valor depende de datas. */
  dates?: string[];
  reservationId?: string;
  /** Versão da reserva na fonte no momento da emissão. */
  reservationVersion?: string;
};

export type ValueValidity = {
  syncedAt: string;
  expiresAt: string;
  syncPaused: boolean;
  readComplete: boolean;
};

export type AuthorizedValue = {
  kind: "authorized_value";
  contractVersion: number;
  /** Impressão digital determinística do CONTEÚDO (origem, uso, base, escopo, valor, moeda, sincronização e evidência). Não é id único de registro. */
  fingerprint: string;
  /** Decimal CANÔNICO em texto (nunca number IEEE 754): "150" ou "150.5" ou "150.25". */
  value: string;
  currency: string;
  source: ValueSource;
  category: ValueCategory;
  basis: ValueBasis;
  scope: ValueScope;
  validity: ValueValidity;
  usage: AllowedUsage;
  /** Para reservation_snapshot: o significado exato do valor. */
  amountKind?: AmountKind;
  /** Frase-modelo produzida por código. A IA transcreve; nunca monta a sua. */
  phrase: string;
  evidence: string[];
};

/** Valor dito pelo hóspede: origem separada, NUNCA vira valor confirmado. */
export type GuestClaim = {
  kind: "guest_claim";
  text: string;
  amount?: string;
  currency?: string;
};

export const guestClaim = (text: string, amount?: string, currency?: string): GuestClaim => ({
  kind: "guest_claim",
  text,
  amount,
  currency,
});

/** Marca PRIVADA de procedência: só os objetos produzidos por `seal` entram. Não é exportada. */
const ISSUED = new WeakSet<object>();

export const isConfirmedValue = (
  x: AuthorizedValue | GuestClaim | null | undefined,
): x is AuthorizedValue => !!x && x.kind === "authorized_value" && ISSUED.has(x);

export type Emission = { ok: true; value: AuthorizedValue } | { ok: false; reason: string };
const refuse = (reason: string): Emission => ({ ok: false, reason });

// ───────────────────────────── decimais exatos ─────────────────────────────

/** ISO 4217 (códigos ativos). Formato certo mas código inexistente (ex.: "ZZZ") NÃO passa. */
const ISO_4217 = new Set(
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL".split(
    " ",
  ),
);
const isCurrency = (c: unknown): c is string => typeof c === "string" && ISO_4217.has(c);

/** Data gregoriana REAL (rejeita 2026-02-30). */
export function isRealDay(d: unknown): d is string {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

/** Centavos inteiros a partir de number finito, não negativo, com no máximo 2 casas. Senão null (ambíguo). */
export function toCents(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  const c = Math.round(n * 100);
  if (!Number.isSafeInteger(c)) return null;
  return Math.abs(n * 100 - c) < 1e-6 ? c : null;
}

/** Texto decimal canônico a partir de centavos inteiros: sem zeros à direita, sem expoente. */
export function centsToDecimal(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

function formatMoney(cents: number, currency: string): string {
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const symbol = currency === "BRL" ? "R$" : currency;
  return `${symbol} ${grouped},${frac}`;
}

const BASIS_TEXT: Record<ValueBasis, string> = {
  per_night: "por noite",
  per_booking: "por reserva",
  per_person_per_night: "por pessoa, por noite",
  per_person_per_booking: "por pessoa, por reserva",
  per_pet_per_night: "por animal, por noite",
  per_pet_per_booking: "por animal, por reserva",
  none: "",
};

// ───────────────────────────── validade e fecho do contrato ─────────────────────────────

function validityOf(
  syncedAt: string | null | undefined,
  syncPaused: boolean | undefined,
  readComplete: boolean,
  now: Date,
): ValueValidity | null {
  if (syncPaused || !readComplete) return null;
  if (!isSyncFresh(syncedAt, now)) return null;
  const expires = new Date(Date.parse(syncedAt as string) + SYNC_STALE_AFTER_HOURS * 3_600_000);
  return {
    syncedAt: syncedAt as string,
    expiresAt: expires.toISOString(),
    syncPaused: false,
    readComplete: true,
  };
}

function seal(v: Omit<AuthorizedValue, "kind" | "contractVersion" | "fingerprint">): Emission {
  const combo = ALLOWED.find(
    (a) => a.source === v.source && a.category === v.category && a.usage === v.usage,
  );
  if (!combo || !combo.bases.includes(v.basis)) return refuse("combination_not_allowed");
  if (!isCurrency(v.currency)) return refuse("invalid_currency");
  if (!/^\d+(\.\d{1,2})?$/.test(v.value)) return refuse("invalid_value");
  if (!v.scope.propertyId) return refuse("scope_missing_property");
  if (v.evidence.length === 0) return refuse("evidence_missing");
  const fingerprint = [
    v.source,
    v.usage,
    v.basis,
    v.scope.propertyId,
    v.scope.reservationId ?? "",
    (v.scope.dates ?? []).join(","),
    v.amountKind ?? "",
    v.value,
    v.currency,
    v.validity.syncedAt,
    v.evidence.join(";"),
  ].join("|");
  const value: AuthorizedValue = {
    kind: "authorized_value",
    contractVersion: AUTHORIZED_VALUE_CONTRACT_VERSION,
    fingerprint,
    ...v,
    scope: Object.freeze({
      ...v.scope,
      dates: v.scope.dates ? Object.freeze([...v.scope.dates]) : undefined,
    }) as ValueScope,
    validity: Object.freeze({ ...v.validity }),
    evidence: Object.freeze([...v.evidence]) as string[],
  };
  const issued = Object.freeze(value);
  ISSUED.add(issued);
  return { ok: true, value: issued };
}

// ───────────────────────────── C1: taxa individual do anúncio ─────────────────────────────

/**
 * Base de cobrança = (charge_type, charge_period) EXATOS da fonte (valores reais em produção, 17/12/2026:
 * limpeza PER_GROUP+PER_BOOKING, pet PER_PET+PER_NIGHT). Combinação fora da tabela = não emite (nunca presume).
 */
const FEE_BASIS: Record<string, ValueBasis> = {
  "PER_GROUP|PER_BOOKING": "per_booking",
  "PER_GROUP|PER_NIGHT": "per_night",
  "PER_PERSON|PER_NIGHT": "per_person_per_night",
  "PER_PERSON|PER_BOOKING": "per_person_per_booking",
  "PER_PET|PER_NIGHT": "per_pet_per_night",
  "PER_PET|PER_BOOKING": "per_pet_per_booking",
};

/** Só valor FIXO em moeda: percentual, ou tipo de valor desconhecido, nunca é emitido. */
const FLAT_AMOUNT_TYPES = new Set(["FLAT", "FIXED", "AMOUNT"]);

export type FeeEmissionInput = {
  propertyId: string;
  facts: FeeFacts;
  feeType: string;
  syncedAt: string | null | undefined;
  syncPaused?: boolean;
  /** Moeda do anúncio, quando conhecida; se informada, precisa coincidir com a da taxa. */
  listingCurrency?: string;
  now: Date;
};

export function emitFeeValue(input: FeeEmissionInput): Emission {
  const { facts } = input;
  if (facts.overall !== "ok") return refuse("read_incomplete_or_not_synced");
  const matches = facts.fees.filter((f: FeeFact) => f.feeType === input.feeType);
  if (matches.length !== 1) return refuse("fee_not_unique");
  const fee = matches[0];
  if (fee.state !== "declared_value") return refuse(`fee_state_${fee.state}`);
  if (!isCurrency(fee.currency)) return refuse("invalid_currency");
  if (input.listingCurrency && input.listingCurrency !== fee.currency)
    return refuse("currency_mismatch");
  if (!fee.amountType || !FLAT_AMOUNT_TYPES.has(fee.amountType.toUpperCase()))
    return refuse("amount_type_not_flat");
  const basis =
    FEE_BASIS[`${(fee.chargeType ?? "").toUpperCase()}|${(fee.chargePeriod ?? "").toUpperCase()}`];
  if (!basis) return refuse("basis_unknown");
  const cents = toCents(fee.amount);
  if (cents === null || cents <= 0) return refuse("amount_invalid");
  const validity = validityOf(input.syncedAt, input.syncPaused, true, input.now);
  if (!validity) return refuse("sync_not_fresh");
  return seal({
    value: centsToDecimal(cents),
    currency: fee.currency,
    source: "listing_fee",
    category: "fee",
    basis,
    scope: { propertyId: input.propertyId },
    validity,
    usage: "fee_unit",
    phrase: `${formatMoney(cents, fee.currency)} ${BASIS_TEXT[basis]}`,
    evidence: [`fee:${fee.feeType}`, ...fee.evidence],
  });
}

// ───────────────────────────── C2: diária ─────────────────────────────

export type NightRate = { amount: number; currency: string } | null | undefined;

export type NightlyEmissionInput = {
  propertyId: string;
  /** Noites pedidas (check-in inclusive, check-out exclusive), YYYY-MM-DD. */
  nights: string[];
  /** Tarifa conhecida por noite (data → tarifa). Ausente/nula = desconhecida. */
  rates: Record<string, NightRate>;
  syncedAt: string | null | undefined;
  syncPaused?: boolean;
  /** A leitura do calendário cobriu o intervalo inteiro, sem falha nem corte. */
  readComplete: boolean;
  now: Date;
};

export function emitNightlyValue(input: NightlyEmissionInput): Emission {
  const nights = input.nights;
  if (nights.length === 0 || nights.some((d) => !isRealDay(d))) return refuse("nights_invalid");
  if (new Set(nights).size !== nights.length) return refuse("nights_duplicate");
  const validity = validityOf(input.syncedAt, input.syncPaused, input.readComplete, input.now);
  if (!validity) return refuse("sync_not_fresh_or_incomplete");
  const cents: number[] = [];
  let currency: string | null = null;
  for (const d of nights) {
    const r = input.rates[d];
    if (!r) return refuse("night_without_rate");
    const c = toCents(r.amount);
    if (c === null || c <= 0) return refuse("night_rate_invalid");
    if (!isCurrency(r.currency)) return refuse("invalid_currency");
    if (currency && currency !== r.currency) return refuse("currency_mixed");
    currency = r.currency;
    cents.push(c);
  }
  const sorted = [...nights].sort();
  const uniform = cents.every((c) => c === cents[0]);
  const scope: ValueScope = { propertyId: input.propertyId, dates: sorted };
  if (uniform) {
    return seal({
      value: centsToDecimal(cents[0]),
      currency: currency as string,
      source: "calendar_rate",
      category: "nightly",
      basis: "per_night",
      scope,
      validity,
      usage: "nightly_rate",
      phrase: `${formatMoney(cents[0], currency as string)} por noite`,
      evidence: [`calendar:${sorted[0]}..${sorted[sorted.length - 1]}`, `nights:${nights.length}`],
    });
  }
  // Média só quando exata em centavos (sem arredondar); senão nada é emitido.
  const sum = cents.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(sum)) return refuse("average_not_safe");
  if (sum % cents.length !== 0) return refuse("average_not_exact");
  const avg = sum / cents.length;
  return seal({
    value: centsToDecimal(avg),
    currency: currency as string,
    source: "calendar_rate",
    category: "nightly",
    basis: "per_night",
    scope,
    validity,
    usage: "nightly_average",
    phrase: `${formatMoney(avg, currency as string)} por noite em média nessas datas`,
    evidence: [
      `calendar:${sorted[0]}..${sorted[sorted.length - 1]}`,
      `nights:${nights.length}`,
      "average_exact",
    ],
  });
}

// ───────────────────────────── total: BLOQUEADO (C3) ─────────────────────────────

/** C3: o total consolidado só existiria com fonte oficial do total final. Ainda não existe: sempre recusa. */
export function emitOfficialTotal(_input?: unknown): Emission {
  return refuse("official_total_source_unavailable");
}

// ───────────────────────────── valores de reserva (snapshot) ─────────────────────────────

const CURRENT_RESERVATION_STATUS = new Set(["confirmed", "accepted"]);
const AMOUNT_KINDS: ReadonlySet<string> = new Set([
  "reservation_total",
  "paid_amount",
  "balance_due",
  "public_rate",
]);

export type ReservationSnapshotInput = {
  propertyId: string;
  reservationId: string;
  /** Reserva da conversa em curso. Diferente da do valor = bloqueia. */
  conversationReservationId: string;
  status: string;
  dates: { checkIn: string; checkOut: string };
  guestCount?: number;
  amountKind: string;
  /** Valor recebido DIRETAMENTE da fonte (a IA nunca subtrai nem soma). */
  amount: number;
  currency: string;
  syncedAt: string | null | undefined;
  syncPaused?: boolean;
  readComplete: boolean;
  recordId: string;
  /** Versão/revisão da reserva na fonte (ex.: id da revisão ou updated_at). Prova de atualidade no uso. */
  reservationVersion: string;
  now: Date;
};

export function emitReservationSnapshot(input: ReservationSnapshotInput): Emission {
  if (input.amountKind === "host_payout") return refuse("host_payout_not_guest_visible");
  if (!AMOUNT_KINDS.has(input.amountKind)) return refuse("amount_kind_unknown");
  if (!input.reservationId || input.reservationId !== input.conversationReservationId)
    return refuse("reservation_mismatch");
  if (!CURRENT_RESERVATION_STATUS.has(input.status)) return refuse("reservation_not_current");
  if (
    !isRealDay(input.dates.checkIn) ||
    !isRealDay(input.dates.checkOut) ||
    input.dates.checkOut <= input.dates.checkIn
  )
    return refuse("dates_invalid");
  if (!input.reservationVersion) return refuse("reservation_version_missing");
  if (typeof input.recordId !== "string" || !input.recordId.trim())
    return refuse("record_id_missing");
  const validity = validityOf(input.syncedAt, input.syncPaused, input.readComplete, input.now);
  if (!validity) return refuse("sync_not_fresh_or_incomplete");
  if (!isCurrency(input.currency)) return refuse("invalid_currency");
  const cents = toCents(input.amount);
  if (cents === null) return refuse("amount_invalid");
  const dates: string[] = [input.dates.checkIn, input.dates.checkOut];
  const label: Record<string, string> = {
    reservation_total: "valor total da reserva",
    paid_amount: "valor já pago",
    balance_due: "saldo a pagar",
    public_rate: "tarifa pública",
  };
  return seal({
    value: centsToDecimal(cents),
    currency: input.currency,
    source: "reservation_snapshot",
    category: "reservation",
    basis: "none",
    scope: {
      propertyId: input.propertyId,
      reservationId: input.reservationId,
      reservationVersion: input.reservationVersion,
      dates,
    },
    validity,
    usage: "reservation_amount",
    amountKind: input.amountKind as AmountKind,
    phrase: `${label[input.amountKind]}: ${formatMoney(cents, input.currency)}`,
    evidence: [
      `reservation:${input.reservationId}`,
      `record:${input.recordId}`,
      `status:${input.status}`,
      `version:${input.reservationVersion}`,
    ],
  });
}

// ───────────────────────────── uso: o valor vale NESTE contexto? ─────────────────────────────

export type UseContext = {
  propertyId: string;
  /** Noites sobre as quais se fala; ausente = não se fala de datas. */
  dates?: string[];
  reservationId?: string;
  /** Tipo de valor sobre o qual se fala (reserva). */
  amountKind?: AmountKind;
  /** Estado ATUAL da reserva lido agora (prova de atualidade); obrigatório para valor de reserva. */
  reservationNow?: {
    reservationId: string;
    status: string;
    version: string;
    checkIn: string;
    checkOut: string;
  };
  now: Date;
};

/** Reconfere frescor e escopo NO MOMENTO DO USO. Pura. */
export function isUsableIn(value: AuthorizedValue, ctx: UseContext): boolean {
  if (
    value.kind !== "authorized_value" ||
    value.contractVersion !== AUTHORIZED_VALUE_CONTRACT_VERSION
  )
    return false;
  // Objeto adulterado ou recriado (cópia) não vale: só o emitido (congelado) é aceito.
  if (
    !Object.isFrozen(value) ||
    !Object.isFrozen(value.scope) ||
    !Object.isFrozen(value.validity) ||
    !Object.isFrozen(value.evidence) ||
    (value.scope.dates && !Object.isFrozen(value.scope.dates))
  )
    return false;
  if (!ISSUED.has(value)) return false;
  if (value.validity.syncPaused || !value.validity.readComplete) return false;
  const nowMs = ctx.now instanceof Date ? ctx.now.getTime() : Number.NaN;
  const expiresMs = Date.parse(value.validity.expiresAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(expiresMs)) return false;
  if (nowMs > expiresMs) return false;
  if (value.scope.propertyId !== ctx.propertyId) return false;
  if (value.category === "nightly") {
    const asked = [...(ctx.dates ?? [])].sort().join(",");
    if (!asked || asked !== (value.scope.dates ?? []).join(",")) return false;
  }
  if (value.category === "reservation") {
    if (!ctx.reservationId || ctx.reservationId !== value.scope.reservationId) return false;
    if (!ctx.amountKind || ctx.amountKind !== value.amountKind) return false;
    const now = ctx.reservationNow;
    if (!now || !now.reservationId || now.reservationId !== value.scope.reservationId) return false;
    if (!now || !CURRENT_RESERVATION_STATUS.has(now.status)) return false;
    if (!value.scope.reservationVersion || now.version !== value.scope.reservationVersion)
      return false;
    const d = value.scope.dates ?? [];
    if (now.checkIn !== d[0] || now.checkOut !== d[1]) return false;
  }
  return true;
}
