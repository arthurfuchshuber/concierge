export const INVITE_RESEND_COOLDOWN_MS = 60 * 60_000;

/** An unknown timestamp is not permission to send another email. */
export function inviteResendDue(updatedAt: string | null | undefined, now: number): boolean {
  const previous = Date.parse(updatedAt ?? "");
  return Number.isFinite(previous) && now - previous >= INVITE_RESEND_COOLDOWN_MS;
}
/**
 * Fase 49 (17/12/2026, pedido do titular; lov_finding_0adc812fee4d83ba_e91aa2ca, …889f72e422dedc07_fe9faded,
 * …d197b3b49cbefcf1_3bc3ccd6): no máximo 10 e-mails de convite por hora por conta, somando convite novo, reenvio e
 * reenvio em massa. Soma-se aos freios que já existiam (20 convites novos em 24 h; cada convite no máximo 1 e-mail
 * por hora; reenvio em massa com até 50 por rodada).
 */
export const INVITE_SENDS_PER_HOUR = 10;
export const INVITE_QUOTA_MESSAGE = "Limite de envio de convites atingido. Aguarde antes de enviar novos convites.";

/** Quantos e-mails ainda cabem nesta hora. Contagem ilegível = nenhum (falha fechada). */
export function inviteSendsLeft(sentLastHour: number | null | undefined): number {
  if (typeof sentLastHour !== "number" || !Number.isFinite(sentLastHour) || sentLastHour < 0) return 0;
  return Math.max(0, INVITE_SENDS_PER_HOUR - sentLastHour);
}
