// Fatura do cartão de crédito no Open Finance. Função pura, sem dependências.
//
// O "saldo" que o Malvo devolve para um cartão (`/accounts/:id/balance`) NÃO é a fatura a pagar: no Nubank PF
// de 29/12/2026 ele dizia R$ 2.913,38 enquanto a fatura fechada, com vencimento em 04/01, era de R$ 4.523,03
// (a lista `/bills` trazia o valor certo). Por isso o valor mostrado no cartão é o da fatura que ainda vai
// vencer. Cada banco publica as faturas de um jeito: Nubank e Santander já entregam a que vai vencer; Itaú e
// Caixa (29/12/2026) só entregam as já fechadas, e a mais nova delas tem vencimento passado. Descartá-la fazia o
// cartão cair no "saldo" do Malvo, que ali era outra coisa (Itaú R$ 7.178,48 e Caixa R$ -22,00 contra faturas de
// R$ 1.794,62 e R$ 871,99). Por isso, sem fatura a vencer, vale a fatura MAIS RECENTE, e a tela diz "venceu";
// só um cartão sem fatura nenhuma usa o saldo informado pelo Malvo.

export type CardBillLike = { id?: unknown; dueDate?: unknown; totalAmount?: unknown; minimumPaymentAmount?: unknown };

export type OpenCardBill = { id: string | null; dueDate: string; totalAmount: number; minimumPaymentAmount: number | null };

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const cents = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

/** Dia de hoje (AAAA-MM-DD) no horário de Brasília, que é o calendário dos vencimentos. */
export function todayInBrazil(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * A fatura do cartão: a de vencimento mais próximo entre as que vencem hoje ou depois; quando o banco não publica
 * nenhuma a vencer, a mais recente das já vencidas. Fatura sem data ou sem valor é ignorada; a ordem em que o
 * banco entrega a lista não importa.
 */
export function openCardBill(bills: readonly CardBillLike[] | null | undefined, today: string): OpenCardBill | null {
  let next: OpenCardBill | null = null;
  let last: OpenCardBill | null = null;
  for (const b of bills ?? []) {
    const due = day(b?.dueDate);
    const total = cents(b?.totalAmount);
    if (!due || total === null) continue;
    const bill = { id: typeof b.id === "string" ? b.id : null, dueDate: due, totalAmount: total, minimumPaymentAmount: cents(b.minimumPaymentAmount) };
    if (due >= today) {
      if (!next || due < next.dueDate) next = bill;
    } else if (!last || due > last.dueDate) last = bill;
  }
  return next ?? last;
}

/** A data passada não comprova dívida em atraso nem o valor da fatura aberta. */
export function billLabel(due: string | null | undefined, today: string): string | null {
  const d = day(due);
  const label = billDueLabel(d);
  return d && label ? (d >= today ? `fatura vence ${label}` : `última fatura · vencimento ${label}`) : null;
}

/** Estado da fatura publicada, sem presumir fechamento, pagamento ou período da fatura aberta. */
export function cardBillState(due: string | null | undefined, today: string): "published" | "historical" | "unavailable" {
  const d = day(due);
  return !d ? "unavailable" : d < today ? "historical" : "published";
}

/** Limite disponível do cartão, como o banco informa (`creditData.availableCreditLimit`); nulo quando não vem. */
export function availableLimitOf(creditData: unknown): number | null {
  if (!creditData || typeof creditData !== "object" || Array.isArray(creditData)) return null;
  return cents((creditData as Record<string, unknown>)["availableCreditLimit"]);
}

/**
 * Limite em uso do cartão: limite total menos o disponível, os dois informados pelo banco. É o único número do
 * cartão que o banco atualiza na hora da compra (antes de detalhar o lançamento), mas NÃO é a fatura: soma a fatura
 * aberta, as parcelas dos meses seguintes e o que ainda não foi pago. Nulo quando falta um dos dois ou a conta
 * daria negativo.
 */
export function usedLimitOf(creditData: unknown): number | null {
  if (!creditData || typeof creditData !== "object" || Array.isArray(creditData)) return null;
  const c = creditData as Record<string, unknown>;
  const total = cents(c["creditLimit"]);
  const available = cents(c["availableCreditLimit"]);
  if (total === null || available === null) return null;
  const used = Math.round((total - available) * 100) / 100;
  return used < 0 ? null : used;
}

/** "2027-01-04" → "04/01". */
export function billDueLabel(due: string | null | undefined): string | null {
  const d = day(due);
  return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : null;
}

/** Vencimento da fatura guardada junto do saldo (`balance_payload.bill`), quando o valor do cartão veio dela. */
export function billDueOf(balancePayload: unknown): string | null {
  if (!balancePayload || typeof balancePayload !== "object" || Array.isArray(balancePayload)) return null;
  const bill = (balancePayload as Record<string, unknown>)["bill"];
  if (!bill || typeof bill !== "object" || Array.isArray(bill)) return null;
  return day((bill as Record<string, unknown>)["dueDate"]);
}

/** Fatura guardada junto do saldo (`balance_payload.bill`): vencimento e valor oficial; nulo quando não há. */
export function storedBillOf(balancePayload: unknown): { dueDate: string; totalAmount: number | null } | null {
  const dueDate = billDueOf(balancePayload);
  if (!dueDate) return null;
  const bill = (balancePayload as Record<string, Record<string, unknown>>)["bill"];
  return { dueDate, totalAmount: cents(bill?.["totalAmount"]) };
}

/** Saldo que o agregador informa para a conta (`balance_payload.balance`); em cartão NÃO é a fatura. */
export function reportedBalanceOf(balancePayload: unknown): number | null {
  if (!balancePayload || typeof balancePayload !== "object" || Array.isArray(balancePayload)) return null;
  return cents((balancePayload as Record<string, unknown>)["balance"]);
}
