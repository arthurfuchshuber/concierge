/**
 * FATURAMENTO POR ANÚNCIO, UMA FONTE SÓ (27/12/2026, regra do titular: a mesma informação nunca vem de dois caminhos).
 * Tudo sai da função `listing_earnings` do banco, que lê o extrato dos canais. Nenhum outro lugar soma reservas para
 * dizer faturamento. Aqui só se agrupa e se arredonda; o que o canal ainda não pagou e o que não tem registro no extrato
 * ficam sempre à parte.
 */
export type EarningsRow = {
  channel: string;
  property_id: string;
  listing_id: string | null;
  listing_title: string | null;
  is_twin: boolean;
  /** AAAA-MM: mês do pagamento; em `scheduled` e `unrecorded`, mês do check-in. */
  month: string;
  /**
   * `received` = pago; `to_confirm` = pagamento avisado, ainda fora do arquivo; `scheduled` = ainda não pago;
   * `unrecorded` = o canal já devia ter pago e o extrato não tem nenhuma linha: falta importar o arquivo do período.
   */
  state: "received" | "to_confirm" | "scheduled" | "unrecorded";
  currency: string;
  /** Reservas da linha. A mesma pode ser paga em dois meses: conte códigos distintos, nunca some contagens. */
  codes: string[];
  /** Reservas em que só se conhece a cota do coanfitrião. */
  host_unknown: string[];
  /**
   * Ids das reservas da linha (`property_reservations`), para a taxa de gestão sair das MESMAS reservas pagas no período.
   * Ausente enquanto a migration 20261227200000 não for aplicada.
   */
  reservation_ids?: string[];
  net: number;
  host: number;
  cohost: number;
  channel_fee: number;
  cleaning_fee: number;
  extras: number;
  estimated_splits: number;
};

export type Earnings = {
  reservations: number;
  /** Bruto = líquido + comissão do canal. */
  gross: number;
  channel_fee: number;
  /** O que o canal pagou: anfitrião + coanfitrião. */
  net: number;
  host: number;
  cohost: number;
  cleaning_fee: number;
  /** Parte do líquido que não é a reserva: danos, devoluções, ajustes e taxas. */
  extras: number;
  /** Parte do líquido que ainda é só aviso de pagamento. */
  to_confirm: number;
  /** Ainda não pago pelo canal: fora de todos os valores acima. */
  scheduled: {
    reservations: number;
    net: number;
    host: number;
    cohost: number;
    estimated_splits: number;
  };
  /** Sem registro no extrato: nem recebido, nem a receber. Fora de todos os valores acima. */
  unrecorded: { reservations: number; net: number };
  /** Reservas pagas cuja parte do anfitrião não se conhece (faltou o arquivo dele). */
  host_unknown: number;
  /** `false` = o total está incompleto, por `unrecorded` ou `host_unknown`. */
  complete: boolean;
};

type RpcDb = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};

/** Lê a fonte única. Erro nunca vira "sem faturamento": quem chama decide o que dizer. */
export async function fetchListingEarnings(
  db: unknown,
  propertyIds: string[],
  from: string,
  to: string,
): Promise<{
  rows: EarningsRow[];
  /** Imóveis pedidos sem permissão financeira: faltam nos valores e quem mostra tem de dizer. */
  denied: string[];
  error: { code?: string; message: string } | null;
}> {
  const none = { rows: [], denied: [] };
  if (propertyIds.length === 0) return { ...none, error: null };
  const { data, error } = await (db as RpcDb).rpc("listing_earnings", {
    p_property_ids: propertyIds,
    p_from: from,
    p_to: to,
  });
  if (error) return { ...none, error };
  const d = data as { rows?: unknown; denied?: unknown } | null;
  if (!Array.isArray(d?.rows) || !Array.isArray(d.denied))
    return { ...none, error: { message: "resposta inesperada" } };
  return { rows: d.rows as EarningsRow[], denied: d.denied as string[], error: null };
}

const cents = (v: number) => Math.round(Number(v) * 100);

/** Soma linhas da MESMA moeda, em centavos. */
export function sumEarnings(rows: readonly EarningsRow[]): Earnings {
  const paid = rows.filter((r) => r.state === "received" || r.state === "to_confirm");
  const due = rows.filter((r) => r.state === "scheduled");
  const missing = rows.filter((r) => r.state === "unrecorded");
  const sum = (list: readonly EarningsRow[], f: (r: EarningsRow) => number) =>
    list.reduce((a, r) => a + cents(f(r)), 0) / 100;
  const count = (list: readonly EarningsRow[], f: (r: EarningsRow) => string[]) =>
    new Set(list.flatMap((r) => f(r).map((code) => `${r.channel} ${code}`))).size;
  const hostUnknown = count(paid, (r) => r.host_unknown);
  return {
    reservations: count(paid, (r) => r.codes),
    gross: (cents(sum(paid, (r) => r.net)) + cents(sum(paid, (r) => r.channel_fee))) / 100,
    channel_fee: sum(paid, (r) => r.channel_fee),
    net: sum(paid, (r) => r.net),
    host: sum(paid, (r) => r.host),
    cohost: sum(paid, (r) => r.cohost),
    cleaning_fee: sum(paid, (r) => r.cleaning_fee),
    extras: sum(paid, (r) => r.extras),
    to_confirm: sum(
      paid.filter((r) => r.state === "to_confirm"),
      (r) => r.net,
    ),
    scheduled: {
      reservations: count(due, (r) => r.codes),
      net: sum(due, (r) => r.net),
      host: sum(due, (r) => r.host),
      cohost: sum(due, (r) => r.cohost),
      estimated_splits: due.reduce((a, r) => a + Number(r.estimated_splits), 0),
    },
    unrecorded: { reservations: count(missing, (r) => r.codes), net: sum(missing, (r) => r.net) },
    host_unknown: hostUnknown,
    complete: missing.length === 0 && hostUnknown === 0,
  };
}

/** Agrupa pela chave, na ordem em que aparece. */
export function groupEarnings(
  rows: readonly EarningsRow[],
  key: (r: EarningsRow) => unknown,
): EarningsRow[][] {
  const groups = new Map<string, EarningsRow[]>();
  for (const r of rows) {
    const k = JSON.stringify(key(r));
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()];
}

/** Um grupo por anúncio: o gêmeo nunca se junta ao principal. */
export const byListing = (rows: readonly EarningsRow[]) =>
  groupEarnings(rows, (r) => [
    r.channel,
    r.property_id,
    r.listing_id ?? r.listing_title,
    r.listing_id !== null,
    r.currency,
  ]);

export const byMonth = (rows: readonly EarningsRow[]) =>
  groupEarnings(rows, (r) => r.month)
    .map((g) => ({ month: g[0]!.month, ...sumEarnings(g) }))
    .sort((a, b) => a.month.localeCompare(b.month));

/**
 * Reservas pagas (recebido ou avisado) nas linhas, para a taxa de gestão sair das mesmas reservas do faturamento.
 * `null` = o banco ainda não manda a lista (falta a migration 20261227200000): quem chama não deriva gestão e diz isso.
 */
export function paidReservationIds(rows: readonly EarningsRow[]): string[] | null {
  const paid = rows.filter((r) => r.state === "received" || r.state === "to_confirm");
  if (paid.some((r) => !Array.isArray(r.reservation_ids))) return null;
  return [...new Set(paid.flatMap((r) => r.reservation_ids ?? []))];
}
