// Id do usuário logado lido de forma síncrona (sem esperar o cliente do Supabase).

/**
 * Lê o id do usuário da sessão do Supabase de forma síncrona, direto do
 * localStorage — o cache precisa saber de quem é ANTES de reidratar a tela.
 */
export function currentAuthUserIdSync(): string | null {
  if (typeof window === "undefined") return null;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) ?? "";
      if (!k.startsWith("sb-") || !k.endsWith("-auth-token")) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw.startsWith("base64-") ? atob(raw.slice(7)) : raw);
      const id = parsed?.user?.id ?? parsed?.currentSession?.user?.id ?? null;
      if (id) return String(id);
    }
  } catch {
    /* silent — browser storage may be restricted or corrupt */
  }
  return null;
}
