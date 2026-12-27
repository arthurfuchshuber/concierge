/**
 * F2-A — Registro de modelos do Guest AI (próprio; NÃO usa `src/lib/llm/models.ts`).
 *
 * Só modelos registrados podem ser chamados: modelo desconhecido = custo desconhecido =
 * recusa (`invalid_request`). O PREÇO não fica aqui: vem do catálogo versionado
 * (`src/lib/ai-pricing/`), pela rota (`provider`) e pelo identificador do modelo.
 *
 * `wire` diz como o gateway do Lovable serve o modelo:
 *  - `chat`      → POST /chat/completions (Google), `reasoning_effort`
 *  - `responses` → POST /responses em streaming (OpenAI), `reasoning.effort`
 */
import { calculatedCostUsd, pricingFor } from "@/lib/ai-cost/ledger";
import {
  CONSERVATIVE_CONTEXT_WINDOW as CORE_CONTEXT_WINDOW,
  GUEST_AI_FALLBACK_MODELS as CORE_GUEST_FALLBACK,
  MODEL_SPECS,
  type ModelSpec as CoreModelSpec,
  type WireFormat as CoreWireFormat,
} from "@/lib/ai-core/catalog";

/** M7.2 · 7.2.10-A1: o catálogo vive em `@/lib/ai-core/catalog`; aqui só a visão da Guest AI. */
export type WireFormat = CoreWireFormat;
export type ModelSpec = CoreModelSpec;

/** Piso conservador provisório da janela de contexto (ver `contextWindowTokens`). */
export const CONSERVATIVE_CONTEXT_WINDOW = CORE_CONTEXT_WINDOW;

export const GUEST_AI_MODELS: ReadonlyMap<string, ModelSpec> = new Map(MODEL_SPECS.map((s) => [s.id, s]));

/**
 * Reserva automática (Diretiva Global, 07/11/2026): o Titular (`openai/gpt-6-astra`) cai direto no Reserva
 * (`google/gemini-3.8-flash`) em falha de rede, 5xx ou modelo indisponível — na segunda tentativa, dentro do
 * mesmo prazo do turno. O Gemini Helium (26/12/2026) também cai no 3.8, inclusive quando o provedor recusa o modelo. O Reserva não tem reserva (refaz nele mesmo, como antes).
 */
export const GUEST_AI_FALLBACK_MODELS: Readonly<Record<string, string>> = CORE_GUEST_FALLBACK;

export function guestFallbackModel(id: string): string | null {
  return GUEST_AI_FALLBACK_MODELS[id] ?? null;
}

export function modelSpec(id: string): ModelSpec | null {
  return GUEST_AI_MODELS.get(id) ?? null;
}

/**
 * Custo técnico (USD) pelo preço do catálogo em vigor no instante dado, arredondado a 1e-8. Tokens de raciocínio já
 * estão em `outputTokens`. Sem preço em vigor para o modelo devolve infinito: nenhum teto comporta um custo
 * desconhecido, então quem confere teto antes da rede recusa a chamada.
 */
export function estimateCostUsd(spec: ModelSpec, inputTokens: number, outputTokens: number, atMs: number = Date.now()): number {
  const cost = calculatedCostUsd(pricingFor(spec.provider, spec.id, atMs), { inputTokens, outputTokens });
  return cost === null ? Number.POSITIVE_INFINITY : Math.round(cost * 1e8) / 1e8;
}

/** Estimativa grosseira (≈4 caracteres por token) só quando o provedor não informa uso. */
export function estimateTokensFromChars(chars: number): number {
  return chars <= 0 ? 0 : Math.ceil(chars / 4);
}
