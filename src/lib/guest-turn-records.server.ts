/**
 * REGISTROS DO FECHAMENTO DO TURNO (M7.1-OPS-02, etapa 1): um lugar só para o que o Airbnb e o chat do guia gravam
 * depois que a IA termina. QUANDO gravar é de cada canal (`runAirbnbAiTurnCore` e `completeGuideTurn`): é ali que as
 * regras diferem, e a matriz `m71-ops02-paridade-canais` fixa as duas.
 */
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { GuestAiReply } from "@/lib/guest-ai/slot.server";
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
