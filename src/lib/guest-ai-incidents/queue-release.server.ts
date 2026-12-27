/**
 * SAÍDA DA FILA depois da baixa de uma ocorrência (M7.5.50, 26/12/2026). Encerrar a ocorrência e tirar a conversa de
 * "Humano" são decisões separadas: o leitor diz se TUDO o que está no motivo da fila acabou, e aqui o código confere que
 * nada mais espera a equipe. Leitura com falha, estado diferente do que foi lido ou pedido da plataforma ⇒ fica na fila.
 * Não envia mensagem nem chama modelo.
 */
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { PLATFORM_CHANGE_REASON } from "./contracts";
import { loadProblemCases } from "./problem-transfer.server";
import { loadCentralMessages, loadDecisionCases, loadScope, readOpenIncidents, siblingConversationIds, type ConversationScope } from "./store.server";

export interface QueueState {
  reason: string;
  at: string;
  urgency: string | null;
}

/** A conversa está na fila? `null` = não está, ou não deu para ler. */
export async function readQueue(db: GuestAiDb, conversationId: string): Promise<QueueState | null> {
  try {
    const { data, error } = await db
      .from("property_chat_conversations")
      .select("status, handoff_reason, handoff_at, handoff_urgency")
      .eq("id", conversationId)
      .maybeSingle();
    if (error || !data || data.status !== "needs_human") return null;
    if (typeof data.handoff_reason !== "string" || !data.handoff_reason.trim() || typeof data.handoff_at !== "string") return null;
    return { reason: data.handoff_reason, at: data.handoff_at, urgency: typeof data.handoff_urgency === "string" ? data.handoff_urgency : null };
  } catch {
    return null;
  }
}

export async function releaseQueue(
  db: GuestAiDb,
  i: { scope: ConversationScope; conversationIds: readonly string[]; seen: QueueState; lastReadAt: string },
): Promise<boolean> {
  try {
    if (i.seen.reason.includes(PLATFORM_CHANGE_REASON)) return false;
    const [free, messages] = await Promise.all([nothingOpen(db, i.scope, i.conversationIds), loadCentralMessages(db, i.conversationIds, 30)]);
    if (!free) return false;
    // sem a conversa não há como saber se chegou fala nova; se a equipe acabou de falar, é ela quem está conversando
    if (!messages.length || messages.some((m) => (m.speaker === "guest" || m.speaker === "team") && m.at > i.lastReadAt)) return false;
    return await leaveQueue(db, i.scope.id, i.seen);
  } catch {
    return false;
  }
}

/** Nenhuma ocorrência, pergunta à equipe ou problema em aberto. Leitura que falha conta como "há". */
async function nothingOpen(db: GuestAiDb, scope: ConversationScope, conversationIds: readonly string[]): Promise<boolean> {
  const [incidents, decisions, problems] = await Promise.all([
    readOpenIncidents(db, scope),
    loadDecisionCases(db, conversationIds),
    loadProblemCases(db, conversationIds),
  ]);
  if (!incidents || incidents.length) return false;
  if (!decisions.available || decisions.closuresUnread || decisions.cases.length) return false;
  return problems.available && problems.cases.length === 0;
}

/** Só sai da fila se ela continua exatamente como foi lida e ninguém assumiu. */
async function leaveQueue(db: GuestAiDb, conversationId: string, seen: QueueState): Promise<boolean> {
  const q = db
    .from("property_chat_conversations")
    .update({ status: "ai", handoff_reason: null, handoff_urgency: null, handoff_at: null })
    .eq("id", conversationId)
    .eq("status", "needs_human")
    .is("assigned_to", null)
    .eq("handoff_reason", seen.reason)
    .eq("handoff_at", seen.at);
  const { data, error } = await (seen.urgency === null ? q.is("handoff_urgency", null) : q.eq("handoff_urgency", seen.urgency)).select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

/**
 * M7.5.85: o pedido de alteração do Airbnb teve desfecho (aplicado na reserva ou resolvido na plataforma). A conversa que
 * estava com a equipe SÓ por causa dele volta à IA. Outro motivo junto, conversa assumida ou algo em aberto ⇒ fica.
 */
export async function releasePlatformChange(db: GuestAiDb, conversationId: string): Promise<boolean> {
  try {
    const seen = await readQueue(db, conversationId);
    if (!seen || seen.reason.trim() !== PLATFORM_CHANGE_REASON) return false;
    const scope = await loadScope(db, conversationId);
    if (!scope || !(await nothingOpen(db, scope, await siblingConversationIds(db, scope)))) return false;
    return await leaveQueue(db, conversationId, seen);
  } catch {
    return false;
  }
}
