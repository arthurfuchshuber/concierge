/**
 * Registro central de modelos do Lovable AI Gateway usados pelo ConciergeIA.
 *
 * Cobre as funcionalidades CONVENCIONAIS do SaaS (tradução de mensagens no
 * Atendimento, City Pulse do guia, dica do dia, leitura de documentos do
 * hóspede, extração de contratos, curadoria de recomendações, embeddings do
 * conhecimento do sistema) e o Assistente do Painel (`internal`).
 *
 * NÃO é a arquitetura de IA de atendimento ao hóspede: aquela implementação
 * foi removida em 01/11/2026 e será reconstruída do zero. Toda escolha de
 * modelo continua passando por aqui.
 */
import { calculatedCostUsd, pricingFor } from "@/lib/ai-cost/ledger";
import {
  AUTHORIZED_TEXT_MODELS as CORE_AUTHORIZED_TEXT_MODELS,
  CONVENTIONAL_FALLBACK_MODELS,
  EMBEDDING_MODEL,
  MODEL_RESERVA,
  MODEL_TITULAR,
  isResponsesModel as coreIsResponsesModel,
} from "@/lib/ai-core/catalog";

/** Rota de todas as chamadas das funcionalidades convencionais (quem atende e cobra). */
export const AI_GATEWAY_ROUTE = "lovable-gateway";

export const AI_MODELS = {
  /** Tradução bidirecional de mensagens (Atendimento, chat do guia). */
  translate: MODEL_RESERVA,
  /** City Pulse: clima, eventos, notícias, informações locais. */
  cityPulse: MODEL_RESERVA,
  /** Extração inteligente de documentos (RG, passaporte, CNH, comprovantes). */
  documents: MODEL_RESERVA,
  /** Interpretação de contratos (ClickSign). */
  contracts: MODEL_TITULAR,
  /** Geração de conteúdo (dica do dia, descrições). */
  content: MODEL_RESERVA,
  /**
   * Assistente do Painel — o concierge interno dos operadores.
   *
   * Precisa ser um modelo OpenAI: é o único caminho de tool calling nesta
   * arquitetura (`runAgent` fala com a Responses API), e o assistente depende
   * de ferramentas tanto para ler a operação quanto para montar uma ação.
   */
  internal: MODEL_TITULAR,
  /** Organização e justificativa de recomendações turísticas. */
  recommendations: MODEL_RESERVA,
  /** Embeddings do conhecimento do sistema (`ai_system_docs`, Assistente do Painel). */
  embeddings: EMBEDDING_MODEL,
} as const;

export type AiTask = keyof typeof AI_MODELS;

export function modelFor(task: AiTask): string {
  return AI_MODELS[task];
}

/**
 * CATÁLOGO ÚNICO (07/11/2026, Diretiva Global): só dois modelos de texto no sistema inteiro.
 *  - Titular: `openai/gpt-6-astra` (atendimento, IA, contratos, assistente do painel).
 *  - Reserva: `google/gemini-3.8-flash` (tarefas rápidas e reserva do titular).
 *  - Principal configurável das duas IAs: `google/gemini-helium` (26/12/2026, `ai-core/router/primary.ts`); nenhuma
 *    tarefa desta lista o usa.
 *  - Embeddings: `google/gemini-embedding-2` (sem reserva: trocar de modelo mudaria o espaço de busca).
 * M7.2 · 7.2.10-A1: a fonte é `@/lib/ai-core/catalog`; aqui só reexporta.
 *
 * MODELOS RESERVA: se o principal estiver fora do ar (5xx, rede, modelo indisponível), a mesma tarefa
 * é refeita uma vez no outro modelo do catálogo. 429 (limite) e 402 (créditos) NÃO caem no reserva:
 * trocar de modelo não resolve e mascararia o problema. Caminhos com tool calling (`runAgent`) só aceitam
 * reserva servida pela Responses API (ver `isResponsesModel`).
 */
export const AUTHORIZED_TEXT_MODELS = CORE_AUTHORIZED_TEXT_MODELS;
export const AUTHORIZED_EMBEDDING_MODEL = EMBEDDING_MODEL;
export const FALLBACK_MODELS: Record<string, string> = { ...CONVENTIONAL_FALLBACK_MODELS };

/**
 * RACIOCÍNIO ELÁSTICO NATIVO (ajuste fino do PR #11): não há tabela de esforço por tarefa. Nenhuma chamada
 * convencional fixa `reasoning_effort`; o modelo dosa sozinho (`auto`). Custo contido pelos tetos de cada rota.
 */

export function fallbackModel(model: string): string | null {
  return FALLBACK_MODELS[model] ?? null;
}

/** Só falhas do lado do provedor justificam trocar de modelo. */
export function shouldFallback(status: number | undefined): boolean {
  if (status === undefined) return true; // erro de rede / sem resposta
  return status >= 500 || status === 404 || status === 400;
}

/** Modelos OpenAI são servidos pela Responses API do gateway. */
export function isResponsesModel(model: string): boolean {
  return coreIsResponsesModel(model);
}

/**
 * Custo técnico em USD pelo preço do catálogo versionado (`src/lib/ai-pricing/`) em vigor agora. Modelo sem preço no
 * catálogo devolve 0 AQUI (o valor em memória é só observabilidade); o livro de custos registra a chamada como
 * "sem preço", nunca com valor presumido.
 */
export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  return (
    calculatedCostUsd(pricingFor(AI_GATEWAY_ROUTE, model, Date.now()), {
      inputTokens,
      outputTokens,
    }) ?? 0
  );
}
