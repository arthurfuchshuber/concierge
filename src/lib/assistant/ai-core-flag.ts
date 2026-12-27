/**
 * 7.2.10-A2: chave do Assistente do Painel para o laço da fundação comum (`ai-core`). DESLIGADA por padrão: só
 * `ASSISTANT_AI_CORE=on` (ou `1`/`true`) liga. Ligar em produção é decisão do titular; o modelo continua o mesmo.
 */
import type { AgentEngine } from "@/lib/llm/gateway.server";

export function assistantAgentEngine(env: Record<string, string | undefined> = process.env): AgentEngine {
  const v = (env["ASSISTANT_AI_CORE"] ?? "").trim().toLowerCase();
  return v === "on" || v === "1" || v === "true" ? "ai-core" : "legacy";
}

/**
 * C.2: chave do Router Elástico do Assistente do Painel. DESLIGADA por padrão; só vale junto com o laço da fundação
 * comum (`ASSISTANT_AI_CORE`). Ligada, o turno começa no Gemini e escala ao Astra por sinais estruturais. Ligar em
 * produção é decisão do titular (C.3).
 */
export function assistantRouterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (assistantAgentEngine(env) !== "ai-core") return false;
  const v = (env["ASSISTANT_AI_ROUTER"] ?? "").trim().toLowerCase();
  return v === "on" || v === "1" || v === "true";
}

/**
 * Base elástica (decisão do titular, 26/12/2026): cada modelo decide quanto pensar e quando passar ao outro; nenhuma
 * lista de palavras escolhe esforço, passos ou modelo. DESLIGADA por padrão e só vale com o router ligado.
 */
export function assistantElasticEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (!assistantRouterEnabled(env)) return false;
  const v = (env["ASSISTANT_AI_ELASTIC"] ?? "").trim().toLowerCase();
  return v === "on" || v === "1" || v === "true";
}
