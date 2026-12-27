/**
 * Catálogo ÚNICO de modelos das duas IAs (M7.2 · 7.2.10-A1, 16/12/2026).
 *
 * Fonte canônica de identificadores, capacidades, níveis aceitos, limites e reservas para a Guest AI e para a
 * Operational AI (Assistente do Painel). Os registros de modelos das funções convencionais e da Guest AI só
 * reexportam daqui, sem configuração paralela. Esta camada não importa nenhuma das duas IAs. O PREÇO não fica aqui: vem do catálogo versionado de preços
 * (`src/lib/ai-pricing/`), pela rota e pelo identificador do modelo.
 *
 * A1 não muda comportamento: os valores abaixo são exatamente os que os dois registros tinham. Quem usa qual
 * modelo (e quando trocar) é decisão de roteamento (7.2.10-B), não do catálogo.
 */

export type WireFormat = "chat" | "responses";

/** Esforço de raciocínio nativo do provedor, além de `none` (ver `levels.ts` para o nível abstrato). */
export type NativeEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelSpec {
  id: string;
  provider: "lovable-gateway";
  /** Família do modelo (para relatórios). */
  vendor: "google" | "openai";
  /** Como o gateway do Lovable serve o modelo: `chat` = /chat/completions; `responses` = /responses em streaming. */
  wire: WireFormat;
  /**
   * Esforços aceitos pela camada da Guest AI além de `none`. Vazio = modelo sem controle de raciocínio. (O
   * Assistente do Painel fala a Responses API direto e já usa os níveis acima de `high` no Astra; ver
   * `NATIVE_EFFORTS`.)
   */
  reasoningEfforts: readonly Exclude<NativeEffort, "xhigh" | "max">[];
  /**
   * Nível enviado quando quem chama pede `auto`. Ausente = nada é enviado e vale o padrão do fornecedor. Dentro do
   * nível é o modelo que dosa quanto pensar em cada mensagem; o nível só define o patamar de consumo.
   */
  autoEffort?: Exclude<NativeEffort, "xhigh" | "max">;
  /** O fornecedor exige de volta o metadado das chamadas de ferramenta (assinatura do raciocínio) no mesmo turno. */
  keepsToolMetadata?: true;
  supportsTemperature: boolean;
  supportsJson: boolean;
  /** Aceita partes de imagem (visão multimodal). Modelo sem visão + imagem ⇒ `invalid_request`. */
  supportsImages: boolean;
  /** Chamada de ferramentas pelo provedor (os dois formatos do gateway aceitam). */
  supportsTools: boolean;
  /** Teto de saída do modelo neste gateway (o menor entre isto e os limites de quem chama vale). */
  maxOutputTokens: number;
  /**
   * Janela de contexto (entrada + saída) usada no ORÇAMENTO de contexto. Valor CONSERVADOR PROVISÓRIO (piso comum
   * aos modelos cadastrados), não o máximo anunciado pelo fornecedor.
   */
  contextWindowTokens: number;
}

/** Piso conservador provisório da janela de contexto (ver `contextWindowTokens`). */
export const CONSERVATIVE_CONTEXT_WINDOW = 128_000;

/** Modelo titular do catálogo (Diretiva Global, 07/11/2026). */
export const MODEL_TITULAR = "openai/gpt-6-astra";
/** Modelo reserva do catálogo (e o da rotina da Guest AI desde 10/11/2026). */
export const MODEL_RESERVA = "google/gemini-3.8-flash";
/** Gemini Helium (26/12/2026): candidato a principal das duas IAs, ligado por configuração (`router/primary.ts`). */
export const MODEL_HELIUM = "google/gemini-helium";
/** Embeddings: sem reserva (trocar de modelo mudaria o espaço de busca). */
export const EMBEDDING_MODEL = "google/gemini-embedding-2";

export const MODEL_SPECS: readonly ModelSpec[] = Object.freeze([
  Object.freeze({
    id: MODEL_RESERVA,
    provider: "lovable-gateway",
    vendor: "google",
    wire: "chat",
    reasoningEfforts: ["low", "medium", "high"],
    supportsTemperature: true,
    supportsJson: true,
    supportsImages: true,
    supportsTools: true,
    maxOutputTokens: 8_192,
    contextWindowTokens: CONSERVATIVE_CONTEXT_WINDOW,
  } as const),
  Object.freeze({
    id: MODEL_TITULAR,
    provider: "lovable-gateway",
    vendor: "openai",
    wire: "responses",
    reasoningEfforts: ["low", "medium", "high"],
    // Modelos de raciocínio da OpenAI não aceitam temperatura.
    supportsTemperature: false,
    supportsJson: true,
    supportsImages: true,
    supportsTools: true,
    maxOutputTokens: 8_192,
    contextWindowTokens: CONSERVATIVE_CONTEXT_WINDOW,
  } as const),
  Object.freeze({
    id: MODEL_HELIUM,
    provider: "lovable-gateway",
    vendor: "google",
    wire: "chat",
    reasoningEfforts: ["low", "medium", "high"],
    // O padrão do Helium é `high` e o do 3.8 é `medium`: sem fixar, a troca aumentaria o raciocínio sozinha.
    autoEffort: "medium",
    keepsToolMetadata: true,
    // O Google manda retirar temperatura, top_p e top_k neste modelo.
    supportsTemperature: false,
    supportsJson: true,
    supportsImages: true,
    supportsTools: true,
    maxOutputTokens: 8_192,
    contextWindowTokens: CONSERVATIVE_CONTEXT_WINDOW,
  } as const),
]) as readonly ModelSpec[];

/** Esforços nativos que cada fornecedor aceita (base da tradução de níveis em `levels.ts`). */
export const NATIVE_EFFORTS: Readonly<Record<ModelSpec["vendor"], readonly NativeEffort[]>> = Object.freeze({
  google: ["low", "medium", "high"],
  openai: ["low", "medium", "high", "xhigh", "max"],
});

/** CATÁLOGO ÚNICO (07/11/2026, Diretiva Global): titular, reserva e, desde 26/12/2026, o Helium por decisão do titular. */
export const AUTHORIZED_TEXT_MODELS = [MODEL_TITULAR, MODEL_RESERVA, MODEL_HELIUM] as const;

export function catalogSpec(id: string): ModelSpec | null {
  return MODEL_SPECS.find((s) => s.id === id) ?? null;
}

/** Servido pela Responses API do gateway (só ela tem o laço de ferramentas do Assistente hoje). */
export function isResponsesModel(id: string): boolean {
  return id.startsWith("openai/");
}

/**
 * Reservas por falha de PROVEDOR (rede, 5xx, modelo indisponível), nunca por erro de autorização, regra ou dado.
 * As duas IAs têm mapas diferentes hoje, e A1 preserva os dois:
 *  - funções convencionais e Assistente: titular ↔ reserva (o Assistente só troca para modelo `responses`, então
 *    na prática fica sem reserva até a 7.2.10-A3);
 *  - Guest AI: só titular → reserva; o reserva refaz nele mesmo.
 */
export const CONVENTIONAL_FALLBACK_MODELS: Readonly<Record<string, string>> = Object.freeze({
  [MODEL_TITULAR]: MODEL_RESERVA,
  [MODEL_RESERVA]: MODEL_TITULAR,
  [MODEL_HELIUM]: MODEL_TITULAR,
});
export const GUEST_AI_FALLBACK_MODELS: Readonly<Record<string, string>> = Object.freeze({
  [MODEL_TITULAR]: MODEL_RESERVA,
  [MODEL_HELIUM]: MODEL_RESERVA,
});

/** O provedor recusou o PRÓPRIO modelo (400, 404 ou 422), não a conversa: nada foi gerado. */
export const MODEL_REFUSED: ReadonlySet<string> = new Set(["bad_request", "model_unavailable"]);

/** Irmão da mesma família que assume quando o provedor recusa o próprio modelo; `null` = não há. */
export function familyFallbackModel(id: string): string | null {
  return id === MODEL_HELIUM ? MODEL_RESERVA : null;
}

/**
 * Chave do circuito. Modelo com irmão na família tem circuito próprio: a falha do Helium não pode bloquear o 3.8, que é
 * justamente quem assume. Os demais seguem pelo fornecedor (há um modelo por fornecedor).
 */
export function breakerKey(spec: Pick<ModelSpec, "id" | "vendor">): string {
  return familyFallbackModel(spec.id) ? spec.id : spec.vendor;
}
