// Rótulos das contas bancárias nos cards de Integrações ("Ag. 0050 · 00877408-7").
// Função pura, sem dependências, para poder ser testada isoladamente.

import { billLabel, cardBillState, todayInBrazil } from "./bank-card-bill";
import { cycleMonthLabel, type CardForecast } from "./bank-card-forecast";

export type BankAccountLike = {
  malvo_item_id: string;
  type?: string | null;
  subtype?: string | null;
  number?: string | null;
  bank_data?: unknown;
};

/** Item sintético do Asaas PJ (ver `asaas.server.ts`): não é banco do Open Finance. */
export const ASAAS_ITEM_ID = "asaas";
/** Cada conta tem o seu item: `asaas` é o da empresa e `asaas:<conta>` o das demais (Fase 59). */
export const isAsaasItem = (itemId: string) => itemId === ASAAS_ITEM_ID || itemId.startsWith(`${ASAAS_ITEM_ID}:`);

/** Conta do BTG pela conexão oficial (`btg.server.ts`): também não passa pelo Open Finance (Fase 60). */
export const isBtgItem = (itemId: string) => itemId.startsWith("btg:");

function transferNumberOf(a: BankAccountLike): string | null {
  const bd = a.bank_data;
  if (bd && typeof bd === "object" && !Array.isArray(bd)) {
    const t = (bd as Record<string, unknown>).transferNumber;
    if (typeof t === "string" && t.trim()) return t.trim();
  }
  return a.number?.trim() || null;
}

/** "0050/00877408-7" → "Ag. 0050 · 00877408-7"; sem barra, devolve só a conta. */
export function formatBankAccount(a: BankAccountLike): string | null {
  const raw = transferNumberOf(a);
  if (!raw) return null;
  const parts = raw.split("/").map((p) => p.trim());
  if (parts.length === 2 && parts[0] && parts[1]) return `Ag. ${parts[0]} · ${parts[1]}`;
  return raw;
}

const isChecking = (a: BankAccountLike) =>
  (a.subtype ?? "").toUpperCase() === "CHECKING_ACCOUNT" || (a.type ?? "").toUpperCase() === "BANK";

/** Conta que representa a instituição no card: a conta corrente, senão a primeira. */
export function pickMainAccount<T extends BankAccountLike>(accounts: T[], itemId: string): T | null {
  const mine = accounts.filter((a) => a.malvo_item_id === itemId);
  return mine.find(isChecking) ?? mine[0] ?? null;
}

export type BankItemLike = { malvo_item_id: string; connector_name?: string | null };

/** Só bancos do Open Finance (exclui o Asaas e a conexão oficial do BTG, que têm card próprio). */
export const onlyBanks = <T extends BankItemLike>(items: T[]): T[] =>
  items.filter((i) => !isAsaasItem(i.malvo_item_id) && !isBtgItem(i.malvo_item_id));

export const asaasItem = <T extends BankItemLike>(items: T[]): T | null =>
  items.find((i) => isAsaasItem(i.malvo_item_id)) ?? null;

// ---- Janela "Bancos" / "Asaas PJ" (mockup aprovado 10/11/2026) ----

export type BankAccountRow = BankAccountLike & {
  name?: string | null;
  marketing_name?: string | null;
  balance?: number | string | null;
  /** Vencimento (AAAA-MM-DD) da fatura cujo valor está em `balance`; nulo quando o valor é o saldo do Malvo. */
  bill_due_date?: string | null;
  /** Limite disponível do cartão, informado pelo banco. */
  available_limit?: number | null;
  /** Limite em uso (total − disponível), informado pelo banco na hora da compra; não é a fatura. */
  used_limit?: number | null;
  /** Ciclo aberto: o que o banco já lançou e ainda não faturou (parcial). */
  open_cycle?: CardForecast | null;
};

export const isCreditCard = (a: BankAccountLike) =>
  (a.type ?? "").toUpperCase() === "CREDIT" || (a.subtype ?? "").toUpperCase() === "CREDIT_CARD";

/** Título da linha: "Cartão PME GOLD", "Conta corrente", "Poupança". */
export function accountTitle(a: BankAccountRow): string {
  if (isCreditCard(a)) return a.marketing_name ?? a.name ?? "Cartão";
  const sub = (a.subtype ?? "").toUpperCase();
  if (sub === "SAVINGS_ACCOUNT") return "Poupança";
  if (sub === "CHECKING_ACCOUNT" || (a.type ?? "").toUpperCase() === "BANK") return "Conta corrente";
  return a.marketing_name ?? a.name ?? "Conta";
}

/**
 * Subtítulo: cartão → final + data da fatura publicada, distinguindo histórico de vencimento futuro;
 * conta → "Ag. 0050 · 00877408-7".
 */
export function accountDetail(a: BankAccountRow, today: string = todayInBrazil()): string | null {
  if (isCreditCard(a)) {
    const last4 = (a.number ?? "").replace(/\D/g, "").slice(-4);
    return [last4 ? `final ${last4}` : null, billLabel(a.bill_due_date, today)].filter(Boolean).join(" · ") || null;
  }
  return formatBankAccount(a);
}

/**
 * Segunda linha do cartão: "Limite disponível R$ 12.561,90 · em uso R$ 4.085,97"; nulo em conta ou quando o banco
 * não informa o disponível. O limite em uso é o número que o banco atualiza na hora da compra; não é a fatura
 * (inclui as parcelas dos meses seguintes).
 */
export function accountLimit(a: BankAccountRow): string | null {
  if (!isCreditCard(a) || a.available_limit == null || !Number.isFinite(Number(a.available_limit))) return null;
  const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const used = a.used_limit != null && Number.isFinite(Number(a.used_limit)) ? ` · em uso ${money(Number(a.used_limit))}` : "";
  return `Limite disponível ${money(Number(a.available_limit))}${used}`;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Etiqueta do valor em destaque quando ele NÃO é a fatura do banco (decisão do titular, 29/12/2026). */
export const PARTIAL_ESTIMATE_TAG = "Estimativa Parcial";

/**
 * O que o cartão mostra. Fatura publicada a vencer: o valor oficial, sem etiqueta. Sem ela: a soma do que o banco
 * já lançou no ciclo aberto, com a etiqueta "Estimativa Parcial" (é um piso: o banco conta compras que ainda não
 * detalhou); sem lançamento nenhum, traço. Saldo contábil e fatura passada nunca ocupam o destaque.
 */
export function accountBillDisplay(a: BankAccountRow, today: string = todayInBrazil()) {
  if (!isCreditCard(a) || cardBillState(a.bill_due_date, today) === "published") {
    return { value: a.balance ?? null, tag: null, notice: null, history: null, upcoming: null };
  }
  const historical = cardBillState(a.bill_due_date, today) === "historical";
  const amount = a.balance == null || a.balance === "" ? NaN : Number(a.balance);
  const cycle = a.open_cycle ?? null;
  // Soma zerada ou credora (só ajustes e estornos) não é estimativa de fatura.
  const partial = cycle && cycle.open.count > 0 && cycle.open.amount > 0 ? cycle.open.amount : null;
  const next = (cycle?.upcoming ?? []).filter((p) => p.amount > 0).map((p) => `${cycleMonthLabel(p.until)} ${brl(p.amount)}`);
  return {
    value: partial,
    tag: partial === null ? null : PARTIAL_ESTIMATE_TAG,
    notice: partial === null ? "Fatura atual não informada pelo banco" : "Fatura ainda não publicada pelo banco. Soma do que ele já lançou neste ciclo; pode faltar compra.",
    history: historical && Number.isFinite(amount) ? `Valor da última fatura: ${brl(amount)}` : null,
    upcoming: next.length ? `Parcelas já lançadas: ${next.join(" · ")}` : null,
  };
}

const num = (v: number | string | null | undefined) => (v == null || v === "" ? 0 : Number(v) || 0);

/** Totais do quadro de destaque: saldo só das contas (cartão de crédito não entra). */
export function summarizeBanks(accounts: BankAccountRow[]) {
  const contas = accounts.filter((a) => !isCreditCard(a));
  return {
    saldo: contas.reduce((s, a) => s + num(a.balance), 0),
    contas: contas.length,
    cartoes: accounts.length - contas.length,
  };
}

/** "Sincronizado hoje" / "Sincronizado em 08/11"; null quando não há data. */
export function syncedLabel(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const same = d.toDateString() === now.toDateString();
  return same
    ? "Sincronizado hoje"
    : `Sincronizado em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`;
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
