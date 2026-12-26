/**
 * C.2: chave do Router Elástico da Guest AI. DESLIGADA por padrão: só `GUEST_AI_ROUTER=on` (ou `1`/`true`) liga.
 * Um modelo fixado (`GUEST_AI_MODEL`) ou o roteamento desligado (`GUEST_AI_MODEL_TIERING=off`) sempre prevalecem.
 * Ligar em produção é decisão do titular (C.3).
 */
import { configuredPrimary } from "@/lib/ai-core/router/primary";

export function guestRouterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env["GUEST_AI_ROUTER"] ?? "").trim().toLowerCase();
  if (!(v === "on" || v === "1" || v === "true")) return false;
  if ((env["GUEST_AI_MODEL"] ?? "").trim() && !configuredPrimary("guest", env)) return false;
  if ((env["GUEST_AI_MODEL_TIERING"] ?? "").trim().toLowerCase() === "off") return false;
  return true;
}
