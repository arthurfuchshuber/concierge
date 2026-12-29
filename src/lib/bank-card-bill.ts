// Fatura do cartão de crédito no Open Finance. Função pura, sem dependências.
//
// O "saldo" que o Malvo devolve para um cartão (`/accounts/:id/balance`) NÃO é a fatura a pagar: no Nubank PF
// de 29/12/2026 ele dizia R$ 2.913,38 enquanto a fatura fechada, com vencimento em 04/01, era de R$ 4.523,03
// (a lista `/bills` trazia o valor certo). Por isso o valor mostrado no cartão é o da fatura que ainda vai
// vencer; sem fatura a vencer, vale o saldo informado pelo Malvo, como antes.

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
 * A fatura a pagar: a de vencimento mais próximo entre as que vencem hoje ou depois. Fatura já vencida nunca
 * conta (o valor dela não é mais o que a pessoa deve) e fatura sem data ou sem valor é ignorada.
 */
export function openCardBill(bills: readonly CardBillLike[] | null | undefined, today: string): OpenCardBill | null {
  let best: OpenCardBill | null = null;
  for (const b of bills ?? []) {
    const due = day(b?.dueDate);
    const total = cents(b?.totalAmount);
    if (!due || total === null || due < today) continue;
    if (best && best.dueDate <= due) continue;
    best = { id: typeof b.id === "string" ? b.id : null, dueDate: due, totalAmount: total, minimumPaymentAmount: cents(b.minimumPaymentAmount) };
  }
  return best;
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
