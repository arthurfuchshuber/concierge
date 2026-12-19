/**
 * FASE 58 (19/12/2026, UNIFIED-CHAT-CHANNELS, diretriz do titular): chave canônica que junta, no Atendimento, as
 * conversas da MESMA reserva no MESMO imóvel (Airbnb, Guia Digital, WhatsApp) numa linha só.
 *
 * Ordem da chave:
 *  1. `reservation_id` da conversa (vínculo oficial, o mesmo que a IA usa) ⇒ `${imóvel}|resv_id:${id}`;
 *  2. sem vínculo, o código da reserva resolvido. Se esse código pertence, no mesmo imóvel, a UMA reserva já
 *     vinculada a outra conversa da lista, a chave é a dessa reserva (senão a conversa do guia, sem vínculo, ficaria
 *     separada da conversa do Airbnb vinculada à mesma reserva, o que hoje já é unificado pelo código) ⇒
 *     `${imóvel}|resv_id:${id}`; senão `${imóvel}|resv_code:${CÓDIGO}`;
 *  3. sem nada disso (consulta pré-reserva) ⇒ `__solo__:${conversa}`: nunca junta com outra.
 *
 * Nunca junta por nome. O imóvel faz parte de toda chave: conversas de imóveis (ou contas) diferentes nunca se
 * misturam, e duas reservas do mesmo hóspede (estadias seguidas) têm ids e códigos diferentes, logo linhas diferentes.
 */

export type UnifyConversation = {
  id: string;
  property_id: string | null;
  reservation_id?: string | null;
};

export type UnifyReservationRow = {
  id: string;
  property_id: string;
  external_uid?: string | null;
  guest_contacts?: { code?: string | null } | null;
};

const clean = (s: string | null | undefined) => String(s ?? "").trim();
const upper = (s: string | null | undefined) => clean(s).toUpperCase();

/** Código da reserva como o resto do Atendimento lê: `guest_contacts.code`, senão `external_uid`. */
export function reservationCodeOf(r: UnifyReservationRow): string {
  return upper(r.guest_contacts?.code) || upper(r.external_uid);
}

/**
 * Índice `${imóvel}|CÓDIGO` → `reservation_id`, a partir das reservas vinculadas e do código que cada conversa
 * vinculada já resolveu. Código que apontaria para DUAS reservas diferentes no mesmo imóvel fica fora (ambíguo).
 */
export function buildReservationCodeIndex(
  conversations: readonly UnifyConversation[],
  codeOfConversation: (id: string) => string | null | undefined,
  reservations: readonly UnifyReservationRow[],
): Map<string, string> {
  const index = new Map<string, string>();
  const ambiguous = new Set<string>();
  const put = (propertyId: string, code: string, reservationId: string) => {
    if (!propertyId || !code || !reservationId) return;
    const k = `${propertyId}|${code}`;
    if (ambiguous.has(k)) return;
    const prev = index.get(k);
    if (prev && prev !== reservationId) {
      index.delete(k);
      ambiguous.add(k);
      return;
    }
    index.set(k, reservationId);
  };
  const linked = new Set(conversations.map((c) => clean(c.reservation_id)).filter(Boolean));
  for (const r of reservations) {
    if (!linked.has(r.id)) continue;
    put(r.property_id, reservationCodeOf(r), r.id);
  }
  for (const c of conversations) {
    const rid = clean(c.reservation_id);
    if (!rid || !c.property_id) continue;
    // a reserva vinculada é do mesmo imóvel da conversa; se a linha da reserva diz outro imóvel, não indexa
    const row = reservations.find((r) => r.id === rid);
    if (row && row.property_id !== c.property_id) continue;
    put(c.property_id, upper(codeOfConversation(c.id)), rid);
  }
  return index;
}

/** Chave canônica de agrupamento de uma conversa da lista do Atendimento. */
export function canonicalConversationKey(
  c: UnifyConversation,
  code: string | null | undefined,
  codeIndex: ReadonlyMap<string, string>,
): string {
  const propId = clean(c.property_id);
  const rid = clean(c.reservation_id);
  if (propId && rid) return `${propId}|resv_id:${rid}`;
  const cd = upper(code);
  if (propId && cd) {
    const mapped = codeIndex.get(`${propId}|${cd}`);
    return mapped ? `${propId}|resv_id:${mapped}` : `${propId}|resv_code:${cd}`;
  }
  return `__solo__:${c.id}`;
}

/**
 * Histórico da conversa aberta: uma conversa irmã (mesmo imóvel) entra pelo vínculo quando tem o MESMO
 * `reservation_id` da reserva da conversa aberta, e NUNCA entra quando está vinculada a OUTRA reserva (mesmo que o
 * nome ou o telefone batam: é outra estadia). `null` = sem vínculo dos dois lados, decide a regra antiga.
 */
export function siblingReservationVerdict(
  anchorReservationId: string | null | undefined,
  siblingReservationId: string | null | undefined,
): "same" | "other" | null {
  const a = clean(anchorReservationId);
  const s = clean(siblingReservationId);
  if (a && s) return a === s ? "same" : "other";
  return null;
}
