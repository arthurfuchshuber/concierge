/**
 * M7.5.6 (LVD-04, 17/12/2026) — FUNIL DO PORTFÓLIO: por que a busca de outra acomodação voltou vazia.
 *
 * Antes, `query_portfolio` só devolvia a lista de opções; lista vazia não dizia se não havia outra unidade na cidade,
 * se nenhuma comportava o grupo, se nenhuma tinha anúncio ativo, se nenhuma atendia ao pedido (quartos, comodidade)
 * ou se todas estavam ocupadas. Sem isso a IA não sabia conduzir (dividir o grupo, abrir mão de um requisito, mudar
 * as datas, considerar outra cidade). O funil conta UNIDADES CANÔNICAS (imóveis do ConciergeIA; anúncios gêmeos não
 * têm imóvel próprio e nunca somam), de forma CUMULATIVA (cada etapa é o que sobrou da anterior), sem nome, id,
 * reserva ou dado de hóspede. O motivo é fechado e vem da PRIMEIRA etapa que zerou; resultado não vazio nunca tem
 * motivo. Falha de leitura não é funil: a ferramenta devolve `indisponivel` (nunca um falso motivo de ausência).
 *
 * Disponibilidade em duas contagens (refinamento do GPT): `livres_periodo_exato` (as datas pedidas) e
 * `livres_janela_2d` (entrada/saída até 2 dias diferente, incluindo as exatas). A janela enriquece a condução e não
 * cria motivo novo: só há `todas_ocupadas_no_periodo` quando nem a janela tem unidade livre.
 *
 * Puro: sem banco, sem relógio, sem rede.
 */

/** Etapas do funil, na ordem em que filtram. */
export const PORTFOLIO_FUNNEL_STAGES = [
  "na_cidade",
  "comportam_o_grupo",
  "com_anuncio_ativo",
  "com_o_pedido",
  "livres_periodo_exato",
  "livres_janela_2d",
] as const;
export type PortfolioFunnelStage = (typeof PORTFOLIO_FUNNEL_STAGES)[number];
export type PortfolioFunnel = { readonly [K in PortfolioFunnelStage]: number };

/** Motivos fechados de busca sem opção (um por etapa que pode zerar; a janela de ±2 dias não tem motivo próprio). */
export const PORTFOLIO_NO_OPTION_REASONS = [
  "sem_outras_unidades_na_cidade",
  "nenhuma_comporta_o_grupo",
  "nenhuma_com_anuncio_ativo",
  "nenhuma_com_o_pedido",
  "todas_ocupadas_no_periodo",
] as const;
export type PortfolioNoOptionReason = (typeof PORTFOLIO_NO_OPTION_REASONS)[number];

/** Etapa que zerou ⇒ motivo. `livres_periodo_exato` não decide: decide a janela (que inclui as datas exatas). */
const REASON_BY_STAGE: ReadonlyArray<readonly [PortfolioFunnelStage, PortfolioNoOptionReason]> = [
  ["na_cidade", "sem_outras_unidades_na_cidade"],
  ["comportam_o_grupo", "nenhuma_comporta_o_grupo"],
  ["com_anuncio_ativo", "nenhuma_com_anuncio_ativo"],
  ["com_o_pedido", "nenhuma_com_o_pedido"],
  ["livres_janela_2d", "todas_ocupadas_no_periodo"],
];

/** Contador mutável usado pela leitura (data/); vira `PortfolioFunnel` congelado no fim. */
export function emptyFunnel(): { -readonly [K in PortfolioFunnelStage]: number } {
  return { na_cidade: 0, comportam_o_grupo: 0, com_anuncio_ativo: 0, com_o_pedido: 0, livres_periodo_exato: 0, livres_janela_2d: 0 };
}

/**
 * O funil é coerente? Inteiros ≥ 0 e cumulativo: cada etapa ≤ a anterior, com a exceção da disponibilidade, em que
 * `livres_periodo_exato` ≤ `livres_janela_2d` ≤ `com_o_pedido` (a janela inclui as datas exatas).
 */
export function isCoherentFunnel(f: unknown): f is PortfolioFunnel {
  if (!f || typeof f !== "object") return false;
  const r = f as Record<string, unknown>;
  for (const k of PORTFOLIO_FUNNEL_STAGES) {
    const v = r[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return false;
  }
  if (Object.keys(r).some((k) => !(PORTFOLIO_FUNNEL_STAGES as readonly string[]).includes(k))) return false;
  const g = r as PortfolioFunnel;
  return (
    g.comportam_o_grupo <= g.na_cidade &&
    g.com_anuncio_ativo <= g.comportam_o_grupo &&
    g.com_o_pedido <= g.com_anuncio_ativo &&
    g.livres_janela_2d <= g.com_o_pedido &&
    g.livres_periodo_exato <= g.livres_janela_2d
  );
}

/**
 * Motivo da busca sem opção. `null` quando há resultado (nunca motivo com opção), quando o funil é incoerente
 * (nunca inventar motivo) ou quando nenhuma etapa zerou (ex.: a projeção descartou itens por outro critério).
 */
export function noOptionReason(funnel: PortfolioFunnel | null | undefined, resultCount: number): PortfolioNoOptionReason | null {
  if (resultCount > 0 || !isCoherentFunnel(funnel)) return null;
  for (const [stage, reason] of REASON_BY_STAGE) if (funnel[stage] === 0) return reason;
  return null;
}

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** A lista de comodidades tem a pedida? Sem acento, por trecho. Pedido vazio ⇒ sem filtro. */
export function amenityMatches(names: readonly string[], wanted: string | null | undefined): boolean {
  const w = fold(wanted ?? "");
  if (!w) return true;
  return names.some((a) => fold(a).includes(w));
}
