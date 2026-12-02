// CONCILIAÇÃO FINANCEIRA POR IMÓVEL (02/12/2026, parte PURA): cruza o que as reservas dizem ter rendido com a regra de
// composição já documentada (líquido do anfitrião = valor da reserva − repasse do co-anfitrião) e aponta o que não fecha.
// Não aplica taxa de gestão nem sinal dos lançamentos locais: isso depende de decisão do titular (premissas na saída).
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type ReconcileReservation = {
  id: string;
  checkin_date: string;
  checkout_date: string;
  status: string;
  source: string;
  amount: number | null;
  ota_commission: number | null;
  cleaning_fee: number | null;
  cohost_payout: number | null;
  host_net_payout: number | null;
};

export type Discrepancy = { reservaId: string; checkin: string; tipo: string; detalhe: string };

const TOLERANCE = 0.05;
const n = (v: number | null | undefined) => (v == null ? 0 : Number(v));
const round2 = (v: number) => Math.round(v * 100) / 100;

export function reconcileProperty(rows: ReconcileReservation[]) {
  // só estadias reais: bloqueio manual não rende, cancelada não conta
  const stays = rows.filter((r) => r.status === "confirmed" || r.status === "completed");
  const discrepancias: Discrepancy[] = [];
  for (const r of stays) {
    const base = { reservaId: r.id, checkin: r.checkin_date };
    if (r.amount == null)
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
      const esperado = n(r.amount) - n(r.cohost_payout);
      if (Math.abs(esperado - n(r.host_net_payout)) > TOLERANCE)
        discrepancias.push({
          ...base,
          tipo: "liquido_diverge",
          detalhe: `valor − co-anfitrião = ${round2(esperado)}, mas o líquido registrado é ${round2(n(r.host_net_payout))}`,
        });
    }
    if (r.amount != null && r.cleaning_fee == null)
      discrepancias.push({
        ...base,
        tipo: "sem_taxa_limpeza",
        detalhe: "taxa de limpeza não identificada na reserva",
      });
  }
  const sum = (f: (r: ReconcileReservation) => number | null) =>
    round2(stays.reduce((a, r) => a + n(f(r)), 0));
  return {
    estadias: stays.length,
    totais: {
      faturamentoBruto: sum((r) => r.amount),
      comissaoCanal: sum((r) => r.ota_commission),
      taxaLimpeza: sum((r) => r.cleaning_fee),
      repasseCoAnfitriao: sum((r) => r.cohost_payout),
      liquidoDoAnfitriao: sum((r) => r.host_net_payout),
    },
    discrepancias,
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
