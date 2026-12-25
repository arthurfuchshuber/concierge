// PREÇO NA INTERNET (M7.2 · 7.2.6, etapa 2, 25/12/2026): regras puras, sem rede e sem banco.
//
// A IA lê o trecho de cada resultado e decide o que é comparável (marca, modelo, medida, novo ou usado, disponível,
// cupom, kit). O código não extrai preço nem escolhe referência: só prova que o valor apontado está escrito, em reais e
// fora de parcela, no trecho daquele resultado, e faz a conta. O texto vem de sites: é dado, nunca instrução.
//
// Limite conhecido: lojas do mesmo grupo contam como lojas diferentes, porque o resultado não traz essa informação.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import { cleanText } from "@/lib/guest-ai/tools/web-search";
import { RANGE_MAX_SPREAD, RANGE_MIN_PRICES, rangeOf } from "./paid-costs";

/** Ligada por decisão do titular (25/12/2026). O segredo `ASSISTANT_WEB_PRICES` igual a `off` desliga sem publicar código. */
export const webPricesEnabled = (env: Record<string, string | undefined>): boolean =>
  env["ASSISTANT_WEB_PRICES"]?.trim().toLowerCase() !== "off";

export const WEB_PRICE_MAX_RESULTS = 8;
const TITLE_MAX = 160;
const SNIPPET_MAX = 420;
const LINK_MAX = 500;
const TRACKING = /^(utm_|srsltid$|gclid$|fbclid$)/i;

export type PriceResult = {
  id: string;
  titulo: string;
  trecho: string;
  loja: string;
  link: string;
};

/** Só https, sem usuário no endereço, sem rastreador e em tamanho razoável. O sistema nunca abre o link. */
export function safeLink(raw: unknown): { link: string; loja: string } | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes("."))
      return null;
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.hash = "";
    const link = u.toString();
    return link.length > LINK_MAX ? null : { link, loja: u.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}

/** Resultados úteis da busca; `null` = resposta fora do formato (falha), lista vazia = a busca não achou nada. */
export function parsePriceResults(body: unknown, search: number): PriceResult[] | null {
  const b = body as { success?: unknown; data?: unknown } | null;
  if (!b || typeof b !== "object" || b.success === false) return null;
  const web = Array.isArray(b.data) ? b.data : (b.data as { web?: unknown } | null)?.web;
  if (web === undefined && b.data && typeof b.data === "object") return [];
  if (!Array.isArray(web)) return null;
  const out: PriceResult[] = [];
  for (const raw of web) {
    if (out.length >= WEB_PRICE_MAX_RESULTS) break;
    const r = (raw ?? {}) as Record<string, unknown>;
    const at = safeLink(r["url"]);
    const titulo = cleanText(r["title"], TITLE_MAX);
    const trecho = cleanText(r["description"] ?? r["snippet"], SNIPPET_MAX);
    if (!at || !titulo || !trecho || out.some((o) => o.link === at.link)) continue;
    out.push({ id: `b${search}r${out.length + 1}`, titulo, trecho, ...at });
  }
  return out;
}

// "R$ 1.234,56", "R$1234,56", "R$ 80". Os centavos têm sempre dois dígitos: o buscador cola textos ("R$42,1047% OFF").
const BRL = /(?<![A-Z])R\$\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?/g;
const INSTALLMENT =
  /(?:(?<!\d)(\d{1,3})\s*(?:x|vezes|parcelas?|presta(?:ções|coes|ção|cao))|(?:parcelas?|presta(?:ções|coes|ção|cao)))\s*(?:(?:iguais|mensais|fixas|sem juros|com juros|de|por)\s*)*$/i;

/** Valores em reais escritos no texto; `parcela` = o texto diz que aquele valor é o de uma parcela. */
export function writtenPrices(text: string): Array<{ cents: number; parcela: boolean }> {
  return [...text.matchAll(BRL)].map((m) => {
    const before = INSTALLMENT.exec(text.slice(Math.max(0, m.index - 60), m.index));
    return {
      cents: Number(m[1]!.replace(/\./g, "")) * 100 + Number(m[2] ?? 0),
      // "1x de R$ 80" é o preço inteiro
      parcela: before !== null && before[1] !== "1",
    };
  });
}

/** O número de unidades está escrito como quantidade, e não como preço, medida ou parcela? */
export function writtenUnits(text: string, units: number): boolean {
  const t = text.replace(BRL, " ");
  return new RegExp(
    `(?<![\\d.,])${units}(?![\\d]|[.,]\\d|\\s*(?:x|%|cm|mm|ml|lt?s?|litros?|kg|g|w|v|m|fios|anos?|m[eê]s(?:es)?|dias?|horas?)(?![\\p{L}]))`,
    "iu",
  ).test(t);
}

export type PriceChoice = { resultado_id: string; valor: number; unidades: number };
export type Refusal =
  | "resultado_desconhecido"
  | "valor_nao_escrito"
  | "valor_de_parcela"
  | "unidades_nao_escritas"
  | "repetido";

const same = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Confere cada valor contra o trecho guardado e calcula. O que não se prova sai, com o motivo. */
export function checkPrices(
  results: ReadonlyMap<string, PriceResult & { consultadoEm: string }>,
  choices: readonly PriceChoice[],
) {
  const aceitos: Array<{ cents: number; item: Record<string, unknown> }> = [];
  const recusados: Array<{ resultado_id: string; motivo: Refusal }> = [];
  const seen = new Set<string>();
  for (const c of choices) {
    const no = (motivo: Refusal) => recusados.push({ resultado_id: c.resultado_id, motivo });
    const r = results.get(c.resultado_id);
    if (!r) {
      no("resultado_desconhecido");
      continue;
    }
    const text = `${r.titulo} . ${r.trecho}`;
    const cents = Math.round(c.valor * 100);
    const hits = cents > 0 ? writtenPrices(text).filter((p) => p.cents === cents) : [];
    const key = `${r.loja}|${same(r.titulo)}`;
    if (!hits.length) no("valor_nao_escrito");
    // o mesmo valor aparece como parcela em algum ponto: o trecho não prova que seja o preço inteiro
    else if (hits.some((h) => h.parcela)) no("valor_de_parcela");
    else if (c.unidades > 1 && !writtenUnits(text, c.unidades)) no("unidades_nao_escritas");
    else if (seen.has(key)) no("repetido");
    else {
      seen.add(key);
      const each = Math.round(cents / c.unidades);
      aceitos.push({
        cents: each,
        item: {
          resultado_id: r.id,
          titulo: r.titulo,
          loja: r.loja,
          link: r.link,
          consultadoEm: r.consultadoEm,
          valorEscrito: cents / 100,
          ...(c.unidades > 1 ? { unidades: c.unidades, valorPorUnidade: each / 100 } : {}),
        },
      });
    }
  }
  const range = rangeOf(aceitos.map((a) => a.cents));
  const base = { recusados, quantidade: aceitos.length };
  if (aceitos.length < 2)
    return {
      ...base,
      referencias: [],
      faixa: null,
      motivo: "menos de 2 preços conferidos: a amostra não basta, não informe preço",
    };
  return {
    ...base,
    referencias: aceitos.map((a) => a.item),
    faixa: range.faixa,
    motivo:
      range.faixa || aceitos.length < RANGE_MIN_PRICES
        ? range.motivo
        : `o maior valor passa de ${RANGE_MAX_SPREAD} vezes o menor: não há faixa; peça marca, modelo ou medida`,
  };
}
