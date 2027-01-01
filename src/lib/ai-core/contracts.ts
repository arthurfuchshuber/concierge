/**
 * F2-A — CONTRATOS do LLM Gateway do ConciergeIA Guest (agnósticos de fornecedor).
 *
 * Este módulo é SÓ transporte e telemetria: não monta prompt, não lê banco, não conhece
 * credenciais, não envia mensagens a canal nenhum. Quem chama (o Orchestrator, em fase
 * futura) entrega mensagens já prontas e recebe um resultado tipado que NUNCA lança:
 * falha = `{ ok: false }` e o chamador segue o fallback humano (fail-closed).
 *
 * Independente de `src/lib/llm/` (gateway das funcionalidades convencionais do SaaS).
 */
import type { AiCostContext } from "@/lib/ai-cost/ledger";

/**
 * Papéis aceitos. `tool` (07/11/2026) carrega o RESULTADO de uma ferramenta de consulta executada fora do
 * gateway (`guest-ai/tools/`); o gateway só transporta: não executa nem escolhe ferramentas.
 */
export type LlmRole = "system" | "user" | "assistant" | "tool";

/** Parte de texto de uma mensagem multimodal. */
export interface LlmContentPartText {
  type: "text";
  text: string;
}

/**
 * Parte de imagem (formato compatível com OpenAI / Lovable AI Gateway). SÓ Data URL em base64 de
 * JPEG, PNG ou WebP: URL externa é recusada (nada de o provedor buscar endereço arbitrário nem de
 * link assinado do storage sair para fora).
 */
export interface LlmContentPartImage {
  type: "image_url";
  image_url: { url: string };
}

export type LlmContentPart = LlmContentPartText | LlmContentPartImage;

/** Texto puro (caso comum) ou partes multimodais (texto + imagens; imagens só em mensagem `user`). */
export type LlmMessageContent = string | readonly LlmContentPart[];

export interface LlmMessage {
  role: LlmRole;
  content: LlmMessageContent;
  /** Só em `assistant`: chamadas de ferramenta que o modelo pediu no turno anterior. */
  toolCalls?: readonly LlmToolCall[];
  /** Só em `tool`: id da chamada a que este resultado responde. */
  toolCallId?: string;
}

/**
 * Declaração de uma ferramenta de CONSULTA para o modelo (formato neutro; cada transporte converte).
 * `parameters` é um JSON Schema de objeto. Nome: letras minúsculas, dígitos e `_`.
 */
export interface LlmToolSpec {
  name: string;
  description: string;
  parameters: Readonly<Record<string, unknown>>;
  /** Contrato estrito da OpenAI (`strict: true`; o esquema já vem fechado). Ausente = não envia. */
  strict?: boolean;
}

/** Chamada de ferramenta pedida pelo modelo. `arguments` é o JSON cru (validado por quem executa). */
export interface LlmToolCall {
  id: string;
  name: string;
  arguments: string;
  /**
   * Metadado opaco do fornecedor (no Gemini, a assinatura do raciocínio). Volta igual, e só para o MESMO modelo que o
   * escreveu; nunca é lido, registrado nem mostrado.
   */
  extra?: { model: string; content: Record<string, unknown> };
}

/** `auto` = o modelo decide; `none` = proibido chamar (força a resposta final). */
export type LlmToolChoice = "auto" | "none";

/** Prefixos aceitos para imagem (Data URL base64). */
export const LLM_IMAGE_DATA_URL_PREFIXES = [
  "data:image/jpeg;base64,",
  "data:image/png;base64,",
  "data:image/webp;base64,",
] as const;

/** Texto de uma mensagem: o próprio texto, ou as partes de texto concatenadas (imagens ignoradas). */
export function llmMessageText(content: LlmMessageContent): string {
  if (typeof content === "string") return content;
  return content
    .filter((p): p is LlmContentPartText => !!p && p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n");
}

/**
 * Esforço de raciocínio. `none` = não pedir raciocínio; `auto` = elasticidade nativa: o parâmetro também
 * NÃO é enviado e o próprio modelo dosa a profundidade do pensamento a cada chamada (o custo continua
 * contido pelo teto de saída e pelo teto de custo do chamador).
 */
export type ReasoningEffort = "none" | "auto" | "low" | "medium" | "high";

export type LlmResponseFormat = "text" | "json";

/** Para que serve a chamada — vai para telemetria; não altera o comportamento do transporte. */
export type LlmPurpose = "guest_reply" | "guest_classification" | "evaluation" | "test";

export interface LlmRequest {
  purpose: LlmPurpose;
  /**
   * Origem do custo desta chamada (Etapa Financeira 1): origem funcional da lista fechada e os identificadores que o
   * chamador tem. Obrigatório: sem ele a chamada é recusada ANTES da rede (`invalid_request`).
   */
  cost: AiCostContext;
  /** Identificador do modelo no registro (`llm/models.ts`). Modelo fora do registro é recusado. */
  model: string;
  messages: readonly LlmMessage[];
  /** Teto de tokens de saída. Limitado por `LIMITS.maxOutputTokens` e pelo teto do modelo. */
  maxOutputTokens: number;
  reasoningEffort?: ReasoningEffort;
  responseFormat?: LlmResponseFormat;
  /** 0–2. Omitido = padrão do provedor. Ignorado em modelos que não aceitam temperatura. */
  temperature?: number;
  /** Prazo total da chamada (inclui nova tentativa). Padrão: 15 000 ms; máximo: `LIMITS.maxTimeoutMs`. */
  timeoutMs?: number;
  /**
   * Máximo de envios ao provedor nesta chamada: 1 ou 2 (padrão 2, comportamento de sempre). Com 1 a chamada
   * NUNCA é repetida sozinha: nem nova tentativa após falha transitória, nem troca para o modelo Reserva.
   * Usado por rotinas de fundo que preferem esperar o próximo ciclo a repetir uma chamada de resultado incerto.
   */
  maxAttempts?: 1 | 2;
  /** Cancelamento externo (ex.: a conversa foi assumida por humano). */
  signal?: AbortSignal;
  /**
   * Valores que JAMAIS podem sair para o provedor (ex.: senha da porta, se algum dia o
   * chamador os tiver em memória). Se qualquer um aparecer em qualquer mensagem, a chamada
   * é recusada ANTES da rede (`sensitive_content_blocked`). Nunca são registrados em log.
   */
  forbiddenValues?: readonly string[];
  /** Correlação opaca para logs (ex.: id do turno). Não deve conter dado pessoal. */
  traceId?: string;
  /** Ferramentas de consulta oferecidas ao modelo (07/11/2026). Ausente = nenhuma. */
  tools?: readonly LlmToolSpec[];
  /** Só com `tools`. Padrão `auto`. */
  toolChoice?: LlmToolChoice;
}

/** Limites rígidos do gateway (independentes do modelo). */
export const LIMITS = {
  /** Teto absoluto por chamada (45 s desde 17/11/2026, turno longo; cada chamador passa o próprio prazo). */
  maxTimeoutMs: 45_000,
  /** Sem `timeoutMs` no pedido: 15 s (comportamento de antes para os demais chamadores). */
  defaultTimeoutMs: 15_000,
  minTimeoutMs: 1_000,
  maxMessages: 60,
  maxTotalChars: 200_000,
  maxOutputTokens: 8_192,
  maxTraceIdLength: 80,
  /** Imagens por requisição (somadas todas as mensagens). */
  maxImageParts: 3,
  /** Soma dos tamanhos (caracteres) de todas as Data URLs de imagem da requisição (~7,5 MB de imagem). */
  maxImageDataUrlChars: 10_000_000,
  /** Ferramentas declaradas por requisição. */
  maxTools: 16,
  /** Chamadas de ferramenta aceitas numa resposta do modelo (as demais são descartadas pelo chamador). */
  maxToolCalls: 6,
  /** Tamanho máximo do JSON de argumentos de uma chamada. */
  maxToolArgumentsChars: 2_000,
} as const;

/**
 * Tokens de entrada ESTIMADOS por imagem, só quando o provedor não informa uso (observabilidade).
 * O orçamento de custo do chamador usa um limite superior próprio, calculado pelas dimensões reais.
 */
export const ESTIMATED_TOKENS_PER_IMAGE = 1_290;

export interface LlmUsage {
  inputTokens: number;
  /** Tokens de saída cobrados (inclui os de raciocínio, quando o provedor os informa à parte). */
  outputTokens: number;
  /** Parte de `outputTokens` gasta em raciocínio (0 quando o provedor não informa). */
  reasoningTokens: number;
  totalTokens: number;
  /** Parte de `inputTokens` lida do cache do provedor, quando ele informa. */
  cachedInputTokens?: number;
  /** `provider` = contagem do provedor; `estimated` = provedor não informou (estimativa por caracteres). */
  source: "provider" | "estimated" | "none";
}

export const ZERO_USAGE: LlmUsage = Object.freeze({ inputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0, source: "none" });

export type LlmFinishReason = "stop" | "tool_calls" | "length" | "content_filter" | "other";

export interface LlmTelemetry {
  provider: string;
  model: string;
  purpose: LlmPurpose;
  latencyMs: number;
  attempts: number;
  usage: LlmUsage;
  /**
   * Custo técnico calculado em USD: soma das tentativas da chamada pelo preço do catálogo (falha sem consumo = 0;
   * tentativa de resultado incerto = pior caso reservado). É o mesmo valor que vai ao livro de custos; não é cobrança.
   */
  costUsd: number;
  /** Id de requisição devolvido pelo provedor, se houver. */
  providerRequestId: string | null;
  traceId: string | null;
  /** O modelo pedido não respondeu e outro assumiu nesta chamada. `model` é sempre o que respondeu de fato. */
  fallback?: ModelFallback;
}

/** Queda de um modelo para outro: só identificadores e códigos. `httpStatus` nulo = circuito aberto, rede ou prazo. */
export interface ModelFallback {
  from: string;
  to: string;
  code: LlmErrorCode | "breaker_open";
  httpStatus: number | null;
}

export interface LlmSuccess {
  ok: true;
  text: string;
  /** Presente quando `responseFormat: "json"` (já validado com JSON.parse). */
  json?: unknown;
  /**
   * `tool_calls` (só quando a requisição ofereceu ferramentas): o modelo pediu consultas em vez de
   * responder; `toolCalls` traz os pedidos e `text`/`json` não são a resposta final.
   */
  finishReason: "stop" | "tool_calls";
  toolCalls?: readonly LlmToolCall[];
  telemetry: LlmTelemetry;
}

/** Os códigos de erro do Gateway (lista em tempo de execução: permite verificar compatibilidade exaustiva). */
export const LLM_ERROR_CODES = [
  "invalid_request", // contrato violado (modelo fora do registro, limites, esforço não suportado…)
  "sensitive_content_blocked", // valor proibido detectado nas mensagens; nada saiu para a rede
  "config_missing", // chave do provedor ausente
  "timeout", // prazo de 15 s estourado
  "aborted", // cancelado pelo chamador
  "rate_limited", // 429
  "billing", // 402
  "auth", // 401/403
  "model_unavailable", // 404
  "bad_request", // 400/422 do provedor
  "json_format_rejected", // 400 específico: o provedor exigiu a palavra "json" no pedido em formato JSON
  "provider_unavailable", // 5xx
  "network", // falha de rede sem resposta HTTP
  "invalid_response", // corpo ilegível, JSON pedido e não entregue, formato inesperado
  "empty_response", // resposta sem texto
  "truncated_response", // cortada por limite de tokens ou fluxo interrompido
  "content_filtered", // bloqueada pelo filtro do provedor
  "internal_error", // falha inesperada no próprio gateway (capturada; nunca propaga exceção)
  "price_unavailable", // o catálogo não tem preço em vigor para o modelo: sem custo conhecido, nada sai para a rede
  "cost_ledger_unavailable", // a tentativa não pôde ser registrada no livro de custos: nada sai para a rede
  "budget_daily_exceeded", // o orçamento diário existente (anúncio/conta) recusou a chamada: nada sai para a rede
] as const;
export type LlmErrorCode = (typeof LLM_ERROR_CODES)[number];

export interface LlmFailure {
  ok: false;
  error: {
    code: LlmErrorCode;
    /** Vale tentar de novo mais tarde (decisão do chamador; o gateway já fez o que podia). */
    retryable: boolean;
    httpStatus: number | null;
  };
  telemetry: LlmTelemetry;
}

export type LlmResult = LlmSuccess | LlmFailure;
