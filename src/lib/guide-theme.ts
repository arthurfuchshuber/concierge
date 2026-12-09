export type GuideTheme = "dark" | "light";

/**
 * Tema do guia escolhido pelo visitante (salvo por guia em `guide-theme:<slug>`). Navegação privada ou
 * navegador restrito lança `SecurityError` só de ler o localStorage: nesse caso vale o tema do anfitrião.
 */
export function readStoredGuideTheme(slug: string, fallback: GuideTheme): GuideTheme {
  if (typeof window === "undefined") return fallback;
  try {
    const stored = window.localStorage.getItem(`guide-theme:${slug}`);
    return stored === "dark" || stored === "light" ? stored : fallback;
  } catch {
    /* silent — browser storage may be restricted */
    return fallback;
  }
}
