/**
 * GATE G2 · segunda barreira ANTIFALSO-POSITIVO, independente do modelo (pura).
 *
 * O modelo declara o sinal e cita o trecho literal. Aqui o sistema confere, sem interpretar intenção:
 *  1. o trecho existe na mensagem do hóspede (comparação normalizada: caixa, acentos e espaços);
 *  2. só na SAÍDA (concluída ou prevista): a FRASE que contém o trecho não traz negação, futuro/plano, pergunta,
 *     problema, condição, saída temporária ou contexto que não seja o imóvel (PT, EN e ES).
 * Isto é um ALARME, não um veredito (M7.5.65): "já saímos, não esquecemos nada" tem negação e é saída. O alarme pede uma
 * segunda leitura da IA (`policy.ts`, `signalInDoubt`); sem ela, ou se ela discorda, a baixa não acontece: um falso
 * negativo custa um clique da equipe, um falso positivo libera a limpeza com hóspede dentro do imóvel.
 */
import type { OpsRefusalCode } from "./contracts";

/** Minúsculas, sem acentos, apóstrofos unificados e espaços colapsados. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Frase (do texto normalizado) que contém o trecho; `null` se o trecho não estiver no texto. */
export function sentenceContaining(text: string, quote: string): string | null {
  const t = normalizeText(text);
  const q = normalizeText(quote);
  if (q.length < 3) return null;
  const at = t.indexOf(q);
  if (at < 0) return null;
  const isBoundary = (c: string) => c === "." || c === "!" || c === "?" || c === "\n" || c === ";";
  let start = at;
  while (start > 0 && !isBoundary(t[start - 1]!)) start -= 1;
  let end = at + q.length;
  while (end < t.length && !isBoundary(t[end]!)) end += 1;
  // o ponto de interrogação que fecha a frase faz parte dela
  if (end < t.length && t[end] === "?") end += 1;
  return t.slice(start, end).trim();
}

const W = (words: string[]) => new RegExp(`(?:^|[^a-z0-9'])(?:${words.join("|")})(?=$|[^a-z0-9'])`);

const NEGATION = W([
  "nao",
  "ainda",
  "nem",
  "nunca",
  "jamais",
  "not",
  "never",
  "yet",
  "[a-z]+n't",
  "no (?:hemos|pudimos|podemos|logramos|estamos|salimos|entramos|hemos podido)",
  "todavia",
  "aun",
  "tampoco",
]);
const FUTURE = W([
  "vamos",
  "vou",
  "vai",
  "vao",
  "iremos",
  "irei",
  "pretendemos",
  "pretendo",
  "devemos",
  "quando",
  "assim que",
  "depois que",
  "logo mais",
  "mais tarde",
  "em breve",
  "daqui a pouco",
  "amanha",
  "will",
  "[a-z]+'ll",
  "going to",
  "gonna",
  "planning",
  "plan to",
  "later",
  "soon",
  "tomorrow",
  "when we",
  "once we",
  "voy",
  "vamos a",
  "manana",
  "luego",
  "cuando",
]);
const QUESTION_WORDS = W([
  "posso",
  "podemos",
  "pode",
  "consigo",
  "can we",
  "can i",
  "could we",
  "may we",
  "puedo",
  "se puede",
]);
const PROBLEM = W([
  "problema",
  "problemas",
  "travou",
  "travad[ao]",
  "erro",
  "quebr[a-z]*",
  "trancad[ao]s?",
  "presos?",
  "ajuda",
  "socorro",
  "problem",
  "issue",
  "broken",
  "damaged?",
  "leak[a-z]*",
  "stuck",
  "locked out",
  "cannot",
  "unable",
  "doesn't work",
  "isn't working",
  "not working",
  "help",
  "no funciona",
  "no abre",
  "no puedo",
  "no podemos",
  "ayuda",
]);
const CONDITIONAL = W(["se", "caso", "if", "unless", "en caso"]);
const TEMPORARY_LEAVE = W([
  "jantar",
  "almocar",
  "almoco",
  "cafe",
  "passear",
  "passeio",
  "praia",
  "mercado",
  "supermercado",
  "compras",
  "dar uma volta",
  "rapidinho",
  "um pouco",
  "volto",
  "voltamos",
  "voltar",
  "ja volto",
  "dinner",
  "lunch",
  "breakfast",
  "beach",
  "shopping",
  "for a walk",
  "be back",
  "come back",
  "grocer[a-z]*",
  "cenar",
  "almorzar",
  "playa",
  "volvemos",
  "paseo",
]);
const UNCERTAIN = W([
  "talvez",
  "nao sei",
  "nao sabemos",
  "depende",
  "ainda nao sei",
  "sem certeza",
  "maybe",
  "perhaps",
  "not sure",
  "don't know",
  "depends",
  "quizas",
  "tal vez",
  "no se",
  "no sabemos",
]);
const ETA_NEGATION = W([
  "nao vamos",
  "nao vou",
  "nao conseguiremos",
  "won't",
  "will not",
  "can't",
  "no vamos",
  "no voy",
]);

/**
 * Só a SAÍDA passa por aqui. Entrada (M7.5.25) e previsão de CHEGADA (M7.5.31) ficam de fora de propósito: quem julga
 * o sentido da fala é a IA. A previsão de saída continua, porque a baixa automática acontece no horário previsto dela
 * (`auto-checkout.server.ts`) e libera a limpeza.
 */
export type LexicalKind = "checkout_done" | "eta_checkout";

/** Barreira léxica na frase do trecho. `null` = passou. */
export function lexicalGuard(sentence: string, kind: LexicalKind): OpsRefusalCode | null {
  const s = normalizeText(sentence);
  if (s.includes("?") || QUESTION_WORDS.test(s)) return "lexical_question";
  if (kind === "eta_checkout") {
    if (UNCERTAIN.test(s)) return "lexical_uncertain";
    if (ETA_NEGATION.test(s)) return "lexical_negation";
    if (CONDITIONAL.test(s)) return "lexical_conditional";
    return null;
  }
  if (PROBLEM.test(s)) return "lexical_problem";
  if (NEGATION.test(s)) return "lexical_negation";
  if (FUTURE.test(s)) return "lexical_future";
  if (CONDITIONAL.test(s)) return "lexical_conditional";
  if (UNCERTAIN.test(s)) return "lexical_uncertain";
  if (TEMPORARY_LEAVE.test(s)) return "lexical_temporary_leave";
  return null;
}

/** A hora proposta aparece no trecho (24 h ou 12 h)? Ex.: 16:30 ⇒ "16", "16h30", "4:30 pm". */
export function timeAppearsInQuote(quote: string, time: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) return false;
  const h = Number(m[1]);
  const q = normalizeText(quote);
  const hours = new Set([String(h), String(h).padStart(2, "0")]);
  if (h > 12) hours.add(String(h - 12));
  if (h === 0) hours.add("12");
  for (const hh of hours) {
    if (new RegExp(`(?:^|[^0-9])${hh}(?:$|[^0-9])`).test(q)) return true;
  }
  return false;
}

/** Números por extenso (PT, EN, ES) que não se confundem com outra palavra. */
const NUMBER =
  "(?:dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|cuatro|siete|ocho|nueve|diez|doce|veinte|treinta|cuarenta|cincuenta)";
/** Os que também são artigo, preposição ou adjetivo ("uma boa tarde", "dos lençóis") só contam junto da unidade. */
const LOOSE_NUMBER = "(?:um|uma|un|una|one|an|a|dos|once|meia|meio|media|medio|half)";
const UNIT = "(?:min[a-z]*|h|hrs?|horas?|horitas?|horinhas?|hours?)";
const NAMED_TIME = "(?:meio[- ]dia|meia[- ]noite|noon|midnight|mediodia|medianoche)";
const AT = "(?:as|at|a las?)";

/**
 * O trecho traz uma quantidade de tempo ("em 8 min", "uma hora", "às sete")? Conferência de ORIGEM do dado (M7.5.66): sem
 * ela, a previsão não tem de onde ter saído. Se aquilo é previsão, quem julga é a IA.
 */
export function quotesAnAmountOfTime(quote: string): boolean {
  const q = normalizeText(quote);
  return new RegExp(`[0-9]|\\b(?:${NUMBER}|${LOOSE_NUMBER} (?:an? )?${UNIT}|${AT} (?:uma|una|dos|once)|${NAMED_TIME})\\b`).test(q);
}

/** O trecho traz um horário de relógio ("19h", "14:30", "às sete")? Duração ("daqui 1h", "em 1h30") não é. */
export function quotesClockTime(quote: string): boolean {
  const q = normalizeText(quote).replace(
    /\b(?:em|daqui(?: a)?|dentro de|mais|in|within|en)(?: (?:uns|umas|unos|unas|cerca de|mais ou menos|about|around))? [0-9]{1,2}(?::[0-9]{2}| ?h(?:[0-9]{2}|rs?|oras?|ours?)?\b)/g,
    " ",
  );
  return new RegExp(
    `[0-9]:[0-9]{2}|[0-9] ?(?:h(?:[0-9]{2}|rs?|oras?)?|am|pm)\\b|\\b(?:${AT} (?:[0-9]|${NUMBER}\\b|(?:uma|una|dos|once)\\b)|${NAMED_TIME}\\b)`,
  ).test(q);
}

/**
 * Fato CONSUMADO de saída (diretriz 3, saída antecipada): exige marca explícita de passado no trecho.
 * Sem ela, a saída antes da data final não é aceita (certeza absoluta).
 */
const PAST_DEPARTURE = W([
  "ja sai",
  "ja saimos",
  "acabei de sair",
  "acabamos de sair",
  "ja entreguei",
  "ja entregamos",
  "deixei as chaves",
  "deixamos as chaves",
  "deixei a chave",
  "deixamos a chave",
  "already left",
  "we left",
  "i left",
  "just left",
  "checked out",
  "ya sali",
  "ya salimos",
  "ya entregue",
  "ya entregamos",
  "deje las llaves",
  "dejamos las llaves",
  "deje la llave",
  "dejamos la llave",
]);
export function pastDepartureMarker(sentence: string): boolean {
  return PAST_DEPARTURE.test(normalizeText(sentence));
}

/** Horários escritos numa frase já normalizada ("13h", "13:30", "1pm"), em HH:MM. */
export function timesIn(sentence: string): string[] {
  const out = new Set<string>();
  const t = sentence;
  const pad = (n: number) => String(n).padStart(2, "0");
  for (const m of t.matchAll(/(?:^|[^0-9])(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=$|[^a-z])/g)) {
    let h = Number(m[1]);
    const mi = Number(m[2] ?? "0");
    if (h < 1 || h > 12 || mi > 59) continue;
    if (m[3] === "pm" && h !== 12) h += 12;
    if (m[3] === "am" && h === 12) h = 0;
    out.add(`${pad(h)}:${pad(mi)}`);
  }
  const stripped = t.replace(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=$|[^a-z])/g, " ");
  for (const m of stripped.matchAll(
    /(?:^|[^0-9:])(\d{1,2})\s*(?:h|:|hs|horas?)\s*(\d{2})?(?=$|[^0-9])/g,
  )) {
    const h = Number(m[1]);
    const mi = Number(m[2] ?? "0");
    if (h > 23 || mi > 59) continue;
    out.add(`${pad(h)}:${pad(mi)}`);
  }
  return [...out];
}
