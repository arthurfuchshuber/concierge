// Ciclo aberto do cartão de crédito: o que o banco JÁ LANÇOU e ainda não faturou. Função pura, sem dependências.
//
// NÃO é a fatura. Medido em 29/12/2026 com os cartões da conta: somando tudo o que os bancos tinham enviado do
// ciclo aberto, o BTG dava R$ 4.341,86 contra R$ 6.293,24 no aplicativo do banco, e o Mercado Pago R$ 410,51
// contra R$ 878,51; nenhuma combinação dos lançamentos recebidos chegava aos valores dos aplicativos. O banco
// conta compras que ainda não detalhou no Open Finance. Por isso o número daqui é sempre PARCIAL (um piso), fica
// em linha de apoio e nunca ocupa o lugar da fatura; quando o banco publica a fatura, vale só a oficial.
//
// Sem regra por instituição: o corte do ciclo sai dos lançamentos ligados à última fatura publicada; sem fatura
// ou sem lançamento ligado, o agrupamento é por mês do calendário.

export type CardTxLike = {
  date?: unknown;
  amount?: unknown;
  type?: unknown;
  categoryId?: unknown;
  billId?: unknown;
  billPostDate?: unknown;
};

export type CardBillRef = { id?: unknown; dueDate?: unknown; totalAmount?: unknown };

export type CardCycle = {
  /** Último dia do período (AAAA-MM-DD). Em `cycle` é o fechamento ESTIMADO; em `month`, o fim do mês. */
  until: string;
  amount: number;
  count: number;
};

export type CardForecast = {
  /** `cycle`: períodos contados do fechamento da última fatura; `month`: meses do calendário (sem fatura de base). */
  basis: "cycle" | "month";
  open: CardCycle;
  upcoming: CardCycle[];
};

/** Categoria padronizada do agregador para "pagamento de cartão de crédito": paga fatura anterior, não é compra. */
const BILL_PAYMENT_CATEGORY = "05090000";
const UPCOMING_PERIODS = 3;

const day = (v: unknown) => (typeof v === "string" && /^[12]\d{3}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const money = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const round = (n: number) => Math.round(n * 100) / 100;

/** Soma meses a um dia AAAA-MM-DD, segurando no último dia do mês (31/01 + 1 = 28/02). */
export function addMonths(isoDay: string, months: number): string {
  const y = Number(isoDay.slice(0, 4));
  const m = Number(isoDay.slice(5, 7)) - 1 + months;
  const d = Number(isoDay.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

const monthEnd = (isoDay: string) => {
  const y = Number(isoDay.slice(0, 4));
  const m = Number(isoDay.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

function isBillPayment(tx: CardTxLike, billTotals: Set<number>): boolean {
  if (String(tx.categoryId ?? "") === BILL_PAYMENT_CATEGORY) return true;
  const amount = money(tx.amount);
  // Crédito de valor idêntico ao de uma fatura publicada é o pagamento dela, mesmo sem categoria.
  return amount !== null && amount < 0 && billTotals.has(Math.round(-amount * 100));
}

/**
 * Corte (fechamento) da última fatura publicada, lido dos lançamentos ligados a ela. Quando todos trazem a mesma
 * data de lançamento na fatura, ela é o fechamento; senão vale a data do lançamento mais novo. Ligações atrasadas
 * em um ciclo (corte a mais de um mês do vencimento) são trazidas para o ciclo da própria fatura.
 */
function closingOf(bill: { id: string; due: string }, txs: readonly CardTxLike[], billTotals: Set<number>): string | null {
  const posts = new Set<string>();
  let newest: string | null = null;
  for (const t of txs) {
    if (t.billId !== bill.id || isBillPayment(t, billTotals)) continue;
    const date = day(t.date);
    if (!date || date > bill.due) continue;
    if (!newest || date > newest) newest = date;
    const post = day(t.billPostDate);
    posts.add(post && post <= bill.due ? post : "");
  }
  if (!newest) return null;
  const only = posts.size === 1 ? [...posts][0] : "";
  let cut = only || newest;
  while (addMonths(cut, 1) <= bill.due) cut = addMonths(cut, 1);
  return cut;
}

/**
 * O que já foi lançado e ainda não faturado, por período: o ciclo aberto e os três seguintes (parcelas já
 * contratadas). Pagamentos de fatura ficam fora; estornos entram como crédito. Devolve nulo quando não há nenhum
 * lançamento sem fatura a partir do ciclo aberto.
 */
export function cardForecast(
  bills: readonly CardBillRef[] | null | undefined,
  txs: readonly CardTxLike[] | null | undefined,
  today: string,
): CardForecast | null {
  const list = txs ?? [];
  const billTotals = new Set<number>();
  let latest: { id: string; due: string } | null = null;
  for (const b of bills ?? []) {
    const due = day(b?.dueDate);
    const total = money(b?.totalAmount);
    if (total !== null && total > 0) billTotals.add(Math.round(total * 100));
    if (!due || typeof b.id !== "string") continue;
    if (!latest || due > latest.due) latest = { id: b.id, due };
  }

  let cut = latest ? closingOf(latest, list, billTotals) : null;
  const basis: CardForecast["basis"] = cut ? "cycle" : "month";
  if (cut && latest) {
    // Fatura do ciclo seguinte já deveria ter vencido e o banco não a publicou: o ciclo aberto é o de hoje.
    let due = addMonths(latest.due, 1);
    while (due < today) {
      cut = addMonths(cut, 1);
      due = addMonths(due, 1);
    }
  }
  // Em `month`, o "corte" é o último dia do mês anterior ao de hoje.
  const start = cut ?? monthEnd(addMonths(`${today.slice(0, 7)}-01`, -1));
  const endOf = (k: number) => (cut ? addMonths(start, k) : monthEnd(addMonths(`${today.slice(0, 7)}-01`, k - 1)));

  const periods: CardCycle[] = Array.from({ length: UPCOMING_PERIODS + 1 }, (_, i) => ({ until: endOf(i + 1), amount: 0, count: 0 }));
  for (const t of list) {
    if (typeof t.billId === "string" && t.billId) continue;
    if (isBillPayment(t, billTotals)) continue;
    const date = day(t.date);
    const amount = money(t.amount);
    if (!date || amount === null || date <= start) continue;
    const slot = periods.find((p) => date <= p.until);
    if (!slot) continue;
    slot.amount += amount;
    slot.count += 1;
  }
  for (const p of periods) p.amount = round(p.amount);
  const [open, ...upcoming] = periods;
  if (!open || periods.every((p) => p.count === 0)) return null;
  return { basis, open, upcoming: upcoming.filter((p) => p.count > 0) };
}

/** Lê o resultado guardado junto do saldo (`balance_payload.forecast`); nulo quando ausente ou malformado. */
export function forecastOf(balancePayload: unknown): CardForecast | null {
  if (!balancePayload || typeof balancePayload !== "object" || Array.isArray(balancePayload)) return null;
  const f = (balancePayload as Record<string, unknown>)["forecast"];
  if (!f || typeof f !== "object" || Array.isArray(f)) return null;
  const r = f as Record<string, unknown>;
  const cycle = (v: unknown): CardCycle | null => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const c = v as Record<string, unknown>;
    const until = day(c["until"]);
    const amount = money(c["amount"]);
    const count = money(c["count"]);
    return until && amount !== null && count !== null ? { until, amount, count } : null;
  };
  const open = cycle(r["open"]);
  if (!open) return null;
  const upcoming = (Array.isArray(r["upcoming"]) ? r["upcoming"] : []).map(cycle).filter((c): c is CardCycle => c !== null);
  return { basis: r["basis"] === "month" ? "month" : "cycle", open, upcoming };
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;
/** "2027-02-09" → "fev". */
export const cycleMonthLabel = (until: string) => MONTHS[Number(until.slice(5, 7)) - 1] ?? "";
