// PAR DA ESTADIA NO "NÃO COMPARECEU" (15/12/2026, M7.1 Operational F3).
// `markNoShow` completa o identificador que faltou procurando a reserva pelo imóvel + data de entrada. Antes pegava a
// primeira linha (`limit(1)`, sem filtro de situação): com uma reserva cancelada ou duplicada no mesmo dia, o
// "Não compareceu" podia ser gravado na reserva errada. Agora só reserva viva conta e, havendo mais de uma, nada é
// completado (o card clicado segue com o identificador que tinha).

/** Situações em que a reserva é a estadia de verdade daquele dia. */
export const NO_SHOW_PAIR_STATUSES = ["confirmed", "completed"] as const;

/** Quantas linhas ler para saber se o par é único. */
export const NO_SHOW_PAIR_PROBE = 2;

export type NoShowPairRow = { id?: string | null; status?: string | null };

/** A reserva está viva (é a estadia de verdade)? Regra estrita, usada para COMPLETAR o par automaticamente. */
export function isLiveReservationStatus(status: string | null | undefined): boolean {
  return (NO_SHOW_PAIR_STATUSES as readonly string[]).includes(String(status));
}

/**
 * Reserva escolhida EXPLICITAMENTE no card: recusada só se cancelada (inclui `cancelled_duplicate`) ou bloqueio, a mesma
 * regra que tira a reserva do quadro (`isRealReservation` em arrival-board.server.ts), para nunca recusar um card que
 * o quadro mostra como estadia.
 */
export function isDeadReservationStatus(status: string | null | undefined): boolean {
  const s = String(status ?? "").toLowerCase();
  return s.includes("cancel") || s.includes("block");
}

export const MSG_NO_SHOW_NOT_LIVE =
  "Essa reserva não está ativa (foi cancelada ou substituída), então o “Não compareceu” não pode ser marcado nela.";

/** O id da única reserva viva entre as linhas; nenhuma ou mais de uma ⇒ null. */
export function uniqueLiveReservationId(
  rows: readonly NoShowPairRow[] | null | undefined,
): string | null {
  const live = (rows ?? []).filter(
    (r) =>
      typeof r.id === "string" &&
      r.id &&
      (NO_SHOW_PAIR_STATUSES as readonly string[]).includes(String(r.status)),
  );
  return live.length === 1 ? (live[0]!.id as string) : null;
}

// CHECK-IN JÁ CONFIRMADO (26/12/2026, achado de segurança): "Não compareceu" nunca sobrescreve um check-in concluído.
// Sem isso, um clique tirava o acesso ao guia e aos códigos de um hóspede que já está no imóvel. Para corrigir um
// check-in dado por engano, primeiro se desfaz o check-in (ação de gestão) e só então se marca o não comparecimento.
export const MSG_NO_SHOW_AFTER_CHECKIN =
  "O check-in desta estadia já foi confirmado. Desfaça o check-in antes de marcar “Não compareceu”.";

export function checkinAlreadyConfirmed(
  row: { status?: string | null; done_at?: string | null } | null | undefined,
): boolean {
  return !!row && (row.status === "done" || !!row.done_at);
}
