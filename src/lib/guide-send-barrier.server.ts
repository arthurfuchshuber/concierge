/**
 * Barreira pré-envio no chat do guia (M7.5.23, etapa 2b). Leitura e decisão são as do Airbnb (`guest-ai/send-barrier`).
 *
 * Diferença do guia: a conversa que JÁ estava assumida por alguém quando o hóspede escreveu não conta como humano
 * novo. Assumir não cala a IA (regra do titular, 11/09/2026) e, vencida a pausa, ela volta a responder; só conta quem
 * assumiu, pausou ou falou durante a geração.
 */
import { resolvePause } from "@/lib/chat/pause";
import { sendVerdict } from "@/lib/guest-ai/crossed-reply.server";
import {
  HUMAN_BARRIER_REASONS,
  readSendBarrierState,
} from "@/lib/guest-ai/send-barrier";

export const UNKNOWN_STATE_REASON =
  "Não foi possível confirmar quem está atendendo — responder ao hóspede.";

/** `human` = a equipe entrou; `newer_guest` = há mensagem mais nova do hóspede; `answered` = outro turno respondeu. */
export type GuideBarrier = "clear" | "human" | "newer_guest" | "answered" | "unknown";

export function guideSendBarrier(
  admin: unknown,
  turn: {
    conversationId: string;
    trigger: { id: string; created_at: string } | null;
    /** Quem já era o responsável quando a mensagem chegou. */
    assigneeAtStart: string | null;
    ownRepliesUntil?: string | null;
    /** Falas da IA que o texto pronto já conhecia (M7.5.99). */
    aiRepliesSeen?: readonly string[];
  },
): () => Promise<GuideBarrier> {
  return async () => {
    const state = await readSendBarrierState(admin, turn.conversationId, turn.trigger, (row) =>
      resolvePause(admin, turn.conversationId, row),
    );
    const c = state.conversation;
    const sameAssignee = !!turn.assigneeAtStart && c?.assigned_to === turn.assigneeAtStart;
    const input = {
      triggerId: turn.trigger?.id ?? "",
      triggerCreatedAt: turn.trigger?.created_at ?? null,
      ...state,
      ownRepliesUntil: turn.ownRepliesUntil ?? null,
      conversation: c && sameAssignee ? { ...c, assigned_to: null } : c,
    };
    const verdict = await sendVerdict(admin, turn.conversationId, input, turn.aiRepliesSeen);
    if (!verdict.abort) return "clear";
    if (HUMAN_BARRIER_REASONS.has(verdict.reason)) return "human";
    if (verdict.reason === "newer_guest_message") return "newer_guest";
    return verdict.reason === "newer_ai_message" ? "answered" : "unknown";
  };
}
