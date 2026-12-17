import { describe, expect, it } from "vitest";
import { ledgerTotals, reconcileProperty, type ReconcileReservation } from "../finance-reconcile";

const r = (o: Partial<ReconcileReservation>): ReconcileReservation => ({
  id: "r1",
  checkin_date: "2026-12-01",
  checkout_date: "2026-12-03",
  status: "confirmed",
  source: "channex",
  amount: 1000,
  ota_commission: 30,
  cleaning_fee: 100,
  cohost_payout: 100,
  host_net_payout: 900,
  ...o,
});

describe("conciliação financeira", () => {
  it("soma só estadias reais e fecha quando líquido = valor − co-anfitrião", () => {
    const out = reconcileProperty([
      r({}),
      r({ id: "b", status: "blocked", amount: 5000 }),
      r({ id: "c", status: "cancelled", amount: 7000 }),
    ]);
    expect(out.estadias).toBe(1);
    expect(out.totais).toMatchObject({
      faturamentoBruto: 1000,
      liquidoDoAnfitriao: 900,
      taxaLimpeza: 100,
      comissaoCanal: 30,
    });
    expect(out.discrepancias).toEqual([]);
  });
  it("aponta valor ausente, líquido ausente, líquido divergente e limpeza não identificada", () => {
    const out = reconcileProperty([
      r({ id: "a", amount: null, host_net_payout: null }),
      r({ id: "b", host_net_payout: null }),
      r({ id: "c", host_net_payout: 850 }),
      r({ id: "d", cleaning_fee: null }),
    ]);
    expect(out.discrepancias.map((d) => `${d.reservaId}:${d.tipo}`)).toEqual([
      "a:sem_valor",
      "b:sem_liquido",
      "c:liquido_diverge",
      "d:sem_taxa_limpeza",
    ]);
  });
  it("tolera centavos de arredondamento", () => {
    expect(reconcileProperty([r({ host_net_payout: 900.04 })]).discrepancias).toEqual([]);
  });
  it("repasse notificado (amount = só o anfitrião): usa net_total, sem dupla dedução nem falsa divergência", () => {
    const out = reconcileProperty([r({ amount: 246.28, net_total: 449.84, cohost_payout: 203.56, host_net_payout: 246.28 })]);
    expect(out.discrepancias).toEqual([]);
    expect(out.totais.faturamentoBruto).toBe(449.84);
    expect(out.totais.liquidoDoAnfitriao).toBe(246.28);
  });
  it("estimativa do coanfitrião (17/12/2026) sai separada e nunca entra no total real", () => {
    const base = { checkout_date: "2026-12-03", status: "confirmed", source: "channex", amount: 1000, net_total: 1000, ota_commission: 0, cleaning_fee: 100 };
    const out = reconcileProperty([
      { ...base, id: "a", checkin_date: "2026-12-01", cohost_payout: 250, host_net_payout: 750, cohost_payout_estimate: null },
      { ...base, id: "b", checkin_date: "2026-12-04", cohost_payout: null, host_net_payout: 1000, cohost_payout_estimate: 307 },
      // Real chegou: a estimativa antiga (se existisse) é ignorada.
      { ...base, id: "c", checkin_date: "2026-12-06", cohost_payout: 200, host_net_payout: 800, cohost_payout_estimate: 999 },
    ]);
    expect(out.totais.repasseCoAnfitriao).toBe(450);
    expect(out.totais.repasseCoAnfitriaoEstimado).toBe(307);
    expect(out.totais.reservasComDivisaoEstimada).toBe(1);
  });
  it("totais dos lançamentos locais separam aberto de quitado", () => {
    expect(
      ledgerTotals([
        { direction: "payable", amount: "100.50", paid_at: null },
        { direction: "payable", amount: 40, paid_at: "2026-12-01" },
        { direction: "receivable", amount: 10, paid_at: null },
      ]),
    ).toEqual({ aReceberAberto: 10, aPagarAberto: 100.5, aReceberQuitado: 0, aPagarQuitado: 40 });
  });
});

import { repasseLiquido } from "../finance-reconcile";
describe("repasse líquido (fórmula aprovada)", () => {
  const t = { faturamentoBruto: 1000, comissaoCanal: 30, taxaLimpeza: 100 };
  const l = { aPagarAberto: 50, aPagarQuitado: 20, aReceberAberto: 10, aReceberQuitado: 0 };
  it("aplica gestão %, despesas e recebíveis", () => {
    const r = repasseLiquido(t, l, 10);
    expect(r.componentes.taxaGestao).toBe(100);
    expect(r.repasseLiquido).toBe(1000 - 30 - 100 - 100 - 70 + 10);
    expect(r.pendencias).toEqual([]);
  });
  it("sem percentual não desconta gestão e avisa", () => {
    const r = repasseLiquido(t, l, null);
    expect(r.repasseLiquido).toBe(1000 - 30 - 100 - 70 + 10);
    expect(r.pendencias.length).toBe(1);
  });
});
