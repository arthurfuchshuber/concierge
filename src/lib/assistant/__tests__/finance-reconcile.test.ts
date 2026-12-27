import { describe, expect, it } from "vitest";
import type { EarningsRow } from "@/lib/listing-earnings";
import { ledgerTotals, reconcileProperty, totaisDoExtrato, type ReconcileReservation } from "../finance-reconcile";

const r = (o: Partial<ReconcileReservation>): ReconcileReservation => ({
  id: "r1",
  checkin_date: "2026-12-01",
  checkout_date: "2026-12-03",
  status: "confirmed",
  source: "channex",
  amount: 1000,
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
    expect(r.componentes.taxaGestao).toBe(97);
    expect(r.repasseLiquido).toBe(1000 - 30 - 100 - 97 - 70 + 10);
    expect(r.pendencias).toEqual([]);
  });
  it("sem percentual não desconta gestão e avisa", () => {
    const r = repasseLiquido(t, l, null);
    expect(r.repasseLiquido).toBe(1000 - 30 - 100 - 70 + 10);
    expect(r.pendencias.length).toBe(1);
  });
});

describe("totais pelo extrato", () => {
  let n = 0;
  const earning = (o: Partial<EarningsRow>): EarningsRow => ({
    channel: "airbnb",
    property_id: "p1",
    listing_id: "1",
    listing_title: "Studio 101",
    is_twin: false,
    month: "2026-12",
    state: "received",
    currency: "BRL",
    codes: [`c${++n}`],
    host_unknown: [],
    net: 0,
    host: o.net ?? 0,
    cohost: 0,
    channel_fee: 0,
    cleaning_fee: 0,
    extras: 0,
    estimated_splits: 0,
    ...o,
  });

  it("a comissão do canal sai uma vez só: bruto menos comissão é o que o canal pagou", () => {
    const { totais } = totaisDoExtrato([
      earning({ net: 740.42, channel_fee: 164.88, cleaning_fee: 170 }),
    ]);
    expect(totais.faturamentoBruto).toBe(905.3);
    const none = { aPagarAberto: 0, aPagarQuitado: 0, aReceberAberto: 0, aReceberQuitado: 0 };
    expect(repasseLiquido(totais, none, null).repasseLiquido).toBe(570.42);
  });

  it("a receber fica fora dos totais; gestão não incide sobre dano recebido", () => {
    const { totais, aReceber } = totaisDoExtrato([
      earning({ net: 1100, host: 800, cohost: 300, extras: 100 }),
      earning({ state: "to_confirm", net: 50 }),
      earning({ state: "scheduled", net: 999, host: 700, cohost: 299, estimated_splits: 1 }),
    ]);
    expect(totais).toMatchObject({
      liquidoPagoPeloCanal: 1150,
      liquidoDoAnfitriao: 850,
      repasseCoAnfitriao: 300,
      aindaPorConfirmar: 50,
    });
    expect(aReceber).toEqual({
      estadias: 1,
      liquido: 999,
      doAnfitriao: 700,
      doCoAnfitriao: 299,
      comDivisaoEstimada: 1,
    });
    const none = { aPagarAberto: 0, aPagarQuitado: 0, aReceberAberto: 0, aReceberQuitado: 0 };
    expect(repasseLiquido(totais, none, 10).componentes.taxaGestao).toBe(105);
  });

  it("reserva paga em dois meses conta uma vez; sem registro e sem a parte do anfitrião deixam o total incompleto", () => {
    const paga = [
      earning({ codes: ["a", "b"], net: 100 }),
      earning({ codes: ["a"], net: 50, month: "2027-01" }),
    ];
    expect(totaisDoExtrato(paga)).toMatchObject({
      estadias: 2,
      totais: { liquidoPagoPeloCanal: 150 },
      totaisCompletos: true,
    });
    const falta = totaisDoExtrato([
      ...paga,
      earning({ state: "unrecorded", codes: ["z"], net: 700 }),
      earning({ codes: ["c"], net: 80, host: 0, cohost: 80, host_unknown: ["c"] }),
    ]);
    expect(falta).toMatchObject({
      estadias: 3,
      totais: { liquidoPagoPeloCanal: 230 },
      aReceber: { estadias: 0, liquido: 0 },
      semRegistroNoExtrato: { estadias: 1, liquido: 700 },
      reservasSemParteDoAnfitriao: 1,
      totaisCompletos: false,
    });
  });
});
