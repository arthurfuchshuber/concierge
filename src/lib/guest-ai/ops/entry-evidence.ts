/**
 * CHEGOU NÃO É ENTROU, também no card (M7.5.25; decisão do titular de 24/12/2026, substitui a de 03/12; puro).
 *
 * Aviso de chegada ("chegamos", "em 8 min chegamos", "estou na frente") e etapa do caminho (portão, garagem, prédio,
 * condomínio, controle do portão) não provam que o hóspede está DENTRO da acomodação. Quem julga a entrada é a IA,
 * lendo a conversa; aqui fica só o VETO sobre a frase que ela citou. O veto nunca autoriza: impede a baixa quando a
 * própria frase só fala de chegada ou de caminho. Frase que não é nem uma coisa nem outra (inclusive em idioma que
 * o código não conhece) segue com o julgamento da IA e com as demais travas de `policy.ts`.
 */
import { mentionsArrival } from "./assisted-entry";
import { explicitEntryMarker, normalizeText } from "./lexical";

const W = (words: string[]) => new RegExp(`(?:^|[^a-z0-9'])(?:${words.join("|")})(?=$|[^a-z0-9'])`);

/** Lugares e objetos do caminho até a acomodação. Lista curta de propósito: o resto é julgamento da IA. */
const ON_THE_WAY = W([
  "garagem",
  "estacionamento",
  "portao",
  "portaozinho",
  "predio",
  "condominio",
  "(?:na|em) frente",
  "(?:peguei|pegamos|pegou|pegaram) o controle",
  "garage",
  "gate",
  "lobby",
  "building",
  "outside",
  "porton",
  "edificio",
]);

/** Presença na própria acomodação, além das marcas de `explicitEntryMarker` ("entramos", "estamos dentro"). */
const IN_THE_UNIT = W([
  "(?:estou|to|estamos|tamos) (?:ja )?(?:aqui )?(?:no|na|em) (?:apartamento|apto|ap|ape|casa|studio|estudio|quarto|suite|imovel|acomodacao|chale)",
  "consegu[a-z]* (?:entrar|acessar)",
  "(?:fiz|fizemos) o check[ -]?in",
  "(?:we are|we're|i am|i'm) (?:already )?(?:here,? )?inside",
  "(?:we|i) got in(?:side)?",
  "(?:ya )?(?:estoy|estamos) (?:a)?dentro",
]);

/** Cada oração é lida sozinha: "abrimos o portão e já entramos" tem caminho numa e entrada na outra. */
const clausesOf = (sentence: string): string[] =>
  normalizeText(sentence)
    .split(/[.!?;\n]|\s(?:e|mas|porem|and|but|y|pero)\s/)
    .map((c) => c.trim())
    .filter(Boolean);

/** A frase citada como prova de entrada só fala de chegada ou de caminho? */
export function arrivalWithoutEntry(sentence: string): boolean {
  const clauses = clausesOf(sentence);
  const insideUnit = clauses.some(
    (c) => (explicitEntryMarker(c) || IN_THE_UNIT.test(c)) && !ON_THE_WAY.test(c),
  );
  if (insideUnit) return false;
  return clauses.some((c) => mentionsArrival(c) || ON_THE_WAY.test(c));
}
