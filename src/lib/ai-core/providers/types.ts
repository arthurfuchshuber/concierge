/** F2-A — contrato interno entre o gateway e um transporte de fornecedor. */
import type { LlmFinishReason, LlmMessage, LlmResponseFormat, LlmToolCall, LlmToolChoice, LlmToolSpec, ReasoningEffort } from "../contracts";
import type { ClassifiedError } from "../errors";
import type { ModelSpec } from "../catalog";

/** Pedido já validado e normalizado pelo gateway (o transporte não revalida regras de negócio). */
export interface ProviderRequest {
  spec: ModelSpec;
  messages: readonly LlmMessage[];
  maxOutputTokens: number;
  reasoningEffort: ReasoningEffort;
  responseFormat: LlmResponseFormat;
  temperature: number | null;
  /** Ferramentas de consulta (ausente/vazio = nenhuma; o transporte não envia o campo). */
  tools?: readonly LlmToolSpec[];
  /** Padrão `auto` (só com `tools`). */
  toolChoice?: LlmToolChoice;
  /** Teto de chamadas de ferramenta lidas por resposta. Padrão `LIMITS.maxToolCalls`. */
  maxToolCalls?: number;
  /**
   * Recebe cada pedaço de texto assim que chega (só no formato `responses`, que é em fluxo). Um erro dentro dele é
   * engolido: quem escuta pode ter ido embora, e isso nunca derruba a geração.
   */
  onTextDelta?: (delta: string) => void;
}

/**
 * Pedido do agente de ferramentas da Operational AI (7.2.10-A2): aceita o esforço nativo `xhigh`/`max` dos modelos
 * OpenAI (já traduzido por `levels.ts`) e teto de saída ausente (`null` = não envia; o modelo usa o próprio padrão).
 * O pedido da Guest AI continua sendo `ProviderRequest`, sem mudança.
 */
export interface AgentProviderRequest extends Omit<ProviderRequest, "reasoningEffort" | "maxOutputTokens"> {
  reasoningEffort: ReasoningEffort | "xhigh" | "max";
  maxOutputTokens: number | null;
}

/** Uso bruto informado pelo provedor (campos ausentes = não informado). */
export interface RawUsage {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
  /** Parte da entrada lida do cache, quando o provedor informa. */
  cachedInputTokens?: number;
  /** Custo em USD informado pelo próprio provedor na resposta, quando houver (nunca calculado aqui). */
  providerCostUsd?: number;
}

export type ProviderOutcome =
  | {
      kind: "ok";
      text: string;
      finishReason: LlmFinishReason;
      /** Chamadas de ferramenta pedidas pelo modelo (só quando a requisição ofereceu ferramentas). */
      toolCalls?: readonly LlmToolCall[];
      usage: RawUsage | null;
      requestId: string | null;
    }
  | {
      kind: "error";
      error: ClassifiedError;
      /** Uso já cobrado mesmo na falha (ex.: resposta truncada), quando informado. */
      usage: RawUsage | null;
      requestId: string | null;
    };

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface LlmProvider {
  readonly id: string;
  /**
   * Executa UMA tentativa. Nunca lança por erro HTTP/formato: devolve `kind: "error"`.
   * Pode lançar só quando o `signal` aborta (o gateway distingue timeout de cancelamento).
   */
  complete(req: ProviderRequest, signal: AbortSignal): Promise<ProviderOutcome>;
}

/** Provedor usado pelo agente de ferramentas da Operational AI (7.2.10-A2). Mesmo contrato, pedido mais largo. */
export interface AgentLlmProvider {
  readonly id: string;
  complete(req: AgentProviderRequest, signal: AbortSignal): Promise<ProviderOutcome>;
}
