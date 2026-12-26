import { dynamicBlockOf, dynamicListingFields, effectiveListingSettings, isDynamicKey, LEAD_TIME_HOURS, MAX_DAYS_NOTICE, type DynamicBlock, type DynamicField, type FeeChargePeriod, type FeeChargeType, type ListingPatch } from "@/lib/listing-writeback";

type Option = { value: string; label: string };

/** Editable projections of raw_settings, never independent property copies. */
export const PLAYBOOK_LISTING_FIELDS = [
  { key: "animais_de_estimacao", label: "Animais de estimação", group: "guest_controls", setting: "allows_pets_as_host", kind: "boolean" },
  { key: "criancas_permitidas", label: "Crianças", group: "guest_controls", setting: "allows_children_as_host", kind: "boolean" },
  { key: "bebes_permitidos", label: "Bebês", group: "guest_controls", setting: "allows_infants_as_host", kind: "boolean" },
  { key: "fumar", label: "Fumar", group: "guest_controls", setting: "allows_smoking_as_host", kind: "boolean" },
  { key: "festas_e_eventos", label: "Festas e eventos", group: "guest_controls", setting: "allows_events_as_host", kind: "boolean" },
  // Limites (Fase 55): animais 0 a 1000; estadia 1 a 1125 noites (1125 é o máximo do Airbnb e o valor padrão de vários
  // anúncios). São os mesmos que `buildWriteback` confere antes de enviar.
  { key: "limite_de_pets", label: "Máximo de animais de estimação", group: "guest_controls", setting: "pet_capacity", kind: "integer", min: 0, max: 1000 },
  { key: "estadia_minima", label: "Estadia mínima (noites)", group: "availability", setting: "default_min_nights", kind: "integer", min: 1, max: 1125 },
  { key: "estadia_maxima", label: "Estadia máxima (noites)", group: "availability", setting: "default_max_nights", kind: "integer", min: 1, max: 1125 },
] as const;

/** Opções das regras sim/não do anúncio (animais, crianças, bebês, fumar, festas). */
export const LISTING_BOOL_OPTIONS: Option[] = [{ value: "true", label: "Permitido" }, { value: "false", label: "Não permitido" }];
/** Opções dos campos sim/não descobertos sozinhos no anúncio. */
export const DYNAMIC_BOOL_OPTIONS: Option[] = [{ value: "true", label: "Sim" }, { value: "false", label: "Não" }];

/** Teto dos valores em dinheiro editados no Dossiê (mesmo da validação do envio). */
const MONEY_MAX = 100000;

/**
 * Demais dados do anúncio que o Airbnb aceita receber (15/12/2026): taxas, caução, hóspedes incluídos, preparação
 * entre reservas, antecedência, janela e reserva instantânea. Preço Básico e diárias NÃO entram: são da ferramenta
 * de preços. `money` e `integer` são números inteiros; `choice` tem lista fechada; `text` é texto livre.
 */
export type ListingExtraField = { key: string; label: string; obs: string } & (
  | { kind: "money"; source: "fee"; fee: string }
  | { kind: "choice"; source: "fee"; fee: string; attr: "charge_period" | "charge_type"; options: Option[] }
  | { kind: "money" | "integer"; source: "pricing"; setting: "guests_included" | "price_per_extra_person" }
  | { kind: "choice"; source: "availability"; setting: "turnover_days" | "booking_lead_time" | "max_days_notice"; options: Option[] }
  | { kind: "choice"; source: "booking"; setting: "instant_booking_allowed_category"; options: Option[] }
  | { kind: "text"; source: "booking"; setting: "instant_book_welcome_message" }
);

const FEE_OBS = "Valor cobrado pelo anúncio no Airbnb. Editar aqui altera o anúncio; 0 remove a taxa. A IA deve informar só o que está escrito.";
/** Texto da antecedência mínima, recebida em HORAS. */
export const leadTimeLabel = (h: number) => (h === 0 ? "Sem antecedência (mesmo dia)" : h < 24 ? `${h} hora${h > 1 ? "s" : ""}` : h === 24 ? "1 dia" : `${h / 24} dias`);
const windowLabel = (d: number) => (d === -1 ? "Sem limite" : d === 0 ? "Fechado para novas reservas" : d === 365 ? "12 meses" : `${d / 30} ${d === 30 ? "mês" : "meses"}`);

export const PLAYBOOK_LISTING_EXTRA_FIELDS: ListingExtraField[] = [
  { key: "taxa_de_limpeza", label: "Taxa de limpeza", kind: "money", source: "fee", fee: "PASS_THROUGH_CLEANING_FEE", obs: FEE_OBS },
  { key: "taxa_de_limpeza_curta", label: "Taxa de limpeza para estadias curtas", kind: "money", source: "fee", fee: "PASS_THROUGH_SHORT_TERM_CLEANING_FEE", obs: FEE_OBS },
  { key: "taxa_pet", label: "Taxa de pet", kind: "money", source: "fee", fee: "PASS_THROUGH_PET_FEE", obs: `${FEE_OBS} Só pode ser cobrada com "Animais de estimação" permitidos.` },
  {
    key: "taxa_pet_periodo", label: "Taxa de pet: cobrança", kind: "choice", source: "fee", fee: "PASS_THROUGH_PET_FEE", attr: "charge_period",
    options: [{ value: "PER_BOOKING", label: "Por reserva" }, { value: "PER_NIGHT", label: "Por noite" }],
    obs: "Se a taxa de pet é cobrada uma vez na reserva ou a cada noite.",
  },
  {
    key: "taxa_pet_base", label: "Taxa de pet: por animal ou por grupo", kind: "choice", source: "fee", fee: "PASS_THROUGH_PET_FEE", attr: "charge_type",
    options: [{ value: "PER_PET", label: "Por animal" }, { value: "PER_GROUP", label: "Uma vez para todos os animais" }],
    obs: "Se a taxa de pet é multiplicada pela quantidade de animais.",
  },
  { key: "taxa_de_gestao", label: "Taxa de gestão", kind: "money", source: "fee", fee: "PASS_THROUGH_MANAGEMENT_FEE", obs: FEE_OBS },
  { key: "taxa_de_condominio", label: "Taxa comunitária / condomínio", kind: "money", source: "fee", fee: "PASS_THROUGH_COMMUNITY_FEE", obs: FEE_OBS },
  { key: "taxa_de_resort", label: "Taxa de resort", kind: "money", source: "fee", fee: "PASS_THROUGH_RESORT_FEE", obs: FEE_OBS },
  { key: "taxa_de_roupa_de_cama", label: "Taxa de roupa de cama", kind: "money", source: "fee", fee: "PASS_THROUGH_LINEN_FEE", obs: FEE_OBS },
  { key: "caucao", label: "Caução", kind: "money", source: "fee", fee: "PASS_THROUGH_SECURITY_DEPOSIT", obs: "Caução (depósito de segurança) do anúncio. Editar aqui altera o anúncio; 0 remove." },
  { key: "hospedes_incluidos", label: "Hóspedes incluídos na diária", kind: "integer", source: "pricing", setting: "guests_included", obs: "Quantos hóspedes cabem na diária sem cobrança adicional. Editar aqui altera o anúncio." },
  { key: "valor_por_hospede_extra", label: "Valor por hóspede adicional (por noite)", kind: "money", source: "pricing", setting: "price_per_extra_person", obs: "Cobrado por noite para cada hóspede além dos incluídos; 0 = sem cobrança. Em reais, o Airbnb só aceita a partir de R$ 29." },
  {
    key: "preparacao_entre_reservas", label: "Dias de preparação entre reservas", kind: "choice", source: "availability", setting: "turnover_days",
    options: [{ value: "0", label: "Nenhum" }, { value: "1", label: "1 dia antes e depois" }, { value: "2", label: "2 dias antes e depois" }],
    obs: "Dias que o Airbnb bloqueia sozinho antes e depois de cada reserva.",
  },
  {
    key: "antecedencia_minima", label: "Antecedência mínima para reservar", kind: "choice", source: "availability", setting: "booking_lead_time",
    options: LEAD_TIME_HOURS.map((h) => ({ value: String(h), label: leadTimeLabel(h) })),
    obs: "Quanto tempo antes da chegada o hóspede precisa reservar.",
  },
  {
    key: "janela_de_reservas", label: "Reservas abertas até", kind: "choice", source: "availability", setting: "max_days_notice",
    options: MAX_DAYS_NOTICE.map((d) => ({ value: String(d), label: windowLabel(d) })),
    obs: "Até quanto tempo no futuro o calendário aceita reservas.",
  },
  {
    key: "reserva_instantanea_para", label: "Reserva instantânea", kind: "choice", source: "booking", setting: "instant_booking_allowed_category",
    options: [{ value: "everyone", label: "Para todos os hóspedes" }, { value: "well_reviewed_guests", label: "Só hóspedes bem avaliados" }],
    obs: "Quem pode reservar na hora; os demais enviam pedido de reserva.",
  },
  { key: "mensagem_de_reserva", label: "Mensagem de reserva", kind: "text", source: "booking", setting: "instant_book_welcome_message", obs: "Mensagem que o hóspede lê e responde antes de confirmar a reserva. Editar aqui altera o anúncio." },
];

/** Linhas antigas (somente leitura) que as linhas editáveis acima substituem na tela. */
export const LISTING_EXTRA_REPLACES = ["taxa_hospede_adicional"] as const;

export function listingField(rowId: string) {
  return PLAYBOOK_LISTING_FIELDS.find((f) => `f:${f.key}` === rowId) ?? listingExtraField(rowId) ?? dynamicListingRow(rowId) ?? undefined;
}

/**
 * LINHAS DINÂMICAS DO ANÚNCIO (16/12/2026): campo ou taxa que o Airbnb expõe e que não tem linha cadastrada vira
 * linha editável sozinha, e some sozinha quando o Airbnb deixa de expor. O id carrega tudo o que o envio precisa:
 * `f:anuncio_campo__<bloco>__<chave>` e `f:anuncio_taxa__<tipo em minúsculas>`. A regra do que entra vive em
 * `dynamicListingFields` (`listing-writeback.ts`).
 */
const DYN_FIELD_PREFIX = "f:anuncio_campo__";
const DYN_FEE_PREFIX = "f:anuncio_taxa__";
const DYN_BLOCKS: readonly DynamicBlock[] = ["pricing", "availability", "booking", "guest"];
export type DynamicRowRef = { kind: "dynamic"; block: DynamicBlock; key: string } | { kind: "dynamic_fee"; fee: string };

export const dynamicFieldRowId = (f: { block: DynamicBlock; key: string }) => `${DYN_FIELD_PREFIX}${f.block}__${f.key}`;
export const dynamicFeeRowId = (feeType: string) => `${DYN_FEE_PREFIX}${feeType.toLowerCase()}`;

export function dynamicListingRow(rowId: string): DynamicRowRef | null {
  if (rowId.startsWith(DYN_FEE_PREFIX)) {
    const fee = rowId.slice(DYN_FEE_PREFIX.length).toUpperCase();
    return /^[A-Z][A-Z0-9_]{2,60}$/.test(fee) ? { kind: "dynamic_fee", fee } : null;
  }
  if (!rowId.startsWith(DYN_FIELD_PREFIX)) return null;
  const [block, ...rest] = rowId.slice(DYN_FIELD_PREFIX.length).split("__");
  const key = rest.join("__");
  return DYN_BLOCKS.includes(block as DynamicBlock) && /^[a-z][a-z0-9_]{1,60}$/.test(key) ? { kind: "dynamic", block: block as DynamicBlock, key } : null;
}

const CATALOGED_FEES = (): Set<string> => new Set(PLAYBOOK_LISTING_EXTRA_FIELDS.flatMap((f) => (f.source === "fee" ? [f.fee] : [])));

/** Taxas que o anúncio tem e que não têm linha cadastrada (tipo novo do Airbnb). */
export function dynamicListingFees(settings: unknown): Array<Record<string, unknown>> {
  const fees = asObject(asObject(settings)?.["pricing_setting"])?.["standard_fees"];
  const known = CATALOGED_FEES();
  return (Array.isArray(fees) ? fees : []).flatMap((f) => {
    const fee = asObject(f);
    const type = fee?.["fee_type"];
    return fee && typeof type === "string" && /^[A-Z][A-Z0-9_]{2,60}$/.test(type) && !known.has(type) && typeof fee["amount"] === "number" && fee["amount"] > 0 ? [fee] : [];
  });
}

/** Rótulos em português dos campos que o Airbnb expõe hoje; campo novo sai com o próprio nome, legível. */
const DYN_LABEL: Record<string, string> = {
  allow_rtb_above_max_nights: "Aceitar pedidos acima da estadia máxima",
  allow_rtb_below_booking_lead_time: "Aceitar pedidos abaixo da antecedência mínima",
  allow_rtb_beyond_max_days_notice: "Aceitar pedidos além da janela de reservas",
  weekly_price_factor: "Fator do preço semanal (0,9 = 10% de desconto)",
  monthly_price_factor: "Fator do preço mensal (0,8 = 20% de desconto)",
  children_not_allowed_details: "Por que crianças não são aceitas",
  eligible_for_pass_through_taxes: "Pode repassar impostos",
  pass_through_taxes_collection_type: "Forma de cobrança dos impostos repassados",
  default_pass_through_taxes_collection_type: "Forma padrão de cobrança dos impostos repassados",
};
export function dynamicFieldLabel(key: string): string {
  const txt = key.replace(/_/g, " ").trim();
  return DYN_LABEL[key] ?? `${txt.charAt(0).toUpperCase()}${txt.slice(1)}`;
}
export function dynamicFeeLabel(feeType: string): string {
  const words = feeType.replace(/^PASS_THROUGH_/, "").replace(/_?FEE$/, "").toLowerCase().split("_").filter(Boolean).join(" ");
  return words ? `Taxa: ${words}` : "Taxa do anúncio";
}

export const DYN_FIELD_OBS = "Campo que o Airbnb expõe no anúncio, identificado automaticamente. Editar aqui altera o anúncio; o valor só vale depois de confirmado pelo Airbnb. A IA deve usar só como referência do que está configurado.";

/** Linhas dinâmicas prontas para a tela: `raw` é o valor para o editor, `text` o que aparece na linha. */
export type DynamicListingRow = { id: string; label: string; raw: string; text: string; edit: "bool" | "int" | "text"; obs: string; options?: Option[]; min?: number; max?: number };
export function dynamicListingRows(settings: unknown): DynamicListingRow[] {
  const out: DynamicListingRow[] = [];
  for (const f of dynamicListingFields(settings) as DynamicField[]) {
    const v = f.value;
    const raw = v === null ? "" : String(v);
    out.push({
      id: dynamicFieldRowId(f), label: dynamicFieldLabel(f.key), raw,
      text: typeof v === "boolean" ? (v ? "Sim" : "Não") : raw,
      edit: typeof v === "boolean" ? "bool" : "text", obs: DYN_FIELD_OBS,
      ...(typeof v === "boolean" ? { options: DYNAMIC_BOOL_OPTIONS } : {}),
    });
  }
  const pricing = asObject(asObject(settings)?.["pricing_setting"]);
  const currency = pricing?.["listing_currency"] ?? pricing?.["currency"];
  for (const fee of dynamicListingFees(settings)) {
    const type = String(fee["fee_type"]);
    const amount = Number(fee["amount"]);
    const period = fee["charge_period"] === "PER_NIGHT" ? "por noite" : "por reserva";
    out.push({
      id: dynamicFeeRowId(type), label: dynamicFeeLabel(type), raw: String(amount),
      text: fee["amount_type"] === "percent" ? `${amount}%` : `${brl(amount, currency)} ${period}`,
      edit: "int", obs: FEE_OBS, min: 0, max: MONEY_MAX,
    });
  }
  return out;
}

/**
 * Campo do anúncio que o Airbnb aceita receber e que está editável agora: fica SEMPRE na tela do Dossiê, mesmo vazio
 * ou zerado (decisão do titular, 16/12/2026). Os demais campos vazios seguem ocultos. Anúncio pausado ou sem edição
 * (`edit` nulo) não entra: uma linha vazia que não se pode preencher não ajuda ninguém.
 */
export function listingRowAlwaysVisible(row: { id: string; edit: unknown }): boolean {
  return !!row.edit && !!listingField(row.id);
}

/**
 * Limites do contador numérico de uma linha extra (Fase 55): taxas e caução 0 a 100.000; hóspedes incluídos 1 a 100 e
 * valor por hóspede adicional 0 a 300 (faixas que `buildWriteback` confere antes de enviar ao Airbnb).
 */
export function listingExtraLimits(field: ListingExtraField): { min: number; max: number } {
  if (field.source === "pricing") return field.setting === "guests_included" ? { min: 1, max: 100 } : { min: 0, max: 300 };
  return { min: 0, max: MONEY_MAX };
}

export function listingExtraField(rowId: string): ListingExtraField | undefined {
  return PLAYBOOK_LISTING_EXTRA_FIELDS.find((f) => `f:${f.key}` === rowId);
}

const feeOf = (settings: unknown, type: string): Record<string, unknown> | null => {
  const fees = asObject(asObject(settings)?.["pricing_setting"])?.["standard_fees"];
  const hit = Array.isArray(fees) ? fees.find((f) => asObject(f)?.["fee_type"] === type) : null;
  const fee = asObject(hit);
  return fee && typeof fee["amount"] === "number" && fee["amount"] > 0 ? fee : null;
};

/** Valor cru (para o editor) de uma linha extra: número em texto, código da opção ou o próprio texto. Sem dado ⇒ "". */
export function listingExtraRaw(settings: unknown, field: ListingExtraField): string {
  const root = asObject(settings);
  if (field.source === "fee") {
    const fee = feeOf(settings, field.fee);
    if (!fee) return "";
    if (field.kind === "money") return String(fee["amount"]);
    const def = field.attr === "charge_period" ? "PER_BOOKING" : "PER_GROUP";
    return typeof fee[field.attr] === "string" ? String(fee[field.attr]) : def;
  }
  const group = field.source === "pricing" ? "pricing_setting" : field.source === "availability" ? "availability_rule" : "booking_setting";
  let v = asObject(root?.[group])?.[field.setting];
  if (field.source === "availability" && field.setting === "turnover_days" && asObject(v)) v = asObject(v)?.["days"];
  if (field.kind === "text") return typeof v === "string" ? v : "";
  if (field.kind === "choice") return typeof v === "number" || typeof v === "string" ? String(v) : "";
  return typeof v === "number" && Number.isInteger(v) ? String(v) : "";
}

const brl = (n: number, currency: unknown) => {
  const txt = n.toFixed(2).replace(".", ",");
  const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "BRL";
  return code === "BRL" ? `R$ ${txt}` : `${code} ${txt}`;
};

/** Texto mostrado na linha (o cru vira "R$ 160,00 por reserva", o rótulo da opção etc.). */
export function listingExtraText(settings: unknown, field: ListingExtraField): string {
  const raw = listingExtraRaw(settings, field);
  if (!raw) return "";
  if (field.kind === "choice") return field.options.find((o) => o.value === raw)?.label ?? raw;
  if (field.kind === "text" || field.kind === "integer") return raw;
  const pricing = asObject(asObject(settings)?.["pricing_setting"]);
  const currency = pricing?.["listing_currency"] ?? pricing?.["currency"];
  if (field.source !== "fee") return Number(raw) === 0 ? "Sem cobrança" : brl(Number(raw), currency);
  const fee = feeOf(settings, field.fee);
  if (fee?.["amount_type"] === "percent") return `${raw}%`;
  const period = fee?.["charge_period"] === "PER_NIGHT" ? "por noite" : "por reserva";
  const base = fee?.["charge_type"] === "PER_PET" ? ", por animal" : fee?.["charge_type"] === "PER_PERSON" ? ", por hóspede" : "";
  return `${brl(Number(raw), currency)} ${period}${base}`;
}

function extraFieldPatch(field: ListingExtraField, draft: string): ListingPatch {
  if (field.kind === "text") return { welcome_message: draft.trim() };
  if (field.kind === "choice") {
    if (!field.options.some((o) => o.value === draft)) throw new Error("Escolha uma das opções.");
    if (field.source === "fee") {
      return { fees: [field.attr === "charge_period" ? { fee_type: field.fee, charge_period: draft as FeeChargePeriod } : { fee_type: field.fee, charge_type: draft as FeeChargeType }] };
    }
    if (field.source === "booking") return { instant_booking_category: draft as "everyone" | "well_reviewed_guests" };
    return { availability: { [field.setting]: Number(draft) } };
  }
  if (!/^\d+$/.test(draft)) throw new Error("Informe um número inteiro, sem centavos.");
  const value = Number(draft);
  const { min, max } = listingExtraLimits(field);
  if (field.source === "pricing" && field.setting === "guests_included" && value < 1) throw new Error("Informe pelo menos 1 hóspede.");
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Informe um número entre ${min} e ${max}.`);
  if (field.source === "fee") return { fees: [{ fee_type: field.fee, amount: value }] };
  return { extra_guest: { [field.setting]: value } };
}

/** Only public structured rules reach the browser; raw settings may contain secrets. */
export function dossierListingSettings(rawSettings: unknown) {
  // Configurações vigentes: a leitura ao vivo do Airbnb vale sobre a cópia da Channex.
  const settings = effectiveListingSettings(rawSettings);
  const guest: Record<string, boolean | number> = {};
  const availability: Record<string, boolean | number> = {};
  for (const field of PLAYBOOK_LISTING_FIELDS) {
    const value = listingFieldValue(settings, `f:${field.key}`);
    if (value === null) continue;
    (field.group === "guest_controls" ? guest : availability)[field.setting] = value;
  }
  // Só as chaves que as linhas editáveis mostram; nada do bruto (tokens, ids, Preço Básico) vai ao navegador.
  const booking: Record<string, unknown> = { guest_controls: guest };
  const pricing: Record<string, unknown> = {};
  const fees: Array<Record<string, unknown>> = [];
  for (const field of PLAYBOOK_LISTING_EXTRA_FIELDS) {
    const raw = listingExtraRaw(settings, field);
    if (!raw) continue;
    if (field.source === "fee") {
      const fee = feeOf(settings, field.fee);
      if (fee && !fees.some((f) => f["fee_type"] === field.fee)) {
        fees.push({ fee_type: field.fee, amount: fee["amount"], amount_type: fee["amount_type"] ?? "flat", charge_period: fee["charge_period"] ?? "PER_BOOKING", charge_type: fee["charge_type"] ?? "PER_GROUP" });
      }
    } else if (field.source === "pricing") pricing[field.setting] = Number(raw);
    else if (field.source === "availability") availability[field.setting] = Number(raw);
    else booking[field.setting] = raw;
  }
  for (const fee of dynamicListingFees(settings)) {
    fees.push({ fee_type: fee["fee_type"], amount: fee["amount"], amount_type: fee["amount_type"] ?? "flat", charge_period: fee["charge_period"] ?? "PER_BOOKING", charge_type: fee["charge_type"] ?? "PER_GROUP" });
  }
  // Campos descobertos sozinhos: só valores simples, de chaves não sensíveis (filtro de `isDynamicKey`).
  for (const block of DYN_BLOCKS) {
    const obj = dynamicBlockOf(settings, block);
    if (!obj) continue;
    const target = block === "pricing" ? pricing : block === "availability" ? availability : block === "booking" ? booking : guest;
    for (const key of Object.keys(obj)) if (isDynamicKey(obj, block, key)) (target as Record<string, unknown>)[key] = obj[key];
  }
  if (fees.length) pricing["standard_fees"] = fees;
  if (Object.keys(pricing).length) {
    const p = asObject(asObject(settings)?.["pricing_setting"]);
    const currency = p?.["listing_currency"] ?? p?.["currency"];
    if (typeof currency === "string") pricing["listing_currency"] = currency;
  }
  return { booking_setting: booking, availability_rule: availability, ...(Object.keys(pricing).length ? { pricing_setting: pricing } : {}) };
}

/** Objeto simples ou `null`: payload incompleto (ausente, nulo, texto, lista) nunca quebra a leitura do Dossiê. */
const asObject = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function listingFieldValue(settings: unknown, rowId: string): boolean | number | null {
  const field = PLAYBOOK_LISTING_FIELDS.find((f) => `f:${f.key}` === rowId);
  if (!field) return null;
  const root = asObject(settings);
  if (!root) return null;
  const group = field.group === "guest_controls"
    ? asObject(asObject(root["booking_setting"])?.["guest_controls"])
    : asObject(root["availability_rule"]);
  const value = group?.[field.setting];
  return field.kind === "boolean" ? (typeof value === "boolean" ? value : null) : (typeof value === "number" && Number.isInteger(value) ? value : null);
}

/** One explicitly chosen setting only: no interpretation of house-rule prose. */
export function listingFieldPatch(rowId: string, draft: string): ListingPatch {
  const dyn = dynamicListingRow(rowId);
  if (dyn?.kind === "dynamic") return { dynamic: [{ block: dyn.block, key: dyn.key, value: draft }] };
  if (dyn?.kind === "dynamic_fee") {
    if (!/^\d+$/.test(draft)) throw new Error("Informe um número inteiro, sem centavos.");
    const amount = Number(draft);
    if (!Number.isSafeInteger(amount) || amount > MONEY_MAX) throw new Error(`Informe um número entre 0 e ${MONEY_MAX}.`);
    return { fees: [{ fee_type: dyn.fee, amount }] };
  }
  const extra = listingExtraField(rowId);
  if (extra && !PLAYBOOK_LISTING_FIELDS.some((f) => `f:${f.key}` === rowId)) return extraFieldPatch(extra, draft);
  const field = PLAYBOOK_LISTING_FIELDS.find((f) => `f:${f.key}` === rowId);
  if (!field) throw new Error("Campo do anúncio desconhecido.");
  let value: boolean | number;
  if (field.kind === "boolean") {
    if (draft !== "true" && draft !== "false") throw new Error("Escolha Permitido ou Não permitido.");
    value = draft === "true";
  } else {
    if (!/^\d+$/.test(draft)) throw new Error("Informe um número inteiro.");
    value = Number(draft);
    // Estadia: 1 a 1125 noites (1125 é o máximo do Airbnb e o valor padrão de vários anúncios; o teto antigo de
    // 1000 impedia regravar o próprio valor do canal). Animais: 0 a 1000. Limites declarados no próprio campo.
    const [minimum, maximum] = "min" in field ? [field.min, field.max] : [0, 1000];
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
      throw new Error(`Informe um número entre ${minimum} e ${maximum}.`);
  }
  return field.group === "guest_controls" ? { guest_controls: { [field.setting]: value } } : { availability: { [field.setting]: value } };
}