/** Empresa ativa no painel (impersonação) — participa da chave do cache. */
export function activeAccountIdSync(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem("sg-impersonate");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string } | null;
    return parsed?.userId ? String(parsed.userId) : null;
  } catch {
    /* silent — browser storage may be restricted or corrupt */
    return null;
  }
}
