/**
 * HANDOFF LIFECYCLE C0 (07/12/2026, contenção de segurança): a pausa da IA quando a equipe fala direto.
 *
 * Antes, o envio humano (texto e anexo) gravava a mensagem e SÓ DEPOIS pausava a IA, ignorando o erro do update. Se a
 * pausa não fosse gravada (erro de banco ou RLS filtrando a linha, que no PostgREST não é erro: volta 0 linhas), a
 * mensagem já tinha saído e a IA seguia livre para falar por cima do atendente, sem ninguém saber.
 *
 * Agora a ordem é: pausar (conferindo que a linha foi gravada) → enviar. Se a pausa falhar, nada é enviado. Se o envio
 * falhar de forma DEFINITIVA (o canal recusou, a gravação falhou), a pausa é desfeita para não deixar a conversa num
 * estado que ninguém pediu; o desfazer só vale se ninguém mexeu na pausa nesse meio-tempo (mesmo `paused_until`).
 * Resultado incerto (exceção no meio da entrega) mantém a pausa: na dúvida a proteção prevalece, e ela expira sozinha.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const PAUSE_FAILED_MESSAGE =
  "Não foi possível pausar a IA nesta conversa. Nada foi enviado; tente de novo.";

export type HumanPausePatch = Record<string, unknown> & { ai_paused: true; paused_until: string };

/** Grava a pausa e confirma que a linha foi de fato atualizada; senão lança e o chamador não envia nada. */
export async function applyHumanPause(
  db: SupabaseClient,
  conversationId: string,
  patch: HumanPausePatch,
): Promise<void> {
  const { data, error } = await db
    .from("property_chat_conversations")
    .update(patch as never)
    .eq("id", conversationId)
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) throw new Error(PAUSE_FAILED_MESSAGE);
}

/**
 * Desfaz a pausa gravada por `applyHumanPause`. Compara e devolve, campo a campo: só volta ao valor anterior o campo
 * que AINDA tem o valor que nós gravamos. O que outro caminho mudou nesse meio-tempo fica (ex.: a falha de entrega no
 * Airbnb força `status = needs_human` por `reportDeliveryFailure`; esse handoff forçado nunca é desfeito). Só toca a
 * linha se a pausa ainda é a nossa (mesmo `paused_until`). Nunca lança: devolve `false` (e registra) quando não
 * conseguiu desfazer.
 */
export async function revertHumanPause(
  db: SupabaseClient,
  conversationId: string,
  before: Record<string, unknown>,
  patch: HumanPausePatch,
): Promise<boolean> {
  try {
    const { data: now, error: readErr } = await db
      .from("property_chat_conversations")
      .select(Object.keys(patch).join(", "))
      .eq("id", conversationId)
      .maybeSingle();
    if (readErr) throw readErr;
    const current = (now ?? null) as Record<string, unknown> | null;
    if (!current || current.paused_until !== patch.paused_until) return false; // a pausa já não é a nossa
    const restore: Record<string, unknown> = {};
    for (const k of Object.keys(patch)) {
      if (current[k] === patch[k]) restore[k] = k in before ? (before[k] ?? null) : null;
    }
    const { data, error } = await db
      .from("property_chat_conversations")
      .update(restore as never)
      .eq("id", conversationId)
      .eq("paused_until", patch.paused_until)
      .select("id");
    if (error) throw error;
    return Array.isArray(data) && data.length > 0;
  } catch (e) {
    console.error("[handoff] não consegui desfazer a pausa após falha no envio", e);
    return false;
  }
}
