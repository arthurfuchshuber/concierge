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
import type { ReasoningEffort } from "./contracts";

export type WireFormat = "chat" | "responses";

export interface ModelSpec {
  id: string;
  provider: "lovable-gateway";
  /** Família do modelo (para relatórios). */
  vendor: "google" | "openai";
  wire: WireFormat;
  /** Esforços aceitos além de `none`. Vazio = modelo sem controle de raciocínio. */
  reasoningEfforts: readonly Exclude<ReasoningEffort, "none">[];
  supportsTemperature: boolean;
  supportsJson: boolean;
  /** Aceita partes de imagem (visão multimodal). Modelo sem visão + imagem ⇒ `invalid_request`. */
  supportsImages: boolean;
  /** Teto de saída do modelo neste gateway (o menor entre isto e `LIMITS.maxOutputTokens` vale). */
  maxOutputTokens: number;
  /**
   * Janela de contexto (entrada + saída) usada no ORÇAMENTO de contexto do Guest AI.
   * Valor CONSERVADOR PROVISÓRIO (piso comum aos modelos cadastrados), não o máximo anunciado
   * pelo fornecedor: a sonda D14 confirma os limites reais antes de qualquer ajuste para cima.
   */
  contextWindowTokens: number;
}

/** Piso conservador provisório da janela de contexto (ver `contextWindowTokens`). */
export const CONSERVATIVE_CONTEXT_WINDOW = 128_000;

const SPECS: readonly ModelSpec[] = [
  {
    id: "google/gemini-3.8-flash",
    provider: "lovable-gateway",
    vendor: "google",
    wire: "chat",
    reasoningEfforts: ["low", "medium", "high"],
    supportsTemperature: true,
    supportsJson: true,
    supportsImages: true,
    maxOutputTokens: 8_192,
    contextWindowTokens: CONSERVATIVE_CONTEXT_WINDOW,
  },
  {
    id: "openai/gpt-6-astra",
    provider: "lovable-gateway",
    vendor: "openai",
    wire: "responses",
    reasoningEfforts: ["low", "medium", "high"],
    // Modelos de raciocínio da OpenAI não aceitam temperatura.
    supportsTemperature: false,
    supportsJson: true,
    supportsImages: true,
    maxOutputTokens: 8_192,
    contextWindowTokens: CONSERVATIVE_CONTEXT_WINDOW,
  },
];

export const GUEST_AI_MODELS: ReadonlyMap<string, ModelSpec> = new Map(SPECS.map((s) => [s.id, Object.freeze(s)]));

/**
 * Reserva automática (Diretiva Global, 07/11/2026): o Titular (`openai/gpt-6-astra`) cai direto no Reserva
 * (`google/gemini-3.8-flash`) em falha de rede, 5xx ou modelo indisponível — na segunda tentativa, dentro do
 * mesmo prazo do turno. O Reserva não tem reserva (refaz nele mesmo, como antes).
 */
export const GUEST_AI_FALLBACK_MODELS: Readonly<Record<string, string>> = Object.freeze({
  "openai/gpt-6-astra": "google/gemini-3.8-flash",
});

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
