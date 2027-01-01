/**
 * TOOL CALLING da ConciergeIA Guest — contrato comum das ferramentas de CONSULTA (07/11/2026).
 *
 * Esteira extensível: toda ferramenta (lugares, rotas, clima, voos) segue o mesmo
 * contrato — schema JSON para o modelo, validação dos argumentos, execução com prazo e resultado em JSON.
 *
 * Invariantes (iguais para qualquer ferramenta nova):
 *  - Só CONSULTA: nenhuma ferramenta escreve no banco, envia mensagem, altera reserva, card ou chamado.
 *  - Nenhuma ferramenta lê o banco: dado interno (portfólio) chega só por PORTA injetada no contexto, montada fora
 *    de `tools/` com o turno validado (`data/`), e só traz o que é público no anúncio.
 *  - Nunca lê nem devolve credenciais: o contexto da ferramenta (`GuestToolContext`) só tem a origem
 *    geográfica do imóvel e a cidade; a política D9 não passa por aqui.
 *  - Argumentos vêm do modelo ⇒ são DADO NÃO CONFIÁVEL: `parse` valida tudo e recusa o resto.
 *  - Falha, prazo ou dado incompleto ⇒ resultado `{ ok: false }`; o turno nunca quebra por causa disso.
 *  - Resultado traz distância e tempo estimado de trajeto (decisão do titular 03/12/2026: o tempo é
 *    estimativa em trânsito normal, nunca compromisso de horário; antes: tempo só se o hóspede insistir, e o
 *    sistema não tem como estimá-lo com segurança).
 */
import type { SurroundingsReport } from "@/lib/guest-ai/surroundings";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import type { LlmToolSpec } from "@/lib/guest-ai/llm/contracts";
import type { PortfolioFunnel } from "@/lib/guest-ai/portfolio-funnel";
import type { UnitHandleTableLike } from "@/lib/guest-ai/orchestrator/contracts";

/** Origem e localidade do imóvel do turno (derivadas do turno validado, nunca do modelo). */
export interface GuestToolContext {
  /** Coordenadas do imóvel (cadastro). `null` ⇒ sem origem: rotas indisponíveis. */
  origin: { lat: number; lng: number } | null;
  city: string | null;
  region: string | null;
  country: string | null;
  /** Canal do turno (o Airbnb não recebe links). */
  surface: "airbnb" | "whatsapp" | "guide_chat";
  /** Data de hoje no fuso do imóvel (AAAA-MM-DD). `null`/ausente ⇒ portfólio indisponível. */
  today?: string | null;
  /**
   * Termos privados do turno que NUNCA saem numa busca externa (nome do hóspede, por exemplo). Comparação sem
   * acento e sem caixa; a consulta que contém algum é recusada (`argumentos_invalidos`).
   */
  privateTerms?: readonly string[];
  /** Porta do portfólio (imóveis da mesma conta). Ausente ⇒ `query_portfolio` não é oferecida. */
  portfolio?: PortfolioPort | null;
  /** M7.5.126 · o que é público de qualquer acomodação da conta. Ausente ⇒ `consultar_imovel_portfolio` não é oferecida. */
  portfolioUnit?: ((q: { name: string; checkin: string | null; checkout: string | null }, signal: AbortSignal) => Promise<PortfolioUnitResult | null>) | null;
  /** M7.5.126 · o que esta pessoa já conversou conosco em outras estadias. Ausente ⇒ a ferramenta não é oferecida. */
  pastConversations?: ((signal: AbortSignal) => Promise<PastConversations | null>) | null;
  /** M7.5.126 · o que se soube há pouco sobre o entorno em outras conversas. Ausente ⇒ a ferramenta não é oferecida. */
  surroundings?: ((signal: AbortSignal) => Promise<{ reports: readonly SurroundingsReport[]; partial: boolean } | null>) | null;
  /** M7.5.127 · ponto de outra acomodação da conta pelo nome (fica no servidor). Ausente ⇒ o destino é só texto. */
  ownPlace?: ((destination: string, signal: AbortSignal) => Promise<{ lat: number; lng: number } | "sem_ponto" | null>) | null;
  /** M7.5.82 · porta de leitura do anúncio de uma opção já oferecida. Ausente ⇒ `read_listing` não é oferecida. */
  offeredListing?:
    ((listingId: string, signal: AbortSignal) => Promise<OfferedListingFacts | null>) | null;
  /**
   * Páginas que a busca web DESTE turno devolveu, por domínio. `read_search_page` só abre o que está aqui: o modelo
   * escolhe entre os resultados e nunca escreve um endereço. Ausente ⇒ a ferramenta não é oferecida.
   */
  searchPages?: Map<string, string>;
  /** M7.5.82 · anúncios que o servidor ENTREGOU neste turno: o calendário já vem posto e o executor soma os do `query_portfolio`. */
  offeredNow?: Set<string>;
  /**
   * Etapa 2.1B (Fase 1): escopo da EVIDÊNCIA de unidades — conta (tenant) do turno validado. Só carimba a
   * evidência que o executor extrai do retorno de `query_portfolio`; nunca vai ao modelo nem a ferramenta
   * alguma. Ausente ⇒ nenhuma evidência é produzida (o registro do turno fica sem unidades do portfólio).
   */
  evidenceScope?: { tenantId: string } | null;
  /**
   * Etapa 2.1B · Fase 2 (v7, chave ligada): tabela de handles da TENTATIVA. Com ela, `query_portfolio` carimba
   * `unidade` (handle opaco) nos itens cujo `propertyId` é conhecido; sem ela (v6), nada muda.
   */
  unitHandles?: UnitHandleTableLike | null;
}

/**
 * Etapa 2.1B (Fase 1) — evidência de unidade vinda de UM retorno `ok:true` de `query_portfolio`, exatamente o
 * que foi entregue ao modelo (JSON já serializado e encurtado). Vive só em memória, por tentativa; nunca é
 * persistida nem carrega `propertyId`. O registro de unidades do turno descarta evidência de outra conta.
 */
export interface PortfolioEvidence {
  callId: string;
  tenantId: string;
  items: ReadonlyArray<{
    name: string;
    url: string;
    checkin: string;
    checkout: string;
    exact: boolean;
    /** M7.5.126 · acomodação só consultada: existe e pode ser citada; sem link e sem período, nunca é oferta. */
    identityOnly?: boolean;
    /**
     * Etapa 2.1B · Fase 2: `properties.id` do item, só quando o retorno ENTREGUE trazia o handle carimbado pelo
     * sistema (v7). Ausente/`null` ⇒ item só com o link (`rooms:<id>`, sem handle e sem papel na v7).
     */
    propertyId?: string | null;
  }>;
}

/** Pedido do modelo ao portfólio (já validado pela ferramenta). */
export interface PortfolioQuery {
  checkin: string;
  checkout: string;
  guests: number | null;
  minBedrooms: number | null;
  /** Comodidade pedida (M7.5.6: filtrada na leitura, antes da disponibilidade); ausente/`null` = sem filtro. */
  amenity?: string | null;
}

/** Imóvel do portfólio livre no período: só dado público do anúncio (nada de hóspede, valor de repasse ou acesso). */
export interface PortfolioListing {
  /** Etapa 2.1B · Fase 2: `properties.id` (interno; nunca projetado ao modelo). Ausente em portas antigas. */
  propertyId?: string | null;
  name: string;
  url: string;
  checkin: string;
  checkout: string;
  nights: number;
  exactPeriod: boolean;
  minNights: number | null;
  maxGuests: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  amenities: readonly string[];
  sameOwner: boolean;
  avgNightly: number | null;
  /** Todas as comodidades disponíveis do anúncio (para filtrar o que a pessoa pediu); opcional. */
  allAmenities?: readonly string[];
  /** Outras unidades da conta no mesmo endereço e a natureza das áreas externas (03/12/2026); `null` = unidade única. */
  complex?: {
    units: number;
    outdoorAreas: "compartilhada" | "privativa_declarada" | "multiplas_unidades";
  } | null;
}

/**
 * M7.5.6: resultado da porta com o FUNIL (contagens por etapa, sem nome, id ou reserva). `funnel: null` = a leitura
 * não mediu as etapas (porta antiga ou falsa de teste); nesse caso nenhum motivo de ausência é dado.
 */
export interface PortfolioSearchResult {
  listings: PortfolioListing[];
  funnel: PortfolioFunnel | null;
}

/** `null` = leitura falhou (a IA não nega alternativa por causa disso). Lista solta = porta sem funil (compatível). */
export type PortfolioPort = (
  q: PortfolioQuery,
  signal: AbortSignal,
) => Promise<PortfolioSearchResult | PortfolioListing[] | null>;

/** M7.5.82 · o que o anúncio de uma opção diz em público, já filtrado (sem acesso, endereço, preço nem contato). */
export interface OfferedListingFacts {
  name: string;
  url: string;
  blocks: Array<{ field: string; lines: string[] }>;
  /** Alguma leitura bateu no teto. */
  partial: boolean;
}

/** M7.5.126 · o público de uma acomodação nossa (sem link, preço, endereço nem acesso). */
export interface PortfolioUnitFacts {
  /** Interno: só vira o handle opaco da tentativa; nunca vai ao modelo. */
  propertyId: string;
  name: string;
  checkinTime: string | null;
  checkoutTime: string | null;
  maxGuests: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  amenities: readonly string[];
  blocks: Array<{ field: string; lines: string[] }>;
  learned: string[];
  /** Há noite tomada no período pedido; `null` = sem período ou não lido. */
  occupied: boolean | null;
  partial: boolean;
}

export type PortfolioUnitResult =
  | { status: "found"; unit: PortfolioUnitFacts }
  | { status: "current"; name: string }
  | { status: "choose"; names: string[] };

/** M7.5.126 · conversas da mesma pessoa em outras estadias (identidade pela conta da plataforma). */
export type PastConversations =
  | { status: "sem_identidade" }
  | { status: "found"; messages: Array<{ propertyName: string; who: "hospede" | "nos"; at: string; text: string }>; partial: boolean };

/** Transporte HTTP injetável (produção: gateway do Google Maps; testes: falso, sem rede). */
export type MapsHttp = (
  path: string,
  init: {
    method: "GET" | "POST";
    body?: string;
    headers?: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Provedores externos além do Google Maps (Etapa 3, 08/11/2026). */
export type ExternalProvider = "open_meteo" | "aviationstack" | "firecrawl" | "google_search";

/**
 * Transporte HTTP injetável dos provedores externos (produção: `external-http.server.ts`, com cache curto,
 * disjuntor e chave fora do log; testes: falso, sem rede). `path` já inclui a consulta, SEM chave.
 */
export type ExternalHttp = (
  provider: ExternalProvider,
  path: string,
  /** `body` presente ⇒ POST com JSON (busca web); ausente ⇒ GET. */
  init: {
    signal: AbortSignal;
    body?: string;
    /** M7.5.36B: ignora o cache desta consulta (a pessoa retomou o assunto). */ fresh?: boolean;
    /** Obrigatório em `google_search` (chamada a um modelo). */ cost?: AiCostContext;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  /** Idade do resultado em ms; 0 ou ausente = buscado agora. */ ageMs?: number;
}>;

/** Ferramentas cujo provedor está configurado no ambiente (sem segredo ⇒ não é oferecida). */
export interface ToolAvailability {
  weather: boolean;
  flights: boolean;
  /** Busca web (Firecrawl pelo conector do Lovable): só com os dois segredos configurados. */
  webSearch?: boolean;
}

export interface ToolExecDeps {
  http: MapsHttp;
  /** Clima/voos. Ausente ⇒ essas ferramentas respondem `indisponivel`. */
  external?: ExternalHttp;
  /** Origem do custo do turno: busca que chama um modelo só sai registrada no livro de custos. */
  cost?: AiCostContext;
  signal: AbortSignal;
}

/** Resultado de uma ferramenta: JSON serializável. `ok: false` traz só um código fixo. */
export type ToolResult =
  | { ok: true; [k: string]: unknown }
  | {
      ok: false;
      erro: ToolErrorCode;
      estado?: "falhou" | "recusada";
      /** código fixo do motivo da recusa (nunca o texto recusado) */ motivo?: string;
      /** texto fixo nosso sobre o que fazer diante deste erro */ orientacao?: string;
    };

/**
 * M7.5.36 2A: o que a ferramenta entrega ao REGISTRO por fora do que vai ao modelo. O executor tira este campo do
 * retorno antes de serializar para o modelo.
 */
export interface ToolRecordExtras {
  /** Endereços das fontes, sem parâmetros de consulta nem fragmento. */
  enderecos?: readonly string[];
}

export const TOOL_ERROR_CODES = [
  "argumentos_invalidos",
  "ferramenta_desconhecida",
  "sem_origem",
  "sem_resultado",
  "sem_rota",
  "indisponivel",
  "tempo_esgotado",
  "limite_atingido",
] as const;
export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[number];

export interface GuestTool<A> {
  readonly spec: LlmToolSpec;
  /** Teto próprio do resultado; ausente ⇒ `TOOL_RESULT_MAX_CHARS`. */
  readonly resultMaxChars?: number;
  /** Prazo próprio, quando o padrão (`TOOL_TIMEOUT_MS`) não basta. Segue limitado ao que resta do turno. */
  readonly timeoutMs?: number;
  /** Valida os argumentos crus do modelo. `null` ⇒ `argumentos_invalidos`. */
  parse(raw: unknown): A | null;
  execute(args: A, ctx: GuestToolContext, deps: ToolExecDeps): Promise<ToolResult>;
}

/** Prazo máximo de cada ferramenta (10/11/2026: 4 s; antes 6 s). Vale para todas as ferramentas de consulta. */
export const TOOL_TIMEOUT_MS = 4_000;

/**
 * M7.5.36 (25/12/2026): a busca web só RODA se, depois da reserva da resposta final que já existe
 * (`TURN_FINAL_CALL_RESERVE_MS`, 6 s), ainda sobrarem esta reserva extra (completando ~30 s para uma geração
 * completa) e a janela da própria busca. Sem tempo, conduz com o que tem e não diz que pesquisou.
 */
export const WEB_SEARCH_EXTRA_RESERVE_MS = 24_000;
export const WEB_SEARCH_MIN_WINDOW_MS = 6_000;
/** Pura: o prazo restante (já sem a reserva da final) comporta a busca mais uma geração completa? */
export function webSearchFitsTime(remainingAfterFinalReserveMs: number): boolean {
  return (
    Number.isFinite(remainingAfterFinalReserveMs) &&
    remainingAfterFinalReserveMs - WEB_SEARCH_EXTRA_RESERVE_MS >= WEB_SEARCH_MIN_WINDOW_MS
  );
}
/** Teto de chamadas da MESMA ferramenta num turno (custo de provedor previsível; excedente = `limite_atingido`). */
export const TOOL_MAX_CALLS_PER_TURN = 3;
/** Teto do JSON de cada resultado levado de volta ao modelo (protege o orçamento do turno). */
export const TOOL_RESULT_MAX_CHARS = 3_000;
