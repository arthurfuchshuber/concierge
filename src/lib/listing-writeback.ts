// ENVIO DE VOLTA AO AIRBNB (sistema -> Channex -> Airbnb). Funções puras: montam os
// pedidos exatamente como a documentação da Channex descreve, validam limites e
// calculam o que mudou. Quem envia é `listing-writeback.server.ts`.
//
// Formatos (docs.channex.io, API do Airbnb):
//  - PUT /channels/{canal}/execute/update_booking_setting  { channel_rate_plan_id, data }
//  - PUT /channels/{canal}/mappings/{id}/pricing_settings   { pricing_settings }
//  - PUT /channels/{canal}/mappings/{id}/availability_settings { availability_settings }
//  - PUT /channels/{canal}/execute/publish | unpublish
// `{id}` e `channel_rate_plan_id` são o `rate_plans[].id` do canal (não o rate_plan_id).
import { POLICY_LABEL } from "@/lib/reservation-rich";

type Any = Record<string, any>;

export type GuestControlsPatch = Partial<{
  allows_children_as_host: boolean;
  allows_infants_as_host: boolean;
  allows_pets_as_host: boolean;
  pet_capacity: number;
  allows_events_as_host: boolean;
  allows_smoking_as_host: boolean;
}>;

export type AvailabilityPatch = Partial<{
  booking_lead_time: number;
  max_days_notice: number;
  default_min_nights: number;
  default_max_nights: number;
  turnover_days: number;
  seasonal_min_nights: Array<{ start_date: string; end_date: string; min_nights: number }>;
}>;

export type PricingPatch = Partial<{
  currency: string;
  default_daily_price: number;
  weekend_price: number;
  guests_included: number;
  price_per_extra_person: number;
}>;

export type FeeChargePeriod = "PER_BOOKING" | "PER_NIGHT";
export type FeeChargeType = "PER_GROUP" | "PER_PERSON" | "PER_PET";
/** Edição de UMA taxa do anúncio: `amount: 0` remove a taxa; o que não vier fica como está no Airbnb. */
export type FeeEdit = {
  fee_type: string;
  amount?: number;
  amount_type?: "flat" | "percent";
  charge_period?: FeeChargePeriod;
  charge_type?: FeeChargeType;
};

export type ListingPatch = {
  checkin_time?: string | null;
  checkin_time_max?: string | null;
  checkout_time?: string | null;
  instant_booking?: boolean;
  cancellation_category?: string;
  guest_controls?: GuestControlsPatch;
  availability?: AvailabilityPatch;
  pricing?: PricingPatch;
  /**
   * Taxas do anúncio (limpeza, estadia curta, pet, gestão, condomínio, resort, roupa de cama, caução) editadas no
   * Dossiê. NÃO é o Preço Básico nem diária: esses continuam só com a ferramenta de preços (`pricing` segue recusado).
   */
  fees?: FeeEdit[];
  /** Hóspedes incluídos na diária e valor por hóspede adicional. */
  extra_guest?: Partial<{ guests_included: number; price_per_extra_person: number }>;
  /** Mensagem que o hóspede lê e responde antes de confirmar a reserva. */
  welcome_message?: string;
  /** Quem pode reservar na hora (os demais enviam pedido de reserva). */
  instant_booking_category?: "everyone" | "well_reviewed_guests";
  /** Campos que o Airbnb expõe e que não têm linha cadastrada (descobertos sozinhos). Ver `dynamicListingFields`. */
  dynamic?: DynamicEdit[];
  published?: boolean;
  unpublish_reason?: string;
  /**
   * Tarefas de saída do anúncio (Fase 46), uma linha por tarefa como aparecem no Dossiê. Não é configuração do rate
   * plan: vai pela ação `update_checkout_tasks` da Channex (`pushCheckoutTasks`), não por `buildWriteback`.
   */
  checkout_tasks?: string[];
};

export type WritebackRequest = {
  operation: string;
  method: "PUT";
  path: string;
  body: unknown;
  /** Quais chaves de `raw_settings` este pedido altera (para refletir no banco depois). */
  merge: { group: "booking_setting" | "pricing_setting" | "availability_rule" | null; values: Any };
  isPricing?: boolean;
};

export type BuildResult = { requests: WritebackRequest[]; errors: string[] };

/** "15:00" -> "15". O Airbnb só aceita horas cheias. */
export function hourOf(t: string | null | undefined): { ok: true; hour: string } | { ok: false; error: string } {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(t ?? "").trim());
  if (!m) return { ok: false, error: `Horário inválido: "${t ?? ""}".` };
  const h = Number(m[1]);
  if (h > 24 || (m[2] && m[2] !== "00")) return { ok: false, error: "O Airbnb aceita apenas horas cheias (ex.: 15:00)." };
  return { ok: true, hour: String(h) };
}

const GUEST_KEYS = ["allows_children_as_host", "allows_infants_as_host", "allows_pets_as_host", "pet_capacity", "allows_events_as_host", "allows_smoking_as_host"] as const;

const sameValue = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const aa = a as Record<string, unknown>, bb = b as Record<string, unknown>;
    return Object.keys(aa).length === Object.keys(bb).length && Object.keys(aa).every((k) => sameValue(aa[k], bb[k]));
  }
  return a === b;
};

function inRange(v: unknown, lo: number, hi: number) {
  return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
}

export const PET_FEE_TYPE = "PASS_THROUGH_PET_FEE";

/**
 * Parte do bloco de preços que este sistema NÃO altera mas precisa reenviar (pura): taxas (limpeza, estadia curta,
 * pet), impostos repassados, caução, descontos semanal/mensal e regras de preço. Vazio, nulo ou zero fica de fora
 * (é o mesmo que não ter). A taxa de pet só vai com pets aceitos no anúncio: o Airbnb recusa o pedido inteiro sem isso.
 */
export function preservedPricing(pricing: Any | null | undefined, booking: Any | null | undefined): Any {
  const cp = pricing ?? {};
  const out: Any = {};
  const petsAllowed = booking?.guest_controls?.allows_pets_as_host === true;
  const fees = Array.isArray(cp.standard_fees)
    ? cp.standard_fees.filter((f: Any) => f && Number(f.amount) > 0 && (petsAllowed || f.fee_type !== PET_FEE_TYPE))
    : [];
  if (fees.length) out.standard_fees = fees;
  for (const k of ["pass_through_taxes", "default_pricing_rules"] as const) if (Array.isArray(cp[k]) && cp[k].length) out[k] = cp[k];
  for (const k of ["security_deposit", "cleaning_fee", "weekly_price_factor", "monthly_price_factor"] as const) if (Number(cp[k]) > 0) out[k] = cp[k];
  return out;
}

/** Taxas que o Dossiê edita (tipos oficiais do Airbnb pela Channex; a caução é uma delas). */
export const EDITABLE_FEE_TYPES = [
  "PASS_THROUGH_CLEANING_FEE",
  "PASS_THROUGH_SHORT_TERM_CLEANING_FEE",
  "PASS_THROUGH_PET_FEE",
  "PASS_THROUGH_MANAGEMENT_FEE",
  "PASS_THROUGH_COMMUNITY_FEE",
  "PASS_THROUGH_RESORT_FEE",
  "PASS_THROUGH_LINEN_FEE",
  "PASS_THROUGH_SECURITY_DEPOSIT",
] as const;

/** Valores aceitos pelo Airbnb (documentação da Channex, 15/12/2026). Antecedência em HORAS. */
export const LEAD_TIME_HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 48, 72, 168] as const;
export const MAX_DAYS_NOTICE = [-1, 0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 365] as const;
export const TURNOVER_DAYS = [0, 1, 2] as const;

/** Blocos do anúncio lidos AO VIVO do Airbnb (ação `listing_details`), guardados em `raw_settings.live_listing`. */
export type LiveListing = { pricing_settings?: Any; availability_rules?: Any; booking_settings?: Any };

const plain = (v: unknown): Any | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Any) : null);

/** Recorta da resposta de `listing_details` só os três blocos de configuração (pura). Sem nenhum ⇒ `null`. */
export function liveListingBlocks(details: unknown): LiveListing | null {
  const d = plain(details);
  if (!d) return null;
  const out: LiveListing = {};
  const ps = plain(d["pricing_settings"]);
  const av = plain(d["availability_rules"]);
  const bs = plain(d["booking_settings"]);
  if (ps) out.pricing_settings = ps;
  if (av) out.availability_rules = av;
  if (bs) out.booking_settings = bs;
  return Object.keys(out).length ? out : null;
}

/** Leitura ao vivo COMPLETA (pura): os três blocos vieram e nenhum está vazio. Só ela prova que o anúncio foi relido. */
export function isCompleteLiveListing(live: LiveListing | null): boolean {
  return [live?.pricing_settings, live?.availability_rules, live?.booking_settings].every((b) => !!b && Object.keys(b).length > 0);
}

/**
 * Configurações VIGENTES do anúncio (pura): a cópia da Channex (`rate_plans[].settings`) com a leitura ao vivo do
 * Airbnb por cima. A cópia da Channex não enxerga o que foi editado direto no Airbnb (taxas inclusive), então o
 * Dossiê, os fatos e todo envio partem daqui. `live_listing` não aparece no resultado.
 */
export function effectiveListingSettings(raw: unknown): Any {
  const r = plain(raw) ?? {};
  const { live_listing: liveRaw, ...rest } = r;
  const live = plain(liveRaw) as LiveListing | null;
  if (!live) return rest;
  const over = (base: unknown, top: unknown) => (plain(top) ? { ...(plain(base) ?? {}), ...(top as Any) } : base);
  const out: Any = { ...rest };
  const p = over(rest["pricing_setting"], live.pricing_settings);
  const a = over(rest["availability_rule"], live.availability_rules);
  const b = over(rest["booking_setting"], live.booking_settings);
  if (p !== undefined) out["pricing_setting"] = p;
  if (a !== undefined) out["availability_rule"] = a;
  if (b !== undefined) out["booking_setting"] = b;
  return out;
}

/**
 * Cópia da Channex + leitura ao vivo do Airbnb, pronta para gravar em `raw_settings` (pura). Sem leitura nova, a
 * guardada (`stored.live_listing`) é mantida: uma importação ou ressincronização nunca apaga a leitura ao vivo nem
 * as tarefas de check-out guardadas (`stored.checkout_tasks`).
 */
export function withLiveListing(channelCopy: unknown, live: LiveListing | null, stored?: unknown): Any {
  const out: Any = { ...(plain(channelCopy) ?? {}) };
  const keep = live ?? (plain(plain(stored)?.["live_listing"]) as LiveListing | null) ?? (plain(out["live_listing"]) as LiveListing | null);
  if (keep) out["live_listing"] = keep;
  else delete out["live_listing"];
  // As tarefas de check-out vêm de outra leitura (`get_checkout_tasks`) e não existem na cópia do canal: sem elas
  // aqui, reimportar um anúncio já conectado apagava as guardadas até a rodada seguinte (16/12/2026).
  const tasks = plain(stored)?.["checkout_tasks"];
  if (out["checkout_tasks"] == null && tasks != null) out["checkout_tasks"] = tasks;
  return out;
}

/** Troca só o bloco de preços da leitura ao vivo guardada (pura); os outros blocos ficam como estavam. */
export function withLivePricing(raw: unknown, pricing: Any): Any {
  const out: Any = { ...(plain(raw) ?? {}) };
  out["live_listing"] = { ...(plain(out["live_listing"]) ?? {}), pricing_settings: pricing };
  return out;
}

/**
 * CAMPOS DINÂMICOS DO ANÚNCIO (16/12/2026, decisão do titular): todo campo simples (sim/não, número, texto) que o
 * Airbnb expõe nos blocos de preços, disponibilidade, regras e controles de hóspedes vira linha editável no Dossiê
 * sozinho, sem cadastro; some sozinho quando o Airbnb deixa de expor. Ficam de fora: o que já tem linha própria, o
 * que é da ferramenta de preços (Preço Básico, fim de semana), moeda, identificadores e qualquer chave sensível.
 * O envio só aceita chave que EXISTE na leitura ao vivo do anúncio e é conferido no Airbnb depois (readback).
 */
export type DynamicBlock = "pricing" | "availability" | "booking" | "guest";
export type DynamicEdit = { block: DynamicBlock; key: string; value: string };
export type DynamicValue = boolean | number | string | null;
export type DynamicField = { block: DynamicBlock; key: string; value: DynamicValue };

const DYNAMIC_CLAIMED: Record<DynamicBlock, ReadonlySet<string>> = {
  pricing: new Set(["default_daily_price", "weekend_price", "guests_included", "price_per_extra_person", "currency", "listing_currency", "security_deposit", "cleaning_fee"]),
  availability: new Set(["default_min_nights", "default_max_nights", "booking_lead_time", "max_days_notice", "turnover_days"]),
  booking: new Set(["check_in_time_start", "check_in_time_end", "check_out_time", "instant_booking_allowed_category", "instant_book_welcome_message", "guest_controls", "cancellation_policy_settings"]),
  guest: new Set(["allows_children_as_host", "allows_infants_as_host", "allows_pets_as_host", "pet_capacity", "allows_events_as_host", "allows_smoking_as_host"]),
};
const DYNAMIC_KEY = /^[a-z][a-z0-9_]{1,60}$/;
const DYNAMIC_SENSITIVE = /(^|_)(id|ids|uuid|token|secret|password|passwd|pin|code|key|credential|wifi|lock|url|email|phone)(_|$)/;

/** Bloco de configurações (forma vigente: `pricing_setting`, `availability_rule`, `booking_setting`) de um bloco dinâmico. */
export function dynamicBlockOf(settings: unknown, block: DynamicBlock): Any | null {
  const root = plain(settings);
  if (!root) return null;
  if (block === "pricing") return plain(root["pricing_setting"]);
  if (block === "availability") return plain(root["availability_rule"]);
  const booking = plain(root["booking_setting"]);
  return block === "booking" ? booking : plain(booking?.["guest_controls"]);
}

const isDynamicScalar = (v: unknown): v is DynamicValue => v === null || typeof v === "boolean" || typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

/** A chave pode ser editada como campo dinâmico deste bloco? (existe no anúncio, é simples e não é reservada) */
export function isDynamicKey(blockObj: Any | null, block: DynamicBlock, key: string): boolean {
  return !!blockObj && DYNAMIC_KEY.test(key) && !DYNAMIC_CLAIMED[block].has(key) && !DYNAMIC_SENSITIVE.test(key)
    && Object.prototype.hasOwnProperty.call(blockObj, key) && isDynamicScalar(blockObj[key]);
}

/** Todos os campos dinâmicos do anúncio, na ordem dos blocos (pura). */
export function dynamicListingFields(settings: unknown): DynamicField[] {
  const out: DynamicField[] = [];
  for (const block of ["pricing", "availability", "booking", "guest"] as const) {
    const obj = dynamicBlockOf(settings, block);
    if (!obj) continue;
    for (const key of Object.keys(obj).sort()) if (isDynamicKey(obj, block, key)) out.push({ block, key, value: obj[key] as DynamicValue });
  }
  return out;
}

/** Converte o texto digitado para o tipo que o campo tem HOJE no anúncio; campo vazio no anúncio aceita o tipo que o texto indicar. */
export function coerceDynamic(current: unknown, draft: string): { ok: true; value: DynamicValue } | { ok: false; error: string } {
  const v = String(draft ?? "").trim();
  const num = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
  const okNum = Number.isFinite(num) && Math.abs(num) <= 1_000_000;
  if (typeof current === "boolean") return v === "true" || v === "false" ? { ok: true, value: v === "true" } : { ok: false, error: "Escolha Sim ou Não." };
  if (typeof current === "number") return okNum ? { ok: true, value: num } : { ok: false, error: "Informe um número." };
  if (v.length > 2000) return { ok: false, error: "Texto longo demais." };
  if (typeof current === "string") return { ok: true, value: v };
  if (v === "") return { ok: true, value: null };
  if (v === "true" || v === "false") return { ok: true, value: v === "true" };
  return { ok: true, value: okNum ? num : v };
}

const FEE_TYPE = /^[A-Z][A-Z0-9_]{2,60}$/;

const FEE_NAME: Record<string, string> = {
  PASS_THROUGH_CLEANING_FEE: "taxa de limpeza",
  PASS_THROUGH_SHORT_TERM_CLEANING_FEE: "taxa de limpeza para estadias curtas",
  PASS_THROUGH_PET_FEE: "taxa de pet",
  PASS_THROUGH_MANAGEMENT_FEE: "taxa de gestão",
  PASS_THROUGH_COMMUNITY_FEE: "taxa de condomínio",
  PASS_THROUGH_RESORT_FEE: "taxa de resort",
  PASS_THROUGH_LINEN_FEE: "taxa de roupa de cama",
  PASS_THROUGH_SECURITY_DEPOSIT: "caução",
};

/**
 * Aplica as edições sobre as taxas que o anúncio JÁ tem (pura). Só a taxa editada muda; as demais voltam idênticas.
 * `amount: 0` remove. Taxa de pet exige pets aceitos (o Airbnb recusa o bloco inteiro sem isso) e "por animal" só
 * existe para ela.
 */
export function applyFeeEdits(current: unknown, edits: FeeEdit[], petsAllowed: boolean): { fees: Any[]; errors: string[] } {
  const fees: Any[] = (Array.isArray(current) ? current : []).filter((f) => plain(f)).map((f) => ({ ...(f as Any) }));
  const errors: string[] = [];
  for (const e of edits) {
    const idx = fees.findIndex((f) => f["fee_type"] === e.fee_type);
    // Taxa sem cadastro só é aceita quando o anúncio JÁ a tem (tipo novo do Airbnb, descoberto sozinho).
    const name = FEE_NAME[e.fee_type] ?? (idx >= 0 && FEE_TYPE.test(e.fee_type) ? "taxa" : null);
    if (!name) { errors.push(`Taxa desconhecida: ${e.fee_type}.`); continue; }
    const prev: Any | null = idx >= 0 ? fees[idx]! : null;
    if (e.amount === 0) { if (idx >= 0) fees.splice(idx, 1); continue; }
    if (!prev && e.amount === undefined) { errors.push(`Informe primeiro o valor da ${name}.`); continue; }
    const next: Any = {
      offline: false,
      amount_type: "flat",
      charge_type: e.fee_type === PET_FEE_TYPE ? "PER_PET" : "PER_GROUP",
      charge_period: "PER_BOOKING",
      ...(prev ?? {}),
      fee_type: e.fee_type,
    };
    if (e.amount !== undefined) next["amount"] = e.amount;
    if (e.amount_type) next["amount_type"] = e.amount_type;
    if (e.charge_period) next["charge_period"] = e.charge_period;
    if (e.charge_type) next["charge_type"] = e.charge_type;
    const amount = next["amount"];
    if (!Number.isInteger(amount) || amount < 1 || amount > (next["amount_type"] === "percent" ? 100 : 100000)) {
      errors.push(`Valor inválido para a ${name}: use um número inteiro${next["amount_type"] === "percent" ? " de 1 a 100" : ""} (0 remove a taxa).`);
      continue;
    }
    if (next["charge_type"] === "PER_PET" && e.fee_type !== PET_FEE_TYPE) { errors.push(`"Por animal" só vale para a taxa de pet.`); continue; }
    if (e.fee_type === PET_FEE_TYPE && !petsAllowed) { errors.push("O anúncio não aceita animais: libere \"Animais de estimação\" antes de cobrar a taxa de pet."); continue; }
    if (idx >= 0) fees[idx] = next;
    else fees.push(next);
  }
  return { fees, errors };
}

const AVAILABILITY_KEYS = [
  "booking_lead_time", "max_days_notice", "allow_rtb_beyond_max_days_notice", "allow_rtb_below_booking_lead_time",
  "default_min_nights", "default_max_nights", "allow_rtb_above_max_nights", "day_of_week_check_in", "day_of_week_check_out",
  "seasonal_min_nights", "turnover_days",
] as const;

export function buildWriteback(args: { channelId: string; mappingId: string; listingId?: string | null; current: Any; patch: ListingPatch }): BuildResult {
  const { channelId, mappingId, current, patch } = args;
  const requests: WritebackRequest[] = [];
  const errors: string[] = [];
  const cur = current ?? {};
  const bs: Any = cur.booking_setting ?? {};

  // ---- campos dinâmicos: só chaves que o anúncio expõe, convertidas para o tipo que têm lá
  const dyn: Record<DynamicBlock, Any> = { pricing: {}, availability: {}, booking: {}, guest: {} };
  for (const e of patch.dynamic ?? []) {
    const obj = dynamicBlockOf(cur, e.block);
    if (!isDynamicKey(obj, e.block, e.key)) { errors.push("Este campo não existe mais no anúncio. Atualize a página."); continue; }
    const c = coerceDynamic(obj![e.key], e.value);
    if (!c.ok) { errors.push(c.error); continue; }
    if (!sameValue(c.value, obj![e.key])) dyn[e.block][e.key] = c.value;
  }

  // ---- booking settings
  const data: Any = { ...dyn.booking };
  const wants = Object.keys(dyn.booking).length > 0 || Object.keys(dyn.guest).length > 0 ||
    patch.checkin_time !== undefined || patch.checkin_time_max !== undefined || patch.checkout_time !== undefined ||
    patch.instant_booking !== undefined || patch.cancellation_category !== undefined || patch.guest_controls !== undefined ||
    patch.welcome_message !== undefined || patch.instant_booking_category !== undefined;
  if (wants) {
    for (const [key, field] of [["checkin_time", "check_in_time_start"], ["checkin_time_max", "check_in_time_end"], ["checkout_time", "check_out_time"]] as const) {
      const v = patch[key];
      if (v === undefined) continue;
      if (v === null || v === "") { errors.push(`${field}: não pode ficar em branco no Airbnb.`); continue; }
      const h = hourOf(v);
      if (!h.ok) { errors.push(`${field}: ${h.error}`); continue; }
      if (bs[field] == null || Number(bs[field]) !== Number(h.hour)) data[field] = field === "check_out_time" ? Number(h.hour) : h.hour;
    }
    if (patch.instant_booking === false) {
      errors.push("Reserva instantânea: pela conexão com o Airbnb só dá para escolher 'todos' ou 'hóspedes bem avaliados'; para desligar, altere direto no Airbnb.");
    } else if (patch.instant_booking === true && !bs.instant_booking_allowed_category) {
      data.instant_booking_allowed_category = "everyone";
    }
    if (patch.instant_booking_category !== undefined) {
      if (patch.instant_booking_category !== "everyone" && patch.instant_booking_category !== "well_reviewed_guests") errors.push("Reserva instantânea: escolha \"todos\" ou \"hóspedes bem avaliados\".");
      else if (bs.instant_booking_allowed_category !== patch.instant_booking_category) data.instant_booking_allowed_category = patch.instant_booking_category;
    }
    if (patch.welcome_message !== undefined) {
      const msg = String(patch.welcome_message).trim();
      if (msg.length > 2000) errors.push("Mensagem de reserva: texto longo demais.");
      else if (msg !== String(bs.instant_book_welcome_message ?? "").trim()) data.instant_book_welcome_message = msg;
    }
    if (patch.cancellation_category !== undefined) {
      if (!POLICY_LABEL[patch.cancellation_category]) errors.push(`Política de cancelamento desconhecida: ${patch.cancellation_category}.`);
      else if (bs.cancellation_policy_settings?.cancellation_policy_category !== patch.cancellation_category) data.cancellation_policy_settings = { ...(bs.cancellation_policy_settings ?? {}), cancellation_policy_category: patch.cancellation_category };
    }
    if (patch.guest_controls) {
      const gc: Any = {};
      for (const k of GUEST_KEYS) if (patch.guest_controls[k] !== undefined && patch.guest_controls[k] !== bs.guest_controls?.[k]) gc[k] = patch.guest_controls[k];
      if (Object.keys(gc).length) data.guest_controls = { ...(bs.guest_controls ?? {}), ...gc };
    }
    if (Object.keys(dyn.guest).length) data.guest_controls = { ...(bs.guest_controls ?? {}), ...(data.guest_controls ?? {}), ...dyn.guest };
    if (Object.keys(data).length) {
      const category = data.instant_booking_allowed_category ?? bs.instant_booking_allowed_category;
      if (!category) errors.push("Reserva instantânea: categoria atual desconhecida; sincronize o anúncio antes de enviar.");
      else {
        const body = { channel_rate_plan_id: mappingId, data: { instant_booking_allowed_category: category, ...data } };
        requests.push({
          operation: "listing_booking_settings",
          method: "PUT",
          path: `/channels/${channelId}/execute/update_booking_setting`,
          body,
          merge: { group: "booking_setting", values: body.data },
        });
      }
    }
  }

  // ---- availability
  if ((patch.availability && Object.keys(patch.availability).length) || Object.keys(dyn.availability).length) {
    // Security: only the known availability fields ever reach Channex or the saved listing.
    const EDIT_KEYS = ["default_min_nights", "default_max_nights", "booking_lead_time", "max_days_notice", "turnover_days"] as const;
    const a: Any = {};
    for (const k of EDIT_KEYS) if ((patch.availability as Any)?.[k] !== undefined) a[k] = (patch.availability as Any)[k];
    const oneOf = (v: unknown, list: readonly number[]) => typeof v === "number" && list.includes(v);
    const bad = [
      a.default_min_nights !== undefined && !inRange(a.default_min_nights, 1, 1125) && "estadia mínima",
      a.default_max_nights !== undefined && !inRange(a.default_max_nights, 1, 1125) && "estadia máxima",
      a.booking_lead_time !== undefined && !oneOf(a.booking_lead_time, LEAD_TIME_HOURS) && "antecedência",
      a.max_days_notice !== undefined && !oneOf(a.max_days_notice, MAX_DAYS_NOTICE) && "janela de reservas",
      a.turnover_days !== undefined && !oneOf(a.turnover_days, TURNOVER_DAYS) && "dias de preparação",
    ].filter(Boolean);
    const rule: Any = cur.availability_rule ?? {};
    // `turnover_days` às vezes vem como `{ days: n }`: compara e envia sempre o número.
    const turnover = (v: unknown) => (typeof v === "number" ? v : Number((v as Any)?.days));
    const same = (k: string, v: unknown) => (k === "turnover_days" ? turnover(rule[k]) === v : sameValue(v, rule[k]));
    if (bad.length) errors.push(`Valor fora do limite: ${bad.join(", ")}.`);
    else if ((Object.keys(a).length && Object.entries(a).some(([k, v]) => !same(k, v))) || Object.keys(dyn.availability).length) {
      // O pedido leva o bloco de disponibilidade INTEIRO do anúncio com só o campo editado trocado (a Channex exige
      // antecedência, janela, estadia máxima e preparação em todo envio; o que faltasse poderia ser zerado, como
      // aconteceu com as taxas em 15/12/2026). As noites mínimas por data voltam exatamente como estão.
      const full: Any = {};
      for (const k of AVAILABILITY_KEYS) if (rule[k] !== undefined && rule[k] !== null) full[k] = k === "turnover_days" ? turnover(rule[k]) : rule[k];
      Object.assign(full, a, dyn.availability);
      requests.push({
        operation: "listing_availability_settings",
        method: "PUT",
        path: `/channels/${channelId}/mappings/${mappingId}/availability_settings`,
        body: { availability_settings: full },
        merge: { group: "availability_rule", values: full },
      });
    }
  }

  // ---- pricing (exige o aval explícito de quem chama)
  const cp: Any = cur.pricing_setting ?? {};
  /** Bloco de preços INTEIRO do anúncio com as trocas pedidas (o PUT substitui tudo; o que faltar é apagado). */
  const pricingBlock = (changes: Any, fees?: Any[]): { out: Any; bad: string[] } => {
    const p: Any = { ...cp, ...changes };
    // A Channex devolve a moeda do anúncio em `listing_currency`, mas o envio pede `currency` (15/12/2026: sem
    // isto todo alinhamento do Preço Básico abortava com "moeda" e a Fase 39 nunca escreveu nada).
    const currency = p.currency ?? p.listing_currency;
    // Piso confirmado pelo Airbnb em BRL; zero significa sem taxa e outras moedas não são presumidas.
    const extra = Number(p.price_per_extra_person ?? 0);
    const out: Any = {
      currency,
      default_daily_price: p.default_daily_price,
      guests_included: p.guests_included,
      price_per_extra_person: currency === "BRL" && Number.isFinite(extra) && extra > 0 && extra < 29 ? 29 : (p.price_per_extra_person ?? 0),
    };
    if (p.weekend_price != null) out.weekend_price = p.weekend_price;
    // O PUT de `pricing_settings` SUBSTITUI o bloco inteiro no Airbnb: o que não for reenviado é apagado
    // (incidente de 15/12/2026: o alinhamento do Preço Básico zerou taxa de limpeza e de pet de todos os anúncios).
    // Tudo o que o anúncio já tem volta no mesmo pedido, sem alteração.
    Object.assign(out, preservedPricing(fees ? { ...cp, standard_fees: fees } : cp, bs));
    // Última taxa removida pelo usuário: a lista vai vazia, explícita.
    if (fees && !out.standard_fees) out.standard_fees = [];
    const bad: string[] = [];
    if (!currency) bad.push("moeda");
    if (!inRange(out.default_daily_price, 10, 100000)) bad.push("diária base (10 a 100.000)");
    if (out.weekend_price != null && !inRange(out.weekend_price, 10, 100000)) bad.push("diária de fim de semana (10 a 100.000)");
    if (!inRange(out.guests_included, 1, 100)) bad.push("hóspedes incluídos (mínimo 1)");
    if (!(out.price_per_extra_person === 0 || inRange(out.price_per_extra_person, 5, 300))) bad.push("valor por hóspede extra (0 ou 5 a 300)");
    return { out, bad };
  };
  if (patch.pricing && Object.keys(patch.pricing).length) {
    const { out, bad } = pricingBlock(patch.pricing);
    if (bad.length) errors.push(`Preço fora do limite: ${bad.join(", ")}.`);
    else
      requests.push({
        operation: "listing_pricing_settings",
        method: "PUT",
        path: `/channels/${channelId}/mappings/${mappingId}/pricing_settings`,
        body: { pricing_settings: out },
        merge: { group: "pricing_setting", values: out },
        isPricing: true,
      });
  }

  // ---- taxas e hóspedes incluídos (Dossiê): mesmo bloco, sem tocar em Preço Básico nem em diária
  const feeEdits = patch.fees ?? [];
  const guestEdit: Any = {};
  for (const k of ["guests_included", "price_per_extra_person"] as const) {
    const v = patch.extra_guest?.[k];
    if (v !== undefined) guestEdit[k] = v;
  }
  const dynPricing = Object.keys(dyn.pricing).length > 0;
  if (feeEdits.length || Object.keys(guestEdit).length || dynPricing) {
    const applied = feeEdits.length ? applyFeeEdits(cp.standard_fees, feeEdits, bs?.guest_controls?.allows_pets_as_host === true) : null;
    const before = preservedPricing(cp, bs)["standard_fees"] ?? [];
    const { out, bad } = pricingBlock(guestEdit, applied?.fees);
    Object.assign(out, dyn.pricing);
    const feesChanged = applied ? !sameValue(out.standard_fees ?? [], before) : false;
    const guestChanged = Object.entries(guestEdit).some(([k, v]) => Number(cp[k] ?? 0) !== v);
    if (applied?.errors.length) errors.push(...applied.errors);
    else if (bad.length) errors.push(`Valor fora do limite: ${bad.join(", ")}.`);
    else if (feesChanged || guestChanged || dynPricing)
      requests.push({
        operation: "listing_fee_settings",
        method: "PUT",
        path: `/channels/${channelId}/mappings/${mappingId}/pricing_settings`,
        body: { pricing_settings: out },
        merge: { group: "pricing_setting", values: out },
      });
  }

  // ---- publicar / despublicar
  // O canal tem vários anúncios: `listing_id` é obrigatório nos dois pedidos (documentação oficial). Sem ele nada sai.
  const listingId = String(args.listingId ?? "").trim();
  if (patch.published !== undefined && !listingId) {
    errors.push("Não encontramos o código deste anúncio no Airbnb. Nada foi alterado.");
  } else if (patch.published !== undefined) {
    requests.push({
      operation: patch.published ? "listing_publish" : "listing_unpublish",
      method: "PUT",
      path: `/channels/${channelId}/execute/${patch.published ? "publish" : "unpublish"}`,
      // Motivo só quando informado: os valores aceitos vêm do Airbnb e, sem motivo, vale o padrão oficial.
      body: patch.published
        ? { listing_id: listingId }
        : { listing_id: listingId, ...(patch.unpublish_reason ? { deactivation_reason: patch.unpublish_reason } : {}), deactivation_details: "Alterado pelo ConciergeIA" },
      merge: { group: null, values: {} },
    });
  }
  return { requests, errors };
}

/** O pedido mexe no bloco de regras do anúncio (horários, política, reserva instantânea, controles, mensagem)? */
export function changesBooking(patch: ListingPatch): boolean {
  const keys = ["checkin_time", "checkin_time_max", "checkout_time", "instant_booking", "instant_booking_category", "cancellation_category", "guest_controls", "welcome_message"] as const;
  return keys.some((k) => patch[k] !== undefined) || (patch.dynamic ?? []).some((d) => d.block === "booking" || d.block === "guest");
}

/** Mesmo valor nas duas formas que o Airbnb usa: "15", 15 e "15:00"; texto com espaços; preparação como `{ days }`. */
const comparable = (v: unknown): unknown => {
  if (typeof v === "string") return /^\d+(:00)?$/.test(v.trim()) ? Number.parseInt(v, 10) : v.trim();
  const o = plain(v);
  return o && Object.keys(o).length === 1 && "days" in o ? o["days"] : v;
};

/**
 * Chaves que o pedido MUDOU e que o Airbnb não mostra depois do envio (pura). O que só foi reenviado igual não conta,
 * e dentro de política e controles de hóspedes cada chave é conferida sozinha (a releitura não traz todas as da cópia).
 */
export function unconfirmedKeys(before: Any | null | undefined, sent: Any, after: Any | null | undefined): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(sent)) {
    const prev = before?.[k];
    const now = after?.[k];
    if (plain(v) && !("days" in v)) out.push(...unconfirmedKeys(plain(prev), v, plain(now)).map((x) => `${k}.${x}`));
    else if (!sameValue(comparable(v), comparable(prev)) && !sameValue(comparable(v), comparable(now))) out.push(k);
  }
  return out;
}

/** Campos do imóvel que são enviados ao Airbnb quando alguém os altera no sistema. */
export function diffBidirectional(before: Any | null | undefined, after: Any): ListingPatch {
  const patch: ListingPatch = {};
  const b = before ?? {};
  const changed = (k: string) => after[k] !== undefined && after[k] !== null && String(after[k]) !== String(b[k] ?? "");
  const hh = (v: unknown) => String(v ?? "").slice(0, 5);
  if (changed("checkin_time") && hh(after.checkin_time) !== hh(b.checkin_time)) patch.checkin_time = hh(after.checkin_time);
  if (changed("checkin_time_max") && hh(after.checkin_time_max) !== hh(b.checkin_time_max)) patch.checkin_time_max = hh(after.checkin_time_max);
  if (changed("checkout_time") && hh(after.checkout_time) !== hh(b.checkout_time)) patch.checkout_time = hh(after.checkout_time);
  if (changed("airbnb_cancellation_category")) patch.cancellation_category = String(after.airbnb_cancellation_category);
  if (after.airbnb_instant_booking === true && b.airbnb_instant_booking !== true) patch.instant_booking = true;
  return patch;
}

const LIVE_GROUP = { booking_setting: "booking_settings", pricing_setting: "pricing_settings", availability_rule: "availability_rules" } as const;

/** Mescla o que foi enviado em `raw_settings` (reflexo imediato no banco), inclusive na leitura ao vivo guardada. */
export function mergeIntoSettings(settings: Any, req: WritebackRequest): Any {
  const g = req.merge.group;
  if (!g) return settings;
  const next = { ...(settings ?? {}) };
  next[g] = { ...(next[g] ?? {}), ...req.merge.values };
  const live = plain(next["live_listing"]);
  const lg = LIVE_GROUP[g];
  if (live && plain(live[lg])) next["live_listing"] = { ...live, [lg]: { ...(live[lg] as Any), ...req.merge.values } };
  return next;
}
