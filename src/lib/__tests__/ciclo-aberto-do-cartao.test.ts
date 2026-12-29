import { describe, expect, it } from "vitest";

import { accountBillDisplay, PARTIAL_ESTIMATE_TAG } from "../bank-account-label";
import { addMonths, cardForecast, forecastOf } from "../bank-card-forecast";
import { projectBankAccount } from "../public-api/projections";

// Formato real dos lançamentos (29/12/2026). O valor daqui é PARCIAL: no BTG a soma dava R$ 4.341,86 contra
// R$ 6.293,24 no aplicativo do banco. Estes testes travam a conta e a etiqueta, não uma promessa de exatidão.
const PAYMENT = "05090000";
const tx = (date: string, amount: number, extra: Record<string, unknown> = {}) => ({ date: `${date}T00:00:00.000Z`, amount, ...extra });

describe("ciclo aberto do cartão", () => {
  const bills = [
    { id: "dez", dueDate: "2026-12-15T00:00:00.000Z", totalAmount: 6360.58 },
    { id: "nov", dueDate: "2026-11-15T00:00:00.000Z", totalAmount: 4154.56 },
  ];

  it("soma só o que ainda não tem fatura, depois do corte da última fatura, e separa os períodos seguintes", () => {
    const f = cardForecast(
      bills,
      [
        tx("2026-11-20", 300, { billId: "dez", billPostDate: "2026-11-21T00:00:00.000Z" }),
        tx("2026-12-09", 85, { billId: "dez", billPostDate: "2026-12-10T00:00:00.000Z" }), // corte = 09/12
        tx("2026-12-10", 24.13), // primeiro dia do ciclo aberto
        tx("2026-12-15", -6360.58, { categoryId: PAYMENT }), // pagamento da fatura: fora
        tx("2026-12-23", -56.33), // estorno: entra como crédito
        tx("2026-12-24", 621.39),
        tx("2027-01-07", 36.38), // parcela ainda dentro do ciclo (fecha 09/01)
        tx("2027-01-20", 71.77), // período seguinte
        tx("2027-02-20", 71.77),
        tx("2026-11-11", 892.5), // sem fatura mas anterior ao corte: ligação atrasada, fora
      ],
      "2026-12-29",
    );
    expect(f).toEqual({
      basis: "cycle",
      open: { until: "2027-01-09", amount: 625.57, count: 4 },
      upcoming: [
        { until: "2027-02-09", amount: 71.77, count: 1 },
        { until: "2027-03-09", amount: 71.77, count: 1 },
      ],
    });
  });

  it("crédito do mesmo valor de uma fatura é o pagamento dela, mesmo sem categoria", () => {
    const f = cardForecast(bills, [tx("2026-12-09", 10, { billId: "dez" }), tx("2026-12-15", -6360.58), tx("2026-12-20", 50)], "2026-12-29");
    expect(f?.open).toEqual({ until: "2027-01-09", amount: 50, count: 1 });
  });

  it("data única de lançamento na fatura é o fechamento (Mercado Pago: fecha dia 11)", () => {
    const mp = [{ id: "dez", dueDate: "2026-12-16T00:00:00.000Z", totalAmount: -328.68 }];
    const f = cardForecast(
      mp,
      [
        tx("2026-11-19", 52.36, { billId: "dez", billPostDate: "2026-12-11T00:00:00.000Z" }),
        tx("2026-12-15", 160.25, { billId: "dez", billPostDate: "2026-12-11T00:00:00.000Z" }),
        tx("2027-01-15", 160.25, { billId: "dez", billPostDate: "2026-12-11T00:00:00.000Z" }), // já faturada: fora
        tx("2026-12-19", 52.35, { billPostDate: "0001-01-01T00:00:00.000Z" }),
        tx("2027-01-01", 88.52),
        tx("2027-01-19", 52.35),
      ],
      "2026-12-29",
    );
    expect(f?.open).toEqual({ until: "2027-01-11", amount: 140.87, count: 2 });
    expect(f?.upcoming).toEqual([{ until: "2027-02-11", amount: 52.35, count: 1 }]);
  });

  it("ligação atrasada em um ciclo é trazida para o ciclo da própria fatura (Itaú)", () => {
    const itau = [{ id: "dez", dueDate: "2026-12-21T00:00:00.000Z", totalAmount: 1794.62 }];
    const f = cardForecast(
      itau,
      [tx("2026-11-11", 1794.62, { billId: "dez" }), tx("2026-12-11", 1794.62), tx("2027-01-11", 1794.62), tx("2027-02-11", 1794.62)],
      "2026-12-29",
    );
    expect(f?.open).toEqual({ until: "2027-01-11", amount: 1794.62, count: 1 });
  });

  it("fatura seguinte que já deveria ter vencido sem ser publicada: o ciclo aberto é o de hoje", () => {
    const f = cardForecast(bills, [tx("2026-12-09", 10, { billId: "dez" }), tx("2026-12-20", 50), tx("2027-01-25", 70)], "2027-01-20");
    expect(f?.open).toEqual({ until: "2027-02-09", amount: 70, count: 1 });
  });

  it("cartão sem fatura nenhuma agrupa por mês do calendário", () => {
    const f = cardForecast([], [tx("2026-12-05", 100), tx("2026-12-28", 20), tx("2027-01-05", 40), tx("2026-11-30", 999)], "2026-12-29");
    expect(f).toEqual({ basis: "month", open: { until: "2026-12-31", amount: 120, count: 2 }, upcoming: [{ until: "2027-01-31", amount: 40, count: 1 }] });
  });

  it("sem lançamento sem fatura, não há estimativa", () => {
    expect(cardForecast(bills, [tx("2026-12-09", 10, { billId: "dez" })], "2026-12-29")).toBeNull();
    expect(cardForecast(null, null, "2026-12-29")).toBeNull();
  });

  it("soma de meses segura no último dia do mês", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-12-09", 1)).toBe("2027-01-09");
  });

  const card = {
    malvo_item_id: "btg",
    type: "CREDIT",
    balance: 6360.58,
    bill_due_date: "2026-12-15",
    open_cycle: { basis: "cycle" as const, open: { until: "2027-01-09", amount: 4341.86, count: 40 }, upcoming: [{ until: "2027-02-09", amount: 1008.48, count: 11 }] },
  };

  it("sem fatura publicada, o destaque é a soma parcial com a etiqueta Estimativa Parcial", () => {
    const d = accountBillDisplay(card, "2026-12-29");
    expect(d.value).toBe(4341.86);
    expect(d.tag).toBe(PARTIAL_ESTIMATE_TAG);
    expect(d.tag).toBe("Estimativa Parcial");
    expect(d.history?.replace(/\s/g, " ")).toBe("Valor da última fatura: R$ 6.360,58");
    expect(d.upcoming?.replace(/\s/g, " ")).toBe("Parcelas já lançadas: fev R$ 1.008,48");
  });

  it("fatura publicada a vencer vence a estimativa: valor oficial, sem etiqueta", () => {
    const d = accountBillDisplay({ ...card, balance: 6293.24, bill_due_date: "2027-01-15" }, "2026-12-29");
    expect(d).toEqual({ value: 6293.24, tag: null, notice: null, history: null, upcoming: null });
  });

  it("soma zerada ou credora não vira estimativa (Caixa: só ajustes)", () => {
    const d = accountBillDisplay({ ...card, open_cycle: { basis: "cycle", open: { until: "2026-12-30", amount: -22.12, count: 3 }, upcoming: [] } }, "2026-12-29");
    expect(d.value).toBeNull();
    expect(d.tag).toBeNull();
    expect(d.notice).toBe("Fatura atual não informada pelo banco");
  });

  it("a API entrega o ciclo marcado como parcial, fora de balance", () => {
    const row = { malvo_account_id: "a", type: "CREDIT", balance: 6360.58, balance_payload: { bill: { dueDate: "2026-12-15" }, forecast: card.open_cycle } };
    const p = projectBankAccount(row, "2026-12-29") as Record<string, unknown>;
    expect(p["balance"]).toBeNull();
    expect(p["last_closed_bill"]).toEqual({ amount: 6360.58, due_date: "2026-12-15" });
    expect(p["current_bill_amount"]).toBeNull();
    expect(p["open_cycle"]).toEqual({
      partial: true,
      basis: "cycle",
      current: { until: "2027-01-09", posted_amount: 4341.86, transactions: 40 },
      upcoming: [{ until: "2027-02-09", posted_amount: 1008.48, transactions: 11 }],
    });
    expect((projectBankAccount({ ...row, balance_payload: null }, "2026-12-29") as Record<string, unknown>)["open_cycle"]).toBeNull();
    expect(forecastOf({ forecast: { open: { until: "x" } } })).toBeNull();
  });
});
