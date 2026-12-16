/**
 * Temporary password gate (server side).
 *
 * The full-screen "create your password" dialog only covers the screen; without this check every
 * server function still answered a session that carries `must_change_password`. The authority is
 * `app_metadata` (only the server writes it); `user_metadata` is still honoured as an extra DENY for
 * old accounts, never as a way out (the person can edit it). The flag is read
 * from the bearer token payload WITHOUT verifying the signature on purpose: this helper only ever
 * DENIES, and a forged token is refused later by the real auth check of each function.
 */
export const PASSWORD_CHANGE_REQUIRED_MESSAGE = "Troque a senha temporária antes de continuar.";

export function mustChangePasswordFromAuthHeader(header: string | null | undefined): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const payload = header.slice(7).split(".")[1];
  if (!payload) return false;
  try {
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as {
      user_metadata?: Record<string, unknown>;
      app_metadata?: Record<string, unknown>;
    };
    return mustChangePasswordFromMetadata(claims);
  } catch {
    /* silent — unreadable token is refused by the function's own auth check */
    return false;
  }
}

/** Same rule for the browser dialog, the token and the server: either store asking for it is enough. */
export function mustChangePasswordFromMetadata(
  user: { user_metadata?: Record<string, unknown> | null; app_metadata?: Record<string, unknown> | null } | null | undefined,
): boolean {
  return (
    user?.app_metadata?.["must_change_password"] === true || user?.user_metadata?.["must_change_password"] === true
  );
}

export const PASSWORD_RULES: ReadonlyArray<(v: string) => boolean> = [
  (v) => v.length >= 8 && v.length <= 72,
  (v) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  (v) => /\d/.test(v),
  (v) => /[^A-Za-z0-9]/.test(v),
];
