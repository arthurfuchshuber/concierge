export const INVITE_RESEND_COOLDOWN_MS = 60 * 60_000;

/** An unknown timestamp is not permission to send another email. */
export function inviteResendDue(updatedAt: string | null | undefined, now: number): boolean {
  const previous = Date.parse(updatedAt ?? "");
  return Number.isFinite(previous) && now - previous >= INVITE_RESEND_COOLDOWN_MS;
}