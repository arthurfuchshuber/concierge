/**
 * MESMO LOCAL (M7.5.51, 26/12/2026, titular). O Studio 105 respondeu que não havia ninguém acima; os anúncios das unidades
 * vizinhas, no mesmo endereço, dizem que o andar superior tem moradores. A IA passa a receber o que as OUTRAS unidades do
 * mesmo endereço declaram, com a unidade de origem, e julga o que é do prédio e o que é da unidade.
 *
 * M7.5.81 (27/12/2026): o que a outra unidade diz IGUAL a esta também vai, em lista própria. Antes era descartado como
 * repetido, e a IA perguntou à equipe em que andar ficava a vizinha, embora as duas declarassem "térreo": sem a frase,
 * "igual" e "não informado" ficavam idênticos para ela.
 *
 * Puro, usado pelas duas IAs. É evidência, não fusão de cadastros: nada é copiado nem gravado na outra unidade. O código só
 * decide o que nunca atravessa (segurança e autoridade); por isso as classes que passam estão declaradas, e classe nova fica
 * fora: credencial, acesso, conteúdo de reserva ativa, preço, regra da casa, horário, cancelamento e dado pessoal.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { LearningCategory } from "@/lib/guest-ai/learning/learning";

/** Como ler o fato: o mesmo texto para a IA do hóspede e a do painel. */
export const SAME_PLACE_READING =
  "são frases dos anúncios, do cadastro e da equipe sobre as outras unidades do mesmo endereço, com quem diz cada uma: em frases, o que esta unidade não traz; em iguais_a_esta, o que ela também traz. Pergunta sobre uma dessas outras unidades se responde pelo que ela mesma diz nas duas listas, sem perguntar à equipe o que já está ali. Para esta unidade, entenda cada frase: o que descreve o prédio, o terreno ou o entorno vale também aqui; o que descreve a outra unidade (equipamento, cama, vaga, posição, acesso, regra) não. A posição desta unidade é a dela, mesmo que a outra fique em outro andar. Que algo exista no local não garante acesso, disponibilidade nem uso comum. Se as frases se contradizem ou não dá para saber de que falam, não afirme";

export interface SamePlaceUnit {
  id: string;
  name: string;
  /** Bloco ou torre declarado no endereço (o endereço não sai daqui). */
  block?: string | null;
  facts: ReadonlyArray<{ key: string; content: string }>;
  learnings: ReadonlyArray<{ category: LearningCategory; statement: string }>;
  /** Perguntas frequentes e campos próprios do Dossiê marcados como públicos. */
  notes?: readonly string[];
}

export type SamePlaceField = "aviso" | "seguranca" | "estrutura" | "comodidade" | "equipe" | "cadastro" | "descricao";
export interface SamePlaceLine {
  text: string;
  field: SamePlaceField;
  /** Nomes públicos das unidades que dizem isto. */
  from: string[];
  /** Esta unidade diz o mesmo. */
  shared?: true;
}
export interface SamePlace {
  units: Array<{ id: string; name: string; block: string | null }>;
  selfBlock: string | null;
  lines: SamePlaceLine[];
  /** Linhas que não couberam no teto. */
  omitted: number;
  /** A leitura bateu em um teto: pode haver mais do que isto. */
  partial?: boolean;
}
export type SamePlaceLoad = { status: "available"; place: SamePlace } | { status: "none" } | { status: "unavailable" };

/** Teto de texto do fato; passando dele, saem primeiro as iguais às desta unidade e, depois, as de descrição. */
export const SAME_PLACE_MAX_CHARS = 6000;
const ORDER: readonly SamePlaceField[] = ["aviso", "seguranca", "estrutura", "comodidade", "equipe", "cadastro", "descricao"];

const FIELD_OF_KEY: Readonly<Record<string, SamePlaceField>> = {
  seguranca_publica: "seguranca",
  estrutura_imovel: "estrutura",
  // só as categorias do próprio anúncio que falam do local, nunca as do interior da acomodação
  comodidade_seguranca_domestica: "comodidade",
  comodidade_caracteristicas_da_localizacao: "comodidade",
  comodidade_ar_livre: "comodidade",
  comodidade_areas_externas: "comodidade",
  comodidade_estacionamento_e_instalacoes: "comodidade",
  comodidade_garagem: "comodidade",
  descricao_anfitriao: "descricao",
  o_espaco: "descricao",
  vizinhanca: "descricao",
  transporte: "descricao",
  outras_observacoes: "descricao",
};
const fieldOf = (key: string): SamePlaceField | null =>
  /^aviso_\d+$/.test(key) ? "aviso" : /^descricao_\d+$/.test(key) ? "descricao" : Object.hasOwn(FIELD_OF_KEY, key) ? FIELD_OF_KEY[key]! : null;

/** Regra, preço e condição da estadia da outra unidade: a linha que também aparece ali não atravessa por outro campo. */
const RULE_KEYS = /^(regras|precos$|cancelamento$|estadia$|boas_vindas$|horario|tarefas_checkout$|instrucoes_checkin$|como_chegar$|manual_casa_anuncio$)/;
/** Do cadastro de estrutura, só o que situa o prédio: a área e o método de entrada são da unidade. */
const STRUCTURE_LINE = /^(andar do imovel|pavimentos do edificio|ano de construcao)/;
/** Seções da descrição que são regra, horário, acesso ou cobrança. */
const RESERVED_HEADING = /\b(regras?|check-?in|check-?out|instruco\w*|danos|taxas?|cancelamento|valores)\b/;
export const isReservedHeading = (heading: string) => RESERVED_HEADING.test(plain(heading));
/** Aprendizado de acesso (cofre, chave) e de regra é de cada unidade. */
const LEARNING_STAYS: ReadonlySet<LearningCategory> = new Set(["acesso_e_chegada", "regras_da_casa"]);

export const PRICE = /(r\$|us\$|€)\s*\d|\d\s*(reais|d[oó]lares|usd|brl)\b/i;
/**
 * Número solto de 4 a 8 algarismos pode ser código de porta dito sem nenhuma palavra que o denuncie ("aperte 4821"): entre
 * unidades, na dúvida, a frase não atravessa. Fora daqui só o ano de construção, que vem de campo próprio do anúncio.
 */
export const LOOSE_NUMBER = /(?<!\d|\d[.,])\d{4,8}(?!\d|[.,]\d)/;
export const PERSONAL = /\+?\d[\d\s().-]{7,}\d|\S+@\S+\.\S+|\b(?:[Ss]ra?|[Ss]enhora?|[Dd]ona|[Ss]eu)\.?\s+[A-ZÁÉÍÓÚ][a-zà-ú]+/;

export const plain = (s: string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Mesma frase escrita com outro marcador, emoji ou acento é a mesma linha. */
export const lineKey = (s: string) => plain(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const linesOf = (content: string) => content.split(/\r?\n/).map((l) => l.replace(/^[\s•\-*]+/, "").replace(/\s+/g, " ").trim()).filter(Boolean);
/** Título de seção vem todo em maiúsculas; frase que só termina em dois-pontos ("Studio térreo, a minutos do centro:") é conteúdo. */
const isBareHeading = (line: string) => { const t = line.normalize("NFKC"); return t === t.toUpperCase(); };
const mayCross = (line: string, field: SamePlaceField) => (field === "estrutura" || !LOOSE_NUMBER.test(line)) && !PRICE.test(line) && !PERSONAL.test(line) && SECRET_SCRUBBER.scan(line).status === "safe";

function publicLines(u: SamePlaceUnit): Array<{ text: string; field: SamePlaceField }> {
  const rules = new Set(u.facts.filter((f) => RULE_KEYS.test(f.key)).flatMap((f) => linesOf(f.content).map(lineKey)));
  const out: Array<{ text: string; field: SamePlaceField }> = [];
  for (const f of u.facts) {
    const field = fieldOf(f.key);
    if (!field) continue;
    let reserved = false;
    for (const line of linesOf(f.content)) {
      if (field === "descricao" && line.endsWith(":")) {
        reserved = isReservedHeading(line);
        if (isBareHeading(line)) continue;
      }
      if (reserved || rules.has(lineKey(line)) || !lineKey(line)) continue;
      if (field === "estrutura" && !STRUCTURE_LINE.test(plain(line))) continue;
      out.push({ text: line, field });
    }
  }
  return out;
}

/**
 * O que as outras unidades dizem, marcado quando esta diz o mesmo. `null` = nada declarado. `reserved` = o turno enxerga conteúdo de
 * reserva ativa (aprendizado de equipamento e manutenção segue a mesma audiência do Documento Vivo).
 */
export function buildSamePlace(self: SamePlaceUnit, others: readonly SamePlaceUnit[], o: { reserved: boolean; partial?: boolean }): SamePlace | null {
  const siblings = others.filter((u) => u.id !== self.id).sort((a, b) => a.id.localeCompare(b.id));
  const own = new Set([...self.facts.flatMap((f) => linesOf(f.content)), ...self.learnings.map((l) => l.statement), ...(self.notes ?? [])].map(lineKey));
  const found = new Map<string, SamePlaceLine>();
  const add = (u: SamePlaceUnit, text: string, field: SamePlaceField) => {
    const key = lineKey(text);
    if (!mayCross(text, field)) return;
    const prior = found.get(key);
    if (!prior) found.set(key, { text, field, from: [u.name], ...(own.has(key) ? { shared: true as const } : {}) });
    else {
      if (!prior.from.includes(u.name)) prior.from.push(u.name);
      if (ORDER.indexOf(field) < ORDER.indexOf(prior.field)) prior.field = field;
    }
  };
  for (const u of siblings) {
    for (const l of publicLines(u)) add(u, l.text, l.field);
    for (const n of u.notes ?? []) add(u, n.replace(/\s+/g, " ").trim(), "cadastro");
    for (const l of u.learnings) {
      if (LEARNING_STAYS.has(l.category) || (!o.reserved && (l.category === "equipamentos" || l.category === "manutencao"))) continue;
      add(u, l.statement, "equipe");
    }
  }
  if (!found.size) return null;
  const all = [...found.values()].sort((a, b) => Number(!!a.shared) - Number(!!b.shared) || ORDER.indexOf(a.field) - ORDER.indexOf(b.field));
  let size = 0;
  const lines = all.filter((l) => (size += l.text.length) <= SAME_PLACE_MAX_CHARS);
  return {
    units: siblings.map((u) => ({ id: u.id, name: u.name, block: u.block ?? null })),
    selfBlock: self.block ?? null,
    lines,
    omitted: all.length - lines.length,
    ...(o.partial ? { partial: true } : {}),
  };
}

/** Valor para o modelo: sem id nem endereço. */
export function samePlaceFactValue(p: SamePlace): Record<string, unknown> {
  const blocks = p.units.filter((u) => u.block).map((u) => ({ unidade: u.name, bloco: u.block }));
  const said = (shared: boolean) => p.lines.filter((l) => !!l.shared === shared).map((l) => ({ texto: l.text, campo: l.field, dito_por: l.from }));
  const same = said(true);
  return {
    frases: said(false),
    ...(same.length ? { iguais_a_esta: same } : {}),
    ...(p.selfBlock ? { bloco_desta_unidade: p.selfBlock } : {}),
    ...(blocks.length ? { bloco_das_outras: blocks } : {}),
    ...(p.omitted ? { frases_que_nao_couberam: p.omitted } : {}),
    ...(p.partial ? { leitura_incompleta: "pode haver mais frases; a falta de uma não prova nada" } : {}),
  };
}
