// Alcance de uma consulta do Assistente do Painel, para o rastro do turno (M5.7 e M5.8, 25/12/2026). Puro, sem rede.
// Diz sobre QUAIS imóveis, QUAL período, QUANTOS registros e de QUE fonte saiu a resposta. Nunca guarda nome, valor,
// texto nem argumento livre: só ids de imóveis da própria conta, datas e contagens. Não muda o que o modelo recebe.
export interface ToolScope {
  // Quantos imóveis a consulta citou. `null` = a leitura não lista imóveis (ex.: totais da carteira), nunca "nenhum".
  properties: number | null;
  // Amostra: até 20 dos ids contados acima. Na releitura da conversa, todos os das respostas relidas.
  propertyIds: string[];
  from: string | null;
  to: string | null;
  // Período pedido por nome (ex.: "today", "mes"), quando a ferramenta não devolve as datas.
  preset?: string;
  rows: number | null;
  source: string;
  partial: boolean;
}

const MAX_IDS = 20;
const MAX_NODES = 5_000;
const PRESETS = new Set(["today", "tomorrow", "7d", "hoje", "amanha", "7dias", "mes"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

// Fonte por ferramenta de leitura. Ferramenta sem fonte de dado (preparar, exportar, data de hoje) fica de fora.
const SOURCES: Readonly<Record<string, string>> = {
  listar_imoveis: "cadastro",
  consultar_dossie: "cadastro",
  comparar_cadastro_imoveis: "cadastro",
  listar_conversas_aguardando: "atendimento",
  buscar_conversas_portfolio: "atendimento",
  ler_conversa_portfolio: "atendimento",
  consultar_aprendizados_portfolio: "aprendizados",
  distancia_entre_imoveis: "cadastro",
  consultar_complexo_endereco: "cadastro",
  consultar_credenciais_imovel: "credenciais",
  agenda: "operacao",
  reservas_do_imovel: "reservas",
  panorama_geral_operacao: "operacao",
  consultar_portfolico_comparativo: "reservas",
  listar_pendencias: "pendencias",
  conciliar_financeiro_imovel: "financeiro",
  conciliar_financeiro_consolidado: "financeiro",
  consultar_danos_portfolio: "ocorrencias",
  consultar_valores_pagos: "pendencias",
  compilar_dossie_disputa: "ocorrencias",
  consultar_fiscal_nfe: "fiscal",
  consultar_status_channex: "conexao_anuncios",
  consultar_clima_operacional: "servico_externo",
  consultar_voo_hospede: "servico_externo",
  buscar_locais_rotas: "servico_externo",
  pesquisar_preco_internet: "servico_externo",
  conferir_precos_internet: "servico_externo",
  consultar_agenda_pessoal_google: "agenda_pessoal",
  relembrar_conversa: "conversa",
};

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const day = (...vs: unknown[]): string | null => {
  const hit = vs.find((v): v is string => typeof v === "string" && ISO_DAY.test(v));
  return hit ? hit.slice(0, 10) : null;
};

// Ids de imóveis DA CONTA citados no pedido ou no resultado; qualquer outro texto é ignorado.
function accountIds(values: unknown[], account: ReadonlySet<string>): Set<string> {
  const found = new Set<string>();
  const queue = [...values];
  for (let n = 0; n < queue.length && n < MAX_NODES; n += 1) {
    const v = queue[n];
    if (typeof v === "string") {
      if (account.has(v)) found.add(v);
    } else if (v && typeof v === "object") {
      for (const x of Object.values(v)) if (queue.length < MAX_NODES) queue.push(x);
    }
  }
  return found;
}

function rowsOf(value: Record<string, unknown>): number | null {
  if (typeof value["total"] === "number") return value["total"];
  // `total: null` = a leitura bateu no limite e não sabe o total: o tamanho da página não serve no lugar.
  if (value["total"] === null) return null;
  const sizes = Object.values(value).flatMap((v) => (Array.isArray(v) ? [v.length] : []));
  return sizes.length ? Math.max(...sizes) : null;
}

/** `null` para ferramenta que não consulta dado. */
export function toolScope(name: string, args: unknown, value: unknown, accountPropertyIds: readonly string[]): ToolScope | null {
  const source = Object.hasOwn(SOURCES, name) ? SOURCES[name] : undefined;
  if (!source) return null;
  const a = record(args);
  const out = record(value);
  const period = record(out["periodo"]);
  const ids = accountIds([args, value], new Set(accountPropertyIds));
  const preset = typeof a["periodo"] === "string" && PRESETS.has(a["periodo"]) ? a["periodo"] : null;
  return {
    properties: ids.size || null,
    propertyIds: [...ids].slice(0, MAX_IDS),
    from: day(period["de"], a["de"], a["checkinDe"], a["a_partir_de"], a["data"]),
    to: day(period["ate"], a["ate"], a["checkinAte"], a["data"]),
    ...(preset ? { preset } : {}),
    rows: rowsOf(out),
    source,
    partial: out["truncado"] === true || out["parcial"] === true || out["total"] === null,
  };
}
