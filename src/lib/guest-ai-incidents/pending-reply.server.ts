/**
 * RESPOSTA PENDENTE (M7.5.17, etapa C, 25/12/2026) — a pergunta que ficou sem resposta por falha da própria IA sai da
 * fila quando a IA a responde. Chamado de verdade não passa por aqui.
 *
 * A conversa carrega um motivo só, e um motivo novo apaga o anterior. Por isso a prova é uma corrente de eventos
 * `guest_ai.reply_pending`: o primeiro registra que a falha da IA foi o que PÔS a conversa na fila; os seguintes só entram
 * se a fila continuava a mesma. Qualquer outro caminho que mexa no chamado muda `handoff_at` ou o motivo e quebra a
 * corrente: a conversa fica com a equipe.
 *
 * Quem julga se a resposta atendeu é a IA, no turno que responde. O código confere os fatos, só depois da entrega. Falha
 * de leitura em qualquer ponto = a conversa continua na fila.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventIdOf, recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import type { HandoffAlertPlan } from "@/lib/handoff-alert";
import { splitOpenProblems } from "@/lib/handoff-alert";
import { CONTINGENCY_REASONS } from "@/lib/guest-ai/contingency";
import { isHumanSender, type BarrierMessageRow } from "@/lib/guest-ai/send-barrier";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { loadProblemCases } from "./problem-transfer.server";
import {
  loadDecisionCases,
  loadScope,
  readOpenIncidents,
  siblingConversationIds,
} from "./store.server";

export const REPLY_PENDING_EVENT = "guest_ai.reply_pending";
export const REPLY_CLOSED_EVENT = "guest_ai.pending_reply_closed";
const CHAIN_MAX = 20;

/** O que a fila tinha quando o turno começou. A baixa só vale se continuar exatamente assim. */
export interface PendingReply {
  handoffAt: string;
  reason: string;
  /** Mensagens do hóspede que dispararam os turnos que falharam, da mais antiga à mais nova. */
  messageIds: string[];
}

type Row = Record<string, unknown>;
type Recorder = (e: SystemEventInput) => Promise<boolean>;
const recorder =
  (db: unknown): Recorder =>
  (e) =>
    recordSystemEvent(db as SupabaseClient, e);

const sameInstant = (a: unknown, b: unknown) => Date.parse(String(a)) === Date.parse(String(b));
const onlyContingency = (reason: unknown): boolean => {
  const parts = splitOpenProblems(typeof reason === "string" ? reason : null);
  return parts.length > 0 && parts.every((p) => CONTINGENCY_REASONS.has(p));
};

/** Eventos da fila atual, do mais novo ao que pôs a conversa nela. `null` = corrente quebrada ou ilegível. */
async function readChain(
  db: GuestAiDb,
  conversationId: string,
  handoffAt: string,
): Promise<string[] | null> {
  const { data, error } = await db
    .from("ai_system_events")
    .select("id, created_at, metadata")
    .eq("event_type", REPLY_PENDING_EVENT)
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(CHAIN_MAX);
  if (error || !Array.isArray(data)) return null;
  const ids: string[] = [];
  for (const r of data as Row[]) {
    const meta = (r["metadata"] ?? {}) as Row;
    if (!ids.length && !sameInstant(meta["handoff_at"], handoffAt)) return null;
    ids.push(String(meta["origin_message_id"]));
    if (meta["entered_queue"] === true) return ids.reverse();
  }
  return null;
}

/** Registra que a pergunta ficou sem resposta, se a fila é só disso. Nunca lança; sem registro, nada sai da fila sozinho. */
export async function recordReplyPending(
  db: unknown,
  p: {
    channel: "airbnb" | "guide_chat";
    tenantId: string | null | undefined;
    propertyId: string;
    conversationId: string;
    messageId: string | null | undefined;
    plan: HandoffAlertPlan;
  },
  record: Recorder = recorder(db),
): Promise<boolean> {
  const { plan, messageId, tenantId } = p;
  if (!messageId || !tenantId || plan.persistence !== "gravado" || !plan.previous) return false;
  if (!onlyContingency(plan.reason)) return false;
  try {
    const { status, handoff_at, handoff_reason } = plan.previous;
    const entered = status !== "needs_human";
    if (!entered) {
      if (!handoff_at || !onlyContingency(handoff_reason)) return false;
      if (!(await readChain(db as GuestAiDb, p.conversationId, handoff_at))) return false;
    }
    return await record({
      id: eventIdOf(REPLY_PENDING_EVENT, messageId),
      tenantId,
      actorType: "AI_AGENT",
      eventType: REPLY_PENDING_EVENT,
      eventCategory: "CONVERSATION",
      entityType: "property_chat_message",
      entityId: messageId,
      source: "guest_ai",
      channel: p.channel,
      severity: "notice",
      conversationId: p.conversationId,
      propertyId: p.propertyId,
      metadata: {
        origin_message_id: messageId,
        handoff_at: plan.handoffAt,
        entered_queue: entered,
        contract_version: 1,
      },
    });
  } catch {
    return false;
  }
}

/** A fila desta conversa é só pergunta sem resposta da IA? `null` = não é, ou não deu para saber. Nunca lança. */
export async function loadPendingReply(
  db: GuestAiDb,
  conversationId: string,
): Promise<PendingReply | null> {
  try {
    const { data: c, error } = await db
      .from("property_chat_conversations")
      .select("status, assigned_to, handoff_at, handoff_reason, handoff_urgency")
      .eq("id", conversationId)
      .maybeSingle();
    if (error || !c || c.status !== "needs_human" || c.assigned_to || !c.handoff_at) return null;
    if (c.handoff_urgency !== "normal" || !onlyContingency(c.handoff_reason)) return null;
    const messageIds = await readChain(db, conversationId, c.handoff_at);
    if (!messageIds) return null;
    const scope = await loadScope(db, conversationId);
    if (!scope) return null;
    const ids = await siblingConversationIds(db, scope);
    const [incidents, decisions, problems] = await Promise.all([
      readOpenIncidents(db, scope),
      loadDecisionCases(db, ids),
      loadProblemCases(db, ids),
    ]);
    if (!incidents || incidents.length) return null;
    if (!decisions.available || decisions.closuresUnread || decisions.cases.length) return null;
    if (!problems.available || problems.cases.length) return null;
    return { handoffAt: c.handoff_at, reason: c.handoff_reason, messageIds };
  } catch {
    return null;
  }
}

/** Tira a conversa da fila. Só depois da resposta ENTREGUE, e só se a fila é a mesma que a IA leu. Nunca lança. */
export async function closePendingReply(
  db: GuestAiDb,
  p: {
    pending: PendingReply;
    turnId: string | null;
    channel: "airbnb" | "guide_chat";
    tenantId: string | null | undefined;
    propertyId: string;
    conversationId: string;
    trigger: { id: string | null; created_at: string | null };
  },
  record: Recorder = recorder(db),
): Promise<boolean> {
  try {
    if (!p.tenantId || !p.trigger.id || !p.trigger.created_at) return false;
    const now = await loadPendingReply(db, p.conversationId);
    if (!now || now.messageIds.join() !== p.pending.messageIds.join()) return false;
    if (!sameInstant(now.handoffAt, p.pending.handoffAt) || now.reason !== p.pending.reason)
      return false;
    const { data: newer, error: newerErr } = await db
      .from("property_chat_messages")
      .select("id, role, sender_type, is_internal_note")
      .eq("conversation_id", p.conversationId)
      .neq("id", p.trigger.id)
      .gte("created_at", p.trigger.created_at)
      .limit(50);
    if (newerErr || !Array.isArray(newer)) return false;
    // o hóspede ou a equipe falou depois da barreira; mensagem da IA e automática não contam
    const spoke = (m: BarrierMessageRow) =>
      !m.is_internal_note && (m.role === "user" || isHumanSender(m));
    if (newer.some(spoke)) return false;
    const { data, error } = await db
      .from("property_chat_conversations")
      .update({ status: "ai", handoff_reason: null, handoff_urgency: null })
      .eq("id", p.conversationId)
      .eq("status", "needs_human")
      .is("assigned_to", null)
      .eq("handoff_at", now.handoffAt)
      .eq("handoff_reason", now.reason)
      .eq("handoff_urgency", "normal")
      .select("id");
    if (error || !Array.isArray(data) || !data.length) return false;
    await record({
      id: eventIdOf(REPLY_CLOSED_EVENT, p.trigger.id),
      tenantId: p.tenantId,
      actorType: "AI_AGENT",
      eventType: REPLY_CLOSED_EVENT,
      eventCategory: "CONVERSATION",
      entityType: "property_chat_conversation",
      entityId: p.conversationId,
      source: "guest_ai",
      channel: p.channel,
      severity: "notice",
      conversationId: p.conversationId,
      propertyId: p.propertyId,
      correlationId: p.turnId,
      metadata: {
        answered_message_ids: now.messageIds,
        trigger_message_id: p.trigger.id,
        contract_version: 1,
      },
    });
    return true;
  } catch {
    return false;
  }
}
