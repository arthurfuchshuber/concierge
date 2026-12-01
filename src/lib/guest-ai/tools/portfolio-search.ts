/**
 * Ferramenta `query_portfolio` — outros imóveis do PORTFÓLIO livres num período (Frente 2, 01/12/2026).
 *
 * Quando o imóvel da conversa não serve (indisponível, grupo maior, outro perfil, outras datas), a IA consulta os
 * imóveis da MESMA conta, na mesma cidade. A leitura acontece FORA de `tools/` (porta `ctx.portfolio`, montada em
 * `data/` com o turno validado: conta e imóvel nunca vêm do modelo) e aplica as mesmas regras do portfólio do
 * calendário (noites livres, mínimo de noites do anúncio, capacidade para o grupo, anúncio ativo com link
 * oficial, gêmeos como uma opção só). Esta ferramenta só valida o pedido e projeta o resultado.
 *
 * Só dado PÚBLICO do anúncio: nome público, capacidade, quartos, banheiros, comodidades principais, link oficial
 * (`airbnb.com/rooms/<id>`) e a diária real quando o calendário do anúncio a informa. Nada de hóspede, reserva
 * alheia, repasse ou acesso.
 */
import type { GuestTool, PortfolioListing, ToolResult } from "./contracts";

export const PORTFOLIO_MAX_NIGHTS = 60;
export const PORTFOLIO_MAX_GUESTS = 30;
export const PORTFOLIO_MAX_AMENITIES = 8;
/** Até quantos dias à frente a consulta é aceita (o horizonte real é o de cada anúncio). */
export const PORTFOLIO_MAX_DAYS_AHEAD = 540;

export interface PortfolioArgs {
  checkin: string;
  checkout: string;
  guests: number | null;
  minBedrooms: number | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = 86_400_000;
const isoDay = (s: string) => (ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? Date.parse(`${s}T00:00:00Z`) : null);

const optInt = (v: unknown, min: number, max: number): number | null | undefined => {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
};

/** Link oficial do anúncio, só no formato aceito no Airbnb. Qualquer outro ⇒ o item não sai. */
const OFFICIAL_LINK = /^https:\/\/(?:www\.)?airbnb\.com(?:\.br)?\/rooms\/\d{6,24}$/;

export function projectPortfolio(list: readonly PortfolioListing[]): Record<string, unknown>[] {
  return list
    .filter((l) => OFFICIAL_LINK.test(l.url) && l.name.trim())
    .map((l) => ({
      nome: l.name,
      link_airbnb: l.url,
      periodo: { entrada: l.checkin, saida: l.checkout, noites: l.nights, exato: l.exactPeriod },
      minimo_noites: l.minNights,
      capacidade_hospedes: l.maxGuests,
      quartos: l.bedrooms,
      banheiros: l.bathrooms,
      comodidades_principais: l.amenities.slice(0, PORTFOLIO_MAX_AMENITIES),
      camada: l.sameOwner ? "mesmo_proprietario" : "outro_proprietario",
      diaria_media_real: l.avgNightly,
    }));
}

export const queryPortfolio: GuestTool<PortfolioArgs> = {
  spec: {
    name: "query_portfolio",
    description:
      "Consulta outros imóveis da mesma administração, na mesma cidade, livres no período pedido (exato ou com entrada/saída até 2 dias diferente). Use quando este imóvel não estiver disponível, quando o grupo for maior que a capacidade dele ou quando a pessoa pedir outro perfil (mais quartos, outras datas). Devolve nome, capacidade, quartos, banheiros, comodidades principais, mínimo de noites, link oficial do Airbnb e a diária real quando conhecida. Ofereça primeiro os de camada mesmo_proprietario; cite nome, datas e link exatamente como vieram e nunca prometa disponibilidade além do retorno.",
    parameters: {
      type: "object",
      properties: {
        checkin: { type: "string", description: "Data de entrada AAAA-MM-DD." },
        checkout: { type: "string", description: "Data de saída AAAA-MM-DD (depois da entrada)." },
        guests: { type: "integer", minimum: 1, maximum: PORTFOLIO_MAX_GUESTS, description: "Tamanho do grupo (adultos + crianças), se conhecido." },
        min_bedrooms: { type: "integer", minimum: 1, maximum: 20, description: "Mínimo de quartos, se a pessoa pediu." },
      },
      required: ["checkin", "checkout"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const r = raw as Record<string, unknown> | null;
    if (!r || typeof r !== "object") return null;
    const ci = typeof r["checkin"] === "string" ? r["checkin"] : "";
    const co = typeof r["checkout"] === "string" ? r["checkout"] : "";
    const a = isoDay(ci);
    const b = isoDay(co);
    if (a === null || b === null) return null;
    const nights = Math.round((b - a) / dayMs);
    if (nights < 1 || nights > PORTFOLIO_MAX_NIGHTS) return null;
    const guests = optInt(r["guests"], 1, PORTFOLIO_MAX_GUESTS);
    const minBedrooms = optInt(r["min_bedrooms"], 1, 20);
    if (guests === undefined || minBedrooms === undefined) return null;
    return { checkin: ci, checkout: co, guests, minBedrooms };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    if (!ctx.portfolio || !ctx.today) return { ok: false, erro: "indisponivel" };
    const today = isoDay(ctx.today);
    const start = isoDay(args.checkin);
    if (today === null || start === null) return { ok: false, erro: "indisponivel" };
    // passado ou longe demais: nada a consultar
    if (start < today || start > today + PORTFOLIO_MAX_DAYS_AHEAD * dayMs) return { ok: false, erro: "argumentos_invalidos" };
    const list = await ctx.portfolio(args, deps.signal);
    if (list === null) return { ok: false, erro: "indisponivel" };
    const resultados = projectPortfolio(list.filter((l) => args.minBedrooms === null || (l.bedrooms ?? 0) >= args.minBedrooms));
    // lista vazia é resposta (consultado, nada livre): a IA pode dizer que não há outra opção no período
    return { ok: true, fonte: "portfolio", portfolio_consultado: "sim", resultados };
  },
};
