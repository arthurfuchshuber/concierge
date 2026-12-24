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

export const MSG_NO_SHOW_AFTER_CHECKIN =
  "O check-in desta estadia já foi confirmado. Desfaça o check-in antes de marcar “Não compareceu”.";

/** Achado de segurança (24/12/2026): uma chegada já confirmada nunca vira "Não compareceu" por cima. */
export function checkinAlreadyConfirmed(rows: ReadonlyArray<{ status?: string | null; done_at?: string | null }> | null | undefined): boolean {
  return (rows ?? []).some((r) => r.status === "done" || !!r.done_at);
}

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
