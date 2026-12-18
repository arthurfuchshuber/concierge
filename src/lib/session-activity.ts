/**
 * Fase 51 (registro de atividade): avisa o servidor da ENTRADA e da SAÍDA do sistema. Só navegador.
 * Nunca atrasa nem bloqueia o login ou a saída: a entrada vai depois do aviso do Supabase (fora do callback,
 * que não pode chamar o Supabase), e a saída espera no máximo `LOGOUT_WAIT_MS`.
 */
const LOGOUT_WAIT_MS = 1500;
const seenSessions = new Set<string>();

/** `session_id` do token (parte do meio do JWT), sem validar: é só a chave para não repetir a entrada. */
export function sessionIdOf(accessToken: string | null | undefined): string | null {
  try {
    const part = String(accessToken ?? "").split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json?.session_id === "string" ? json.session_id : null;
  } catch {
    /* silent — malformed token: the server still dedupes by session */
    return null;
  }
}

export function noteLogin(accessToken: string | null | undefined): void {
  if (typeof window === "undefined" || !accessToken) return;
  const sid = sessionIdOf(accessToken) ?? accessToken.slice(-24);
  if (seenSessions.has(sid)) return;
  seenSessions.add(sid);
  window.setTimeout(() => {
    import("@/lib/activity.functions")
      .then(({ recordSessionActivityFn }) => recordSessionActivityFn({ data: { event: "login" } }))
      .catch(() => {
        /* silent — the activity log never interferes with signing in */
      });
  }, 0);
}

export async function noteLogout(): Promise<void> {
  if (typeof window === "undefined") return;
  const send = import("@/lib/activity.functions")
    .then(({ recordSessionActivityFn }) => recordSessionActivityFn({ data: { event: "logout" } }))
    .catch(() => {
      /* silent — the activity log never interferes with signing out */
    });
  await Promise.race([send, new Promise((resolve) => window.setTimeout(resolve, LOGOUT_WAIT_MS))]);
}
