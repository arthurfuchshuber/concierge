/**
 * Ferramenta `read_listing` (M7.5.82, 27/12/2026, titular): lê o que o anúncio de UMA acomodação já oferecida declara em
 * público, para a IA responder sobre ela em vez de perguntar à equipe o que está escrito no anúncio.
 *
 * A entrada é só o link oficial. Conta, cidade e conversa vêm do turno validado, e quem decide se o link pode ser lido é a
 * porta (`data/offered-listing.server.ts`), nunca o modelo. Toda recusa tem a mesma resposta: não diz se o imóvel existe.
 */
import type { GuestTool, OfferedListingFacts, ToolResult } from "./contracts";
import { airbnbRoomsId } from "@/lib/guest-ai/validation/unit-mentions";

/** Teto do JSON inteiro devolvido ao modelo. */
export const LISTING_READ_MAX_CHARS = 6_000;

/** Encaixa no teto tirando do fim (a ordem dos blocos é fixa; nenhuma frase é escolhida por palavra) e declara o corte. */
export function listingReadResult(f: OfferedListingFacts, max = LISTING_READ_MAX_CHARS): ToolResult {
  const blocks = f.blocks.map((b) => ({ campo: b.field, textos: [...b.lines] }));
  let cut = f.partial;
  for (;;) {
    const r: ToolResult = {
      ok: true,
      fonte: "anuncio",
      nome: f.name,
      link_airbnb: f.url,
      anuncio: blocks,
      ...(cut ? { leitura_incompleta: "pode haver mais; a falta de um dado não prova nada" } : {}),
    };
    if (JSON.stringify(r).length <= max || !blocks.length) return r;
    cut = true;
    const last = blocks[blocks.length - 1]!;
    last.textos.pop();
    if (!last.textos.length) blocks.pop();
  }
}

export const readListing: GuestTool<{ listingId: string }> = {
  resultMaxChars: LISTING_READ_MAX_CHARS,
  spec: {
    name: "read_listing",
    description:
      "Lê o que o anúncio de outra acomodação nossa diz em público (descrição, comodidades, estrutura, avisos, segurança e regras). Use quando a pessoa pergunta algo sobre uma opção que veio do query_portfolio ou do ctx:calendario_ocupacao, ou que você já enviou nesta conversa, antes de perguntar à equipe. Preço e disponibilidade são só do query_portfolio. O que o anúncio não diz é desconhecido, não ausente.",
    parameters: {
      type: "object",
      properties: { link: { type: "string", maxLength: 80, description: "Link oficial da opção, exatamente como veio." } },
      required: ["link"],
      additionalProperties: false,
    },
  },
  parse(raw) {
    const link = (raw as Record<string, unknown> | null)?.["link"];
    const listingId = typeof link === "string" ? airbnbRoomsId(link, { officialOnly: true }) : null;
    return listingId ? { listingId } : null;
  },
  async execute({ listingId }, ctx, deps) {
    const facts = ctx.offeredListing ? await ctx.offeredListing(listingId, deps.signal) : null;
    return facts ? listingReadResult(facts) : { ok: false, erro: "indisponivel" };
  },
};
