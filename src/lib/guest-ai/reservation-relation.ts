/**
 * M7.5.7 · subtema 1 (MULTI-RESERVATION-CONTINUITY, 17/12/2026) — relação entre a reserva da conversa e as outras
 * reservas confirmadas do MESMO hóspede (código PURO: nada de banco, rede ou relógio).
 *
 * Contrato aprovado pelo GPT (parecer do diagnóstico, 17/12):
 *  - identidade = mesma conta, mesma origem e mesmo id do hóspede no canal (conferido pelo carregador; nunca nome,
 *    telefone ou e-mail);
 *  - só a anterior IMEDIATA, a PRÓXIMA e as sobreposições (anomalias); nunca a cadeia inteira;
 *  - a relação é sempre calculada contra a reserva da conversa (3 consecutivas: cada uma só vê as vizinhas);
 *  - sobreposição nunca é continuidade;
 *  - linha com data inválida ⇒ o conjunto inteiro fica indisponível (nunca "não há outra reserva" por omissão).
 * O fato é CONTEXTO, não autoridade: a reserva da conversa continua sendo a única que a IA atende, e a D9 não muda.
 */

export const RESERVATION_RELATIONS = ["anterior", "consecutiva_antes", "consecutiva_depois", "futura", "sobreposta"] as const;
export type ReservationRelation = (typeof RESERVATION_RELATIONS)[number];

/** Uma reserva por datas (YYYY-MM-DD, saída exclusiva). */
export interface StayDates {
  id: string;
  propertyId: string;
  checkin: string;
  checkout: string;
}

export interface RelatedReservation {
  /** Id interno (só para o servidor achar a conversa emendada; nunca vai ao modelo). */
  reservationId: string;
  relation: ReservationRelation;
  checkin: string;
  checkout: string;
  sameProperty: boolean;
  /** Nome público do imóvel; `null` = sem nome público. */
  propertyName: string | null;
}

export type GuestReservationLinks =
  | {
      status: "available";
      /** Janela lida (relativa à reserva da conversa): o "nenhuma" só vale dentro dela. */
      window: { start: string; end: string };
      previous: RelatedReservation | null;
      next: RelatedReservation | null;
      overlaps: RelatedReservation[];
    }
  | { status: "unavailable" };

/** Janela da busca, relativa à reserva da conversa (parecer do GPT: -30/+180 dias). */
export const RESERVATION_LINK_WINDOW_DAYS = { before: 30, after: 180 } as const;
/** Teto de sobreposições listadas (são anomalias; o resto não muda a orientação). */
export const MAX_LISTED_OVERLAPS = 3;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: unknown): s is string => typeof s === "string" && ISO.test(s) && Number.isFinite(Date.parse(`${s}T00:00:00Z`));
export const validStay = (s: StayDates): boolean => validDate(s.checkin) && validDate(s.checkout) && s.checkout > s.checkin;

export function shiftDate(d: string, days: number): string {
  const t = Date.parse(`${d}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Relação de `other` com `current`. `null` = a mesma reserva ou datas inválidas. */
export function relateReservation(current: StayDates, other: StayDates): ReservationRelation | null {
  if (!validStay(current) || !validStay(other) || other.id === current.id) return null;
  if (other.checkin < current.checkout && other.checkout > current.checkin) return "sobreposta";
  if (other.checkout === current.checkin) return "consecutiva_antes";
  if (other.checkin === current.checkout) return "consecutiva_depois";
  if (other.checkout < current.checkin) return "anterior";
  return "futura";
}

/**
 * Monta o fato a partir das outras reservas JÁ filtradas por identidade (mesma conta, origem e id no canal, confirmadas).
 * `names` = nome público por imóvel. Qualquer linha com data inválida ⇒ `unavailable`.
 */
export function buildReservationLinks(
  current: StayDates,
  others: readonly StayDates[],
  names: ReadonlyMap<string, string | null>,
  window: { start: string; end: string },
): GuestReservationLinks {
  if (!validStay(current)) return { status: "unavailable" };
  const rel = (o: StayDates, relation: ReservationRelation): RelatedReservation => ({
    reservationId: o.id,
    relation,
    checkin: o.checkin,
    checkout: o.checkout,
    sameProperty: o.propertyId === current.propertyId,
    propertyName: names.get(o.propertyId) ?? null,
  });
  const before: RelatedReservation[] = [];
  const after: RelatedReservation[] = [];
  const overlaps: RelatedReservation[] = [];
  const seen = new Set<string>([current.id]);
  for (const o of others) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    if (!validStay(o)) return { status: "unavailable" };
    const r = relateReservation(current, o);
    if (r === null) return { status: "unavailable" };
    if (r === "sobreposta") overlaps.push(rel(o, r));
    else if (r === "anterior" || r === "consecutiva_antes") before.push(rel(o, r));
    else after.push(rel(o, r));
  }
  const byId = (a: RelatedReservation, b: RelatedReservation) => (a.reservationId < b.reservationId ? -1 : a.reservationId > b.reservationId ? 1 : 0);
  // anterior imediata: a que sai mais tarde (empate: a que entra mais tarde; depois o id, determinístico)
  before.sort((a, b) => (a.checkout !== b.checkout ? (a.checkout > b.checkout ? -1 : 1) : a.checkin !== b.checkin ? (a.checkin > b.checkin ? -1 : 1) : byId(a, b)));
  // próxima: a que entra mais cedo (empate: a que sai mais cedo; depois o id)
  after.sort((a, b) => (a.checkin !== b.checkin ? (a.checkin < b.checkin ? -1 : 1) : a.checkout !== b.checkout ? (a.checkout < b.checkout ? -1 : 1) : byId(a, b)));
  overlaps.sort((a, b) => (a.checkin !== b.checkin ? (a.checkin < b.checkin ? -1 : 1) : byId(a, b)));
  return {
    status: "available",
    window,
    previous: before[0] ?? null,
    next: after[0] ?? null,
    overlaps: overlaps.slice(0, MAX_LISTED_OVERLAPS),
  };
}

/** As reservas do mesmo hóspede em OUTRA acomodação, com nome público: o que a leitura do calendário deste imóvel não vê. */
export function staysElsewhere(links: GuestReservationLinks | null): Array<{ name: string; checkin: string; checkout: string }> {
  if (!links || links.status !== "available") return [];
  return [links.previous, links.next, ...links.overlaps].flatMap((r) =>
    r && !r.sameProperty && r.propertyName ? [{ name: r.propertyName, checkin: r.checkin, checkout: r.checkout }] : [],
  );
}

/** A conversa da reserva anterior só emenda quando ela é CONSECUTIVA e no MESMO imóvel (parecer do GPT). */
export function linkedStayReservationId(links: GuestReservationLinks | null | undefined): string | null {
  if (!links || links.status !== "available" || !links.previous) return null;
  const p = links.previous;
  return p.relation === "consecutiva_antes" && p.sameProperty ? p.reservationId : null;
}

/** Valor do fato `ctx:outras_reservas_do_hospede` (sem ids; o nome do imóvel passa pelo guard em `name`). */
export function reservationLinksFactValue(links: GuestReservationLinks, name: (s: string) => string): Record<string, unknown> {
  if (links.status !== "available") {
    return { status: "indisponivel", observacao: "nao_afirme_que_o_hospede_nao_tem_outras_reservas" };
  }
  const item = (r: RelatedReservation) => ({
    relacao: r.relation,
    entrada: r.checkin,
    saida: r.checkout,
    mesmo_imovel: r.sameProperty,
    ...(r.sameProperty ? {} : { imovel: r.propertyName === null ? null : name(r.propertyName) }),
  });
  return {
    status: "disponivel",
    janela: { de: links.window.start, ate: links.window.end },
    anterior: links.previous ? item(links.previous) : null,
    proxima: links.next ? item(links.next) : null,
    ...(links.overlaps.length ? { sobreposicoes_anomalas: links.overlaps.map(item) } : {}),
    autoridade: "so_a_reserva_desta_conversa",
  };
}
