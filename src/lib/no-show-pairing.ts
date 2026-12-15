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
