// M7.6.2 / M7.6.3: fatos comerciais do anúncio (pets, taxas, antecedência) como funções PURAS.
// Domínio compartilhado: não importa Guest AI, Operational AI, prompts, modelos, banco, rede nem relógio global.
// Regra de ouro: ausência, falha de leitura e dado fora da janela NUNCA viram "não" nem "zero". Nenhuma IA consome
// este módulo ainda (a injeção é a M7.6.1); aqui só se define o que o dado SIGNIFICA com segurança.

type Any = Record<string, any>;

/** Janela de frescor da sincronização: ÚNICA definição (a mesma do calendário dinâmico da M7.5.5). */
export const SYNC_STALE_AFTER_HOURS = 72;

/** Dentro da janela (inclusive exatamente 72 h). Marca ausente, inválida ou antiga ⇒ falso. Pura. */
export function isSyncFresh(syncedAt: string | null | undefined, now: Date): boolean {
  const age = syncedAt ? now.getTime() - Date.parse(syncedAt) : Number.POSITIVE_INFINITY;
  return Number.isFinite(age) && age <= SYNC_STALE_AFTER_HOURS * 3_600_000;
}

export const PET_FEE_TYPE = "PASS_THROUGH_PET_FEE";

/** Modalidades de taxa conhecidas (identificador exato do Airbnb/Channex). Nunca agrupadas nem equiparadas. */
export const KNOWN_FEE_TYPES = [
  "PASS_THROUGH_CLEANING_FEE",
  "PASS_THROUGH_SHORT_TERM_CLEANING_FEE",
  PET_FEE_TYPE,
  "PASS_THROUGH_MANAGEMENT_FEE",
  "PASS_THROUGH_COMMUNITY_FEE",
  "PASS_THROUGH_RESORT_FEE",
  "PASS_THROUGH_LINEN_FEE",
  "PASS_THROUGH_SECURITY_DEPOSIT",
] as const;

const isObj = (v: unknown): v is Any => typeof v === "object" && v !== null && !Array.isArray(v);

// ───────────────────────────── Pets (M7.6.2) ─────────────────────────────

export type PetPolicy = {
  state: "yes" | "no" | "unknown";
  source: string;
  evidence: string[];
};

export type PetPolicyInput = {
  /** `property_listing_raw_data.raw_settings` do anúncio (ou null se não há). */
  rawSettings: unknown;
  /** A leitura falhou ou não se provou completa. */
  readFailed?: boolean;
};

const FLAG_PATH = "raw_settings.booking_setting.guest_controls.allows_pets_as_host";

/**
 * O anúncio aceita animais? Só o booleano estrito decide. A taxa de pet é sinal SECUNDÁRIO, usado só para detectar
 * conflito (nunca resolve a divergência por precedência). Desconhecido nunca vira "não aceita".
 */
export function petPolicy(input: PetPolicyInput): PetPolicy {
  if (input.readFailed) return { state: "unknown", source: FLAG_PATH, evidence: ["read_failed"] };
  const rs = isObj(input.rawSettings) ? input.rawSettings : null;
  const gc = rs && isObj(rs.booking_setting) ? rs.booking_setting.guest_controls : undefined;
  const flag = isObj(gc) ? gc.allows_pets_as_host : undefined;
  if (typeof flag !== "boolean") {
    return {
      state: "unknown",
      source: FLAG_PATH,
      evidence: [flag === undefined || flag === null ? "flag_absent" : "flag_invalid_type"],
    };
  }
  const fees = rs && isObj(rs.pricing_setting) ? rs.pricing_setting.standard_fees : undefined;
  if (!Array.isArray(fees)) {
    return {
      state: flag ? "yes" : "no",
      source: FLAG_PATH,
      evidence: [`flag_${flag}`, "secondary_signal_unavailable"],
    };
  }
  const petItems = fees.filter((f) => isObj(f) && f.fee_type === PET_FEE_TYPE);
  const evidence = [`flag_${flag}`];
  // Item ilegível no array: a AUSÊNCIA da taxa de pet não se prova (só um PET_FEE legível é avaliado).
  const complete = fees.every(
    (f) => isObj(f) && typeof f.fee_type === "string" && f.fee_type.trim() !== "",
  );
  if (petItems.length === 0 && !complete)
    return { state: "unknown", source: FLAG_PATH, evidence: [...evidence, "incomplete_read"] };
  if (petItems.length > 1)
    return {
      state: "unknown",
      source: FLAG_PATH,
      evidence: [...evidence, "conflict", "pet_fee_duplicated"],
    };
  if (petItems.length === 1) {
    const a = petItems[0].amount;
    if (typeof a !== "number" || !Number.isFinite(a) || a < 0)
      return {
        state: "unknown",
        source: FLAG_PATH,
        evidence: [...evidence, "conflict", "pet_fee_invalid"],
      };
    const positive = a > 0;
    if (positive !== flag)
      return {
        state: "unknown",
        source: FLAG_PATH,
        evidence: [...evidence, "conflict", positive ? "pet_fee_present" : "pet_fee_zero"],
      };
    return {
      state: flag ? "yes" : "no",
      source: FLAG_PATH,
      evidence: [...evidence, positive ? "pet_fee_present" : "pet_fee_zero"],
    };
  }
  if (flag)
    return {
      state: "unknown",
      source: FLAG_PATH,
      evidence: [...evidence, "conflict", "pet_fee_absent"],
    };
  return { state: "no", source: FLAG_PATH, evidence: [...evidence, "pet_fee_absent"] };
}

// ───────────────────────────── Taxas (M7.6.3) ─────────────────────────────

export type FeeState = "declared_zero" | "declared_value" | "absent" | "unknown" | "not_synced";

export type FeeFact = {
  /** Identificador EXATO da modalidade, como veio da fonte. */
  feeType: string;
  state: FeeState;
  evidence: string[];
  /** Só em declared_value (e em declared_zero para o amount 0): valor original, sem arredondar. */
  amount?: number;
  amountType?: string;
  chargeType?: string;
  chargePeriod?: string;
  feeUnitType?: string;
  offline?: boolean;
  currency?: string;
  /** Valor bruto preservado SÓ para diagnóstico interno quando a moeda falta (state unknown). */
  diagnosticRawAmount?: number;
};

export type FeeFactsInput = {
  rawSettings: unknown;
  readFailed?: boolean;
  /** Última sincronização do anúncio (`property_listing_raw_data.synced_at`). */
  syncedAt: string | null | undefined;
  syncPaused?: boolean;
  /** Referência temporal explícita (nenhum relógio global aqui). */
  now: Date;
};

export type FeeFacts = {
  /** ok = leitura completa e atual; unknown = leitura incompleta (os fatos provados seguem individualmente) ou inválida; not_synced = pausa ou fora da janela. */
  overall: "ok" | "unknown" | "not_synced";
  evidence: string[];
  fees: FeeFact[];
};

const CURRENCY = /^[A-Z]{3}$/;
const opt = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);

function uniformFacts(state: FeeState, why: string): FeeFacts {
  return {
    overall: state === "not_synced" ? "not_synced" : "unknown",
    evidence: [why],
    fees: KNOWN_FEE_TYPES.map((feeType) => ({ feeType, state, evidence: [why] })),
  };
}

/**
 * Taxas do anúncio por modalidade exata. Lê SÓ `pricing_setting.standard_fees` (os campos legados `cleaning_fee` e
 * `security_deposit` ficam fora: null ali é "não informado nesse campo", nunca zero nem ausência).
 */
export function feeFacts(input: FeeFactsInput): FeeFacts {
  if (input.readFailed) return uniformFacts("unknown", "read_failed");
  if (input.syncPaused) return uniformFacts("not_synced", "sync_paused");
  if (!isSyncFresh(input.syncedAt, input.now))
    return uniformFacts("not_synced", "sync_stale_or_invalid");
  const rs = isObj(input.rawSettings) ? input.rawSettings : null;
  const ps = rs && isObj(rs.pricing_setting) ? rs.pricing_setting : null;
  const raw = ps ? ps.standard_fees : undefined;
  if (!Array.isArray(raw)) return uniformFacts("unknown", "fees_array_invalid");

  const currencyRaw = ps?.listing_currency;
  const currency =
    typeof currencyRaw === "string" && CURRENCY.test(currencyRaw) ? currencyRaw : undefined;

  // Leitura completa só se TODOS os itens são objetos com fee_type textual (senão, "ausente" não se prova).
  const items: Any[] = [];
  let complete = true;
  for (const it of raw) {
    if (isObj(it) && typeof it.fee_type === "string" && it.fee_type.trim()) items.push(it);
    else complete = false;
  }
  const byType = new Map<string, Any[]>();
  for (const it of items) byType.set(it.fee_type, [...(byType.get(it.fee_type) ?? []), it]);

  const fact = (feeType: string): FeeFact => {
    const list = byType.get(feeType);
    if (!list) {
      return complete
        ? { feeType, state: "absent", evidence: ["modality_not_in_complete_array"] }
        : { feeType, state: "unknown", evidence: ["incomplete_read"] };
    }
    if (list.length > 1) return { feeType, state: "unknown", evidence: ["duplicated_modality"] };
    const it = list[0];
    const a = it.amount;
    if (typeof a !== "number" || !Number.isFinite(a) || a < 0)
      return { feeType, state: "unknown", evidence: ["amount_invalid"] };
    const base = {
      feeType,
      amount: a,
      amountType: opt(it.amount_type),
      chargeType: opt(it.charge_type),
      chargePeriod: opt(it.charge_period),
      feeUnitType: opt(it.fee_unit_type),
      offline: typeof it.offline === "boolean" ? it.offline : undefined,
    };
    if (a === 0) return { ...base, state: "declared_zero", evidence: ["amount_zero"], currency };
    if (!currency)
      return { feeType, state: "unknown", evidence: ["missing_currency"], diagnosticRawAmount: a };
    return { ...base, state: "declared_value", evidence: ["amount_positive"], currency };
  };

  const known = KNOWN_FEE_TYPES.map(fact);
  const extra = [...byType.keys()]
    .filter((t) => !(KNOWN_FEE_TYPES as readonly string[]).includes(t))
    .map((feeType): FeeFact => ({ feeType, state: "unknown", evidence: ["unknown_modality"] }));
  return {
    overall: complete ? "ok" : "unknown",
    evidence: complete ? [] : ["incomplete_read"],
    fees: [...known, ...extra],
  };
}

// ───────────────────────────── Antecedência (M7.6.3) ─────────────────────────────

export type LeadTimeFact = {
  /** Horas, exatamente como na fonte (nunca convertidas nem truncadas para dias). null = inválido ou ausente. */
  hours: number | null;
};

export function leadTimeFact(v: unknown): LeadTimeFact {
  const h = typeof v === "number" ? v : NaN;
  return { hours: Number.isFinite(h) && h >= 0 ? h : null };
}

/** Texto de apresentação (0 = mesmo dia; múltiplo de 24 h = dias; senão horas). Não altera o valor original. */
export function leadTimeText(v: unknown): string | null {
  const { hours: h } = leadTimeFact(v);
  if (h === null) return null;
  if (h === 0) return "Antecedência mínima: nenhuma (aceita reserva para o mesmo dia)";
  if (h >= 24 && h % 24 === 0) return `Antecedência mínima: ${h / 24} dia(s)`;
  return `Antecedência mínima: ${h} hora(s)`;
}
