/**
 * F2-B · B2.1 — LEITURA do histórico da conversa (somente leitura, projeção própria).
 *
 * - Só depois de um `ValidatedTurn` emitido por `scope.server.ts` (conversa, mensagem, imóvel e
 *   conta já conferidos): a consulta é filtrada pelo `conversation_id` DO TURNO.
 * - Projeção explícita e mínima (`HISTORY_MESSAGE_COLUMNS`): fica FORA quem enviou (uuid), número
 *   de WhatsApp de envio, caminho do anexo no storage, id externo do canal, custos e modelos de IA.
 * - Notas internas da equipe são filtradas NA CONSULTA (`is_internal_note = false`; 0 nulos em
 *   produção em 03/11/2026) e de novo na normalização.
 * - Sem truncamento: lê até `HISTORY_MAX_ROWS + 1` linhas; se passar do teto, devolve
 *   `over_limit` (nunca uma lista cortada). Maior conversa em produção: 100 mensagens.
 * - Cancelamento: toda consulta passa por `abortableDb(db, signal)`; cancelamento interrompe o turno
 *   (`GuestAiAbortedError`), não vira "histórico indisponível".
 *
 * O TEXTO das mensagens é livre e pode conter segredo digitado (21 mensagens em produção casam com
 * padrão de código de acesso): quem compõe o prompt é obrigado a passá-lo por um guard de texto
 * livre (secret-scrub, B2.2). Ver `composer.ts`.
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { LINKED_STAY_MAX_MESSAGES, classifySpeaker, normalizeHistory, normalizeLinkedStayHistory, type HistoryResult, type HistoryRow, type LinkedStayHistory } from "@/lib/guest-ai/history";
import { GuestAiAbortedError, abortableDb, getGuestAiDb, throwIfAborted, type GuestAiDb } from "./client.server";
import { cols } from "./projections";

/** Colunas lidas do histórico. Nenhuma de identidade de quem atende, telefone, storage ou custo. */
export const HISTORY_MESSAGE_COLUMNS = [
  "id",
  "conversation_id",
  "role",
  "sender_type",
  "channel",
  "content",
  "created_at",
  "is_internal_note",
  "delivery_status",
  "attachment_type",
  "attachment_duration_ms",
  "attachment_transcript",
  // item do Guia Digital que abriu o chat (migration 20261107030000; forma fechada, sem texto do hóspede)
  "guide_context",
] as const;

/** Teto de linhas por conversa. Acima disso: `over_limit` explícito (sem corte). */
export const HISTORY_MAX_ROWS = 500;

export async function fetchConversationHistory(
  turn: ValidatedTurn,
  deps: {
    db?: GuestAiDb;
    signal?: AbortSignal;
    /** Releitura (M7.1-OPS-01): vai até a mensagem MAIS NOVA do hóspede, não até a que disparou o turno. */
    throughLatestGuest?: boolean;
  } = {},
): Promise<HistoryResult> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  throwIfAborted(deps.signal);
  const db = abortableDb(deps.db ?? (await getGuestAiDb()), deps.signal);

  // CHAT CENTRAL (15/11/2026): conversas da MESMA reserva e do MESMO imóvel (WhatsApp, plataforma, guia) formam uma
  // conversa só para a IA. Sem reserva vinculada, ou em qualquer falha da busca, vale só a conversa do turno.
  let siblings: string[] = [];
  if (turn.reservationId) {
    try {
      const sib = await db
        .from("property_chat_conversations")
        .select("id")
        .eq("reservation_id", turn.reservationId)
        .eq("property_id", turn.propertyId)
        .limit(12);
      if (!sib.error && Array.isArray(sib.data)) {
        siblings = sib.data.map((r: { id?: unknown }) => String(r?.id ?? "")).filter((id: string) => id && id !== turn.conversationId);
      }
    } catch {
      siblings = [];
    }
  }
  throwIfAborted(deps.signal);

  let data: unknown;
  try {
    const base = db.from("property_chat_messages").select(cols(HISTORY_MESSAGE_COLUMNS));
    const res = await (siblings.length > 0
      ? base.in("conversation_id", [turn.conversationId, ...siblings])
      : base.eq("conversation_id", turn.conversationId))
      .eq("is_internal_note", false)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(HISTORY_MAX_ROWS + 1);
    if (res.error) {
      throwIfAborted(deps.signal);
      return { status: "unavailable", reason: "lookup_failed" };
    }
    data = res.data;
  } catch (e) {
    if (e instanceof GuestAiAbortedError || deps.signal?.aborted) throw new GuestAiAbortedError();
    return { status: "unavailable", reason: "lookup_failed" };
  }
  throwIfAborted(deps.signal);

  const rows = Array.isArray(data) ? (data as HistoryRow[]) : null;
  if (!rows) return { status: "unavailable", reason: "lookup_failed" };
  if (rows.length > HISTORY_MAX_ROWS) return { status: "unavailable", reason: "over_limit" };
  // linhas já em ordem de criação; notas internas ficaram fora na consulta
  const latestGuest = deps.throughLatestGuest
    ? rows.filter((r) => r.is_internal_note === false && classifySpeaker(r.role, r.sender_type) === "guest").at(-1)
    : undefined;
  return normalizeHistory(rows, {
    conversationId: turn.conversationId,
    currentMessageId: latestGuest?.id ?? turn.messageId,
    siblingConversationIds: siblings,
  });
}

/**
 * M7.5.7.1 (parecer do GPT, 17/12/2026): conversa da reserva CONSECUTIVA ANTERIOR do mesmo hóspede, só no MESMO imóvel
 * do turno (`reservationId` vem de `linkedStayReservationId`, calculado pelo código puro). Lê as conversas dessa reserva
 * no imóvel do turno (nunca a do turno) e as últimas `LINKED_STAY_MAX_MESSAGES` mensagens, sem notas internas. Qualquer
 * falha ⇒ `null` (o bloco não entra; o turno segue). Cancelamento interrompe o turno, como no histórico principal.
 */
/** Teto de conversas da reserva emendada; atingido ⇒ o bloco não entra. */
export const LINKED_STAY_MAX_CONVERSATIONS = 12;

export async function fetchLinkedStayHistory(
  turn: ValidatedTurn,
  reservationId: string,
  deps: { db?: GuestAiDb; signal?: AbortSignal } = {},
): Promise<LinkedStayHistory | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!reservationId || reservationId === turn.reservationId) return null;
  throwIfAborted(deps.signal);
  const db = abortableDb(deps.db ?? (await getGuestAiDb()), deps.signal);
  try {
    const conv = await db
      .from("property_chat_conversations")
      .select("id")
      .eq("reservation_id", reservationId)
      .eq("property_id", turn.propertyId)
      .order("id", { ascending: true })
      .limit(LINKED_STAY_MAX_CONVERSATIONS);
    // parecer do GPT (17/12): chegar ao teto não prova o conjunto inteiro ⇒ sem memória parcial (bloco não entra)
    if (conv.error || !Array.isArray(conv.data) || conv.data.length >= LINKED_STAY_MAX_CONVERSATIONS) return null;
    const ids = (conv.data as Array<{ id?: unknown }>).map((r) => String(r?.id ?? "")).filter((id) => id && id !== turn.conversationId);
    if (ids.length === 0) return null;
    throwIfAborted(deps.signal);
    const res = await db
      .from("property_chat_messages")
      .select(cols(HISTORY_MESSAGE_COLUMNS))
      .in("conversation_id", ids)
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(LINKED_STAY_MAX_MESSAGES + 1);
    if (res.error || !Array.isArray(res.data)) return null;
    return normalizeLinkedStayHistory(res.data as HistoryRow[], ids);
  } catch (e) {
    if (e instanceof GuestAiAbortedError || deps.signal?.aborted) throw new GuestAiAbortedError();
    return null;
  }
}
