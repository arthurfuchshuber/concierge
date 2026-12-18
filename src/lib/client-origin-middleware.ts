import { createMiddleware } from "@tanstack/react-start";

/**
 * Fase 51 (registro de atividade): diz ao servidor se a chamada saiu do app instalado (PWA, tela cheia) ou do
 * navegador comum, pelo cabeçalho `x-concierge-origin`. Só um rótulo do registro: não dá nem tira permissão.
 */
export function clientOrigin(): "pwa" | "web" {
  if (typeof window === "undefined") return "web";
  try {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standalone ? "pwa" : "web";
  } catch {
    /* silent — display-mode query may be unavailable in some browsers */
    return "web";
  }
}

export const attachClientOrigin = createMiddleware({ type: "function" }).client(async ({ next }) =>
  next({ headers: { "x-concierge-origin": clientOrigin() } }),
);
