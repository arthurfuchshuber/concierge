/**
 * PROJEÇÕES DA API DE LEITURA v1 (17/12/2026). Puras: recebem a linha lida do banco e devolvem só o que a chave
 * pode ver. Nenhuma função aqui conhece coluna de acesso (senhas de porta, portão, Wi-Fi, PIN): essas colunas
 * não entram nem na consulta (`*_COLUMNS`), então não há o que vazar.
 *
 * Valores só saem com o escopo `finance:read`; sem ele o bloco `financial` nem existe na resposta.
 */
import { cardBillState, reportedBalanceOf, storedBillOf, todayInBrazil, usedLimitOf } from "@/lib/bank-card-bill";
import { forecastOf } from "@/lib/bank-card-forecast";


/** Colunas de `properties` que a API lê. NUNCA incluir colunas de acesso (D9) nem contato do anfitrião. */
export const PROPERTY_COLUMNS =
  "id, name, city, state, country, checkin_time, checkout_time, airbnb_guest_count, airbnb_bedroom_count, airbnb_bed_count, airbnb_bathroom_count, activated_at, updated_at, owner_contact_id, airbnb_rating";
/** Valores da limpeza cadastrados no imóvel (centavos): só lidos quando a chave tem `finance:read`. */
export const PROPERTY_FINANCE_COLUMNS = "cleaning_price_normal_cents, cleaning_price_full_cents";

/** Colunas de acesso e segredo: um teste garante que nenhuma projeção da API as toca. */
export const FORBIDDEN_PROPERTY_COLUMNS = [
  "lock_code",
  "gate_code",
  "wifi_password",
  "wifi_ssid",
  "pin_code",
  "access_codes_pin",
  "lock_instructions",
  "gate_instructions",
  "checkin_instructions",
  "host_phone",
  "portaria_email",
] as const;

export const RESERVATION_COLUMNS =
  "id, property_id, source, status, checkin_date, checkout_date, ota_name, occupancy, guest_contacts, created_at, updated_at";
export const RESERVATION_FINANCE_COLUMNS =
  "amount, currency, net_total, cleaning_fee, ota_commission, cohost_payout, cohost_payout_estimate, cohost_estimate_basis, payout_meta:raw_payload->meta, payout_meta_attrs:raw_payload->attributes->meta";

export const CLEANING_COLUMNS =
  "id, property_id, reservation_id, kind, status, done_at, concluded_at, cleaning_type, assigned_provider_id, manual, manual_date, manual_cleaning_type, updated_at";
export const CLEANING_FINANCE_COLUMNS = "cleaning_price_cents, cleaning_price_override_cents";

type Row = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const int = (v: unknown): number => Math.max(0, Math.trunc(num(v) ?? 0));
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

/** Rótulos internos de quem administra o anúncio (sem e-mail, telefone ou documento). */
export type PropertyHosts = { host_label: string | null; cohost_label: string | null };

/**
 * Vínculos do imóvel (Fase 50, 18/12/2026): proprietário cadastrado, prestador de limpeza vinculado e taxa de
 * limpeza cobrada do hóspede no anúncio. Só id e nome: documento, telefone, banco e Pix nunca saem.
 */
export type PropertyLinks = {
  owner_label: string | null;
  provider_id: string | null;
  provider_label: string | null;
  /** Taxa de limpeza do anúncio (`PASS_THROUGH_CLEANING_FEE`), em reais. */
  guest_cleaning_fee: number | null;
  /** Anúncios da casa, cada um com a própria nota: o principal primeiro, depois os gêmeos ativos. `null` = não lido. */
  listings: PropertyListing[] | null;
};
export type PropertyListing = { id: string; title: string | null; is_twin: boolean; rating: number | null };
const NO_LINKS: PropertyLinks = { owner_label: null, provider_id: null, provider_label: null, guest_cleaning_fee: null, listings: null };

/** Centavos gravados → reais; vazio continua `null` (nunca vira zero). */
export const centsToReais = (v: unknown): number | null => {
  const n = num(v);
  return n == null ? null : n / 100;
};

export function projectProperty(
  row: Row,
  hosts: PropertyHosts = { host_label: null, cohost_label: null },
  links: PropertyLinks = NO_LINKS,
  finance = false,
) {
  return {
    id: String(row["id"]),
    name: str(row["name"]),
    city: str(row["city"]),
    state: str(row["state"]),
    country: str(row["country"]),
    checkin_time: str(row["checkin_time"]),
    checkout_time: str(row["checkout_time"]),
    max_guests: num(row["airbnb_guest_count"]),
    bedrooms: num(row["airbnb_bedroom_count"]),
    beds: num(row["airbnb_bed_count"]),
    bathrooms: num(row["airbnb_bathroom_count"]),
    active: row["activated_at"] != null,
    host_label: hosts.host_label,
    cohost_label: hosts.cohost_label,
    updated_at: str(row["updated_at"]),
    owner_id: str(row["owner_contact_id"]),
    owner_label: links.owner_label,
    provider_id: links.provider_id,
    provider_label: links.provider_label,
    // Valores só com `finance:read`; sem ela os campos existem e saem `null`.
    cleaning_price_normal: finance ? centsToReais(row["cleaning_price_normal_cents"]) : null,
    cleaning_price_full: finance ? centsToReais(row["cleaning_price_full_cents"]) : null,
    guest_cleaning_fee: finance ? links.guest_cleaning_fee : null,
    listings: links.listings,
  };
}

export function nightsBetween(checkin: string | null, checkout: string | null): number | null {
  if (!checkin || !checkout) return null;
  const a = Date.parse(`${checkin}T00:00:00Z`);
  const b = Date.parse(`${checkout}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Só o primeiro nome do hóspede: sobrenome, telefone, e-mail e documento nunca saem pela API. */
export function guestFirstName(contacts: unknown): string | null {
  const names = obj(contacts)["names"];
  const first = Array.isArray(names) ? str(names[0]) : null;
  return first ? (first.split(/\s+/)[0] ?? null) : null;
}

export function reservationChannel(row: Row): string {
  const ota = str(row["ota_name"]);
  if (ota) return ota.toLowerCase() === "airbnb" ? "Airbnb" : ota;
  const source = str(row["source"]);
  return source === "airbnb" || source === "channex" ? "Airbnb" : (source ?? "outro");
}

// ---- Repasse da reserva (17/12/2026): o que a Channex guardou e, separada e marcada, a estimativa do sistema.
export type PayoutRole = "host" | "cohost";
export type PayoutRecipient = {
  role: PayoutRole;
  label: string | null;
  amount: number | null;
  percent: number | null;
  destination_label: string | null;
  /** `true` quando o valor é ESTIMATIVA (divisão ainda não informada pela plataforma); `false` quando é o valor real. */
  estimated: boolean;
};
/** De onde veio a divisão: `platform` = informada pelo Airbnb/Channex; `estimate` = estimada pelo sistema; `unknown` = sem divisão. */
export type PayoutSplitSource = "platform" | "estimate" | "unknown";
export type PayoutEstimateBasis = {
  /** Regra reconhecida na última divisão real do anúncio, ou `sem_registro_100_anfitriao` quando o anúncio ainda não tem nenhuma. */
  rule: string;
  percent: number | null;
  base_reservation_id: string | null;
};
export type Payout = {
  destination_type: "company" | "owner" | "split" | "unknown";
  destination_label: string | null;
  company_amount: number | null;
  owner_amount: number | null;
  company_percent: number | null;
  expected_date: string | null;
  status: "scheduled" | "paid" | "unknown";
  recipients: PayoutRecipient[];
  split_source: PayoutSplitSource;
  /** Só com `split_source = "estimate"`: como a estimativa foi calculada. */
  estimate_basis: PayoutEstimateBasis | null;
  /** `true` quando a soma de `recipients[].amount` fecha com `net_payout_total`; `false` quando não fecha; `null` sem divisão conhecida. */
  amounts_reconciled: boolean | null;
};

const isoDate = (v: unknown): string | null => {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) && Number.isFinite(Date.parse(s.slice(0, 10))) ? s.slice(0, 10) : null;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Repasse de uma reserva a partir do que a Channex guardou:
 *  - `net_total` (Repasse Líquido Total = anfitrião + coanfitrião, regra do titular de 16/12/2026);
 *  - `cohost_payout` (`meta.cohost_payout` da Channex): parte do coanfitrião; o anfitrião é o total menos ela,
 *    a mesma conta do quadrante financeiro da reserva no painel. Coluna vazia = divisão desconhecida (não presume);
 *    zero = tudo para o anfitrião;
 *  - `meta.paid_out_amount` (aviso de repasse do Airbnb): status "paid". Só `payout_notification` não basta;
 *  - `cohost_payout_estimate` (decisão do titular, 17/12/2026): sem divisão real, a divisão ESTIMADA pelo banco
 *    (regra da última divisão real do anúncio; sem nenhuma, 100% anfitrião), sempre com `estimated: true` e
 *    `split_source = "estimate"`. A divisão real substitui a estimativa quando chega (o banco limpa a coluna).
 * A Channex não informa banco, conta, data prevista nem divisão empresa/proprietário: esses campos saem `null`
 * e `destination_type` sai "unknown".
 */
export function projectPayout(row: Row, hostLabel: string | null, cohostLabel: string | null): Payout {
  const netRaw = num(row["net_total"]);
  const net = netRaw != null && netRaw > 0 ? round2(netRaw) : null;
  const cohostRaw = num(row["cohost_payout"]);
  const realCohost = cohostRaw != null && cohostRaw >= 0 ? round2(cohostRaw) : null;
  const estRaw = num(row["cohost_payout_estimate"]);
  const estimated = realCohost == null && estRaw != null && estRaw >= 0;
  const cohost = realCohost ?? (estimated ? round2(estRaw as number) : null);
  const basisRaw = obj(row["cohost_estimate_basis"]);
  const meta = { ...obj(row["payout_meta_attrs"]), ...obj(row["payout_meta"]) };
  const paidOut = num(meta["paid_out_amount"]);
  const pct = (amount: number | null) => (amount != null && net != null ? round2((amount / net) * 100) : null);
  const recipient = (role: PayoutRole, amount: number | null): PayoutRecipient => ({
    role,
    label: role === "host" ? hostLabel : cohostLabel,
    amount,
    percent: pct(amount),
    destination_label: null,
    estimated,
  });

  let recipients: PayoutRecipient[] = [];
  if (net != null && cohost != null) {
    if (cohost === 0) recipients = [recipient("host", net)];
    else if (cohost < net) recipients = [recipient("host", round2(net - cohost)), recipient("cohost", cohost)];
    // Não fecha (coanfitrião igual ou acima do total): devolve só o que está gravado, sem forçar a conta.
    else recipients = [{ ...recipient("host", null), percent: null }, { ...recipient("cohost", cohost), percent: null }];
  }
  const known = recipients.map((r) => r.amount);
  const reconciled =
    recipients.length === 0 || net == null ? null : known.every((a): a is number => a != null) && near(round2(known.reduce((s, a) => s + a, 0)), net);

  return {
    destination_type: "unknown",
    destination_label: null,
    company_amount: null,
    owner_amount: null,
    company_percent: null,
    // Só a data FORMAL que a plataforma gravar (`meta.expected_payout_date`); nunca uma estimativa do sistema.
    expected_date: isoDate(meta["expected_payout_date"]),
    status: paidOut != null && paidOut > 0 ? "paid" : "unknown",
    recipients,
    split_source: recipients.length === 0 ? "unknown" : estimated ? "estimate" : "platform",
    estimate_basis:
      estimated && recipients.length > 0
        ? { rule: str(basisRaw["rule"]) ?? "desconhecida", percent: num(basisRaw["pct"]), base_reservation_id: str(basisRaw["base_reservation_id"]) }
        : null,
    amounts_reconciled: reconciled,
  };
}

export function projectReservation(row: Row, opts: { finance: boolean; hosts?: PropertyHosts }) {
  const occ = obj(row["occupancy"]);
  const adults = int(occ["adults"]);
  const children = int(occ["children"]);
  const infants = int(occ["infants"]);
  const checkin = str(row["checkin_date"]);
  const checkout = str(row["checkout_date"]);
  const base = {
    id: String(row["id"]),
    property_id: String(row["property_id"]),
    code: str(obj(row["guest_contacts"])["code"]),
    channel: reservationChannel(row),
    status: str(row["status"]) === "confirmed" ? ("confirmed" as const) : ("cancelled" as const),
    checkin_date: checkin,
    checkout_date: checkout,
    nights: nightsBetween(checkin, checkout),
    guests: { adults, children, infants, total: adults + children + infants },
    guest_first_name: guestFirstName(row["guest_contacts"]),
    created_at: str(row["created_at"]),
    updated_at: str(row["updated_at"]),
  };
  if (!opts.finance) return base;
  return {
    ...base,
    financial: {
      currency: str(row["currency"]),
      total_amount: num(row["amount"]),
      // Regra do titular (16/12/2026): repasse líquido total = anfitrião + coanfitrião.
      net_payout_total: num(row["net_total"]),
      cleaning_fee: num(row["cleaning_fee"]),
      channel_commission: num(row["ota_commission"]),
      payout: projectPayout(row, opts.hosts?.host_label ?? null, opts.hosts?.cohost_label ?? null),
    },
  };
}

export type CalendarPeriod = { start: string; end: string; type: "reserved" | "blocked" };

/** Período ocupado sem nenhum dado do hóspede. `end` é o dia da saída (a noite de `end` está livre). */
export function projectCalendarPeriod(row: Row): CalendarPeriod | null {
  const start = str(row["checkin_date"]);
  const end = str(row["checkout_date"]);
  if (!start || !end) return null;
  return { start, end, type: str(row["status"]) === "blocked" ? "blocked" : "reserved" };
}

export type CleaningStatus = "scheduled" | "pending" | "done" | "not_performed";

/**
 * Situação da limpeza, na mesma regra da Fila de Limpeza do painel:
 *  - sem cartão de saída, ou cartão ainda sem a saída confirmada: "scheduled";
 *  - saída confirmada e sem conclusão: aguardando limpeza ("pending");
 *  - concluída com tipo: limpeza feita ("done");
 *  - concluída sem tipo: "Limpeza não será realizada" ("not_performed").
 */
export function cleaningStatusOf(row: Row | null): CleaningStatus {
  if (!row) return "scheduled";
  // O cartão de saída pode existir só para guardar o prestador escolhido antes do check-out (situação "pending"
  // do cartão): a limpeza só entra na fila quando a saída é confirmada ("done") ou quando foi criada à mão.
  if (row["concluded_at"] == null) return row["status"] === "done" || row["manual"] === true ? "pending" : "scheduled";
  const type = str(row["cleaning_type"]) ?? str(row["manual_cleaning_type"]);
  return type ? "done" : "not_performed";
}

/** Valores da limpeza cadastrados no imóvel, em centavos, e se o imóvel tem prestador vinculado. */
export type PropertyCleaningDefaults = { normalCents: number | null; fullCents: number | null; hasLinkedProvider: boolean };

export function projectCleaning(
  input: {
    row: Row | null;
    propertyId: string;
    reservationId: string | null;
    date: string | null;
    providerName: string | null;
    /** Fase 50: valor padrão do imóvel, usado só quando o cartão não tem valor gravado. */
    defaults?: PropertyCleaningDefaults | null;
  },
  opts: { finance: boolean },
) {
  const row = input.row;
  const status = cleaningStatusOf(row);
  const base = {
    id: row ? String(row["id"]) : null,
    property_id: input.propertyId,
    reservation_id: input.reservationId,
    date: input.date,
    status,
    cleaning_type: row ? (str(row["cleaning_type"]) ?? str(row["manual_cleaning_type"])) : null,
    completed_at: status === "done" || status === "not_performed" ? str(row?.["concluded_at"]) : null,
    assigned_provider_name: input.providerName,
    manual: row ? row["manual"] === true : false,
  };
  if (!opts.finance) return base;
  const recorded = row ? (num(row["cleaning_price_override_cents"]) ?? num(row["cleaning_price_cents"])) : null;
  if (recorded != null) return { ...base, financial: { currency: "BRL", provider_price: recorded / 100, provider_price_source: "cleaning" as const } };
  // Fallback (Fase 50, mesma regra do painel na limpeza manual): sem valor no cartão, vale o valor cadastrado no
  // imóvel para o tipo (completa → valor da completa; normal ou ainda sem tipo → valor da normal), desde que haja
  // prestador atribuído ou vinculado. "Limpeza não será realizada" não tem valor.
  const d = input.defaults;
  const hasProvider = (row != null && typeof row["assigned_provider_id"] === "string") || d?.hasLinkedProvider === true;
  const fallback = d && hasProvider && status !== "not_performed" ? (base.cleaning_type === "completa" ? d.fullCents : d.normalCents) : null;
  return {
    ...base,
    financial: {
      currency: "BRL",
      provider_price: fallback == null ? null : fallback / 100,
      provider_price_source: fallback == null ? null : ("property_default" as const),
    },
  };
}

export const TASK_COLUMNS =
  "id, property_id, reservation_id, title, description, category, priority, status, due_date, completed_at, show_in_cleaning, resolution_note, created_at, updated_at";
export const TASK_FINANCE_COLUMNS = "amount_spent_cents";

export function projectTask(row: Row, opts: { finance: boolean }) {
  const status = str(row["status"]);
  const base = {
    id: String(row["id"]),
    property_id: str(row["property_id"]),
    reservation_id: str(row["reservation_id"]),
    title: str(row["title"]),
    description: str(row["description"]),
    category: str(row["category"]),
    priority: str(row["priority"]),
    status: status === "done" || status === "canceled" ? status : ("pending" as const),
    due_date: str(row["due_date"]),
    completed_at: str(row["completed_at"]),
    in_cleaning_checklist: row["show_in_cleaning"] === true,
    resolution_note: str(row["resolution_note"]),
    created_at: str(row["created_at"]),
    updated_at: str(row["updated_at"]),
  };
  if (!opts.finance) return base;
  const cents = num(row["amount_spent_cents"]);
  return { ...base, financial: { currency: "BRL", amount_spent: cents == null ? null : cents / 100 } };
}

export const PROVIDER_COLUMNS = "id, name, trade_name, status";

export type ProviderProperty = { property_id: string; property_name: string | null; cleaning_price_normal: number | null; cleaning_price_full: number | null };

export function projectProvider(row: Row, properties: ProviderProperty[] = []) {
  return { id: String(row["id"]), name: str(row["trade_name"]) ?? str(row["name"]), status: str(row["status"]), properties };
}

// ---- Bancos (Open Finance e Asaas): só leitura. Documento, titular e número inteiro da conta nunca saem.
export const BANK_ITEM_COLUMNS = "malvo_item_id, connector_name, status, environment, last_synced_at";
export const BANK_ACCOUNT_COLUMNS =
  "malvo_account_id, malvo_item_id, type, subtype, name, marketing_name, number, currency_code, balance, balance_updated_at, balance_payload, credit_data";
export const BANK_TRANSACTION_COLUMNS = "malvo_transaction_id, malvo_account_id, date, amount, type, status, description, category, currency_code";

export function bankAccountType(row: Row): "checking" | "savings" | "credit_card" | "other" {
  const type = (str(row["type"]) ?? "").toUpperCase();
  const sub = (str(row["subtype"]) ?? "").toUpperCase();
  if (type === "CREDIT" || sub === "CREDIT_CARD") return "credit_card";
  if (sub === "SAVINGS_ACCOUNT") return "savings";
  if (sub === "CHECKING_ACCOUNT" || type === "BANK") return "checking";
  return "other";
}

function projectOpenCycle(balancePayload: unknown) {
  const f = forecastOf(balancePayload);
  if (!f) return null;
  const period = (p: { until: string; amount: number; count: number }) => ({ until: p.until, posted_amount: p.amount, transactions: p.count });
  return { partial: true as const, basis: f.basis, current: period(f.open), upcoming: f.upcoming.map(period) };
}

/**
 * Conta ou cartão na API. Em CARTÃO, `balance` só tem valor quando existe fatura publicada a vencer (é ela); sem
 * isso é `null`. Em 29/12/2026 ele trazia a última fatura (BTG: R$ 6.360,58, vencida em 15/12 e paga) e um robô
 * respondeu que aquele era o "débito atual". Cada número do cartão sai no seu campo, com nome próprio:
 * `current_bill` (oficial, a vencer), `last_closed_bill` (histórico), `open_cycle` (parcial) e `used_credit_limit`
 * (limite em uso, atualizado pelo banco na hora da compra; não é a fatura).
 */
export function projectBankAccount(row: Row, today: string = todayInBrazil()) {
  const type = bankAccountType(row);
  const digits = (str(row["number"]) ?? "").replace(/\D/g, "");
  const base = {
    id: String(row["malvo_account_id"]),
    type,
    name: str(row["marketing_name"]) ?? str(row["name"]),
    number_last4: digits ? digits.slice(-4) : null,
    currency: str(row["currency_code"]) ?? "BRL",
  };
  const updatedAt = str(row["balance_updated_at"]);
  if (type !== "credit_card") return { ...base, balance: num(row["balance"]), balance_updated_at: updatedAt };

  const credit = obj(row["credit_data"]);
  const payload = row["balance_payload"];
  const bill = storedBillOf(payload);
  const state = cardBillState(bill?.dueDate, today);
  // Com fatura guardada, o valor gravado na conta é o dela (`malvo.server.ts`).
  const billAmount = bill ? (bill.totalAmount ?? num(row["balance"])) : null;
  const current = state === "published" && bill ? { amount: billAmount, due_date: bill.dueDate } : null;
  return {
    ...base,
    balance: current ? current.amount : null,
    balance_updated_at: updatedAt,
    credit_limit: num(credit["creditLimit"]),
    available_credit_limit: num(credit["availableCreditLimit"]),
    // Limite em uso = total − disponível. Não é a fatura: soma a fatura aberta e as parcelas dos meses seguintes.
    used_credit_limit: usedLimitOf(credit),
    bill_status: state,
    // Fatura oficial publicada pelo banco com vencimento hoje ou depois.
    current_bill: current,
    // Última fatura publicada com vencimento passado: histórico, não prova dívida nem pagamento.
    last_closed_bill: state === "historical" && bill ? { amount: billAmount, due_date: bill.dueDate } : null,
    // Ciclo aberto: soma PARCIAL do que o banco já lançou e ainda não faturou; nunca é a fatura.
    open_cycle: projectOpenCycle(payload),
    // Saldo que o banco informa para o cartão pelo Open Finance; não é a fatura e varia de sentido entre bancos.
    reported_balance: bill ? reportedBalanceOf(payload) : num(row["balance"]),
    // Mantidos para quem já integrou: iguais a `current_bill.amount` e ao vencimento da fatura guardada.
    current_bill_amount: current ? current.amount : null,
    bill_due_date: bill?.dueDate ?? null,
  };
}

/** `scope`: "pj" = da empresa (Contas Bancárias PJ); "pf" = conta pessoal de quem criou a chave (Contas Bancárias PF). */
export function projectBank(item: Row, accounts: Row[], scope: "pj" | "pf" = "pj") {
  const status = (str(item["status"]) ?? "").toUpperCase();
  return {
    id: String(item["malvo_item_id"]),
    scope,
    name: str(item["connector_name"]),
    source: str(item["environment"]) === "asaas_api" ? ("asaas" as const) : str(item["environment"]) === "btg_api" ? ("btg" as const) : ("open_finance" as const),
    status: status === "UPDATED" ? ("connected" as const) : status === "UPDATING" ? ("updating" as const) : ("attention" as const),
    last_synced_at: str(item["last_synced_at"]),
    accounts: accounts.map((account) => projectBankAccount(account)),
  };
}

export function projectBankTransaction(row: Row) {
  const amount = num(row["amount"]);
  const type = (str(row["type"]) ?? "").toUpperCase();
  return {
    id: String(row["malvo_transaction_id"]),
    account_id: str(row["malvo_account_id"]),
    date: str(row["date"]),
    amount,
    direction: type === "CREDIT" || (type !== "DEBIT" && (amount ?? 0) > 0) ? ("credit" as const) : ("debit" as const),
    status: (str(row["status"]) ?? "").toLowerCase() || null,
    description: str(row["description"]),
    category: str(row["category"]),
    currency: str(row["currency_code"]) ?? "BRL",
  };
}

// ---- Extrato dos canais (26/12/2026). `raw`, `description` de transferência (conta bancária) e hóspede nunca saem.
export const STATEMENT_COLUMNS =
  "id, channel, profile_key, profile_label, source, entry_date, entry_type, original_type, confirmation_code, reservation_status, stay_start, stay_end, nights, listing_title, description, currency, amount, transferred_amount, service_fee, cleaning_fee, gross_amount, listing_id, listing_is_twin, property_id, property_basis, reservation_id, notice_state, superseded_at, counted";

export function projectStatementLine(row: Row) {
  const transfer = row["entry_type"] === "bank_transfer";
  return {
    id: String(row["id"]),
    channel: str(row["channel"]),
    profile: { id: str(row["profile_key"]), name: str(row["profile_label"]) },
    date: str(row["entry_date"]),
    type: str(row["entry_type"]),
    original_type: str(row["original_type"]),
    amount: num(row["amount"]),
    transferred_amount: transfer ? num(row["transferred_amount"]) : null,
    currency: str(row["currency"]) ?? "BRL",
    /** Entra na soma? Transferência bancária e aviso já confirmado pelo arquivo não entram. */
    counted: row["counted"] === true,
    origin: row["source"] === "notice" ? ("notice" as const) : ("file" as const),
    notice_state: str(row["notice_state"]),
    superseded: row["superseded_at"] != null,
    confirmation_code: str(row["confirmation_code"]),
    reservation_id: str(row["reservation_id"]),
    reservation_status: str(row["reservation_status"]),
    stay: { start: str(row["stay_start"]), end: str(row["stay_end"]), nights: num(row["nights"]) },
    /** Anúncio em que o lançamento aconteceu: o gêmeo nunca é trocado pelo anúncio principal. */
    listing: { id: str(row["listing_id"]), title: str(row["listing_title"]), is_twin: row["listing_is_twin"] === true },
    /** Casa do anúncio (gêmeos têm a mesma): só para totais da casa e do proprietário. */
    property_id: str(row["property_id"]),
    property_basis: str(row["property_basis"]),
    description: transfer ? null : str(row["description"]),
    gross_amount: num(row["gross_amount"]),
    service_fee: num(row["service_fee"]),
    cleaning_fee: num(row["cleaning_fee"]),
  };
}

// ---- BTG Pactual Empresas (Fase 60). Mesma regra dos bancos: documento, titular, chave Pix, contraparte e número inteiro
// da conta nunca saem. O ambiente de testes sai marcado (`test`), para ninguém somar valor fictício.
export const BTG_ACCOUNT_COLUMNS = "id, btg_account_id, bank_code, branch_code, account_number, account_digit, currency, balance_available, balance_blocked, balance_total, balance_updated_at, status, environment";
export const BTG_TRANSACTION_COLUMNS = "btg_transaction_id, btg_account_id, date, amount, type, category, description, end_to_end_id";
export const BTG_CHARGE_COLUMNS =
  "id, btg_charge_id, property_id, reservation_id, value, paid_amount, fee_amount, net_amount, refunded_amount, refunded_at, status, billing_type, description, due_date, previous_due_date, expiration_date, paid_at, canceled_at, digitable_line, barcode, pix_copy_paste, end_to_end_id, created_at, environment:raw_payload->conciergeia->>environment";
export const BTG_TRANSFER_COLUMNS =
  "id, btg_transfer_id, property_id, reservation_id, value, fee_value, status, operation_type, description, schedule_date, bill_due_date, confirmed_at, canceled_at, end_to_end_id, created_at, environment:raw_payload->conciergeia->>environment, charge_id:raw_payload->conciergeia->>charge_id";

/** Id do banco; enquanto ele não responde, a linha ainda não tem um. */
const btgRemoteId = (v: unknown) => (str(v)?.startsWith("pend_") ? null : str(v));
const lower = (v: unknown) => (str(v) ?? "").toLowerCase() || null;

export function projectBtgAccount(row: Row) {
  return {
    id: String(row["id"]),
    bank_code: str(row["bank_code"]),
    branch: str(row["branch_code"]),
    number_last4: `${str(row["account_number"]) ?? ""}${str(row["account_digit"]) ?? ""}`.slice(-4) || null,
    currency: str(row["currency"]) ?? "BRL",
    balance_available: num(row["balance_available"]),
    balance_blocked: num(row["balance_blocked"]),
    balance_total: num(row["balance_total"]),
    balance_updated_at: str(row["balance_updated_at"]),
    active: row["status"] === "ACTIVE",
    test: row["environment"] === "sandbox",
  };
}

/** `accounts`: id da conta no BTG (que traz CNPJ e número inteiro) → o nosso id, o único que sai. */
export function projectBtgTransaction(row: Row, accounts: ReadonlyMap<string, string>) {
  return {
    id: String(row["btg_transaction_id"]),
    account_id: accounts.get(String(row["btg_account_id"])) ?? null,
    date: str(row["date"]),
    amount: num(row["amount"]),
    direction: row["type"] === "CREDIT" ? ("credit" as const) : ("debit" as const),
    description: str(row["description"]),
    category: str(row["category"]),
    end_to_end_id: str(row["end_to_end_id"]),
    test: String(row["btg_transaction_id"]).startsWith("teste_"),
  };
}

export function projectBtgCharge(row: Row) {
  return {
    id: String(row["id"]),
    btg_id: btgRemoteId(row["btg_charge_id"]),
    property_id: str(row["property_id"]),
    reservation_id: str(row["reservation_id"]),
    type: lower(row["billing_type"]),
    status: lower(row["status"]),
    amount: num(row["value"]),
    paid_amount: num(row["paid_amount"]),
    fee_amount: num(row["fee_amount"]),
    net_amount: num(row["net_amount"]),
    refunded_amount: num(row["refunded_amount"]) ?? 0,
    currency: "BRL",
    description: str(row["description"]),
    due_date: str(row["due_date"]),
    previous_due_date: str(row["previous_due_date"]),
    expiration_date: str(row["expiration_date"]),
    paid_at: str(row["paid_at"]),
    canceled_at: str(row["canceled_at"]),
    refunded_at: str(row["refunded_at"]),
    digitable_line: str(row["digitable_line"]),
    barcode: str(row["barcode"]),
    pix_copy_paste: str(row["pix_copy_paste"]),
    end_to_end_id: str(row["end_to_end_id"]),
    created_at: str(row["created_at"]),
    test: row["environment"] === "sandbox",
  };
}

export function projectBtgTransfer(row: Row) {
  return {
    id: String(row["id"]),
    btg_id: btgRemoteId(row["btg_transfer_id"]),
    property_id: str(row["property_id"]),
    reservation_id: str(row["reservation_id"]),
    charge_id: str(row["charge_id"]),
    type: lower(row["operation_type"]),
    status: lower(row["status"]),
    amount: num(row["value"]),
    fee_amount: num(row["fee_value"]),
    currency: "BRL",
    description: str(row["description"]),
    schedule_date: str(row["schedule_date"]),
    bill_due_date: str(row["bill_due_date"]),
    confirmed_at: str(row["confirmed_at"]),
    canceled_at: str(row["canceled_at"]),
    end_to_end_id: str(row["end_to_end_id"]),
    created_at: str(row["created_at"]),
    test: row["environment"] === "sandbox",
  };
}

export const LEDGER_COLUMNS = "id, stakeholder_id, direction, description, amount, due_date, paid_at, property_id, created_at";

/** Lançamento do financeiro do proprietário (a receber / a pagar), em reais. */
export function projectLedgerEntry(row: Row) {
  return {
    id: String(row["id"]),
    owner_id: str(row["stakeholder_id"]),
    property_id: str(row["property_id"]),
    direction: row["direction"] === "payable" ? ("payable" as const) : ("receivable" as const),
    description: str(row["description"]),
    amount: num(row["amount"]),
    currency: "BRL",
    due_date: str(row["due_date"]),
    paid: row["paid_at"] != null,
    paid_at: str(row["paid_at"]),
    created_at: str(row["created_at"]),
  };
}

/** Proprietário (para os lançamentos): só o id e o nome. Documento, telefone, banco e Pix nunca saem. */
export function projectOwner(row: Row) {
  return { id: String(row["id"]), name: str(row["trade_name"]) ?? str(row["name"]) };
}

// ---- Documentos, contratos, cadastros e atendimento (17/12/2026: tudo que é da conta entra na API).
export const DOCUMENT_COLUMNS = "id, stakeholder_id, name, size_bytes, created_at";

export function projectDocument(row: Row) {
  return { id: String(row["id"]), owner_id: str(row["stakeholder_id"]), name: str(row["name"]), size_bytes: num(row["size_bytes"]), created_at: str(row["created_at"]) };
}

/** Sem `raw` nem os links salvos (expiram e são de uso do servidor): o arquivo sai por `/contracts/{id}?include=file`. */
export const CONTRACT_COLUMNS =
  "id, document_key, name, status, signers, finished_at, stakeholder_type, stakeholder_id, guest_name, property_id, synced_at, created_at";

export function projectContract(row: Row) {
  const signers = Array.isArray(row["signers"]) ? (row["signers"] as unknown[]) : [];
  const status = str(row["status"]);
  return {
    id: String(row["id"]),
    name: str(row["name"]),
    status: status === "closed" ? ("signed" as const) : status === "canceled" ? ("canceled" as const) : ("pending" as const),
    property_id: str(row["property_id"]),
    party: { type: str(row["stakeholder_type"]), id: str(row["stakeholder_id"]), guest_name: str(row["guest_name"]) },
    signers: signers.map((s) => {
      const o = obj(s);
      return { name: str(o["name"]), email: str(o["email"]) };
    }),
    finished_at: str(row["finished_at"]),
    synced_at: str(row["synced_at"]),
  };
}

export const STAKEHOLDER_COLUMNS =
  "id, name, trade_name, person_type, doc_type, doc, birth_date, email, phone, phone_country, cep, address, district, city, state, notes, status, contract_start, contract_end, is_company, company, created_at, updated_at";
export const PROVIDER_EXTRA_COLUMNS = "category, categories";

export function projectStakeholder(row: Row, kind: "owner" | "provider") {
  return {
    id: String(row["id"]),
    kind,
    name: str(row["name"]),
    trade_name: str(row["trade_name"]),
    person_type: str(row["person_type"]),
    doc_type: str(row["doc_type"]),
    doc: str(row["doc"]),
    birth_date: str(row["birth_date"]),
    email: str(row["email"]),
    phone: str(row["phone"]),
    phone_country: str(row["phone_country"]),
    cep: str(row["cep"]),
    address: str(row["address"]),
    district: str(row["district"]),
    city: str(row["city"]),
    state: str(row["state"]),
    notes: str(row["notes"]),
    status: str(row["status"]),
    contract_start: str(row["contract_start"]),
    contract_end: str(row["contract_end"]),
    is_company: row["is_company"] === true,
    ...(kind === "provider" ? { categories: Array.isArray(row["categories"]) ? (row["categories"] as unknown[]).filter((c): c is string => typeof c === "string") : [] } : {}),
    created_at: str(row["created_at"]),
    updated_at: str(row["updated_at"]),
  };
}

export const CONVERSATION_COLUMNS =
  "id, property_id, reservation_id, guest_name, guest_session_id, status, ai_paused, assigned_to, handoff_reason, handoff_urgency, last_message_at, created_at";

export function conversationChannel(sessionId: unknown): "whatsapp" | "airbnb" | "guide" {
  const s = typeof sessionId === "string" ? sessionId : "";
  return s.startsWith("wa:") ? "whatsapp" : s.startsWith("airbnb:") ? "airbnb" : "guide";
}

export function projectConversation(row: Row) {
  return {
    id: String(row["id"]),
    property_id: str(row["property_id"]),
    reservation_id: str(row["reservation_id"]),
    guest_name: str(row["guest_name"]),
    channel: conversationChannel(row["guest_session_id"]),
    status: str(row["status"]),
    ai_paused: row["ai_paused"] === true,
    assigned: row["assigned_to"] != null,
    handoff_reason: str(row["handoff_reason"]),
    handoff_urgency: str(row["handoff_urgency"]),
    last_message_at: str(row["last_message_at"]),
    created_at: str(row["created_at"]),
  };
}

export const MESSAGE_COLUMNS =
  "id, conversation_id, created_at, sender_type, channel, content, is_internal_note, delivery_status, attachment_type, attachment_name, edited_at";

export function projectMessage(row: Row) {
  return {
    id: String(row["id"]),
    conversation_id: str(row["conversation_id"]),
    sent_at: str(row["created_at"]),
    from: str(row["sender_type"]),
    channel: str(row["channel"]),
    text: str(row["content"]),
    internal_note: row["is_internal_note"] === true,
    delivery_status: str(row["delivery_status"]),
    attachment: row["attachment_type"] ? { type: str(row["attachment_type"]), name: str(row["attachment_name"]) } : null,
    edited_at: str(row["edited_at"]),
  };
}

// ─── Atividade da equipe (Fase 51) ───────────────────────────────────────────
/** Colunas do registro de atividade que a API devolve. Nunca IP nem navegador. */
export const ACTIVITY_COLUMNS =
  "id, created_at, user_id, user_name, user_email, event_type, area, action, property_id, entity_type, entity_id, summary, diff, origin";

export function projectActivity(r: Record<string, unknown>, sanitize: (diff: unknown) => unknown) {
  return {
    id: String(r["id"]),
    created_at: (r["created_at"] as string) ?? null,
    user_id: (r["user_id"] as string | null) ?? null,
    user_name: (r["user_name"] as string | null) ?? null,
    user_email: (r["user_email"] as string | null) ?? null,
    event_type: (r["event_type"] as string) ?? null,
    area: (r["area"] as string) ?? null,
    action: (r["action"] as string) ?? null,
    property_id: (r["property_id"] as string | null) ?? null,
    entity_type: (r["entity_type"] as string | null) ?? null,
    entity_id: (r["entity_id"] as string | null) ?? null,
    summary: (r["summary"] as string) ?? "",
    diff: sanitize(r["diff"]),
    origin: (r["origin"] as string) ?? null,
  };
}
