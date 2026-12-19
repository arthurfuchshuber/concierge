/**
 * FASE 57 (19/12/2026, diretriz do titular): ciclo de vida dos pushes de atendimento (PUSH-HANDOFF-LIFECYCLE).
 *
 * Regras (puras; os canais Airbnb e chat do guia usam as mesmas funções):
 * 1. Conversa em condução autônoma da IA (sem chamado ativo e sem humano no comando): a mensagem do hóspede NÃO gera
 *    push para a equipe.
 * 2. A IA transfere (handoff) ⇒ push para TODA a equipe notificável (`sendHandoffPush`).
 * 3. Chamado ativo (`needs_human` ou `assigned`): cada nova mensagem do hóspede gera push imediato
 *    (`sendGuestReplyPush`, layout atual): com responsável (`assigned_to`) só para ele; sem responsável, para a equipe.
 * 4. Uma conversa pode receber vários pushes ao longo do tempo: chamado encerrado (volta a `ai`/`resolved`) e nova
 *    transferência ⇒ novo push completo.
 *
 * Sem push duplicado para a MESMA mensagem: quem já recebeu o push da mensagem na chegada (regra 3) não recebe de novo
 * o push da transferência que a IA fizer no mesmo turno (o conteúdo seria o mesmo, e o titular pediu, em 07/11/2026,
 * que pushes não cheguem ao mesmo tempo). O resto da equipe recebe o push da transferência normalmente.
 *
 * Não reduz a autonomia: a IA continua conduzindo a conversa em todos os casos; muda só quem é avisado e quando.
 */

/** Estados em que há chamado humano ativo na conversa. */
export const ACTIVE_HANDOFF_STATUSES: ReadonlySet<string> = new Set(["needs_human", "assigned"]);

export function isActiveHandoff(status: string | null | undefined): boolean {
  return ACTIVE_HANDOFF_STATUSES.has((status ?? "").trim().toLowerCase());
}

export type GuestMessagePushTarget =
  | { kind: "none" }
  | { kind: "assigned"; userId: string }
  | { kind: "team" };

/**
 * Quem recebe push quando chega uma mensagem do hóspede, ANTES da avaliação da IA.
 * - `humanInControl` (IA desligada no anúncio ou pausada por fala humana) ou chamado ativo ⇒ responsável, ou equipe;
 * - condução autônoma da IA ⇒ ninguém (o push, se houver, sai só quando a IA transferir).
 */
export function guestMessagePushTarget(
  conv: { status?: string | null; assigned_to?: string | null } | null | undefined,
  humanInControl: boolean,
): GuestMessagePushTarget {
  if (!humanInControl && !isActiveHandoff(conv?.status)) return { kind: "none" };
  const assigned = (conv?.assigned_to ?? "").trim();
  return assigned ? { kind: "assigned", userId: assigned } : { kind: "team" };
}

/** Destinatários do push da transferência: toda a equipe, menos quem já recebeu o push desta mesma mensagem. */
export function handoffPushRecipients(team: readonly string[], alreadyNotified: readonly string[] | null | undefined): string[] {
  const skip = new Set(alreadyNotified ?? []);
  return Array.from(new Set(team)).filter((u) => !skip.has(u));
}
