/**
 * O que o anúncio de uma acomodação OFERECIDA diz em público (M7.5.82). Puro. Diferente do mesmo local (`same-place.ts`), a
 * pergunta aqui é sobre a própria unidade: por isso entram também o interior, a capacidade e as regras publicadas.
 *
 * As classes que passam são declaradas; classe nova fica fora. Nunca passam: acesso, endereço, preço, contato, dado pessoal,
 * avaliação, campo técnico e segredo. Preço e disponibilidade são só da busca do portfólio.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { LOOSE_NUMBER, PERSONAL, PRICE, lineKey, linesOf, plain } from "@/lib/guest-ai/same-place";
import type { OfferedListingFacts } from "@/lib/guest-ai/tools/contracts";

/** Ordem fixa da resposta; no teto, sai primeiro o que está no fim. */
const FIELDS: ReadonlyArray<readonly [field: string, key: RegExp]> = [
  ["tipo_e_capacidade", /^(tipo_imovel|capacidade_publica|distribuicao_comodos|onde_dormir)$/],
  ["estrutura", /^estrutura_imovel$/],
  ["avisos", /^aviso_\d+$/],
  ["seguranca", /^seguranca_publica$/],
  ["comodidades", /^comodidade_[a-z_]+$/],
  ["nao_oferece", /^comodidades_ausentes(_api)?$/],
  ["regras", /^(regras|regras_publicas|regras_anfitriao|horarios|horario_silencio|cancelamento)$/],
  ["perguntas_frequentes", /^nota_publica$/],
  ["descricao", /^(descricao_\d+|descricao_anfitriao|o_espaco|vizinhanca|transporte|outras_observacoes)$/],
];
/** A forma de entrar é de quem tem reserva, também quando aparece no cadastro de estrutura ou como seção da descrição. */
const ENTRY_LINE = /^metodo de check-?in/;
const ENTRY_HEADING = /\b(instruco\w*|acesso|como chegar)\b/;

/** Rua do cadastro (antes da primeira vírgula ou número), para não deixar passar o endereço escrito na descrição. */
function streetOf(address: string | null | undefined): string | null {
  const street = lineKey((address ?? "").split(/[,\d]/)[0] ?? "").replace(/^(rua|r|avenida|av|travessa|alameda|rodovia|estrada) /, "");
  return street.length >= 4 ? street : null;
}

export function buildOfferedListingFacts(input: {
  name: string;
  url: string;
  address: string | null;
  facts: ReadonlyArray<{ key: string; content: string }>;
  notes: readonly string[];
  /** Confere com os valores cadastrados do imóvel (senha, código): texto alterado = continha segredo. */
  clean: (text: string) => string;
  partial?: boolean;
}): OfferedListingFacts {
  const street = streetOf(input.address);
  const safe = (line: string, field: string) =>
    (field === "estrutura" || !LOOSE_NUMBER.test(line)) &&
    !PRICE.test(line) &&
    !PERSONAL.test(line) &&
    !(street && ` ${lineKey(line)} `.includes(` ${street} `)) &&
    SECRET_SCRUBBER.scan(line).status === "safe" &&
    input.clean(line) === line;
  const facts = [...input.facts, ...input.notes.map((content) => ({ key: "nota_publica", content }))];
  const seen = new Set<string>();
  const blocks: OfferedListingFacts["blocks"] = [];
  for (const [field, key] of FIELDS) {
    const lines: string[] = [];
    for (const f of facts) {
      if (!key.test(f.key)) continue;
      let entry = false;
      for (const line of linesOf(f.content)) {
        const p = plain(line);
        if (line.endsWith(":")) entry = ENTRY_HEADING.test(p);
        const k = lineKey(line);
        if (entry || ENTRY_LINE.test(p) || !k || seen.has(k) || !safe(line, field)) continue;
        seen.add(k);
        lines.push(line);
      }
    }
    if (lines.length) blocks.push({ field, lines });
  }
  return { name: input.name, url: input.url, blocks, partial: input.partial === true };
}
