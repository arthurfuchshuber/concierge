// TAXA DE GESTÃO DERIVADA DOS PAGAMENTOS (19/12/2026, decisão do titular): ninguém digita percentual. A taxa de gestão de
// cada reserva sai da DIVISÃO REAL que o Airbnb fez entre anfitrião e coanfitrião (`cohost_payout`, nunca a estimativa).
// O lado do gestor (anfitrião ou coanfitrião) é DEDUZIDO por perfil do Airbnb e vale como "estimativa aguardando
// confirmação" até o gestor confirmar; a confirmação (ou a troca) fica no histórico `manager_side_events`.
// Sem divisão real, ou com divisão que não fecha com nenhuma regra, a reserva NÃO tem taxa de gestão: nunca se inventa.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type ManagerSide = "host" | "cohost";

export type SplitReservation = {
  id: string;
  status: string;
  net_total?: number | null;
  amount?: number | null;
  cleaning_fee: number | null;
  cohost_payout: number | null;
};

// Como o Airbnb dividiu a reserva. N = total líquido, C = limpeza, K = parte do coanfitrião. Só % inteiro (o Airbnb só
// aceita % inteiro), tolerância de 0,05 p.p., mesma régua da blindagem do coanfitrião (migration 20261217180000).
//   limpeza_mais_pct : K = C + p% de (N − C)  → coanfitrião leva a limpeza
//   pct_sem_limpeza  : K = p% de (N − C)      → anfitrião leva a limpeza
// Qualquer outra forma (só limpeza, % sobre o total com limpeza, valor que não fecha) = não dá para separar a limpeza da
// gestão com certeza, então a reserva fica sem taxa de gestão.
export type SplitShape = {
  rule: "limpeza_mais_pct" | "pct_sem_limpeza";
  cohostPctOfRest: number;
  cohostGetsCleaning: boolean;
  n: number;
  c: number;
  k: number;
};

const PCT_TOL = 0.05;
const round2 = (v: number) => Math.round(v * 100) / 100;
const isInt = (p: number) => Math.abs(p - Math.round(p)) < PCT_TOL;
const valor = (r: SplitReservation) =>
  r.net_total != null ? Number(r.net_total) : r.amount != null ? Number(r.amount) : null;

export function classifySplit(r: SplitReservation): SplitShape | null {
  if (r.status !== "confirmed" && r.status !== "completed") return null;
  const n = valor(r);
  const c = r.cleaning_fee == null ? null : Number(r.cleaning_fee);
  const k = r.cohost_payout == null ? null : Number(r.cohost_payout);
  if (n == null || !(n > 0) || k == null || !(k > 0) || c == null || c < 0 || !(n > c) || k > n)
    return null;
  if (c > 0 && Math.abs(k - c) < 0.05) return null; // só a limpeza: não há fatia de diária para comparar
  const pL = c > 0 && k > c ? ((k - c) / (n - c)) * 100 : null;
  const pS = (k / (n - c)) * 100;
  const okL = pL != null && isInt(pL) && Math.round(pL) > 0 && Math.round(pL) < 100;
  const okS = isInt(pS) && Math.round(pS) > 0 && Math.round(pS) < 100;
  // as duas formas fecham ao mesmo tempo (coincidência de valores) = não dá para saber quem levou a limpeza
  if (okL && okS) return null;
  if (okL && pL != null)
    return {
      rule: "limpeza_mais_pct",
      cohostPctOfRest: Math.round(pL),
      cohostGetsCleaning: true,
      n,
      c,
      k,
    };
  if (okS)
    return {
      rule: "pct_sem_limpeza",
      cohostPctOfRest: Math.round(pS),
      cohostGetsCleaning: false,
      n,
      c,
      k,
    };
  return null;
}

// Voto de UMA reserva: o gestor é quem fica com a MENOR fatia das diárias (sem a limpeza). Fatia de 50% = sem voto.
export function sideVote(shape: SplitShape): ManagerSide | null {
  if (shape.cohostPctOfRest < 50) return "cohost";
  if (shape.cohostPctOfRest > 50) return "host";
  return null;
}

export const MIN_VOTES = 3;
export const MIN_AGREEMENT = 0.8;

export type SideDeduction = {
  side: ManagerSide | null;
  votos: { host: number; cohost: number };
  concordancia: number;
  motivo: "deduzido" | "poucas_reservas" | "divisao_mista";
};

// Dedução por perfil do Airbnb: precisa de pelo menos MIN_VOTES reservas com divisão que fecha e MIN_AGREEMENT delas
// apontando o mesmo lado. Senão o lado fica sem dedução (e o perfil não tem taxa de gestão até o gestor confirmar).
export function deduceManagerSide(rows: SplitReservation[]): SideDeduction {
  const votos = { host: 0, cohost: 0 };
  for (const r of rows) {
    const s = classifySplit(r);
    const v = s ? sideVote(s) : null;
    if (v) votos[v] += 1;
  }
  const total = votos.host + votos.cohost;
  if (total < MIN_VOTES) return { side: null, votos, concordancia: 0, motivo: "poucas_reservas" };
  const side: ManagerSide = votos.host >= votos.cohost ? "host" : "cohost";
  const concordancia = Math.round((votos[side] / total) * 1000) / 1000;
  if (concordancia < MIN_AGREEMENT)
    return { side: null, votos, concordancia, motivo: "divisao_mista" };
  return { side, votos, concordancia, motivo: "deduzido" };
}

export type ManagementFee = { valor: number; pctDasDiarias: number; regra: SplitShape["rule"] };

// Taxa de gestão (R$) de UMA reserva = fatia do gestor nas diárias, SEM a limpeza (a limpeza já sai à parte na fórmula
// aprovada em 02/12/2026). Se a própria reserva aponta o lado oposto ao do perfil, ela fica sem taxa (não se força).
export function managementFeeFor(
  r: SplitReservation,
  side: ManagerSide | null,
): ManagementFee | null {
  if (!side) return null;
  const s = classifySplit(r);
  if (!s) return null;
  const v = sideVote(s);
  if (v !== side) return null;
  const resto = s.n - s.c;
  const cohostDiarias = s.cohostGetsCleaning ? s.k - s.c : s.k;
  const fatia = side === "cohost" ? cohostDiarias : resto - cohostDiarias;
  return {
    valor: round2(fatia),
    pctDasDiarias: side === "cohost" ? s.cohostPctOfRest : 100 - s.cohostPctOfRest,
    regra: s.rule,
  };
}

export type SideStatus = {
  side: ManagerSide | null;
  // confirmado = o gestor confirmou (ou trocou) o lado; estimativa = só a dedução, aguardando confirmação.
  situacao: "confirmado" | "estimativa_aguardando_confirmacao" | "sem_deducao";
  deducao: SideDeduction;
};

// Confirmação humana vence a dedução; sem confirmação vale a dedução, sempre marcada como estimativa.
export function resolveSide(deducao: SideDeduction, confirmado: ManagerSide | null): SideStatus {
  if (confirmado) return { side: confirmado, situacao: "confirmado", deducao };
  if (deducao.side)
    return { side: deducao.side, situacao: "estimativa_aguardando_confirmacao", deducao };
  return { side: null, situacao: "sem_deducao", deducao };
}

export type GestaoDerivada = {
  valor: number;
  reservasComGestao: number;
  reservasSemGestao: number;
  // diárias brutas das reservas SEM taxa derivada (base de um % informado na conversa, se houver)
  baseSemGestao: number;
  estimativa: boolean;
};

// Soma a taxa de gestão derivada de um conjunto de reservas, dado o lado do gestor de cada uma.
export function sumManagementFees(
  rows: SplitReservation[],
  sideOf: (r: SplitReservation) => SideStatus | null,
): GestaoDerivada {
  let total = 0;
  let com = 0;
  let sem = 0;
  let base = 0;
  let estimativa = false;
  for (const r of rows) {
    if (r.status !== "confirmed" && r.status !== "completed") continue;
    const st = sideOf(r);
    const fee = managementFeeFor(r, st?.side ?? null);
    if (fee) {
      total += fee.valor;
      com += 1;
      if (st?.situacao !== "confirmado") estimativa = true;
    } else {
      sem += 1;
      base += valor(r) ?? 0;
    }
  }
  return {
    valor: round2(total),
    reservasComGestao: com,
    reservasSemGestao: sem,
    baseSemGestao: round2(base),
    estimativa,
  };
}

// Texto do aviso (regra do titular: português simples, sem termo técnico).
export function managerSideNoticeText(pendentes: number): string {
  if (pendentes <= 0) return "";
  return pendentes === 1
    ? "Calculamos a taxa de gestão pelos pagamentos do Airbnb, mas falta você confirmar de que lado você está em 1 perfil do Airbnb. Até lá, os valores aparecem como estimativa."
    : `Calculamos a taxa de gestão pelos pagamentos do Airbnb, mas falta você confirmar de que lado você está em ${pendentes} perfis do Airbnb. Até lá, os valores aparecem como estimativa.`;
}
