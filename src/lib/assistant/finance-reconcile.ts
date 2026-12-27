// CONCILIAÇÃO FINANCEIRA POR IMÓVEL (02/12/2026, parte PURA): cruza o que as reservas dizem ter rendido com a regra de
// composição já documentada (líquido do anfitrião = valor da reserva − repasse do co-anfitrião) e aponta o que não fecha.
// Fórmula aprovada pelo titular (02/12/2026): Repasse Líquido = Diárias Brutas − Comissão OTA − Taxa de Limpeza − Taxa de Gestão (%) − Despesas a Pagar (livro-caixa) + Recebíveis (livro-caixa). Se a conta não fecha, as discrepâncias são listadas.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

import { sumEarnings, type EarningsRow } from "@/lib/listing-earnings";
import type { GestaoDerivada } from "./management-fee";

export type ReconcileReservation = {
  id: string;
  checkin_date: string;
  checkout_date: string;
  status: string;
  source: string;
  amount: number | null;
  // Total líquido de TODOS os repasses (anfitrião + coanfitrião). Depois do repasse notificado pelo Airbnb, `amount`
  // passa a ser só a parte do anfitrião (16/12/2026): por isso o valor da reserva é `net_total` quando existe.
  net_total?: number | null;
  cleaning_fee: number | null;
  cohost_payout: number | null;
  host_net_payout: number | null;
};

export type Discrepancy = { reservaId: string; checkin: string; tipo: string; detalhe: string };

const TOLERANCE = 0.05;
const n = (v: number | null | undefined) => (v == null ? 0 : Number(v));
const round2 = (v: number) => Math.round(v * 100) / 100;
const valorDaReserva = (r: ReconcileReservation) => (r.net_total != null ? r.net_total : r.amount);

export function reconcileProperty(rows: ReconcileReservation[]) {
  // só estadias reais: bloqueio manual não rende, cancelada não conta
  const stays = rows.filter((r) => r.status === "confirmed" || r.status === "completed");
  const discrepancias: Discrepancy[] = [];
  for (const r of stays) {
    const base = { reservaId: r.id, checkin: r.checkin_date };
    const valor = valorDaReserva(r);
    if (valor == null)
      discrepancias.push({
        ...base,
        tipo: "sem_valor",
        detalhe: "reserva sem valor financeiro registrado",
      });
    else if (r.host_net_payout == null)
      discrepancias.push({
        ...base,
        tipo: "sem_liquido",
        detalhe: "reserva com valor mas sem líquido do anfitrião",
      });
    else {
      const esperado = n(valor) - n(r.cohost_payout);
      if (Math.abs(esperado - n(r.host_net_payout)) > TOLERANCE)
        discrepancias.push({
          ...base,
          tipo: "liquido_diverge",
          detalhe: `valor − co-anfitrião = ${round2(esperado)}, mas o líquido registrado é ${round2(n(r.host_net_payout))}`,
        });
    }
    if (valor != null && r.cleaning_fee == null)
      discrepancias.push({
        ...base,
        tipo: "sem_taxa_limpeza",
        detalhe: "taxa de limpeza não identificada na reserva",
      });
  }
  return { estadias: stays.length, discrepancias };
}

// Totais de um conjunto de linhas da fonte única do faturamento (extrato dos canais), nos nomes que o Assistente usa.
// O que o canal ainda não pagou (`aReceber`) e o que não tem registro no extrato nunca entram nos totais.
export function totaisDoExtrato(rows: readonly EarningsRow[]) {
  const e = sumEarnings(rows);
  return {
    estadias: e.reservations,
    totais: {
      faturamentoBruto: e.gross,
      comissaoCanal: e.channel_fee,
      liquidoPagoPeloCanal: e.net,
      liquidoDoAnfitriao: e.host,
      repasseCoAnfitriao: e.cohost,
      taxaLimpeza: e.cleaning_fee,
      extras: e.extras,
      aindaPorConfirmar: e.to_confirm,
    },
    aReceber: {
      estadias: e.scheduled.reservations,
      liquido: e.scheduled.net,
      doAnfitriao: e.scheduled.host,
      doCoAnfitriao: e.scheduled.cohost,
      comDivisaoEstimada: e.scheduled.estimated_splits,
    },
    semRegistroNoExtrato: { estadias: e.unrecorded.reservations, liquido: e.unrecorded.net },
    reservasSemParteDoAnfitriao: e.host_unknown,
    totaisCompletos: e.complete,
  };
}

export function ledgerTotals(
  entries: Array<{ direction: string; amount: number | string; paid_at: string | null }>,
) {
  const t = { aReceberAberto: 0, aPagarAberto: 0, aReceberQuitado: 0, aPagarQuitado: 0 };
  for (const e of entries) {
    const v = Number(e.amount) || 0;
    const open = !e.paid_at;
    if (e.direction === "receivable") t[open ? "aReceberAberto" : "aReceberQuitado"] += v;
    else if (e.direction === "payable") t[open ? "aPagarAberto" : "aPagarQuitado"] += v;
  }
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, round2(v)])) as typeof t;
}

// Fórmula do repasse líquido ao proprietário (aprovada em 02/12/2026). As diárias brutas são o valor ANTES da comissão do
// canal (líquido + comissão; 27/12/2026: antes a comissão saía duas vezes). A taxa de gestão vem, desde 19/12/2026, da
// DIVISÃO REAL do Airbnb em cada reserva PAGA no período (`gestao`, ver management-fee.ts): ninguém digita percentual.
// Enquanto o lado do gestor não for confirmado, ela sai como estimativa aguardando confirmação. Reserva sem divisão real
// fica sem gestão (vira pendência); só para ESSAS reservas um % dito na conversa (`taxaGestaoPct`) incide, sobre o valor
// pago por elas. Sem gestão derivada, o % incide sobre o valor pago pelas reservas (bruto menos comissão, sem danos nem
// ajustes); sem nenhum dos dois, o cálculo sai SEM gestão e isso é dito como pendência.
export function repasseLiquido(
  totais: { faturamentoBruto: number; comissaoCanal: number; taxaLimpeza: number; extras?: number },
  ledger: { aPagarAberto: number; aPagarQuitado: number; aReceberAberto: number; aReceberQuitado: number },
  taxaGestaoPct: number | null,
  gestao?: GestaoDerivada | null,
) {
  const derivada = gestao && gestao.reservasComGestao > 0 ? gestao : null;
  const valorPago = totais.faturamentoBruto - totais.comissaoCanal - (totais.extras ?? 0);
  const baseDoPct = derivada ? derivada.baseSemGestao : valorPago;
  const semDerivada = derivada ? derivada.reservasSemGestao : null;
  const gestaoPct = taxaGestaoPct == null || semDerivada === 0 ? 0 : round2((baseDoPct * taxaGestaoPct) / 100);
  const gestaoValor = round2((derivada?.valor ?? 0) + gestaoPct);
  const despesas = round2(ledger.aPagarAberto + ledger.aPagarQuitado);
  const recebiveis = round2(ledger.aReceberAberto + ledger.aReceberQuitado);
  const liquido = round2(
    totais.faturamentoBruto - totais.comissaoCanal - totais.taxaLimpeza - gestaoValor - despesas + recebiveis,
  );
  const pendencias: string[] = [];
  if (!derivada && taxaGestaoPct == null)
    pendencias.push("taxa de gestão (%) não informada: o repasse acima NÃO desconta gestão. Peça o percentual ao gestor.");
  if (derivada && derivada.reservasSemGestao > 0 && taxaGestaoPct == null)
    pendencias.push(
      `${derivada.reservasSemGestao} reserva(s) sem a divisão do pagamento informada pelo Airbnb: a gestão delas NÃO foi descontada.`,
    );
  if (derivada?.estimativa)
    pendencias.push(
      "taxa de gestão é ESTIMATIVA aguardando confirmação: o lado do gestor (anfitrião ou coanfitrião) foi deduzido pelos pagamentos e o gestor ainda não confirmou. Nunca apresente como valor definitivo.",
    );
  return {
    formula: "Diárias Brutas − Comissão OTA − Taxa de Limpeza − Taxa de Gestão − Despesas a Pagar + Recebíveis",
    componentes: {
      diariasBrutas: totais.faturamentoBruto,
      comissaoOta: totais.comissaoCanal,
      taxaLimpeza: totais.taxaLimpeza,
      taxaGestao: gestaoValor,
      taxaGestaoPct: derivada ? null : taxaGestaoPct,
      taxaGestaoOrigem: derivada
        ? derivada.estimativa
          ? "pagamentos do Airbnb (estimativa aguardando confirmação)"
          : "pagamentos do Airbnb (lado do gestor confirmado)"
        : taxaGestaoPct == null
          ? "não descontada"
          : "percentual informado na conversa",
      reservasComGestaoDosPagamentos: derivada?.reservasComGestao ?? 0,
      reservasSemDivisaoDoAirbnb: derivada?.reservasSemGestao ?? null,
      despesasAPagar: despesas,
      recebiveis,
    },
    repasseLiquido: liquido,
    repasseEhEstimativa: Boolean(derivada?.estimativa),
    pendencias,
  };
}
