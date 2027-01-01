// Ferramenta `consultar_imovel_portfolio` (M7.5.126): o que é público de QUALQUER acomodação da conta, pelo nome, livre ou
// ocupada. Serve para SABER e responder; oferecer continua sendo só do `query_portfolio` (noites livres, mesmo
// proprietário primeiro, link oficial). Por isso daqui não sai link nem prova de disponibilidade.
import type { GuestTool, PortfolioUnitFacts, ToolResult } from "./contracts";

export const PORTFOLIO_UNIT_MAX_CHARS = 6_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Encaixa no teto tirando do fim e declara o corte. */
export function portfolioUnitResult(u: PortfolioUnitFacts, handle: string | null, max = PORTFOLIO_UNIT_MAX_CHARS): ToolResult {
  const blocks = u.blocks.map((b) => ({ campo: b.field, textos: [...b.lines] }));
  const learned = [...u.learned];
  let cut = u.partial;
  for (;;) {
    const r: ToolResult = {
      ok: true,
      fonte: "acomodacao_nossa",
      ...(handle ? { unidade: handle } : {}),
      nome: u.name,
      horarios: { entrada: u.checkinTime, saida: u.checkoutTime },
      capacidade_hospedes: u.maxGuests,
      quartos: u.bedrooms,
      banheiros: u.bathrooms,
      comodidades: [...u.amenities],
      anuncio: blocks,
      ...(learned.length ? { aprendido_com_a_equipe: learned } : {}),
      ...(u.occupied === true ? { no_periodo_pedido: "indisponivel" } : {}),
      ...(u.occupied === false ? { no_periodo_pedido: "sem noite tomada no registro; só diga que está livre ou ofereça com o retorno do query_portfolio" } : {}),
      ...(cut ? { leitura_incompleta: "pode haver mais; a falta de um dado não prova nada" } : {}),
    };
    if (JSON.stringify(r).length <= max || (!blocks.length && !learned.length)) return r;
    cut = true;
    if (blocks.length) {
      const last = blocks[blocks.length - 1]!;
      last.textos.pop();
      if (!last.textos.length) blocks.pop();
    } else learned.pop();
  }
}

export const consultPortfolioUnit: GuestTool<{ name: string; checkin: string | null; checkout: string | null }> = {
  resultMaxChars: PORTFOLIO_UNIT_MAX_CHARS,
  spec: {
    name: "consultar_imovel_portfolio",
    description:
      "Lê o que sabemos em público sobre QUALQUER acomodação nossa pelo nome, livre ou ocupada: horários, capacidade, comodidades, descrição, regras, avisos e o que a equipe já ensinou. Use sempre que a pessoa citar ou perguntar sobre outra acomodação nossa, antes de dizer que não sabe ou de perguntar à equipe. Para distância ou tempo até ela, use calculate_property_distance com o nome. Isto é para responder, não para oferecer: oferta, disponibilidade, preço e link são só do query_portfolio. O que não veio aqui é desconhecido, não ausente; endereço e acesso de outra acomodação não são informados.",
    parameters: {
      type: "object",
      properties: {
        nome: { type: "string", maxLength: 120, description: "Nome da acomodação como a pessoa ou o sistema escreveu." },
        checkin: { type: "string", description: "Opcional, AAAA-MM-DD: para saber se há noite tomada no período." },
        checkout: { type: "string", description: "Opcional, AAAA-MM-DD." },
      },
      required: ["nome"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const r = raw as Record<string, unknown> | null;
    const name = typeof r?.["nome"] === "string" ? r["nome"].replace(/\s+/g, " ").trim() : "";
    if (name.length < 2 || name.length > 120) return null;
    const ci = typeof r?.["checkin"] === "string" && ISO.test(r["checkin"]) ? r["checkin"] : null;
    const co = typeof r?.["checkout"] === "string" && ISO.test(r["checkout"]) ? r["checkout"] : null;
    const both = ci && co && co > ci;
    return { name, checkin: both ? ci : null, checkout: both ? co : null };
  },
  async execute(args, ctx, deps): Promise<ToolResult> {
    const r = ctx.portfolioUnit ? await ctx.portfolioUnit(args, deps.signal) : null;
    if (!r) return { ok: false, erro: "indisponivel" };
    if (r.status === "current") return { ok: true, e_esta_acomodacao: r.name, nota: "é a acomodação desta conversa: os dados dela já estão no contexto" };
    if (r.status === "choose") return { ok: true, nome_nao_identificado: true, nossas_acomodacoes: r.names.slice(0, 60), nota: "só para achar o nome certo e consultar de novo; não é lista de oferta" };
    const handle = ctx.unitHandles && ctx.evidenceScope ? ctx.unitHandles.handleFor(ctx.evidenceScope.tenantId, `prop:${r.unit.propertyId}`) : null;
    return portfolioUnitResult(r.unit, handle);
  },
};
