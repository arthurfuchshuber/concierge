import { describe, expect, it } from "vitest";
import {
  classifySplit,
  deduceManagerSide,
  managementFeeFor,
  managerSideNoticeText,
  resolveSide,
  sumManagementFees,
  type SplitReservation,
} from "../management-fee";
import { repasseLiquido } from "../finance-reconcile";
import { consolidateFinance } from "../portfolio-360";

// Formas reais encontradas em produção (19/12/2026), com valores redondos:
//  Studios (perfil do proprietário): coanfitrião = limpeza + 23% do restante  → gestor é o coanfitrião
//  Casa (perfil do gestor): coanfitrião = 70% do restante, limpeza fica no anfitrião → gestor é o anfitrião
//  Studio 3 (perfil do proprietário): coanfitrião = 15% do restante, sem limpeza → gestor é o coanfitrião
const r = (o: Partial<SplitReservation>): SplitReservation => ({
  id: "r",
  status: "confirmed",
  net_total: 300,
  cleaning_fee: 80,
  cohost_payout: 130.6,
  ...o,
});
const studio = (id: string) => r({ id }); // 80 + 23% de 220
const casa = (id: string) => r({ id, net_total: 510, cleaning_fee: 110, cohost_payout: 280 }); // 70% de 400
const studio3 = (id: string) => r({ id, net_total: 400, cleaning_fee: 60, cohost_payout: 51 }); // 15% de 340

describe("divisão do Airbnb", () => {
  it("reconhece limpeza + % e % sem limpeza", () => {
    expect(classifySplit(studio("a"))).toMatchObject({
      rule: "limpeza_mais_pct",
      cohostPctOfRest: 23,
      cohostGetsCleaning: true,
    });
    expect(classifySplit(casa("a"))).toMatchObject({
      rule: "pct_sem_limpeza",
      cohostPctOfRest: 70,
      cohostGetsCleaning: false,
    });
    expect(classifySplit(studio3("a"))).toMatchObject({
      rule: "pct_sem_limpeza",
      cohostPctOfRest: 15,
    });
  });
  it("NEGATIVA: sem divisão real, sem valor, cancelada, só limpeza ou valor que não fecha = sem forma", () => {
    expect(classifySplit(r({ cohost_payout: null }))).toBeNull();
    expect(classifySplit(r({ net_total: null, amount: null }))).toBeNull();
    expect(classifySplit(r({ status: "cancelled" }))).toBeNull();
    expect(classifySplit(r({ cohost_payout: 80 }))).toBeNull();
    expect(classifySplit(r({ cohost_payout: 133.33 }))).toBeNull();
    expect(classifySplit(r({ cleaning_fee: null }))).toBeNull();
    // 280 = 70% de 400 E 100 + 45% de 400: as duas formas fecham, ninguém sabe quem levou a limpeza
    expect(classifySplit(r({ net_total: 500, cleaning_fee: 100, cohost_payout: 280 }))).toBeNull();
  });
  it("nunca usa a ESTIMATIVA do coanfitrião, só o valor real", () => {
    const est = {
      ...r({ cohost_payout: null }),
      cohost_payout_estimate: 130.6,
    } as SplitReservation;
    expect(classifySplit(est)).toBeNull();
  });
});

describe("dedução do lado do gestor", () => {
  it("deduz coanfitrião nos studios e anfitrião na casa", () => {
    expect(deduceManagerSide(["a", "b", "c"].map(studio))).toMatchObject({
      side: "cohost",
      motivo: "deduzido",
    });
    expect(deduceManagerSide(["a", "b", "c"].map(casa))).toMatchObject({
      side: "host",
      motivo: "deduzido",
    });
  });
  it("NEGATIVA: menos de 3 reservas ou divisão mista não deduz", () => {
    expect(deduceManagerSide([studio("a"), studio("b")])).toMatchObject({
      side: null,
      motivo: "poucas_reservas",
    });
    expect(deduceManagerSide([studio("a"), studio("b"), casa("c"), casa("d")])).toMatchObject({
      side: null,
      motivo: "divisao_mista",
    });
  });
  it("tolera reserva fora do padrão quando 80% concordam", () => {
    const rows = [...["a", "b", "c", "d", "e", "f", "g"].map(casa), studio("x")];
    expect(deduceManagerSide(rows)).toMatchObject({ side: "host", votos: { host: 7, cohost: 1 } });
  });
  it("confirmação humana vence a dedução; sem confirmação é estimativa", () => {
    const d = deduceManagerSide(["a", "b", "c"].map(studio));
    expect(resolveSide(d, null)).toMatchObject({
      side: "cohost",
      situacao: "estimativa_aguardando_confirmacao",
    });
    expect(resolveSide(d, "host")).toMatchObject({ side: "host", situacao: "confirmado" });
    expect(resolveSide(deduceManagerSide([]), null)).toMatchObject({
      side: null,
      situacao: "sem_deducao",
    });
  });
});

describe("taxa de gestão por reserva (R$, sem a limpeza)", () => {
  it("studio: coanfitrião leva limpeza + 23%: gestão = 23% de 220", () => {
    expect(managementFeeFor(studio("a"), "cohost")).toEqual({
      valor: 50.6,
      pctDasDiarias: 23,
      regra: "limpeza_mais_pct",
    });
  });
  it("casa: gestor anfitrião fica com 30% das diárias sem a limpeza", () => {
    expect(managementFeeFor(casa("a"), "host")).toEqual({
      valor: 120,
      pctDasDiarias: 30,
      regra: "pct_sem_limpeza",
    });
  });
  it("studio 3: 15% sem limpeza", () => {
    expect(managementFeeFor(studio3("a"), "cohost")?.valor).toBe(51);
  });
  it("NEGATIVA: sem lado, ou reserva que aponta o lado oposto ao do perfil, fica sem taxa", () => {
    expect(managementFeeFor(studio("a"), null)).toBeNull();
    expect(managementFeeFor(studio("a"), "host")).toBeNull();
    expect(managementFeeFor(r({ cohost_payout: null }), "cohost")).toBeNull();
  });
});

describe("repasse ao proprietário com a gestão dos pagamentos (fórmula de 02/12 inalterada)", () => {
  const ledger = { aPagarAberto: 0, aPagarQuitado: 0, aReceberAberto: 0, aReceberQuitado: 0 };
  const est = resolveSide(deduceManagerSide(["a", "b", "c"].map(studio)), null);
  const conf = resolveSide(deduceManagerSide(["a", "b", "c"].map(studio)), "cohost");
  const rows = [studio("a"), studio("b"), r({ id: "sem", cohost_payout: null })];

  it("estimativa: desconta a gestão derivada e marca como estimativa aguardando confirmação", () => {
    const g = sumManagementFees(rows, () => est);
    expect(g).toEqual({
      valor: 101.2,
      reservasComGestao: 2,
      reservasSemGestao: 1,
      baseSemGestao: 300,
      estimativa: true,
    });
    const out = repasseLiquido(
      { faturamentoBruto: 900, comissaoCanal: 0, taxaLimpeza: 240 },
      ledger,
      null,
      g,
    );
    expect(out.repasseLiquido).toBe(558.8);
    expect(out.repasseEhEstimativa).toBe(true);
    expect(out.componentes.taxaGestaoOrigem).toMatch(/estimativa/);
    expect(out.pendencias.join(" ")).toMatch(/ESTIMATIVA aguardando confirmação/);
    expect(out.pendencias.join(" ")).toMatch(/1 reserva\(s\) sem a divisão/);
  });
  it("confirmado: sem marca de estimativa", () => {
    const out = repasseLiquido(
      { faturamentoBruto: 600, comissaoCanal: 0, taxaLimpeza: 160 },
      ledger,
      null,
      sumManagementFees([studio("a"), studio("b")], () => conf),
    );
    expect(out.repasseEhEstimativa).toBe(false);
    expect(out.pendencias).toEqual([]);
    expect(out.componentes.taxaGestao).toBe(101.2);
  });
  it("% dito na conversa só incide nas reservas SEM divisão do Airbnb", () => {
    const out = repasseLiquido(
      { faturamentoBruto: 900, comissaoCanal: 0, taxaLimpeza: 240 },
      ledger,
      20,
      sumManagementFees(rows, () => est),
    );
    expect(out.componentes.taxaGestao).toBe(round(101.2 + 60));
  });
  it("REGRESSÃO: sem divisão nenhuma, comportamento de antes (pergunta o %)", () => {
    const semNada = repasseLiquido(
      { faturamentoBruto: 1000, comissaoCanal: 30, taxaLimpeza: 100 },
      ledger,
      null,
    );
    expect(semNada.repasseLiquido).toBe(870);
    expect(semNada.pendencias[0]).toMatch(/Peça o percentual ao gestor/);
    const comPct = repasseLiquido(
      { faturamentoBruto: 1000, comissaoCanal: 30, taxaLimpeza: 100 },
      ledger,
      20,
      sumManagementFees([r({ cohost_payout: null })], () => est),
    );
    expect(comPct.componentes.taxaGestao).toBe(200);
    expect(comPct.repasseLiquido).toBe(670);
  });
  it("consolidado usa o lado de cada imóvel", () => {
    const out = consolidateFinance({
      reservations: [
        {
          ...studio("a"),
          property_id: "p1",
          checkin_date: "2026-12-01",
          checkout_date: "2026-12-02",
          source: "channex",
          amount: 300,
          ota_commission: 0,
          host_net_payout: 169.4,
        },
        {
          ...casa("b"),
          property_id: "p2",
          checkin_date: "2026-12-01",
          checkout_date: "2026-12-02",
          source: "channex",
          amount: 510,
          ota_commission: 0,
          host_net_payout: 230,
        },
      ] as never,
      ledger: [],
      names: new Map(),
      taxaGestaoPct: null,
      sideOf: (p) =>
        p === "p1" ? conf : resolveSide(deduceManagerSide(["a", "b", "c"].map(casa)), "host"),
    });
    expect(out.repasseGlobal.componentes.taxaGestao).toBe(170.6);
    expect(out.repasseGlobal.repasseEhEstimativa).toBe(false);
  });
});

describe("texto do aviso", () => {
  it("português simples, singular e plural, vazio sem pendência", () => {
    expect(managerSideNoticeText(0)).toBe("");
    expect(managerSideNoticeText(1)).toMatch(/1 perfil do Airbnb/);
    expect(managerSideNoticeText(3)).toMatch(/3 perfis do Airbnb/);
  });
});

function round(v: number) {
  return Math.round(v * 100) / 100;
}
