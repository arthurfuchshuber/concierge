import { describe, expect, it } from "vitest";

import { accountBillDisplay, accountDetail, accountLimit } from "../bank-account-label";
import { projectBankAccount } from "../public-api/projections";
import { availableLimitOf, billDueLabel, billDueOf, billLabel, openCardBill, todayInBrazil, usedLimitOf } from "../bank-card-bill";

// Caso real (Nubank PF, 29/12/2026): o saldo do cartão vinha R$ 2.913,38 e a fatura fechada, a vencer em 04/01,
// era de R$ 4.523,03. O valor do cartão é o da fatura a vencer.
const bills = [
  { id: "jan", dueDate: "2027-01-04T00:00:00.000Z", totalAmount: 4523.0348, minimumPaymentAmount: 899.2411 },
  { id: "dez", dueDate: "2026-12-03T00:00:00.000Z", totalAmount: 2078.3047, minimumPaymentAmount: 0 },
  { id: "nov", dueDate: "2026-11-03T00:00:00.000Z", totalAmount: 6596.5034 },
];

describe("fatura do cartão", () => {
  it("Mercado Pago: preserva o crédito histórico sem apresentá-lo como fatura atual", () => {
    const card = { malvo_item_id: "mp", type: "CREDIT", balance: -328.68, bill_due_date: "2026-12-16", available_limit: 4314.03 };
    const display = accountBillDisplay(card, "2026-12-29");
    expect(display.value).toBeNull();
    expect(display.notice).toBe("Fatura atual não informada pelo banco");
    expect(display.history?.replace(/\s/g, " ")).toBe("Valor da última fatura: -R$ 328,68");
    expect(accountLimit(card)?.replace(/\s/g, " ")).toBe("Limite disponível R$ 4.314,03");
  });
  it("não inventa fatura atual a partir de saldo sem fatura nem de limite utilizado", () => {
    const card = { malvo_item_id: "mp", type: "CREDIT", balance: 4414.65, available_limit: 4314.03 };
    expect(accountBillDisplay(card, "2026-12-29")).toEqual({ value: null, tag: null, notice: "Fatura atual não informada pelo banco", history: null, upcoming: null });
    expect(accountBillDisplay({ ...card, type: "BANK" }, "2026-12-29").value).toBe(4414.65);
  });
  it("fatura publicada a vencer mantém seu valor, inclusive zero ou crédito", () => {
    for (const balance of [4523.03, 0, -328.68]) {
      expect(accountBillDisplay({ malvo_item_id: "a", type: "CREDIT", balance, bill_due_date: "2027-01-04" }, "2026-12-29"))
        .toEqual({ value: balance, tag: null, notice: null, history: null, upcoming: null });
    }
  });
  it("API: fatura passada nunca sai em balance; vai em last_closed_bill (Mercado Pago)", () => {
    const row = { malvo_account_id: "mp", type: "CREDIT", balance: -328.68, balance_payload: { balance: 4414.65, bill: { dueDate: "2026-12-16", totalAmount: -328.68 } }, credit_data: { creditLimit: 8400, availableCreditLimit: 4314.03 } };
    expect(projectBankAccount(row, "2026-12-29")).toMatchObject({
      balance: null, bill_status: "historical", current_bill: null, current_bill_amount: null,
      last_closed_bill: { amount: -328.68, due_date: "2026-12-16" },
      available_credit_limit: 4314.03, used_credit_limit: 4085.97, reported_balance: 4414.65,
    });
    expect(projectBankAccount({ ...row, balance: 878.51, balance_payload: { bill: { dueDate: "2027-01-16", totalAmount: 878.51 } } }, "2026-12-29"))
      .toMatchObject({ balance: 878.51, bill_status: "published", current_bill: { amount: 878.51, due_date: "2027-01-16" }, current_bill_amount: 878.51, last_closed_bill: null });
  });
  it("API: a fatura de dezembro do BTG, já vencida, não é o débito atual (caso de 29/12/2026)", () => {
    const row = { malvo_account_id: "btg", type: "CREDIT", balance: 6360.58, balance_payload: { balance: 4147.69, bill: { dueDate: "2026-12-15", totalAmount: 6360.58 } }, credit_data: { creditLimit: 94000, availableCreditLimit: 80892.09 } };
    const p = projectBankAccount(row, "2026-12-29");
    expect(p).toMatchObject({ balance: null, current_bill: null, last_closed_bill: { amount: 6360.58, due_date: "2026-12-15" }, used_credit_limit: 13107.91, reported_balance: 4147.69 });
    // A mesma fatura, lida antes do vencimento, era a oficial a vencer; no dia seguinte ao vencimento deixa de ser.
    expect(projectBankAccount(row, "2026-12-15")).toMatchObject({ balance: 6360.58, current_bill: { amount: 6360.58, due_date: "2026-12-15" } });
    expect(projectBankAccount(row, "2026-12-16")).toMatchObject({ balance: null, bill_status: "historical" });
  });
  it("API: cartão sem fatura nenhuma não tem balance; o saldo informado sai com nome próprio", () => {
    const p = projectBankAccount({ malvo_account_id: "x", type: "CREDIT", balance: 4414.65, balance_payload: { balance: 4414.65 }, credit_data: {} }, "2026-12-29");
    expect(p).toMatchObject({ balance: null, bill_status: "unavailable", current_bill: null, last_closed_bill: null, reported_balance: 4414.65, used_credit_limit: null });
  });
  it("API: conta corrente continua com o saldo em balance e sem campos de cartão", () => {
    expect(projectBankAccount({ malvo_account_id: "c", type: "BANK", subtype: "CHECKING_ACCOUNT", balance: 912.95 }, "2026-12-29"))
      .toEqual({ id: "c", type: "checking", name: null, number_last4: null, currency: "BRL", balance: 912.95, balance_updated_at: null });
  });
  it("limite em uso = total − disponível, só com os dois informados e nunca negativo", () => {
    expect(usedLimitOf({ creditLimit: 94000, availableCreditLimit: 80892.09 })).toBe(13107.91);
    expect(usedLimitOf({ creditLimit: "8400", availableCreditLimit: "4314.03" })).toBe(4085.97);
    expect(usedLimitOf({ availableCreditLimit: 10 })).toBeNull();
    expect(usedLimitOf({ creditLimit: 10 })).toBeNull();
    expect(usedLimitOf({ creditLimit: 100, availableCreditLimit: 150 })).toBeNull();
    expect(usedLimitOf(null)).toBeNull();
  });
  it("a tela mostra o limite em uso ao lado do disponível", () => {
    expect(accountLimit({ malvo_item_id: "mp", type: "CREDIT", available_limit: 4314.03, used_limit: 4085.97 })?.replace(/\s/g, " "))
      .toBe("Limite disponível R$ 4.314,03 · em uso R$ 4.085,97");
  });
  it("vale a fatura que ainda vai vencer, em centavos", () => {
    expect(openCardBill(bills, "2026-12-29")).toEqual({ id: "jan", dueDate: "2027-01-04", totalAmount: 4523.03, minimumPaymentAmount: 899.24 });
  });
  it("no dia do vencimento a fatura ainda é a que vai vencer; no dia seguinte continua valendo, como a mais recente", () => {
    expect(openCardBill(bills, "2027-01-04")?.id).toBe("jan");
    expect(openCardBill(bills, "2027-01-05")?.id).toBe("jan");
  });
  // Casos reais de 29/12/2026: Itaú e Caixa só publicam faturas já vencidas. Antes elas eram descartadas e o
  // cartão mostrava o "saldo" do Malvo (R$ 7.178,48 e R$ -22,00); os apps dos bancos mostravam R$ 1.794,62 e R$ 871,99.
  it("banco que só publica faturas vencidas: vale a mais recente, nunca o saldo", () => {
    const itau = [
      { id: "nov", dueDate: "2026-11-23T00:00:00.000Z", totalAmount: 1794.62 },
      { id: "dez", dueDate: "2026-12-21T00:00:00.000Z", totalAmount: 1794.62, minimumPaymentAmount: 179.46 },
      { id: "mai", dueDate: "2026-05-10T00:00:00.000Z", totalAmount: 5 },
    ];
    expect(openCardBill(itau, "2026-12-29")).toEqual({ id: "dez", dueDate: "2026-12-21", totalAmount: 1794.62, minimumPaymentAmount: 179.46 });
    const caixa = [{ id: "dez", dueDate: "2026-12-10T00:00:00.000Z", totalAmount: 871.99 }, { id: "jun", dueDate: "2026-06-10T00:00:00.000Z", totalAmount: 891.11 }];
    expect(openCardBill(caixa, "2026-12-29")?.totalAmount).toBe(871.99);
  });
  it("uma fatura a vencer sempre ganha de uma vencida, em qualquer ordem da lista", () => {
    expect(openCardBill([...bills].reverse(), "2026-12-29")?.id).toBe("jan");
  });
  it("a tela nunca chama de 'vence' uma fatura passada, e mostra o limite que o banco informa", () => {
    const card = { malvo_item_id: "a", type: "CREDIT", subtype: "CREDIT_CARD", number: "xxxx5655" };
    expect(billLabel("2026-12-21", "2026-12-29")).toBe("última fatura · vencimento 21/12");
    expect(billLabel("2026-12-29", "2026-12-29")).toBe("fatura vence 29/12");
    expect(billLabel(null, "2026-12-29")).toBeNull();
    expect(accountDetail({ ...card, bill_due_date: "2026-12-21" }, "2026-12-29")).toBe("final 5655 · última fatura · vencimento 21/12");
    expect(availableLimitOf({ availableCreditLimit: 12561.9, creditLimit: 21535 })).toBe(12561.9);
    expect(availableLimitOf(null)).toBeNull();
    expect(accountLimit({ ...card, available_limit: 12561.9 })?.replace(/\s/g, " ")).toBe("Limite disponível R$ 12.561,90");
    expect(accountLimit({ ...card, available_limit: null })).toBeNull();
    expect(accountLimit({ malvo_item_id: "a", type: "BANK", available_limit: 10 })).toBeNull();
  });
  it("com duas a vencer, vale a de vencimento mais próximo", () => {
    const more = [{ id: "fev", dueDate: "2027-02-04T00:00:00.000Z", totalAmount: 100 }, ...bills];
    expect(openCardBill(more, "2026-12-29")?.id).toBe("jan");
  });
  it("sem fatura nenhuma, sem data ou sem valor: nenhuma (fica o saldo informado)", () => {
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
    expect(accountDetail({ ...card, bill_due_date: "2027-01-04" }, "2026-12-29")).toBe("final 5961 · fatura vence 04/01");
    expect(accountDetail({ ...card, bill_due_date: null })).toBe("final 5961");
  });
});
