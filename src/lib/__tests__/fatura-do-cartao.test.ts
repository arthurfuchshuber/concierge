import { describe, expect, it } from "vitest";

import { accountDetail } from "../bank-account-label";
import { billDueLabel, billDueOf, openCardBill, todayInBrazil } from "../bank-card-bill";

// Caso real (Nubank PF, 29/12/2026): o saldo do cartão vinha R$ 2.913,38 e a fatura fechada, a vencer em 04/01,
// era de R$ 4.523,03. O valor do cartão é o da fatura a vencer.
const bills = [
  { id: "jan", dueDate: "2027-01-04T00:00:00.000Z", totalAmount: 4523.0348, minimumPaymentAmount: 899.2411 },
  { id: "dez", dueDate: "2026-12-03T00:00:00.000Z", totalAmount: 2078.3047, minimumPaymentAmount: 0 },
  { id: "nov", dueDate: "2026-11-03T00:00:00.000Z", totalAmount: 6596.5034 },
];

describe("fatura do cartão", () => {
  it("vale a fatura que ainda vai vencer, em centavos", () => {
    expect(openCardBill(bills, "2026-12-29")).toEqual({ id: "jan", dueDate: "2027-01-04", totalAmount: 4523.03, minimumPaymentAmount: 899.24 });
  });
  it("no dia do vencimento a fatura ainda conta; no dia seguinte, não", () => {
    expect(openCardBill(bills, "2027-01-04")?.id).toBe("jan");
    expect(openCardBill(bills, "2027-01-05")).toBeNull();
  });
  it("com duas a vencer, vale a de vencimento mais próximo", () => {
    const more = [{ id: "fev", dueDate: "2027-02-04T00:00:00.000Z", totalAmount: 100 }, ...bills];
    expect(openCardBill(more, "2026-12-29")?.id).toBe("jan");
  });
  it("sem fatura a vencer, sem data ou sem valor: nenhuma (fica o saldo informado)", () => {
    expect(openCardBill([], "2026-12-29")).toBeNull();
    expect(openCardBill(null, "2026-12-29")).toBeNull();
    expect(openCardBill([{ dueDate: null, totalAmount: 10 }, { dueDate: "2027-01-04", totalAmount: null }], "2026-12-29")).toBeNull();
  });
  it("o dia de hoje segue o horário de Brasília", () => {
    expect(todayInBrazil(new Date("2027-01-05T02:00:00Z"))).toBe("2027-01-04");
    expect(todayInBrazil(new Date("2027-01-05T03:00:00Z"))).toBe("2027-01-05");
  });
  it("a linha do cartão diz que o valor é da fatura e quando vence", () => {
    const card = { malvo_item_id: "a", type: "CREDIT", subtype: "CREDIT_CARD", number: "xxxx5961" };
    expect(billDueOf({ balance: 2913.38, bill: { dueDate: "2027-01-04", totalAmount: 4523.03 } })).toBe("2027-01-04");
    expect(billDueOf({ balance: 2913.38 })).toBeNull();
    expect(billDueLabel("2027-01-04")).toBe("04/01");
    expect(accountDetail({ ...card, bill_due_date: "2027-01-04" })).toBe("final 5961 · fatura vence 04/01");
    expect(accountDetail({ ...card, bill_due_date: null })).toBe("final 5961");
  });
});
