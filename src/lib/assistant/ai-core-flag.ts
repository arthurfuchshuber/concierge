/**
 * 7.2.10-A2: chave do Assistente do Painel para o laço da fundação comum (`ai-core`). DESLIGADA por padrão: só
 * `ASSISTANT_AI_CORE=on` (ou `1`/`true`) liga. Ligar em produção é decisão do titular; o modelo continua o mesmo.
 */
import type { AgentEngine } from "@/lib/llm/gateway.server";

export function assistantAgentEngine(env: Record<string, string | undefined> = process.env): AgentEngine {
  const v = (env["ASSISTANT_AI_CORE"] ?? "").trim().toLowerCase();
  return v === "on" || v === "1" || v === "true" ? "ai-core" : "legacy";
}
