/**
 * REGISTROS DO FECHAMENTO DO TURNO (M7.1-OPS-02, etapa 1): um lugar só para o que o Airbnb e o chat do guia gravam
 * depois que a IA termina. QUANDO gravar é de cada canal (`runAirbnbAiTurnCore` e `completeGuideTurn`): é ali que as
 * regras diferem, e a matriz `m71-ops02-paridade-canais` fixa as duas.
 */
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { GuestAiReply } from "@/lib/guest-ai/slot.server";
import type { GuideBarrier } from "@/lib/guide-send-barrier.server";
import type { BarrierReason } from "@/lib/guest-ai/send-barrier";
import type { HandoffAlertPlan } from "@/lib/handoff-alert";
import type { PushAttempt } from "@/lib/audit/formal-change-handoff";

/** De qual turno é o registro. */
export interface TurnOrigin {
  channel: "airbnb" | "guide_chat";
  tenantId: string | null;
  propertyId: string;
  conversationId: string;
  /** Mensagem do hóspede que disparou o turno. */
  messageId: string | null;
}

/** M7.5.7.2 A3: rastro do pedido formal deste turno (só INSERT; nunca lança nem muda a decisão). */
export async function recordFormalChange(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  origin: TurnOrigin,
  ai: GuestAiReply | null,
  o: { barred: boolean; plan: HandoffAlertPlan | null; push: PushAttempt },
): Promise<void> {
  if (!ai?.formalChange) return;
  try {
    const { auditFormalChangeTurn } = await import("@/lib/audit/formal-change-handoff.server");
    await auditFormalChangeTurn(db, { ...origin, reply: ai, ...o });
  } catch (e) {
    console.warn("[a3-audit] falhou chamada", e instanceof Error ? e.name : "erro");
  }
}

/**
 * O que a transferência deixa registrado, nesta ordem: a pergunta que ficou sem resposta (a IA falhou, e a
 * mensagem é relida em busca de urgência), o problema que sobrevive à devolução e a credencial que faltava no cadastro.
 * `applies.subject` falso = turno superado: outro responde e cuida do assunto.
 */
export async function recordTransfer(
  db: unknown,
  origin: TurnOrigin,
  ai: GuestAiReply | null,
  plan: HandoffAlertPlan,
  applies: { replyPending: boolean; subject: boolean } = { replyPending: true, subject: true },
): Promise<void> {
  // M7.5.17 (etapa C): a IA falhou; o que falta é uma resposta
  if (ai?.replyFailed && applies.replyPending) {
    const { recordReplyPending } = await import("@/lib/guest-ai-incidents/pending-reply.server");
    await recordReplyPending(db, { ...origin, plan });
    // M7.5.8: ninguém respondeu; quem está do lado de fora não fica só com o aviso normal
    if (applies.subject) {
      const { rereadAfterReplyFailure } = await import("@/lib/guest-ai-incidents/detector.server");
      const { channel: _, ...message } = origin;
      await rereadAfterReplyFailure(db, message);
    }
  }
  if (!applies.subject) return;
  const { persistence } = plan;
  // M7.5.24 (etapa 4): o problema sobrevive à devolução
  if (ai?.problemTransfer) {
    const { recordProblemTransfer } =
      await import("@/lib/guest-ai-incidents/problem-transfer.server");
    await recordProblemTransfer(db, { ...origin, transfer: ai.problemTransfer, persistence });
  }
  // M7.1-CREDS-04: o que faltava no cadastro, para a conversa ser retomada quando voltar
  if (ai?.credentialPending) {
    const { recordCredentialPending } = await import("@/lib/credential-resume.server");
    await recordCredentialPending(db, { ...origin, pending: ai.credentialPending, persistence });
  }
}

/** M7.1-CREDS-04: credenciais que saíram na resposta. Chamar SÓ depois da entrega. */
export async function recordDeliveredCredentials(
  db: unknown,
  origin: TurnOrigin,
  ai: GuestAiReply | null,
): Promise<void> {
  if (!ai?.credentialsDelivered) return;
  const { recordCredentialDelivered } = await import("@/lib/credential-resume.server");
  await recordCredentialDelivered(db, { ...origin, types: ai.credentialsDelivered });
}

/**
 * M7.5.17 (etapa C): a pergunta que estava sem resposta foi atendida ⇒ a conversa sai da fila. Chamar SÓ depois da
 * entrega e sem encaminhamento no mesmo turno.
 */
export async function closeAnsweredReply(
  db: GuestAiDb,
  { messageId: _, ...origin }: TurnOrigin,
  ai: GuestAiReply | null,
  trigger: Parameters<
    typeof import("@/lib/guest-ai-incidents/pending-reply.server").closePendingReply
  >[1]["trigger"],
): Promise<void> {
  if (!ai?.pendingReply) return;
  const { closePendingReply } = await import("@/lib/guest-ai-incidents/pending-reply.server");
  await closePendingReply(db, { ...ai.pendingReply, ...origin, trigger });
}

export const GUIDE_DELIVERY_EVENT = "guest_ai.guide_delivery";

/**
 * M7.5.88: a gravação da resposta de uma geração no guia tem um só dono, disputado pela chave única dos eventos. O turno
 * que escreveu reserva antes de gravar (`entrega`); a retomada reserva antes de descartar a geração (`retomada`).
 * `exists` = o outro lado ficou com ela; `failed` = não deu para saber.
 */
export async function claimGuideDelivery(
  db: unknown,
  origin: TurnOrigin & { turnId: string },
  by: "entrega" | "retomada",
): Promise<"inserted" | "exists" | "failed"> {
  const { eventIdOf, tryClaimSystemEvent } = await import("@/lib/audit/events.server");
  return tryClaimSystemEvent(db as Parameters<typeof tryClaimSystemEvent>[0], {
    id: eventIdOf(GUIDE_DELIVERY_EVENT, origin.turnId),
    tenantId: origin.tenantId,
    actorType: "AI_AGENT",
    eventType: GUIDE_DELIVERY_EVENT,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: origin.messageId,
    source: "guest_ai",
    channel: origin.channel,
    conversationId: origin.conversationId,
    propertyId: origin.propertyId,
    reason: by,
    result: "pending",
    metadata: { turn_id: origin.turnId },
  });
}

export const REPLY_NOT_SENT_EVENT = "guest_ai.reply_not_sent";

/** Por que uma resposta já escrita não saiu. Lista fechada, igual nos dois canais. */
export type NotSentReason =
  | "team" // a equipe falou, assumiu ou pausou
  | "newer_guest_message"
  | "already_answered"
  | "unknown_state"
  | "booking_confirmed" // nota do pedido de reserva, confirmada durante o turno
  | "nothing_to_deliver" // volta por pergunta esquecida sem a resposta em mãos
  | "lot_superseded" // espera adaptativa: mensagem nova no lote ou prazo da tentativa vencido
  | "duplicate"
  | "empty_text" // nada sobrou depois da limpeza de formato do canal
  | "failed"
  | "unconfirmed"; // pode ter chegado; a plataforma não confirmou

const BARRIER_REASON: Record<BarrierReason | Exclude<GuideBarrier, "clear">, NotSentReason> = {
  human_message: "team",
  human_ownership: "team",
  human: "team",
  newer_guest_message: "newer_guest_message",
  newer_guest: "newer_guest_message",
  newer_ai_message: "already_answered",
  answered: "already_answered",
  unknown_state: "unknown_state",
  unknown: "unknown_state",
};
export const barredReason = (r: keyof typeof BARRIER_REASON): NotSentReason => BARRIER_REASON[r];

/** Desfecho do envio ao Airbnb que não foi confirmado (`deliverToAirbnbThread`). */
export function undeliveredReason(failure: string | undefined): NotSentReason {
  if (!failure) return "empty_text";
  if (failure === "duplicate_suppressed") return "duplicate";
  return failure === "unconfirmed" ? "unconfirmed" : "failed";
}

/**
 * M8 (27/12/2026): a IA escreveu e a resposta não saiu. Um registro por turno, com o motivo e a versão, sem texto.
 * Turno sem resposta escrita (silêncio, encaminhamento puro) não é registrado: o desfecho dele já está no turno.
 * Vale o que se sabia na hora: `unconfirmed` pode ser confirmada depois pelo aviso da plataforma. Nunca lança.
 */
export async function recordReplyNotSent(
  db: unknown,
  origin: TurnOrigin,
  ai: GuestAiReply | null,
  reason: NotSentReason,
): Promise<void> {
  if (!ai?.reply?.trim()) return;
  try {
    const { recordSystemEvent } = await import("@/lib/audit/events.server");
    const { guestAiVersion } = await import("@/lib/guest-ai/turn/version-mark");
    const version = await guestAiVersion().catch(() => null);
    await recordSystemEvent(db as Parameters<typeof recordSystemEvent>[0], {
      tenantId: origin.tenantId,
      actorType: "AI_AGENT",
      eventType: REPLY_NOT_SENT_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "property_chat_message",
      entityId: origin.messageId,
      source: "guest_ai",
      channel: origin.channel,
      conversationId: origin.conversationId,
      propertyId: origin.propertyId,
      metadata: {
        reason,
        version: version?.code ?? null,
        build: version?.build ?? null,
        contract_version: 1,
      },
    });
  } catch (e) {
    console.error(
      "[ia-turno] motivo da resposta não enviada não registrado",
      e instanceof Error ? e.name : "erro",
    );
  }
}
