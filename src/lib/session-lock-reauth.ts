// Fase 48.4 (14/12/2026): apoio da tela de bloqueio por inatividade (`SessionLockOverlay`).

export type ReauthProvider = "google" | "microsoft" | "apple";

/** Provedor de entrada da conta (para o "Entrar novamente" abrir direto nele). */
export function reauthProviderOf(
  providers: readonly (string | null | undefined)[],
): ReauthProvider | null {
  const list = providers.filter(Boolean).map((p) => String(p).toLowerCase());
  if (list.includes("google")) return "google";
  if (list.includes("azure") || list.includes("microsoft")) return "microsoft";
  if (list.includes("apple")) return "apple";
  return null;
}

/** Prazo para encerrar a sessão: a saída nunca pode ficar presa esperando a rede. */
export const SIGN_OUT_DEADLINE_MS = 3000;

/**
 * Espera o `signOut` no máximo `SIGN_OUT_DEADLINE_MS`. Se ele travar ou falhar, apaga a sessão guardada neste
 * aparelho (`sb-*-auth-token`) para a tela de entrada nunca devolver a pessoa ao painel com a sessão antiga.
 */
export async function endSessionWithin(
  signOut: Promise<{ error: unknown } | unknown>,
  ms = SIGN_OUT_DEADLINE_MS,
) {
  const ok = await Promise.race([
    signOut.then(
      (r) => !(r && typeof r === "object" && "error" in r && (r as { error: unknown }).error),
      () => false,
    ),
    new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), ms)),
  ]);
  if (ok) return;
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (/^sb-.+-auth-token(?:-code-verifier)?$/.test(key)) window.localStorage.removeItem(key);
    }
  } catch {
    /* silent — browser storage may be restricted */
  }
}
