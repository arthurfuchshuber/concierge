/**
 * TRANSFERÊNCIA DO TURNO PARA A EQUIPE (M7.1-OPS-02, etapa 2): um lugar só para o que o Airbnb e o chat do guia fazem
 * ao levar a conversa à fila e avisar por push. Cada canal decide QUANDO transferir e passa o que é dele: a opção da
 * gravação (`keepAssigned` ou `extra`), a mensagem e de onde vêm o nome do hóspede e a data da estadia.
 */
import type { HandoffAlertPlan } from "@/lib/handoff-alert";
import type { PushAttempt } from "@/lib/audit/formal-change-handoff";

export interface TeamAlert {
  conversationId: string;
  property: { id: string; name: string | null };
  reason: string;
  urgency: string | null;
  guestMessage: string | null;
  /** Lido só quando há push, depois da lista de quem recebe. */
  guest: () => Promise<{ name: string | null; checkinDate: string | null }>;
  /** Quem já recebeu o push desta mesma mensagem na chegada (Fase 57). */
  notifiedUserIds: readonly string[] | undefined;
  /** Airbnb: nunca rebaixa uma conversa que um atendente acabou de assumir. */
  keepAssigned?: boolean;
  /** Campos a mais na gravação da conversa. */
  extra?: Record<string, unknown>;
  /** Mensagem do log quando o push falha. */
  pushFailureLog: string;
}

/**
 * Grava a transferência e avisa. Se a gravação lançar, o erro sobe para o canal; se o push falhar, fica no log e em
 * `pushAttempt`, e a transferência gravada continua valendo.
 */
export async function alertTeam(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  a: TeamAlert,
): Promise<{ plan: HandoffAlertPlan; pushAttempt: PushAttempt }> {
  const { conversationId, reason, urgency } = a;
  // Um alerta por problema aberto (M7.1 Guest F3): mesmo problema ainda aguardando a equipe ⇒ só atualiza;
  // problema diferente ou urgência maior ⇒ avisa.
  const { applyHandoffAlert } = await import("@/lib/handoff-alert");
  const plan = await applyHandoffAlert(db, {
    conversationId,
    reason,
    urgency,
    ...(a.keepAssigned ? { excludeAssigned: true } : {}),
    ...(a.extra ? { extra: a.extra } : {}),
  });
  if (!plan.push) return { plan, pushAttempt: { kind: "not_attempted" } };
  try {
    const { getPropertyNotifiableUsers, sendHandoffPush } = await import("@/lib/handoff.server");
    const { handoffPushRecipients } = await import("@/lib/push-lifecycle");
    // Fase 57: transferência ⇒ TODA a equipe, menos quem já recebeu o push desta mesma mensagem na chegada.
    const userIds = handoffPushRecipients(
      await getPropertyNotifiableUsers(db, a.property.id),
      a.notifiedUserIds,
    );
    const guest = await a.guest();
    const sent = await sendHandoffPush(db, {
      userIds,
      conversationId,
      propertyName: a.property.name,
      guestName: guest.name,
      guestMessage: a.guestMessage,
      checkinDate: guest.checkinDate,
      reason,
      urgency: plan.urgency,
    });
    return {
      plan,
      pushAttempt: { kind: "sent", sent: sent?.sent ?? 0, failed: sent?.failed ?? 0 },
    };
  } catch (e) {
    console.error(a.pushFailureLog, e);
    return { plan, pushAttempt: { kind: "threw" } };
  }
}
