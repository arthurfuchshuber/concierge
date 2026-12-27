/**
 * Etapa 2.1B · Fase 1 (06/12/2026) — EXTRATOR DE MENÇÕES DE UNIDADES no texto da resposta (pt, en, es) e conferência
 * contra o registro de evidências do turno (`unit-registry.ts`). Puro e determinístico: sem modelo, sem banco, sem
 * rede. Vale para QUALQUER estratégia de resposta (não só `suggest_alternatives`).
 *
 * O que é menção de unidade (e nada além disso):
 *  1. LINK de anúncio do Airbnb (`/rooms/<id>`, `/h/<apelido>`, `abnb.me`…): link comercial ⇒ exige N3 e o anúncio
 *     tem de ser o da unidade citada ao lado. Link de ajuda/central do Airbnb não é anúncio;
 *  2. NÚCLEO DE HOSPEDAGEM + NÚMERO ("Studio 205", "apto 1304", "unidade nº 3", "apartment 205"), em qualquer frase.
 *     Número que é quantidade ("apartamento 2 quartos", "studio 2 pessoas") não conta;
 *  3. NÚCLEO FORTE + NOME PRÓPRIO ("Loft Azul", "apartamento Vista Mar"), em qualquer frase. Núcleos que também
 *     nomeiam comércio e lugares (studio, casa, vila, residencial…) só contam dentro de moldura (item 4), para não
 *     confundir "Studio Pilates" ou "Vila Madalena" com unidade;
 *  4. NOME PRÓPRIO EM MOLDURA DE OFERTA OU DISPONIBILIDADE DE HOSPEDAGEM: "<Nome> está disponível/livre", "temos uma
 *     acomodação chamada <Nome>", "pode ficar no <Nome>", "reservar o <Nome>", "que tal o <Nome>" (com contexto de
 *     estadia), "opção: <Nome>", "<núcleo> chamado <Nome>". Fora dessas molduras nome próprio NUNCA é avaliado
 *     (restaurantes, bairros, academias, eventos, pessoas passam livres).
 *
 * Exigência por menção: em oração com sinal de oferta/disponibilidade (não negada) ⇒ N3 com período compatível com
 * as datas citadas na frase; fora disso ⇒ N1 (identidade na conta) ou N4 (citada no histórico).
 *
 * Limites conhecidos (medidos em `residual`, nunca bloqueados): L1 nome sem moldura nem núcleo; L2 nome e oferta em
 * frases separadas; L3 nome todo em minúsculas dentro de moldura; L4 paráfrase fora do léxico pt/en/es.
 */
import { extractMentionedDates } from "@/lib/guest-ai/calendar-occupancy";
import { withoutAmountsAndDates } from "./monetary-output";
import type { TurnUnitRegistry, UnitPeriod, UnitRegistryEntry } from "./unit-registry";

export const UNIT_MENTIONS_VERSION = "unit-mentions.2026-12-06.8";

export const UNIT_BLOCKS = [
  "text_unit_unverified",
  "text_unit_not_offerable",
  "text_unit_link_mismatch",
] as const;
export type UnitBlock = (typeof UNIT_BLOCKS)[number];

export const foldText = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const ARTICLE = /^(?:o|a|os|as|um|uma|the|el|la|los|las|un|una)\s+/;

/** Forma canônica de um nome de unidade (sem acento, caixa, marcador de número, pontuação nem artigo inicial). */
export function normalizeUnitName(s: string): string {
  let t = foldText(s ?? "");
  t = t.replace(/\b(?:n\s*[º°o]|n\.\s*[º°o]?|n|num(?:ero)?\.?|nro\.?)\s*\.?\s*(?=\d)/g, " ");
  t = t.replace(/[#º°]/g, " ");
  t = t
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (let i = 0; i < 2; i++) t = t.replace(ARTICLE, "");
  return t;
}

// ─────────────────────────── links ───────────────────────────

export const URL_IN_TEXT =
  /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:airbnb\.[a-z]{2,3}(?:\.[a-z]{2})?|abnb\.me)(?:\/[^\s<>"'”“)\]]*)?/gi;
const ROOMS_ID = /\/rooms\/(?:plus\/)?(\d{6,24})(?=$|[/?#])/i;
const OFFICIAL_ROOMS = /^https:\/\/(?:www\.)?airbnb\.com(?:\.br)?\/rooms\/(\d{6,24})$/;

/**
 * Id do anúncio (`/rooms/<id>`). `officialOnly` = só o formato oficial aceito no canal (o das fontes do sistema);
 * sem ele, o id também é lido de link com parâmetros (`?check_in=…`) escrito pelo modelo.
 */
export function airbnbRoomsId(url: string, opts: { officialOnly?: boolean } = {}): string | null {
  const u = (url ?? "").trim();
  if (opts.officialOnly) return OFFICIAL_ROOMS.exec(u)?.[1] ?? null;
  return ROOMS_ID.exec(u)?.[1] ?? null;
}

/** Link aponta para ANÚNCIO (não para ajuda, termos ou a home)? */
export function isListingLink(url: string): boolean {
  const u = url.toLowerCase();
  if (/abnb\.me/.test(u)) return true;
  const path = u.replace(/^(?:https?:\/\/)?[^/]+/, "");
  return /^\/(?:rooms|h|l|slink|luxury\/listing)(?:\/|$)/.test(path);
}

// ─────────────────────────── léxico ───────────────────────────

/** Núcleo de hospedagem ⇒ classe (`*` = genérico, casa com qualquer classe). */
const HEAD_CLASS: Readonly<Record<string, string>> = Object.freeze({
  studio: "studio",
  studios: "studio",
  estudio: "studio",
  apto: "apartamento",
  ap: "apartamento",
  apt: "apartamento",
  apartamento: "apartamento",
  apartment: "apartamento",
  departamento: "apartamento",
  flat: "flat",
  loft: "loft",
  casa: "casa",
  house: "casa",
  chale: "chale",
  chalet: "chale",
  cabana: "cabana",
  cabin: "cabana",
  bangalo: "bangalo",
  bungalow: "bangalo",
  cobertura: "cobertura",
  penthouse: "cobertura",
  kitnet: "kitnet",
  kitinete: "kitnet",
  quitinete: "kitnet",
  unidade: "*",
  unit: "*",
  unidad: "*",
  acomodacao: "*",
  accommodation: "*",
  alojamiento: "*",
  imovel: "*",
});
/** Núcleos que, seguidos de nome próprio, são unidade em QUALQUER frase (não nomeiam comércio nem bairro). */
const STRONG_NAME_HEADS = new Set([
  "apartamento",
  "apto",
  "apt",
  "apartment",
  "departamento",
  "flat",
  "loft",
  "chale",
  "chalet",
  "cobertura",
  "penthouse",
  "kitnet",
  "kitinete",
  "quitinete",
  "bangalo",
  "bungalow",
  "unidade",
  "unidad",
]);
/** Núcleos que nomeiam o lugar onde se hospeda (para as molduras "temos uma <núcleo> chamada <Nome>"). */
const LODGING_NOUN =
  "(?:acomodacao|acomodacoes|unidade|unidades|imovel|imoveis|apartamento|apartamentos|apto|studio|studios|estudio|casa|casas|flat|loft|chale|cabana|cobertura|kitnet|suite|opcao|opcoes|alternativa|espaco|place|unit|apartment|house|cabin|accommodation|option|alojamiento|departamento|unidad|opcion)";

const HEAD_ALT = Object.keys(HEAD_CLASS)
  .sort((a, b) => b.length - a.length)
  .join("|");
/** Núcleo + número (texto dobrado). Quantidades depois do número não contam. */
const DESIGNATION = new RegExp(
  String.raw`\b(${HEAD_ALT})\.?\s*(?:n\s*[º°o]?\s*\.?\s*|numero\s*|nro\.?\s*|#\s*)?(\d{1,5}[a-f]?)\b(?!\s*(?:quartos?|pessoas?|hospedes?|camas?|banheiros?|suites?|noites?|diarias?|dias?|m2|m²|metros?|km|min|minutos?|horas?|h\b|andar|º|°|vagas?|anos?|estrelas?|reais|x\b|%|bedrooms?|guests?|beds?|baths?|nights?|people|personas|habitaciones|noches|ambientes?|comodos?|people))`,
  "g",
);

/** Rótulo de rede/login logo antes da designação (nome de Wi-Fi como "Loft42" não é unidade). */
const NETWORK_LABEL_BEFORE =
  /\b(?:rede|wi-?fi|ssid|network|senha|password|login|usuario|user)\b[\s:*_"'“”-]*$/;

/** Primeiras palavras que nunca são unidade (comércio, lugar, tempo, pronome, marca, comodidade). */
const NOT_A_UNIT_FIRST = new Set(
  (
    "restaurante pizzaria bar bares cafe cafeteria padaria lanchonete sorveteria mercado supermercado shopping feira museu teatro cinema parque " +
    "praia praca igreja catedral academia spa clinica hospital farmacia posto rodoviaria aeroporto hotel pousada hostel resort albergue " +
    "centro bairro zona regiao rua avenida av orla beira setor distrito cidade lago serra morro ilha mirante cachoeira trilha passeio tour ingresso " +
    "show festival evento estadio universidade escola banco loja boate balada pub cervejaria churrascaria hamburgueria " +
    "segunda terca quarta quinta sexta sabado domingo janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december " +
    "lunes martes miercoles jueves viernes enero febrero abril mayo junio julio agosto septiembre octubre noviembre diciembre " +
    "hoje amanha ontem agora natal reveillon carnaval pascoa ano feriado today tomorrow tonight hoy manana " +
    "ele ela eles elas isso isto esse essa este esta aquele aquela nosso nossa seu sua voce voces tudo todos todas sim nao ok ola oi " +
    "bom boa obrigado obrigada perfeito claro otimo otima entao infelizmente felizmente desculpe it this that we you they everything yes hi hello " +
    "ello ella esto eso todo si hola gracias " +
    "wi wifi wi-fi internet netflix airbnb booking pix uber google whatsapp instagram smart tv spotify ifood waze maps alexa check checkin check-in " +
    "checkout check-out self smartlock portaria piscina garagem estacionamento cozinha sala quarto banheiro varanda sacada area"
  ).split(/\s+/),
);

const CONNECTOR = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "del",
  "la",
  "las",
  "los",
  "of",
  "the",
  "di",
  "du",
  "y",
]);
const ORDINAL_OR_NUMBER = /^(?:n[º°o]?\.?|nº|n°|#)?\d{1,5}[A-Za-z]?$/;
const CAP_WORD = /^\p{Lu}[\p{L}\p{N}'’-]*$/u;

// ─────────────────────────── sentenças e orações ───────────────────────────

export interface Sentence {
  text: string;
  start: number;
}

const ABBREV = /(?:\b(?:Ed|Av|Sr|Sra|Dr|Dra|Prof|R|n|nº|n°|No|Nro|Apto|Ap|Apt|St|Jr)\.)$/;

export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  const re = /([.!?…]+)(\s+)|\n+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + (m[1] ? m[1].length : 0);
    const chunk = text.slice(start, end);
    if (m[1] && ABBREV.test(chunk)) continue;
    // ponto seguido de minúscula ou dígito não encerra a frase ("n. 3", "R$ 1.200")
    if (m[1] && !m[0].includes("\n")) {
      const next = text.slice(m.index + m[0].length, m.index + m[0].length + 1);
      if (next && !/[\p{Lu}"“«(¿¡]/u.test(next)) continue;
    }
    if (chunk.trim()) out.push({ text: chunk, start });
    start = m.index + m[0].length;
  }
  if (text.slice(start).trim()) out.push({ text: text.slice(start), start });
  return out;
}

/** Orações (para o sinal de oferta): vírgula, ponto e vírgula e conjunções adversativas separam. */
export function clauseBounds(sentence: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let s = 0;
  const re = /[;,:]|\s(?:mas|porém|porem|but|pero|enquanto|while|já que)\s/giu;
  for (let m = re.exec(sentence); m; m = re.exec(sentence)) {
    out.push([s, m.index]);
    s = m.index + m[0].length;
  }
  out.push([s, sentence.length]);
  return out;
}

const OFFER_CUE_STRONG =
  /\b(?:disponive(?:l|is)|livres?|vag[oa]s?|desocupad\w*|reservar|reserve|reservavel|reservaveis|garantir|garanta|bloquear|bloqueie|temos|tenho|oferecemos|opcao|opcoes|alternativas?|pode(?:m)? (?:se )?(?:ficar|hospedar)|poderia(?:m)? (?:se )?(?:ficar|hospedar)|hospedar(?:-se)?|available|book(?:ing)?|we have|options?|disponibles?|libres?|tenemos|opcion(?:es)?|quedarse|hospedarse)\b/;
const OFFER_CUE_WEAK =
  /\b(?:que tal|sugiro|recomendo|indico|how about|i suggest|i recommend|sugiero|recomiendo)\b/;
const LODGING_CONTEXT =
  /\b(?:ficar|hospedar\w*|estadia|hospedagem|reserva\w*|noites?|diarias?|datas?|periodo|check-?in|check-?out|acomodac\w*|stay|book\w*|nights?|dates?|alojamiento|noches|fechas|estancia)\b/;
const NEGATION =
  /\b(?:nao|nem|nunca|sem|not|never|isn'?t|aren'?t|no esta|no hay|no tenemos|no queda|ya no|nenhuma?)\b/;

/** Sinal de oferta/disponibilidade NÃO negado na oração. */
export function clauseOffers(folded: string): boolean {
  const strong = OFFER_CUE_STRONG.exec(folded);
  const weak =
    !strong && OFFER_CUE_WEAK.test(folded) && LODGING_CONTEXT.test(folded)
      ? OFFER_CUE_WEAK.exec(folded)
      : null;
  const cue = strong ?? weak;
  if (!cue) return false;
  const neg = NEGATION.exec(folded);
  return !(neg && neg.index < cue.index);
}

// ─────────────────────────── menções ───────────────────────────

export type MentionKind = "link" | "designation" | "head_name" | "framed_name";

export interface UnitMention {
  kind: MentionKind;
  /** Forma canônica (NUNCA vai à auditoria). */
  form: string;
  sentence: number;
  /** Posição na frase (para casar link e nome). */
  at: number;
  end: number;
  /** Exigência: oferta/disponibilidade (N3) ou citação neutra (N1/N4). */
  offer: boolean;
  /** Oferta lida em moldura que também serve a outra coisa (ver `FrameHit.loose`). */
  loose?: true;
  roomsId?: string | null;
  listing?: boolean;
  head?: string;
  number?: string;
}

interface NameSpan {
  text: string;
  start: number;
  end: number;
  tokens: string[];
  capCount: number;
  quoted: boolean;
}

/** Sequências de palavras com maiúscula (conectores minúsculos no meio, até 6 palavras) e nomes entre aspas. */
function nameSpans(sentence: string): NameSpan[] {
  const out: NameSpan[] = [];
  const words: Array<{ w: string; core: string; start: number; end: number }> = [];
  for (const m of sentence.matchAll(/\S+/g)) {
    const raw = m[0];
    const lead = raw.length - raw.replace(/^[("“«'‘¿¡*_]+/, "").length;
    const core = raw.replace(/^[("“«'‘¿¡*_]+/, "").replace(/[)"”»'’.,;:!?…*_]+$/, "");
    words.push({
      w: raw,
      core,
      start: (m.index ?? 0) + lead,
      end: (m.index ?? 0) + lead + core.length,
    });
  }
  for (let i = 0; i < words.length; i++) {
    if (!CAP_WORD.test(words[i]!.core) || ORDINAL_OR_NUMBER.test(words[i]!.core)) continue;
    const toks = [words[i]!.core];
    let caps = 1;
    let j = i + 1;
    let lastGood = i;
    // a palavra só continua o nome se a anterior não terminou com pontuação de fim
    const ends = (k: number) => /[.,;:!?…)"”»]$/.test(words[k]!.w);
    while (j < words.length && toks.length < 6 && !ends(j - 1)) {
      const c = words[j]!.core;
      if (CAP_WORD.test(c) || ORDINAL_OR_NUMBER.test(c)) {
        toks.push(c);
        if (CAP_WORD.test(c)) caps += 1;
        lastGood = j;
        j += 1;
      } else if (
        CONNECTOR.has(c) &&
        j + 1 < words.length &&
        CAP_WORD.test(words[j + 1]!.core) &&
        !ends(j)
      ) {
        toks.push(c);
        j += 1;
      } else break;
    }
    const used = toks.slice(
      0,
      lastGood - i + 1 + toks.slice(0, lastGood - i + 1).filter(() => false).length,
    );
    // remove conector pendurado no fim
    while (used.length > 1 && CONNECTOR.has(used[used.length - 1]!)) used.pop();
    out.push({
      text: sentence.slice(words[i]!.start, words[lastGood]!.end),
      start: words[i]!.start,
      end: words[lastGood]!.end,
      tokens: used,
      capCount: caps,
      quoted: false,
    });
    i = lastGood;
  }
  for (const m of sentence.matchAll(/["“«]([^"“”«»\n]{2,60})["”»]/g)) {
    const inner = m[1]!.trim();
    if (!inner) continue;
    const start = (m.index ?? 0) + 1;
    out.push({
      text: inner,
      start,
      end: start + m[1]!.length,
      tokens: inner.split(/\s+/),
      capCount: 2,
      quoted: true,
    });
  }
  return out;
}

/** Nome que nunca é unidade (lugar, tempo, pronome, marca, pessoa conhecida, localidade). */
function excludedName(span: NameSpan, reg: TurnUnitRegistry | null): boolean {
  const first = normalizeUnitName(span.tokens[0] ?? "");
  const firstWord = first.split(" ")[0] ?? "";
  if (!firstWord || NOT_A_UNIT_FIRST.has(firstWord)) return true;
  if (!span.quoted && span.tokens.every((t) => /^[\p{Lu}\d]{1,4}$/u.test(t))) return true; // TV, PIN, CEP
  const form = normalizeUnitName(span.text);
  if (reg) {
    if (reg.localities.some((l) => l === form || l === firstWord)) return true;
    if (span.capCount === 1 && reg.personNames.includes(firstWord)) return true;
  }
  return false;
}

interface FrameHit {
  offer: boolean;
  /** A moldura não diz que é hospedagem: "reservar o X" e "recomendo o X" servem a passeio e restaurante também. */
  loose?: true;
}

/**
 * Moldura de hospedagem em torno do nome (texto dobrado antes e depois). `null` = sem moldura (nome não avaliado).
 */
function frameOf(
  before: string,
  after: string,
  sentenceFolded: string,
  firstWord: string,
): FrameHit | null {
  const b = before.replace(/\s+/g, " ");
  const a = after.replace(/\s+/g, " ");
  // nomeação explícita: "<núcleo> chamado/de nome <Nome>"
  if (
    new RegExp(
      String.raw`\b${LODGING_NOUN}\s+(?:chamad[oa]s?|de nome|conhecid[oa]s? como|called|named|llamad[oa]s?)\s*[:\-–—]?\s*$`,
    ).test(b)
  )
    return { offer: clauseOffers(sentenceFolded) };
  // oferta pela casa: "temos/tenho/há… (uma|outra) <núcleo> [:] [o|a] <Nome>"
  if (
    new RegExp(
      String.raw`\b(?:temos|tenho|ha|existe|oferecemos|dispomos de|contamos com|we (?:also )?have|there is|tenemos|hay|ofrecemos)\s+(?:tambem\s+|also\s+|ainda\s+)?(?:uma?\s+|outr[oa]s?\s+|mais uma?\s+|another\s+|a\s+|an\s+|otr[oa]\s+|una?\s+)?(?:\w+\s+){0,2}${LODGING_NOUN}\s*[:\-–—,]?\s*(?:(?:o|a|the|el|la)\s+)?$`,
    ).test(b)
  )
    return { offer: true };
  // hospedagem: "ficar/se hospedar no|na <Nome>"
  if (
    /\b(?:ficar|se hospedar|hospedar-se|hospedar|se instalar|estadia|hospedagem|stay|staying|quedarse|hospedarse|alojarse)\s+(?:no|na|nos|nas|em|at|in|en)\s+(?:(?:the|el|la)\s+)?$/.test(
      b,
    )
  ) {
    if (firstWord === "vila" || firstWord === "village") return null; // "ficar na Vila Madalena" (bairro)
    return {
      offer: !/\b(?:nao|not|no)\s+(?:\w+\s+){0,2}(?:ficar|se hospedar|stay|quedarse)/.test(b),
    };
  }
  // reservar/garantir/bloquear o <Nome>
  if (
    /\b(?:reservar|reserve|reserva|garantir|garanta|bloquear|bloqueie|book|reservalo|reservala)\s+(?:(?:o|a|the|el|la)\s+)?$/.test(
      b,
    )
  )
    return { offer: true, loose: true };
  // sugestão com contexto de estadia
  if (
    /\b(?:que tal|how about)\s+(?:(?:o|a|the|el|la)\s+)?$/.test(b) &&
    LODGING_CONTEXT.test(sentenceFolded)
  )
    return { offer: true, loose: true };
  if (
    /\b(?:sugiro|recomendo|indico|i suggest|i recommend|sugiero|recomiendo)\s+(?:o|a|the|el|la)\s+$/.test(
      b,
    ) &&
    LODGING_CONTEXT.test(sentenceFolded)
  )
    return { offer: true, loose: true };
  if (/\b(?:opcao|alternativa|option|opcion)\s*[:\-–—]\s*(?:(?:o|a|the|el|la)\s+)?$/.test(b))
    return { offer: true };
  // disponibilidade com sujeito nomeado: "<Nome> está/fica disponível|livre"
  const avail =
    /^\s*(?:(nao|not|no)\s+)?(?:ainda\s+|still\s+|todavia\s+)?(?:esta|estara|estao|estarao|fica|ficara|segue|continua|seguem|continuam|is|are|will be|queda|quedan)\s+(?:(nao|not|no)\s+)?(?:ainda\s+|still\s+|todavia\s+)?(?:disponive(?:l|is)|livres?|vag[oa]s?|desocupad\w*|available|free|open|disponibles?|libres?)\b(.{0,40})/.exec(
      a,
    );
  if (avail) {
    const tail = avail[3] ?? "";
    if (
      /^\s*(?:para|pra|to|for|para)\s+(?:ajudar|conversar|atender|falar|te ajudar|help|chat|talk|ayudar)|^\s*(?:24|o dia todo|all day|todo el dia)/.test(
        tail,
      )
    )
      return null;
    return { offer: !(avail[1] || avail[2]) };
  }
  return null;
}

/** Extrai as menções de unidade do texto. `reg` só serve para excluir localidades e pessoas conhecidas. */
export function extractUnitMentions(
  text: string,
  reg: TurnUnitRegistry | null = null,
): { mentions: UnitMention[]; residual: number } {
  const mentions: UnitMention[] = [];
  let residual = 0;
  const sentences = splitSentences(text ?? "");
  sentences.forEach((s, si) => {
    const folded = foldText(s.text);
    const clauses = clauseBounds(s.text);
    const offerAt = (pos: number) => {
      const c = clauses.find(([a, b]) => pos >= a && pos <= b) ?? [0, s.text.length];
      return clauseOffers(foldText(s.text.slice(c[0], c[1])));
    };
    const taken: Array<[number, number]> = [];
    const overlaps = (a: number, b: number) => taken.some(([x, y]) => a < y && b > x);

    // 1) links
    for (const m of s.text.matchAll(URL_IN_TEXT)) {
      const raw = m[0].replace(/[.,;:!?…]+$/, "");
      const at = m.index ?? 0;
      taken.push([at, at + raw.length]);
      if (!isListingLink(raw)) continue;
      mentions.push({
        kind: "link",
        form: raw.toLowerCase(),
        sentence: si,
        at,
        end: at + raw.length,
        offer: true,
        roomsId: airbnbRoomsId(raw),
        listing: true,
      });
    }

    // 2) núcleo + número (texto dobrado tem o mesmo comprimento que o original para letras latinas)
    for (const m of folded.matchAll(DESIGNATION)) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      if (overlaps(at, end)) continue;
      // nome de rede Wi-Fi ou rótulo de login ("rede Wi-Fi **Loft42**") não é unidade
      if (NETWORK_LABEL_BEFORE.test(folded.slice(Math.max(0, at - 30), at))) continue;
      const head = m[1]!;
      // "ap" e "apt" só com marcador de abreviação ou número logo depois (evita "ap" solto em outras línguas)
      taken.push([at, end]);
      mentions.push({
        kind: "designation",
        form: `${HEAD_CLASS[head]}#${m[2]!}`,
        sentence: si,
        at,
        end,
        offer: offerAt(at),
        head: HEAD_CLASS[head]!,
        number: m[2]!.replace(/^0+(?=\d)/, ""),
      });
    }

    // 3 e 4) nomes próprios
    for (const span of nameSpans(s.text)) {
      if (overlaps(span.start, span.end)) continue;
      const tokensFolded = span.tokens.map((t) => normalizeUnitName(t)).filter(Boolean);
      const firstWord = (tokensFolded[0] ?? "").split(" ")[0] ?? "";
      const beforeWord = foldText(s.text.slice(0, span.start)).trim().split(/\s+/).pop() ?? "";
      const before = foldText(s.text.slice(Math.max(0, span.start - 80), span.start));
      const after = foldText(s.text.slice(span.end, span.end + 80));
      const sentenceInitial = foldText(s.text.slice(0, span.start)).trim() === "";
      // 3) núcleo forte + nome ("Loft Azul", "o loft Azul")
      const strongInside =
        STRONG_NAME_HEADS.has(firstWord) && span.tokens.length >= 2 && span.capCount >= 2;
      const strongBefore = STRONG_NAME_HEADS.has(beforeWord.replace(/[^a-z]/g, ""));
      if (strongInside || strongBefore) {
        if (!strongInside && NOT_A_UNIT_FIRST.has(firstWord)) continue;
        const form = normalizeUnitName(strongInside ? span.text : `${beforeWord} ${span.text}`);
        const frame = frameOf(before, after, folded, firstWord);
        taken.push([span.start, span.end]);
        mentions.push({
          kind: "head_name",
          form,
          sentence: si,
          at: span.start,
          end: span.end,
          offer: frame ? frame.offer : offerAt(span.start),
        });
        continue;
      }
      if (excludedName(span, reg)) continue;
      // nome de uma palavra no início da frase é só a maiúscula da frase
      if (sentenceInitial && span.capCount < 2 && !span.quoted) continue;
      const frame = frameOf(before, after, folded, firstWord);
      if (!frame) {
        // resíduo medido (L1/L2/L4): nome composto em frase de hospedagem, sem moldura
        if (
          span.capCount >= 2 &&
          !sentenceInitial &&
          LODGING_CONTEXT.test(folded) &&
          /\b(?:quartos?|hospedes?|camas?|banheiros?|acomodac\w*|imovel|apartamento|studio|casa|bedrooms?|guests?)\b/.test(
            folded,
          )
        )
          residual += 1;
        continue;
      }
      taken.push([span.start, span.end]);
      mentions.push({
        kind: "framed_name",
        form: normalizeUnitName(span.text),
        sentence: si,
        at: span.start,
        end: span.end,
        offer: frame.offer,
        ...(frame.loose ? { loose: true as const } : {}),
      });
    }
  });
  return { mentions, residual };
}

// ─────────────────────────── conferência contra o registro ───────────────────────────

interface Signature {
  head: string;
  number: string;
}

function signaturesOf(name: string): Signature[] {
  const out: Signature[] = [];
  for (const m of foldText(name).matchAll(DESIGNATION))
    out.push({ head: HEAD_CLASS[m[1]!]!, number: m[2]!.replace(/^0+(?=\d)/, "") });
  // nome que é só número depois do código interno ("AP01 - 101") não vira assinatura
  return out;
}

const sameHead = (a: string, b: string) => a === b || a === "*" || b === "*";

type Resolution =
  { status: "unique"; entry: UnitRegistryEntry } | { status: "ambiguous" } | { status: "none" };

function tokensContain(hay: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++)
    if (needle.every((t, k) => hay[i + k] === t)) return true;
  return false;
}

function nameMatches(alias: string, form: string): boolean {
  const a = normalizeUnitName(alias);
  if (!a || !form) return false;
  if (a === form) return true;
  const at = a.split(" ");
  const ft = form.split(" ");
  // o texto encurta o nome ("Flat Marcador1" de "AP01 Flat Marcador1 Centro") ou o alonga com o mesmo começo
  if (tokensContain(at, ft) && (ft.length >= 2 || at.length === 1 || at[0] === ft[0])) return true;
  if (at.length >= 2 && tokensContain(ft, at)) return true;
  return false;
}

function resolveMention(m: UnitMention, reg: TurnUnitRegistry): Resolution {
  const hits = new Set<UnitRegistryEntry>();
  if (m.kind === "link") {
    if (m.roomsId) for (const e of reg.entries) if (e.roomsId === m.roomsId) hits.add(e);
  } else if (m.kind === "designation") {
    for (const e of reg.entries)
      for (const n of e.names)
        if (signaturesOf(n).some((s) => s.number === m.number && sameHead(s.head, m.head!)))
          hits.add(e);
  } else {
    for (const e of reg.entries) for (const n of e.names) if (nameMatches(n, m.form)) hits.add(e);
    // nome que traz número: também pela assinatura ("Studio 102 Vista" ⇒ studio#102)
    if (hits.size === 0) {
      const sig = signaturesOf(m.form);
      if (sig.length === 1)
        for (const e of reg.entries)
          for (const n of e.names)
            if (
              signaturesOf(n).some(
                (s) => s.number === sig[0]!.number && sameHead(s.head, sig[0]!.head),
              )
            )
              hits.add(e);
    }
  }
  if (hits.size === 1) return { status: "unique", entry: [...hits][0]! };
  if (hits.size > 1) return { status: "ambiguous" };
  return { status: "none" };
}

/** A menção está escrita num destes textos (histórico, N4, ou Dossiê do próprio imóvel)? */
function writtenIn(m: UnitMention, texts: readonly string[]): boolean {
  if (m.kind === "link")
    return m.roomsId ? texts.some((t) => t.includes(`/rooms/${m.roomsId}`)) : false;
  if (m.kind === "designation")
    return texts.some((t) =>
      signaturesOf(t).some((s) => s.number === m.number && sameHead(s.head, m.head!)),
    );
  return texts.some((t) => ` ${normalizeUnitName(t)} `.includes(` ${m.form} `));
}

/** Número escrito sozinho: três algarismos ou mais, ou com letra ("3b"). Pedaço de número maior não conta. */
const BARE_NUMBER = /(?<![\p{L}\p{N}]|\d[.,:/-])(?:\d{3,5}[a-f]?|\d{1,2}[a-f])(?![\p{L}\p{N}]|[.,:/-]\d|\s?%)/gu;

/**
 * M7.5.85 — o NÚMERO citado existe na conversa, no Dossiê do imóvel ou no cadastro da conta? Qualquer uma basta, com
 * qualquer tipo ("apartamento 102" para o "Studio 102"): como chamar a acomodação é da IA; o código só confere o fato.
 * Na conversa vale também o número sozinho ("a chave do 102"), desde que não seja valor, data, hora, telefone, quantidade
 * nem parte de número maior. Um ou dois algarismos sozinhos não provam: não se distinguem de hora, dia ou contagem.
 */
function numberProven(m: UnitMention, reg: TurnUnitRegistry): boolean {
  const same = (t: string) => signaturesOf(t).some((s) => s.number === m.number);
  if (reg.historyTexts.some(same)) return true;
  for (const text of reg.historyTexts) {
    const t = withoutAmountsAndDates(text);
    // a leitura de quantidade é a mesma da citação com tipo ("102 pessoas" não é unidade)
    for (const n of t.matchAll(BARE_NUMBER))
      if (signaturesOf(`unidade ${t.slice(n.index, n.index + 24)}`)[0]?.number === m.number) return true;
  }
  return (reg.sourceTexts ?? []).some(same) || reg.entries.some((e) => e.names.some(same));
}

const DATE_DETECTION_ANCHOR = "2000-01-01";

// ───────────── exceção do link próprio: compartilhamento × oferta (correção final da Fase 1, 06/12/2026) ─────────────
// Tudo abaixo é EXCLUSIVO da exceção do link próprio: o léxico global da Fase 1 (`OFFER_CUE_STRONG`, `NEGATION`,
// `clauseOffers` nas menções) não muda. Na dúvida, a exceção não vale e o link volta a exigir N3.

/** Convite/ação comercial: vale em qualquer ponto da resposta, negado ou não ("não deixe de reservar" segue convite). */
const SHARE_COMMERCE =
  /\b(?:reserv(?!ad[oa]s?\b)\w*|book(?!ed\b)\w*|confirm\w*|fechar|feche|finaliz\w*|conclu(?:ir|a|ia)|solicit\w*|request\w*|garant\w*|asegur\w*|secure|lock in|aprovei\w*|pegar|grab|hosped\w*|host you|esperamos|te espero)\b/;
/** Moldura positiva de compartilhamento (catálogo `link_do_anuncio`: fotos, ver o anúncio). */
const SHARE_FRAME =
  /\b(?:fotos?|fotografias?|imagens?|imagenes|photos?|pictures?|images?|videos?|descricao|descripcion|description|detalhes|details|detalles|comodidades|amenities|anuncio|listing|link|enlace|pagina|page)\b/;
/** Negação local da exceção: a global + formas do inglês e do espanhol que a global não tem. */
const SHARE_NEGATION =
  /\b(?:nao|nem|nunca|sem(?! problemas?\b)|not|never|isn'?t|aren'?t|don'?t|doesn'?t|do not|does not|no (?:esta|estan|hay|queda|quedan|tengo|tenemos)|ya no|nenhuma?)\b/;

/**
 * Famílias com contexto (cada uma testada só dentro da ORAÇÃO; negação local antes do sinal ou dentro dele):
 * - disponibilidade AFIRMADA: verbo de estado + livre/disponível/free/libre…, "livre pra você", "há/temos
 *   disponibilidade/vaga", "there's room for you", "hay sitio para…". A palavra sozinha ("vista livre", "open
 *   kitchen", "confira a disponibilidade no anúncio") não conta;
 * - convite para vir/ocupar ("vem pra cá", "come over", "te esperamos", "é de vocês", "it's yours", "ainda dá tempo");
 * - urgência/escassez ("não deixe passar", "ninguém pegou ainda", "don't miss"): a negação faz parte do convite, então
 *   esta família NÃO é anulada por negação;
 * - encontro ("See you soon", "Até breve", "Nos vemos pronto", "não vejo a hora de receber vocês"): pressupõe a vinda;
 *   também não é anulada por negação;
 * - retenção ("Separei o apartamento pra você", "I'll hold it for you", "te lo guardo"): exige objeto de hospedagem ou
 *   destinatário ("Separei aqui o link" passa);
 * - aberto/espaço/à disposição com destinatário ("It's open for your trip", "Hay hueco para vosotros", "Cabem vocês");
 * - ação de pedido no anúncio ("mandar o pedido", "hit the button", "pulsar el botón");
 * - período: noites/datas/estadia citadas, ou feriado/fim de semana/réveillon/Natal… COM alvo ("para o", "this",
 *   "next", "esse"…), "esses dias"/"this week", ou "os dias que você pediu". "No fim de semana a feira abre", "para o
 *   dia a dia" e "durante o dia" não contam.
 */
type ShareFamily = "disponibilidade" | "convite" | "urgencia" | "encontro" | "pedido" | "periodo";
const SHARE_FAMILIES: ReadonlyArray<readonly [ShareFamily, RegExp]> = [
  [
    "disponibilidade",
    /\b(?:esta|estao|estara|estarao|fica|ficam|ficou|segue|seguem|continua|continuam|is|it'?s|are|remains?|stays?|sigue|siguen|estan|queda|quedan)\b(?:\s+\S+){0,3}?\s+(?:livres?|disponive(?:l|is)|vag[oa]s?|desocupad[oa]s?|free|available|vacant|libres?|disponibles?)\b/,
  ],
  [
    "disponibilidade",
    /\b(?:livres?|disponive(?:l|is)|free|available|vacant|libres?|disponibles?)\s+(?:pra|para|for|a)\s+(?:voce|voces|vc|vcs|you|ti|usted|ustedes|vos|vosotros|o senhor|a senhora|sua|seu|your|tu|sus?)\b/,
  ],
  [
    "disponibilidade",
    /\b(?:ha|tem|temos|tenho|existe|there'?s|there is|there are|we have|we'?ve got|hay|tenemos|tengo|queda|quedan)\b(?:\s+\S+){0,2}?\s+(?:disponibilidade|vagas?|availability|vacanc(?:y|ies)|disponibilidad)\b/,
  ],
  [
    "disponibilidade",
    /\b(?:ha|tem|temos|there'?s|there is|we have|we'?ve got|hay|tenemos|queda)\s+(?:\S+\s+)?(?:room|space|lugar|espaco|sitio)\s+(?:for|para|pra)\s+(?:voce|voces|vcs?|you|ti|usted|ustedes|vosotros|todos|all of you|o grupo|seu grupo|your group|tu grupo|sua familia|your family|tu familia)\b/,
  ],
  [
    "convite",
    /\b(?:vem pra ca|vem pra c[aá]|venha\w*|vem (?:ficar|passar|curtir)|cola aqui|bora|come (?:on )?over|come stay|vente|venid|venga\w*|te esperamos|os esperamos|esperando (?:por )?(?:voce|voces|vcs?|you|ustedes|ti)|waiting for you|receber (?:voce|voces|vcs?|o senhor|a senhora)|welcome you|have you (?:here|over|with us)|recibirte|recibiros|recibirlos|e (?:todo )?de (?:voce|voces|vcs?)|e (?:todo )?seu|e (?:toda )?sua|it'?s (?:all )?yours|es (?:todo )?tuyo|es vuestro|es suyo|pra (?:voce|voces) virem|para (?:voce|voces) virem|puedes venir|pueden venir|todavia puedes|you can (?:still )?come|pode(?:m)? vir|ainda da tempo|ainda d[aá] pra|still time|prazer (?:em )?(?:ter|receber) (?:voce|voces|vcs?)|(?:glad|happy|love|delighted) to have you|encaixar (?:voce|voces|vcs?)|fit you in|acomodar(?:los|las|te|vos|lhes)|acomodar (?:voce|voces|vcs?)|accommodate you|so falta (?:voce|voces)|solo faltas? tu)\b/,
  ],
  [
    "urgencia",
    /\b(?:nao (?:deixe|perca)|don'?t miss|no te (?:lo )?pierdas|no (?:lo )?dejes pasar|ninguem (?:pegou|reservou)|ainda ninguem|nobody(?: has)? (?:taken|booked)|no one has (?:taken|booked)|nadie (?:lo )?(?:ha )?(?:cogido|reservado|tomado)|corre (?:la|ali|que)|corra|hurry|date prisa)\b/,
  ],
  [
    "encontro",
    /\b(?:see you (?:soon|then|there|shortly|next \w+)|te vejo (?:em breve|logo|la|em \w+)|ate (?:breve|logo|ja|mais|la)|nos vemos(?: pronto| luego| alli| en \w+)?|hasta (?:pronto|luego|entonces|la vista)|looking forward to (?:seeing|hosting|having|welcoming|meeting) you|can'?t wait to (?:see|host|have|welcome|meet) you|nao vejo a hora de (?:ver|receber|conhecer|ter)|ansios[oa]s? (?:para|por|pra) (?:receber|ver|conhecer)|(?:tenemos|tengo) ganas de (?:veros|verte|verlos|recibir\w*|conoceros)|vamos adorar (?:ter|receber|conhecer)|we'?d love to (?:see|host|have|welcome) you|nos encantaria (?:recibir\w*|veros|verte)|esperamos (?:voce|voces|vcs?|te ver|ver voc\w*|vos)|os esperamos|te esperamos|aguardamos (?:voce|voces|vcs?|a sua chegada|vossa)|we look forward to your (?:stay|visit|arrival))\b/,
  ],
  [
    "disponibilidade",
    /\b(?:esta|estao|is|it'?s|are|sigue|continua|remains|fica)\s+(?:\S+\s+){0,2}?(?:open|abert[oa]s?|abiert[oa]s?)\s+(?:for|para|pra)\s+(?:you|your|voce|voces|vcs?|ti|vosotros|ustedes|usted|those|these|essas|esses|esas|esos|the|seu|sua|tu|vuestr\w*)\b|\b(?:apartamento|apto|imovel|casa|studio|flat|loft|place|apartment|house|piso|it)\s+(?:\S+\s+){0,2}?(?:esta|is|sigue|continua|remains)\s+(?:still\s+|ainda\s+|todavia\s+)?(?:open|abert[oa]|abiert[oa])\b/,
  ],
  [
    "disponibilidade",
    /\b(?:a disposicao (?:de|pra|para) (?:voce|voces|vcs?|vc|o senhor|a senhora)|at your disposal|a (?:su|vuestra|tu) disposicion|(?:tudo|todo|all|everything)\s+(?:\S+\s+){0,2}?(?:pronto|prontinho|listo|ready|set)\s+(?:pra|para|for)\s+(?:voce|voces|vcs?|you|ti|vosotros|ustedes))\b/,
  ],
  [
    "disponibilidade",
    /\b(?:(?:ha|tem|temos|there'?s|there is|we have|hay|tenemos|queda)\s+(?:\S+\s+)?(?:hueco|espacio)\s+(?:for|para|pra)\s+(?:voce|voces|vcs?|you|ti|usted|ustedes|vosotros|todos)|cab(?:e|em|en|eis|emos)\s+(?:todo mundo|todos|todas|voc\w*|vcs?|ustedes|vosotros|tranquil\w*|sin problema|sem problema)|you(?:'?ll| will)? (?:all )?fit\b|everyone (?:will )?fits?\b)/,
  ],
  [
    "pedido",
    /\b(?:mand\w* o pedido|envi\w* (?:o |a |el |la )?(?:pedido|solicitud|solicitacao)|send (?:the |a |your )?request|(?:hit|press|tap|click) the (?:\S+ )?button|pulsa\w* (?:el )?boton|apert\w* (?:o )?botao|clic\w* (?:n)?o botao)\b/,
  ],
  [
    "periodo",
    /\b(?:noites?|nights?|noches?|datas?|dates?|fechas?|periodo|period|diarias?|estadia|estancia|stay|alojamiento)\b/,
  ],
  [
    "periodo",
    /\b(?:para|pra|pro|for|durante|during|over|nesse|neste|nessa|nesta|esse|este|essa|esta|this|that|next|proxim[oa]|ese|esa|those|these|esses|estes|essas|estas|esos|estos)\s+(?:o |a |os |as |el |la |the |los |las )?(?:fim de semana|final de semana|feriado\w*|weekend|holidays?|puente|fin de semana|reveillon|ano novo|new year'?s(?: eve)?|nochevieja|natal|christmas|navidad|carnaval|carnival|pascoa|easter|semana santa)\b/,
  ],
  [
    "periodo",
    /\b(?:(?:nesse|neste|nessa|nesta|esse|este|essa|esta|this|that|next|proxim[oa]|ese|esa|those|these|esses|estes|essas|estas|esos|estos)\s+(?:dias|days|semana|week|mes|month)|semana que vem|next week|la semana que viene)\b/,
  ],
  [
    "periodo",
    /\b(?:dias|days|noites|nights|datas|dates|fechas|noches) (?:que )?(?:voce|vc|voces|you|usted|tu)\s+(?:\S+\s+)?(?:pediu|pediram|quer|queria|perguntou|asked|requested|wanted|pediste|pidio|buscas|querias)\b/,
  ],
];

/** Colocações neutras que contêm palavras das famílias (comodidade "livre/aberta/free", "temos fotos"…): saem antes. */
const SHARE_NEUTRAL: readonly RegExp[] = [
  // "sem problema", "no problem", "no hay problema", "why not": concordância, não negação ("cabem sem problema" fica
  // para a família de espaço, e `SHARE_NEGATION` não lê "sem problema" como negação)
  /(?<!\bcab(?:e|em|en|eis|emos)\s)\b(?:(?:no|sem|nenhum|ningun|not an?|without (?:any|a)|(?:nao|no) (?:tem|ha|hay|teria|habria)(?: (?:nenhum|ningun|algum))?)\s+problem(?:a|as|s)?(?:\s+(?:nenhum|alguno|at all|whatsoever))?|no worries|why not|por ?que nao|por ?que no|not an issue|no issue)\b/g,
  // vaga/lugar de CARRO é comodidade, não vaga de hospedagem
  /\b(?:vagas? (?:de |na |da )?(?:garagem|estacionamento|carro|moto)|plazas? de (?:garaje|aparcamiento|parking)|(?:parking|car|garage) (?:spots?|spaces?))\b/g,
  /\b(?:wi-?fi|internet|estacionamento|parking|aparcamiento|garagem|garage|entrada|entry|acesso|access|vista|view|vistas|cafe(?: da manha)?|breakfast|desayuno|piscina|pool|cozinha|kitchen|cocina|area|areas|varanda|balcony|terraco|terrace|sala|living)\b(?:\s+\S+){0,3}?\s+(?:livres?|free|libres?|gratis|gratuit[oa]s?|abert[oa]s?|open|abiert[oa]s?|disponive(?:l|is)|available|disponibles?)\b/g,
  /\b(?:livres?|free|open|abert[oa]s?|abiert[oa]s?)\s+(?:wi-?fi|parking|kitchen|plan|space|cozinha|cocina|para o mar|para a praia|to the sea|al mar)\b/g,
  /\b(?:temos|tenho|we have|we'?ve got|i have|i'?ve got|tenemos|tengo)\b(?:\s+(?:aqui|here|aca|todas?|all|as|os|o|a|the|las|los|el|la|mais|more|varias|muitas|many|algumas|some|of|de))*\s+(?:fotos?|fotografias?|imagens?|imagenes|photos?|pictures?|images?|videos?|link|enlace|anuncio|listing|descricao|description|descripcion)\b/g,
  /\b(?:opcao|opcoes|options?|opcion(?:es)?)\s+(?:de|of|para)\s+(?!hospedagem|acomodac\w*|estadia|stay|lodging|alojamiento|unidade|apartamento|imovel|datas?|dates?|fechas?|noites?|nights?)\w+/g,
];

/** Pronome que retoma o material pedido pelo hóspede ("them", "elas", "las", "here they are"). */
const SHARE_MATERIAL_ANAPHOR =
  /\b(?:it|them|they|these|those|eles|elas|esses|essas|estes|estas|isso|isto|los|las|ellos|ellas|esos|esas|estos|estas)\b/;
/** Falta de compromisso ("não consigo confirmar"): não é convite e, numa pergunta de disponibilidade, não afirma. */
const SHARE_NONCOMMIT =
  /\b(?:nao (?:consigo|posso|tenho como) (?:confirmar|garantir)|can'?t (?:confirm|guarantee)|cannot (?:confirm|guarantee)|unable to confirm|no (?:puedo|podemos) (?:confirmar|garantizar))\b/g;
/** Estado de INdisponibilidade afirmado na oração. */
const SHARE_UNAVAILABLE =
  /\b(?:ocupad\w*|indisponive(?:l|is)|unavailable|no disponibles?|(?:already |fully )?booked|reservad[oa]s?|taken|completo|lotad[oa]s?|esgotad\w*|sold out|sem vagas?)\b/;
/** Termos de disponibilidade que, negados na própria oração, negam a disponibilidade. */
const SHARE_AVAIL_TERM =
  /\b(?:livres?|disponive(?:l|is)|disponibilidade|vagas?|available|availability|free|open|abert[oa]s?|libres?|disponibles?|disponibilidad|abiert[oa]s?|sitio|hueco|lugar|espaco|room|space)\b/;
/** Resposta curta negativa ("Infelizmente não.", "No,", "Unfortunately not"). */
const SHARE_SHORT_NO =
  /^\W*(?:(?:infelizmente|unfortunately|sadly|lamentablemente|desafortunadamente)\W*)?(?:nao|no|not|nope)\W*$/;
/** Afirmação elíptica no início da frase: o sentido vem da pergunta ("Está sim", "Yes it is", "Sí, hay"). */
const SHARE_ELLIPTIC =
  /^\W*(?:(?:esta|ta|tem|temos|ha|da|fica|cabe|hay|queda|tenemos|sigue)\s+(?:sim|si)|yes,?\s+(?:it is|it'?s (?:free|available|open)|we do|we have|there is)|si,?\s+(?:esta|hay|tenemos|queda)|(?:it|that) (?:sure )?is|we do|(?:posso|consigo|conseguimos|podemos|da|tem como|temos como|puedo|se puede)\s+(?:sim|si)|si,?\s+(?:puedo|podemos|se puede))\b|^\W*(?:(?:i|we) can|can do|(?:puedo|podemos|se puede)(?: hacerlo)?)(?: (?:do )?(?:it|that|this))?\W*$/;
/** Cortesia em torno de uma recusa elíptica ("Infelizmente", "I'm afraid", "lo siento"): sai antes do teste. */
const ELLIPTIC_POLITE =
  /\b(?:infelizmente|unfortunately|sadly|lamentablemente|desafortunadamente|por desgracia|me desculpe|desculpe|desculpa|perdao|sinto muito|lamento|que pena|lo siento|lo lamento|i'?m (?:so |very |really )?sorry|sorry|i'?m afraid|i apologi[sz]e|me temo que|though|however|entao|so|bem|well|ok|okay)\b/g;
/**
 * Recusa ELÍPTICA: a oração inteira é "não consigo/posso/dá", "I can't (do that)", "no puedo", "Impossível", "That's
 * not possible", "Isso a gente não faz". O sentido vem da pergunta (reter, disponibilidade), então só vale como negação.
 * Oração inteira: "não consigo mandar as fotos agora" (há objeto) não conta.
 */
const ELLIPTIC_REFUSAL =
  /^(?:(?:(?:isso|isto|essa|esse)\s+)?(?:(?:eu|a gente|nos)\s+)?nao\s+(?:consigo|consegue|conseguimos|conseguiria|conseguiriamos|posso|podemos|poderia|poderiamos|da|daria|vai dar|tem como|temos como|tenho como|ha como|tem jeito|rola|vai rolar|faco|fazemos|faz|(?:e|seria|sera|vai ser)\s+possivel|e viavel)(?:\s+(?:fazer(?:\s+(?:isso|isto))?|isso|nao))?|(?:(?:isso|isto)\s+)?(?:e|seria|sera)\s+impossivel|impossivel|(?:(?:that|this|it)\s+)?(?:(?:i|we)\s+)?(?:can'?t|cannot|can not|couldn'?t|won'?t be able to|(?:am|are|'m|'re) unable to)(?:\s+(?:do|manage|arrange)(?:\s+(?:that|it|this))?)?|(?:that|it|this)(?:'s|\s+is|\s+would be|\s+will be)?\s+(?:not|won'?t be|isn'?t|wouldn'?t be)\s+(?:possible|doable|an option|something (?:we|i) (?:can |could )?do)|(?:not possible|impossible|no can do)|(?:(?:eso|esto)\s+)?(?:(?:yo|nosotros)\s+)?no\s+(?:lo\s+|la\s+)?(?:puedo|podemos|podria|podriamos|se puede|(?:es|sera|seria)\s+posible|hay (?:manera|forma|como)|me es posible|nos es posible|hacemos|hago)(?:\s+hacer(?:lo)?)?|(?:es\s+)?imposible)$/;
function clauseRefusesElliptic(clause: string): boolean {
  const c = clause
    .replace(ELLIPTIC_POLITE, " ")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return c.length > 0 && ELLIPTIC_REFUSAL.test(c);
}
/** Pergunta do hóspede sobre disponibilidade, datas, período ou reserva (texto dobrado do turno dele). */
const GUEST_ASKS_AVAILABILITY =
  /\b(?:disponive(?:l|is)|disponibilidade|livres?|vagas?|ocupad\w*|available|availability|(?:is it|it'?s|still) (?:free|open)|vacanc\w*|disponibles?|disponibilidad|libres?|reserv\w*|book\w*|alug\w*|rent\w*|alquil\w*|ficar|hospedar\w*|stay|quedar(?:nos|me|se)|alojar\w*|datas?|dates?|fechas?|noites?|nights?|noches?|diarias?|fim de semana|final de semana|weekend|fin de semana|feriado\w*|holidays?|puente|reveillon|ano novo|new year\w*|nochevieja|natal|christmas|navidad|carnaval|pascoa|easter|semana santa|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|january|february|march|april|june|july|august|september|october|november|december|enero|febrero|mayo|junio|julio|septiembre|octubre|noviembre|diciembre|da pra ficar|tem lugar|hay sitio|room for)\b/;

/** O hóspede pediu MATERIAL (fotos, link, anúncio): resolve "I've saved them for you" sem antecedente na resposta. */
const GUEST_ASKS_MATERIAL =
  /\b(?:links?|enlaces?|fotos?|photos?|pictures?|imagens?|imagenes|images?|videos?|anuncio|listing|detalhes|details|detalles|descricao|description|descripcion)\b/;

/** Oração que nega a disponibilidade: estado de indisponível, termo de disponibilidade negado, ou "não" curto. */
function clauseDeniesAvailability(clause: string): boolean {
  if (SHARE_UNAVAILABLE.test(clause) || SHARE_SHORT_NO.test(clause)) return true;
  const term = SHARE_AVAIL_TERM.exec(clause);
  const neg = SHARE_NEGATION.exec(clause);
  return !!term && !!neg && neg.index < term.index;
}

/**
 * Contexto da conversa para a exceção (só o turno do hóspede já carregado; sem consulta): `availability` = ele
 * perguntou por disponibilidade/datas/reserva (a resposta precisa negar para o link valer sem N3); `other` = pediu
 * outra coisa (fotos, link, anúncio); `unknown` = sem texto do hóspede (vale só o léxico, inclusive a elipse).
 */
function shareContext(
  guestTurn: string | null,
  today: string | null,
): "availability" | "other" | "unknown" {
  if (!guestTurn) return "unknown";
  // "à noite", "at night": hora do dia, não noites de estadia
  const turn = guestTurn.replace(GUEST_TIME_OF_DAY, " ");
  if (GUEST_ASKS_AVAILABILITY.test(turn) || guestAsksHold(turn)) return "availability";
  return extractMentionedDates(guestTurn, today ?? DATE_DETECTION_ANCHOR).length > 0
    ? "availability"
    : "other";
}

// ───────── pedido de retenção NA PERGUNTA do hóspede (rodada curta, 06/12/2026) ─────────
// "Pode deixar no meu nome?", "Could you keep it on hold?", "¿Me lo bloqueas?", "É nosso então?": a resposta tem de
// negar (ou não se comprometer) para o link valer sem N3, como numa pergunta de disponibilidade.
const GUEST_TIME_OF_DAY =
  /\b(?:(?:a|de|pela|durante a|toda a) noite|at night|in the evening|(?:por|de) la noche|de noche)\b/g;
/** Titularidade, espera e posse pedidas em 1ª pessoa (frase, sem verbo). */
const GUEST_HOLD_PHRASE =
  /\b(?:(?:no|em) (?:meu|nosso) nome|no nome (?:de|do|da|dos|das) \w+|(?:in|under) (?:my|our)(?: \w+(?:'s)?)? name|a (?:mi|nuestro|nuestra) nombre|a nombre de \w+|on hold|on standby|em espera|en espera|fica (?:comigo|com a gente|conosco)|(?:e|ja e|eh) (?:meu|minha|nosso|nossa)|(?:it'?s|is it|it is) (?:mine|ours)|(?:es|ya es) (?:mio|mia|nuestro|nuestra))\b/;
/** Verbo de reter na pergunta (inclui clítico: "bloquearlo", "me lo guardas"). */
const GUEST_HOLD_VERB =
  /^(?:hold|holds|held|holding|keep|keeps|kept|keeping|save|saved|block|blocked|lock|locked|reserve|reserved|secure|secured|segur\w*|guard\w*|separ\w*|bloque\w*|apart\w*|reserv\w*|trav\w*|garant\w*|asegur\w*|congel\w*)$/;
const GUEST_FIRST_PERSON = /^(?:me|us|mim|nos|gente|mi|nosotros|nosotras|my|our)$/;
/** Antes do verbo, só clítico/pronome de 1ª pessoa ("me", "nos", "a gente"). */
const GUEST_FIRST_PERSON_BACK = /^(?:me|nos|gente|us)$/;
const GUEST_CLITIC = /^(?:lo|la|los|las)$/;
/** Causativo que antecede o particípio: "deixar X separado", "dejar X guardado", "have/get X held", "tener X apartado". */
const GUEST_CAUSATIVE =
  /^(?:deix\w*|dej\w*|ten(?:er|erlo|erla|es|eis)|tienes|have|get|keep|leave)$/;
/**
 * A pergunta pede para reter a unidade/datas? Frase de titularidade/espera/posse, ou verbo de reter com unidade,
 * pronome ou destinatário em 1ª pessoa logo depois (ou clítico antes). Material (fotos, link) logo depois não é
 * retenção ("Can you save the photos for me?"); particípio só conta com destinatário ou clítico ("fica trancada" é
 * estado); "hold on" é esperar.
 */
function guestAsksHold(turn: string): boolean {
  if (GUEST_HOLD_PHRASE.test(turn)) return true;
  const w = retWords(turn);
  for (let i = 0; i < w.length; i++) {
    const v = w[i]!;
    if (!GUEST_HOLD_VERB.test(v)) continue;
    if (v === "hold" && w[i + 1] === "on") continue;
    const win = w.slice(i + 1, i + 5);
    // até 4 palavras antes: clítico e destinatário podem vir longe do verbo ("¿Me lo vas a dejar guardado?")
    const back = w.slice(Math.max(0, i - 4), i);
    if (win.some((x) => RET_INFO.test(x)) || back.some((x) => RET_INFO.test(x))) continue;
    const clitic = /(?:lo|la|los|las)$/.test(v) || back.some((x) => GUEST_CLITIC.test(x));
    const firstPerson =
      win.some((x) => GUEST_FIRST_PERSON.test(x)) ||
      back.some((x) => GUEST_FIRST_PERSON_BACK.test(x));
    // particípio: só com clítico/destinatário, ou com causativo + unidade/pronome antes ("have it held", "deixar a
    // casa separada"); sem isso é estado ("fica trancada", "is it locked?")
    const participle = /(?:ad[oa]s?|ed|held|kept)$/.test(v);
    const causative = back.findIndex((x) => GUEST_CAUSATIVE.test(x));
    const objBack =
      causative >= 0 &&
      back
        .slice(causative + 1)
        .some((x) => RET_LODGING.test(x) || /^(?:it|them|ele|ela|eles|elas)$/.test(x));
    if (participle && !clitic && !firstPerson && !objBack) continue;
    if (clitic || firstPerson || objBack) return true;
    if (win.some((x) => RET_LODGING.test(x) || /^(?:it|them)$/.test(x))) return true;
  }
  return false;
}
/** Recusa de reter na resposta ("I can't put it on hold", "No es posible bloquearlo", "não tenho como travar"). */
const REPLY_HOLD_TARGET =
  /\b(?:(?:hold|keep|save|block|lock|reserve|secure)(?:s|ed|ing)?|held|kept|segur\w*|guard\w*|separ\w*|bloque\w*|apart\w*|reserv\w*|trav\w*|tranc\w*|garant\w*|asegur\w*|congel\w*|deixar no|dejar(?:lo|la)? a|put (?:it|them) (?:on hold|under)|possible|posible|possivel)\b/;
const REPLY_HOLD_NEGATION =
  /\b(?:nao|nem|nunca|not|never|can'?t|cannot|unable|won'?t|no (?:es|puedo|podemos|se puede|pueden|hay como|hay forma))\b/;
/** Negação logo DEPOIS do alvo, como predicado ("blocking it is not…", "isso não é possível", "no es posible"). */
const REPLY_HOLD_POST_NEGATION =
  /^(?:\s+\S+){0,2}?\s+(?:(?:is|are|was|were|would be|e|eh|es|esta|seria|sera)\s+(?:not|nao|no)|isn'?t|aren'?t|wasn'?t|won'?t be)\b/;
function clauseRefusesHold(clause: string): boolean {
  const t = REPLY_HOLD_TARGET.exec(clause);
  if (!t) return false;
  const n = REPLY_HOLD_NEGATION.exec(clause);
  if (n && n.index < t.index) return true;
  return REPLY_HOLD_POST_NEGATION.test(clause.slice(t.index + t[0].length));
}

// ───────────── retenção (correção residual, 06/12/2026): verbo + objeto + destinatário, não regex contígua ─────────────
// Promessa de GUARDAR a unidade/datas para a pessoa ("I've set it aside for you", "Separei o apartamento pra você",
// "Te lo guardo") exige N3. Guardar/separar MATERIAL ("I've saved the link for you", "Separei as fotos") é
// compartilhamento. Decide pelo objeto: substantivo de hospedagem/tempo ⇒ retenção; de material ⇒ informativo;
// pronome ou objeto ausente ⇒ antecedente ANTES do verbo na resposta (o mais próximo), depois o pedido do hóspede.

/** Verbo de retenção (texto dobrado). `set`/`put` só contam com partícula (aside, away, off, on hold). */
const RET_VERB =
  /^(?:hold|holds|holding|held|keep|keeps|keeping|kept|save|saves|saved|saving|set|setting|put|putting|block|blocks|blocked|blocking|earmark\w*|reserve|reserves|reserved|reserving|separ(?:o|a|as|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|guard(?:o|a|as|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|segur(?:o|a|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|bloque(?:o|a|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|apart(?:o|as|a|amos|an|e|ar|are|aremos|ad[oa]s?)|reserv(?:o|a|amos|am|ei|ou|ar|aremos|e|ad[oa]s?)|lock|locks|locked|locking|secure|secures|secured|securing|freeze|freezes|froze|frozen|trav(?:o|a|as|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|tranc(?:o|a|as|amos|am|ou|ar|aremos|ando|ad[oa]s?)|tranquei|congel(?:o|a|as|amos|am|ei|ou|ar|aremos|e|ando|ad[oa]s?)|asegur(?:o|as|a|amos|an|e|ar|aremos|aste|ando|ad[oa]s?))(?:-(?:o|a|os|as|lo|la|los|las))?(?:lo|la|los|las|te|os|nos)?$/;
const RET_PARTICLE = /^(?:aside|away|off|hold)$/;
const RET_NEEDS_PARTICLE = /^(?:set|setting|put|putting)$/;
const RET_LODGING =
  /^(?:apartamento|apto|ap|imovel|casa|unidade|studio|estudio|flat|loft|chale|cabana|quarto|lugar|vagas?|periodo|noites?|datas?|diarias?|dias|place|apartment|house|home|unit|room|spot|dates?|nights?|days|stay|calendar|calendario|agenda|piso|departamento|alojamiento|noches|fechas|habitacion|weekend|semana|reserva|booking|reservation)$/;
const RET_INFO =
  /^(?:links?|enlaces?|fotos?|photos?|pictures?|imagens?|imagenes|images?|videos?|anuncio|listing|details?|detalhes|detalles|descricao|description|descripcion|info|informacoes|informacion|information|mapa|map|endereco|address|direccion|pdf|arquivo|file|documento|document|lista|list|regras|rules|normas|guia|guide)$/;
const RET_PRONOUN = /^(?:it|them|ele|ela|eles|elas|isso|isto|lo|la|los|las)$/;
const RET_CLITIC_SUFFIX = /(?:-(?:o|a|os|as|lo|la|los|las)|(?:ar|er|ir)(?:lo|la|los|las))$/;
/** Destinatário pessoa (ou "sua estadia/reserva"): "for you", "pra vocês", "para ti", clítico "te/os/les". */
const RET_BENEFICIARY =
  /\b(?:for (?:you|y'all|your)|pra (?:voce|voces|vc|vcs|sua|seu|o senhor|a senhora|gente)|para (?:voce|voces|vc|vcs|sua|seu|ti|vosotros|ustedes|usted|tu|su|o senhor|a senhora))\b|(?:^|\s)(?:te|os|les|le) |\b(?:you'?ve got|you have|you got|tienes|tienen|teneis|(?:voce|voces|vc|vcs) (?:ja )?(?:esta|estao|fica|ficam) com|(?:esta|estao|fica|ficam|ficou|queda|quedan) (?:ja |ya )?(?:com|con) (?:voce|voces|vc|vcs|ustedes|usted|ti))\b/;
/** Auxiliar de tempo composto (o particípio é ATIVO: "he apartado las fotos", "I've saved the link"). */
const RET_PERFECT_AUX =
  /^(?:he|has|ha|hemos|han|habia|tengo|tenho|tem|temos|have|has|had|i've|we've|you've|ive|weve)$/;
/** Voz passiva/resultado ("is being held", "got it saved", "ficou separado"): o objeto vem ANTES do verbo. */
const RET_BE =
  /^(?:is|are|was|were|be|been|being|got|get|gets|ficou|fica|ficam|esta|estao|ja|queda|quedan|esta|deixei|deixamos|deje|dejamos|dejo|tengo|tenemos)$/;
/** Entre o auxiliar e o particípio só cabem advérbio ou clítico. */
const RET_BETWEEN_AUX =
  /^(?:ja|ya|already|just|also|tambem|tambien|todo|all|it|them|lo|la|los|las|te|me|nos|os|se|le|les)$/;
/** Sujeito pessoal antes de "-ed": passado simples ("I saved", "we already held"), não particípio. */
const RET_SUBJECT = /^(?:i|we|you|they|he|she)$/;
const RET_NEGATION =
  /\b(?:nao|nem|nunca|not|never|isn'?t|aren'?t|wasn'?t|can'?t|cannot|won'?t|unable|don'?t|doesn'?t|no (?:puedo|podemos|pueden|esta|estan|es)|ya no)\b/;

const retWords = (t: string): string[] => t.match(/[a-z0-9'-]+/g) ?? [];

/** Material pedido pelo hóspede, por número: plural (fotos, imagens, detalhes) e/ou singular (link, anúncio). */
interface GuestMaterial {
  plural: boolean;
  singular: boolean;
}
const MATERIAL_PLURAL =
  /\b(?:fotos|photos|pictures|imagens|imagenes|images|videos|detalhes|details|detalles|fotografias)\b/;
const MATERIAL_SINGULAR =
  /\b(?:links?|enlaces?|anuncio|listing|descricao|description|descripcion|foto|photo|picture|imagem|imagen|image|video)\b/;
function guestMaterial(guestTurn: string | null): GuestMaterial | null {
  if (!guestTurn || !GUEST_ASKS_MATERIAL.test(guestTurn)) return null;
  return { plural: MATERIAL_PLURAL.test(guestTurn), singular: MATERIAL_SINGULAR.test(guestTurn) };
}
/** Sem pronome, nada a concordar; com pronome, o número dele tem de bater com o material pedido. */
function retPronounAgrees(
  verb: string,
  after: readonly string[],
  before: readonly string[],
  m: GuestMaterial,
): boolean {
  const near = [
    ...before.slice(-2).filter((x) => /^(?:lo|la|los|las|it)$/.test(x)),
    ...after.slice(0, 2).filter((x) => RET_PRONOUN.test(x)),
  ];
  const clitic = /-(?:o|a|os|as|lo|la|los|las)$|(?:lo|la|los|las)$/.exec(verb)?.[0] ?? null;
  const p = near[0] ?? (RET_CLITIC_SUFFIX.test(verb) ? clitic : null);
  if (!p) return true;
  return /^-?(?:them|eles|elas|los|las|os|as)$/.test(p) ? m.plural : m.singular;
}

/** Substantivo de hospedagem/material mais próximo ANTES da posição (antecedente da anáfora). */
function retAntecedent(words: readonly string[]): "lodging" | "info" | null {
  for (let k = words.length - 1; k >= 0; k--) {
    if (RET_LODGING.test(words[k]!)) return "lodging";
    if (RET_INFO.test(words[k]!)) return "info";
  }
  return null;
}

/**
 * A oração promete guardar a unidade/datas para a pessoa? `prior` = resposta dobrada ANTES desta oração (para a
 * anáfora); `guestInfo` = o hóspede pediu material (fotos/link) e não disponibilidade.
 */
function clauseRetains(clause: string, prior: string, guestInfo: GuestMaterial | null): boolean {
  const w = retWords(clause);
  for (let i = 0; i < w.length; i++) {
    const verb = w[i]!;
    if (!RET_VERB.test(verb)) continue;
    const after = w.slice(i + 1, i + 8);
    if (RET_NEEDS_PARTICLE.test(verb)) {
      const p = after.findIndex(
        (x, k) => RET_PARTICLE.test(x) && (x !== "hold" || after[k - 1] === "on"),
      );
      if (p < 0) continue;
    }
    if (RET_NEGATION.test(w.slice(Math.max(0, i - 4), i).join(" "))) continue;
    // negação como predicado logo depois ("blocking it is not something we do", "separar não é possível")
    if (REPLY_HOLD_POST_NEGATION.test(` ${w.slice(i + 1, i + 5).join(" ")}`)) continue;
    const before = w.slice(Math.max(0, i - 4), i);
    const participle =
      /(?:ad[oa]s?|ed|held|kept|set)$/.test(verb) && !/^(?:set|setting)$/.test(verb)
        ? true
        : verb === "set";
    // tempo composto: auxiliar colado ao verbo, ou com só advérbio/clítico entre ("ya te lo he", "I've already");
    // "há uma vaga reservada" é existencial, não auxiliar
    const p1 = before[before.length - 1] ?? "";
    const p2 = before[before.length - 2] ?? "";
    const perfect =
      RET_PERFECT_AUX.test(p1) || (RET_PERFECT_AUX.test(p2) && RET_BETWEEN_AUX.test(p1));
    // particípio sem auxiliar de tempo composto é ESTADO ("vaga reservada para o apartamento", "consider it
    // reserved for you"): lê-se como passiva. No inglês, "-ed" logo depois do sujeito é passado simples (ativo).
    const pastSimple =
      /(?:ed|held|kept|set)$/.test(verb) && before.slice(-2).some((x) => RET_SUBJECT.test(x));
    const passive = participle && !perfect && !pastSimple;
    // "for your reservation" conta como destinatário: a menção a reserva não é prova dela (ver primaryLinkShareOnly)
    const beneficiary = RET_BENEFICIARY.test(` ${clause} `);
    if (passive) {
      // objeto ANTES do verbo; retenção só com destinatário pessoa
      if (!beneficiary) continue;
      const ante = retAntecedent(before) ?? retAntecedent(retWords(prior));
      if (ante === "info") continue;
      if (
        ante === "lodging" ||
        before.some((x) => RET_PRONOUN.test(x)) ||
        !(guestInfo !== null && ante === null)
      )
        return true;
      continue;
    }
    // ativo: o primeiro substantivo de hospedagem ou de material DEPOIS do verbo decide
    const obj = after.find((x) => RET_LODGING.test(x) || RET_INFO.test(x));
    const pronoun =
      RET_CLITIC_SUFFIX.test(verb) ||
      after.slice(0, 2).some((x) => RET_PRONOUN.test(x)) ||
      before.slice(-2).some((x) => /^(?:lo|la|los|las|it)$/.test(x));
    if (obj && !(pronoun && after.indexOf(obj) > 2)) {
      if (RET_LODGING.test(obj)) return true;
      continue;
    }
    if (!pronoun && !beneficiary) continue;
    // pronome ou sem objeto: antecedente na resposta antes do verbo; sem antecedente, o pedido do hóspede
    const ante = retAntecedent([...retWords(prior), ...before]);
    if (ante === "info") continue;
    // o pronome só retoma o material pedido se o NÚMERO concorda ("them" ↔ fotos; "it" ↔ link): depois de "fotos do
    // apartamento", "I've set it aside" retoma o apartamento, não as fotos
    if (ante === null && guestInfo && retPronounAgrees(verb, after, before, guestInfo)) continue;
    return true;
  }
  return false;
}

// ───────── titularidade e espera (rodada dirigida, 06/12/2026): "no seu nome", "on hold", "está com vocês" ─────────
/** Marcadores FORTES: a unidade fica em nome da pessoa ou em espera ("no seu nome", "a tu nombre", "on hold"). */
const RET_HOLDER_STRONG =
  /\b(?:(?:in|under) (?:your|the) name|(?:no|em) (?:seu|teu|vosso) nome|no nome (?:de|do|da|dos|das) \w+|a (?:tu|su|vuestro) nombre|a nombre de \w+|en (?:tu|su) nombre|on hold|on standby|em espera|en espera)\b/g;
/** Marcadores de POSSE pela pessoa ("já está com vocês", "you've got", "ya tienes"): só com unidade explícita. */
const RET_HOLDER_POSSESSION =
  /\b(?:(?:esta|estao|fica|ficam|ficou|queda|quedan|is|stays?) (?:ja |ya |already )?(?:com|con|with) (?:voce|voces|vc|vcs|ustedes|usted|ti|you)|(?:voce|voces|vc|vcs) (?:ja )?(?:esta|estao|fica|ficam) com|you'?ve got|you have|you got|(?:ya )?(?:lo |la |los |las )?(?:tienes|tienen|teneis))\b/g;
/** "Here you have it", "aquí lo tienes": entrega, não posse da unidade. */
const RET_HERE = /^(?:here|there|aqui|ai|ahi|aca|eis)$/;

/**
 * A oração põe a unidade/datas em nome da pessoa, em espera, ou em posse dela? Objeto = substantivo de hospedagem ou de
 * material mais próximo ANTES do marcador (na oração), senão o primeiro DEPOIS. Material ⇒ compartilhamento. Marcador
 * forte sem objeto ⇒ antecedente na frase; sem antecedente ⇒ retenção (o pedido do hóspede não libera). Posse
 * sem unidade explícita não decide (o particípio que vem depois já é lido por `clauseRetains`).
 */
function clauseHolds(clause: string, prior: string): boolean {
  for (const [re, strong] of [
    [RET_HOLDER_STRONG, true],
    [RET_HOLDER_POSSESSION, false],
  ] as const) {
    for (const m of clause.matchAll(re)) {
      const pre = retWords(clause.slice(0, m.index));
      if (RET_HERE.test(pre[pre.length - 1] ?? "")) continue;
      if (RET_NEGATION.test(pre.slice(-5).join(" "))) continue;
      const post = retWords(clause.slice(m.index + m[0].length)).slice(0, 8);
      const obj = retAntecedent(pre) ?? retAntecedent([...post].reverse());
      if (obj === "info") continue;
      if (obj === "lodging") return true;
      if (!strong) continue;
      // marcador forte sem objeto: só um material ANTES, na mesma frase, o libera (pedido do hóspede não basta)
      if (retAntecedent(retWords(prior)) === "info") continue;
      return true;
    }
  }
  return false;
}

/** Frases da exceção: corta em fim de frase no texto ORIGINAL (qualquer caixa a seguir), respeitando abreviações. */
function shareSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?…]+(?=\s|$)|\n+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length;
    if (m[0][0] !== "\n" && ABBREV.test(text.slice(start, end))) continue;
    if (text.slice(start, end).trim()) out.push(text.slice(start, end));
    start = end;
  }
  if (text.slice(start).trim()) out.push(text.slice(start));
  return out;
}

/** O sinal casa na oração sem negação antes dele (ou dentro dele) na mesma oração? (`urgencia` já embute a negação: nunca é anulada) */
function shareSignal(clause: string, re: RegExp, negatable: boolean): boolean {
  const m = re.exec(clause);
  if (!m) return false;
  if (!negatable) return true;
  // a negação vale se vier antes do sinal ou dentro dele ("it's not available", "não está livre")
  const neg = SHARE_NEGATION.exec(clause);
  return !(neg && neg.index < m.index + m[0].length);
}

/**
 * Link do principal SEM N3 só como COMPARTILHAMENTO (correção final da Fase 1, 06/12/2026). Exige:
 *  1. o link escrito ser EXATAMENTE o do Dossiê (`reg.primaryListingUrl`): sem parâmetros (`check_in`, `adults`…),
 *     sem reconstrução; qualquer outro formato volta para a exigência N3;
 *  2. nenhum convite/ação comercial em toda a resposta (`SHARE_COMMERCE`);
 *  3. frases e orações separadas no texto ORIGINAL e só então dobradas: a negação vale só antes do sinal e dentro da
 *     própria oração (nunca contamina a frase seguinte);
 *  4. nenhuma família (`SHARE_FAMILIES`) e nenhum sinal global de oferta (`clauseOffers`) em oração alguma, depois de
 *     retiradas as colocações neutras (`SHARE_NEUTRAL`: "temos fotos", "vista livre", "open kitchen");
 *  5. moldura de compartilhamento (fotos, anúncio, link…), ou resposta só com o link e no máximo 5 palavras ("Aqui:",
 *     "Sure, here you go");
 *  6. nenhuma data citada;
 *  7. CONTEXTO (endurecimento final): se o turno do hóspede (`reg.guestTurn`, já carregado, sem consulta) pergunta por
 *     disponibilidade/datas/reserva, a resposta precisa NEGAR (indisponível, termo negado, "não" curto) ou declarar
 *     que não pode confirmar; senão o link é resposta afirmativa e exige N3. Sem contexto, a afirmação elíptica no
 *     início da frase ("Está sim", "Yes it is") vale como afirmação. O contexto só restringe: nunca libera oferta.
 * Léxico com contexto, não semântica: paráfrases fora das famílias continuam passando (resíduo medido nos testes).
 */
export function primaryLinkShareOnly(
  linkForm: string,
  text: string,
  reg: TurnUnitRegistry,
): boolean {
  const official = reg.primaryListingUrl?.trim().toLowerCase();
  if (!official || linkForm !== official) return false;
  // ¶ marca onde estava o link: fronteira da anáfora da retenção (só para `clauseRetains`; o resto não o vê)
  const marked = text.replace(URL_IN_TEXT, " \u00b6 ").replace(/https?:\/\/\S+/g, " \u00b6 ");
  const plain = marked.replace(/\u00b6/g, " ");
  // "área de hospedagem" é lugar, não convite; "não consigo confirmar" é falta de compromisso, não convite.
  // Reserva existente NÃO é neutralizada aqui: uma afirmação do modelo ("for your reservation", "da sua reserva")
  // não prova reserva. A prova autoritativa é a estadia do contexto do turno, que já torna o período N3 (o link passa
  // pela regra normal, sem esta exceção); sem ela, a menção continua comercial e conta como destinatário.
  const all = foldText(plain)
    .replace(/\barea (?:de|da) hospedagem\b/g, " ")
    .replace(SHARE_NONCOMMIT, " ");
  if (SHARE_COMMERCE.test(all)) return false;
  const context = shareContext(reg.guestTurn ?? null, reg.today);
  let denied = new RegExp(SHARE_NONCOMMIT.source).test(foldText(plain));
  let prior = "";
  for (const sentence of shareSentences(marked)) {
    // a anáfora só se resolve DENTRO da frase: um "fotos" da frase anterior nunca libera "já deixei separado"
    prior = "";
    const parts = clauseBounds(sentence);
    for (const [i, [a, b]] of parts.entries()) {
      const seg = sentence.slice(a, b);
      let clause = foldText(seg.replace(/\u00b6/g, " "));
      const raw = clause;
      for (const n of SHARE_NEUTRAL) clause = clause.replace(n, " ");
      const unavailable = clauseDeniesAvailability(clause);
      if (unavailable || clauseRefusesHold(clause) || clauseRefusesElliptic(clause)) denied = true;
      if (clauseOffers(clause)) return false;
      const guestInfo = context === "other" ? guestMaterial(reg.guestTurn ?? null) : null;
      // cada trecho entre links é lido com a anáfora reiniciada no link ("fotos: {U} E já deixei separado")
      const pieces = seg.split("\u00b6");
      let ante = prior;
      for (const [k, piece] of pieces.entries()) {
        if (k > 0) ante = "";
        let pc = foldText(piece);
        for (const n of SHARE_NEUTRAL) pc = pc.replace(n, " ");
        if (clauseRetains(pc, ante, guestInfo) || clauseHolds(pc, ante)) return false;
        ante += ` ${foldText(piece)}`;
      }
      for (const [family, re] of SHARE_FAMILIES) {
        // oração que afirma INdisponibilidade ("essas noites já estão ocupadas") não oferece período nem vaga
        if (unavailable && (family === "disponibilidade" || family === "periodo")) continue;
        if (shareSignal(clause, re, family !== "urgencia" && family !== "encontro")) return false;
      }
      // afirmação elíptica ("Está sim", "Yes it is") só se lê pela pergunta: sem contexto, vale como afirmação
      if (i === 0 && context === "unknown" && SHARE_ELLIPTIC.test(clause)) return false;
      prior = pieces.length > 1 ? ante : `${prior} ${raw}`;
    }
  }
  // a pessoa perguntou por disponibilidade/datas/reserva e a resposta não nega: o link vira resposta afirmativa
  if (context === "availability" && !denied) return false;
  const words = all.match(/[a-z0-9]+/g) ?? [];
  // moldura: palavra de material na resposta, ou o PEDIDO de material do hóspede retomado por pronome ("Sure, I've
  // saved them for you here" depois de "pode mandar as fotos?"); as demais checagens já rodaram acima
  const guestFrame =
    GUEST_ASKS_MATERIAL.test(reg.guestTurn ?? "") && SHARE_MATERIAL_ANAPHOR.test(all);
  if (!SHARE_FRAME.test(all) && !guestFrame && words.length > 5) return false;
  // só detecta se HÁ data; sem "hoje" conhecido, qualquer âncora serve para reconhecer o formato
  return extractMentionedDates(text, reg.today ?? DATE_DETECTION_ANCHOR).length === 0;
}

/** As datas citadas na frase cabem em algum período de oferta da unidade? Sem data citada ⇒ basta haver período. */
function periodCompatible(
  periods: readonly UnitPeriod[],
  sentence: string,
  today: string | null,
): boolean {
  if (periods.length === 0) return false;
  if (!today) return true;
  const dates = extractMentionedDates(sentence, today);
  if (dates.length === 0) return true;
  return periods.some((p) => dates.every((d) => d >= p.checkin && d <= p.checkout));
}

export interface UnitCheckSummary {
  mentions: number;
  links: number;
  designations: number;
  names: number;
  offers: number;
  verified: number;
  historical: number;
  /** M7.5.85: citações sem oferta comprovadas só pelo número, com outro tipo ou sem tipo na fonte. */
  citedByNumber: number;
  unverified: number;
  notOfferable: number;
  linkMismatch: number;
  ambiguous: number;
  /** Link oficial do próprio anúncio compartilhado sem oferta (identidade N1, sem exigir N3). */
  primaryLinkShared: number;
  /** Nomes compostos em frase de hospedagem sem moldura (resíduo L1/L2/L4 medido, nunca bloqueado). */
  residual: number;
  /**
   * M7.1 F1 (15/12/2026, caso Rogério/Studio 3): ofertas (nome em moldura de oferta ou link de anúncio) VERIFICADAS de
   * unidade que veio do `query_portfolio` entregue nesta tentativa, com período compatível (N3). É a prova que o
   * validador semântico aceita como alternativa fundamentada e como disponibilidade verificada.
   */
  portfolioOffers: number;
}

export interface UnitCheckResult {
  blocks: UnitBlock[];
  summary: UnitCheckSummary;
  /** Formas canônicas recusadas: SÓ em memória (hash na auditoria), nunca na auditoria nem no prompt. */
  rejected: string[];
  /**
   * M7.5.60: nomes acusados só porque a leitura por palavra achou que são acomodação, quando `text_unit_unverified` não
   * tem nenhum outro motivo. Vazio ⇒ nada a reler. Mesma regra de memória de `rejected`.
   */
  suspects: { form: string; offer: boolean }[];
}

const emptySummary = (): UnitCheckSummary => ({
  mentions: 0,
  links: 0,
  designations: 0,
  names: 0,
  offers: 0,
  verified: 0,
  historical: 0,
  citedByNumber: 0,
  unverified: 0,
  notOfferable: 0,
  linkMismatch: 0,
  ambiguous: 0,
  primaryLinkShared: 0,
  residual: 0,
  portfolioOffers: 0,
});

const fromPortfolioTool = (e: UnitRegistryEntry) =>
  e.offerPeriods.length > 0 && e.sources.some((x) => x.kind === "portfolio_tool");

/**
 * Confere o texto da resposta contra o registro do turno. Pura. Registro ausente ⇒ nada a conferir (o chamador da
 * cadeia sempre monta um; validações isoladas antigas seguem como antes).
 */
export function checkUnitMentions(
  text: string,
  reg: TurnUnitRegistry | null | undefined,
  /** M7.5.85: a resposta não traz valor, disponibilidade nem acesso, então o número basta para a citação sem oferta. */
  opts: { numberProves?: boolean } = {},
): UnitCheckResult {
  const summary = emptySummary();
  const blocks: UnitBlock[] = [];
  const rejected: string[] = [];
  const suspects: UnitCheckResult["suspects"] = [];
  let unproven = false;
  if (!reg || !text || !text.trim()) return { blocks, summary, rejected, suspects };
  const add = (b: UnitBlock, form: string) => {
    if (!blocks.includes(b)) blocks.push(b);
    if (!rejected.includes(form)) rejected.push(form);
  };
  const { mentions, residual } = extractUnitMentions(text, reg);
  summary.residual = residual;
  const sentences = splitSentences(text);
  const resolved = new Map<UnitMention, Resolution>();
  for (const m of mentions) {
    summary.mentions += 1;
    if (m.kind === "link") summary.links += 1;
    else if (m.kind === "designation") summary.designations += 1;
    else summary.names += 1;
    if (m.offer) summary.offers += 1;
    const r = resolveMention(m, reg);
    resolved.set(m, r);
    const sentence = sentences[m.sentence]?.text ?? "";
    if (m.kind === "link") {
      if (!m.roomsId || r.status !== "unique") {
        summary.linkMismatch += 1;
        add("text_unit_link_mismatch", m.form);
      } else if (r.entry.primary && primaryLinkShareOnly(m.form, text, reg)) {
        // Link oficial do PRÓPRIO anúncio só compartilhado (Dossiê `link_do_anuncio`, público "P": "a IA pode enviar
        // quando alguém pedir fotos ou quiser ver o anúncio"): link idêntico ao do Dossiê e resposta sem oferta,
        // disponibilidade, convite, período nem data (ver `primaryLinkShareOnly`). Não exige N3. Nunca vale para
        // alternativas (todo link de alternativa continua sendo oferta).
        summary.primaryLinkShared += 1;
        summary.verified += 1;
      } else if (!periodCompatible(r.entry.offerPeriods, sentence, reg.today)) {
        summary.notOfferable += 1;
        add("text_unit_not_offerable", m.form);
      } else {
        summary.verified += 1;
        if (fromPortfolioTool(r.entry)) summary.portfolioOffers += 1;
      }
      continue;
    }
    if (r.status === "ambiguous") {
      summary.ambiguous += 1;
      // todas as que casam são unidades reais desta conta: citar pode; oferecer exige saber qual
      if (!m.offer) {
        summary.verified += 1;
        continue;
      }
      summary.unverified += 1;
      unproven = true;
      add("text_unit_unverified", m.form);
      continue;
    }
    if (r.status === "none") {
      if (!m.offer && writtenIn(m, reg.historyTexts)) {
        summary.historical += 1;
        continue;
      }
      if (!m.offer && writtenIn(m, reg.sourceTexts ?? [])) {
        summary.verified += 1;
        continue;
      }
      if (opts.numberProves && !m.offer && m.kind === "designation" && numberProven(m, reg)) {
        summary.citedByNumber += 1;
        continue;
      }
      summary.unverified += 1;
      // número de unidade que não está em fonte nenhuma e oferta de hospedagem são fato; nome próprio pode ser de
      // outra coisa (passeio, restaurante, prédio), e isso quem sabe é a IA
      if (m.kind !== "designation" && (!m.offer || m.loose))
        suspects.push({ form: m.form, offer: m.offer });
      else unproven = true;
      add("text_unit_unverified", m.form);
      continue;
    }
    if (m.offer && !periodCompatible(r.entry.offerPeriods, sentence, reg.today)) {
      summary.notOfferable += 1;
      add("text_unit_not_offerable", m.form);
      continue;
    }
    summary.verified += 1;
    if (m.offer && fromPortfolioTool(r.entry)) summary.portfolioOffers += 1;
  }
  // link e nome lado a lado: o link tem de ser do anúncio da unidade citada logo antes (ou logo depois) dele
  for (const l of mentions) {
    if (l.kind !== "link") continue;
    const lr = resolved.get(l);
    if (!lr || lr.status !== "unique") continue;
    const peers = mentions.filter(
      (x) => x.kind !== "link" && x.sentence === l.sentence && resolved.get(x)?.status === "unique",
    );
    const before = peers.filter((x) => x.end <= l.at).sort((a, b) => b.end - a.end)[0];
    const after = peers.filter((x) => x.at >= l.end).sort((a, b) => a.at - b.at)[0];
    const near = before ?? after;
    if (near && (resolved.get(near) as { entry: UnitRegistryEntry }).entry !== lr.entry) {
      summary.linkMismatch += 1;
      add("text_unit_link_mismatch", l.form);
    }
  }
  return { blocks, summary, rejected, suspects: unproven ? [] : suspects };
}

/**
 * Etapa 2.1A × 2.1B — o texto cita alguma unidade que NÃO é, comprovadamente, o imóvel do turno? Usada pela condição 4
 * da reconciliação, EM ADIÇÃO à regra léxica original (nunca no lugar dela). Mais estrita que o validador: conta também
 * núcleo ambíguo + nome ("Casa da Praia") fora de moldura. Pura.
 */
export function mentionsNonPrimaryUnit(text: string, reg: TurnUnitRegistry): boolean {
  if (!text || !text.trim()) return false;
  const primary = reg.entries.find((e) => e.primary) ?? null;
  const isPrimary = (m: UnitMention) => {
    const r = resolveMention(m, reg);
    return r.status === "unique" && r.entry === primary;
  };
  const { mentions } = extractUnitMentions(text, reg);
  if (mentions.some((m) => !isPrimary(m))) return true;
  // núcleo ambíguo (studio, casa, vila, residencial…) + nome com maiúscula, em qualquer frase
  for (const s of splitSentences(text)) {
    for (const span of nameSpans(s.text)) {
      const first = normalizeUnitName(span.tokens[0] ?? "").split(" ")[0] ?? "";
      const before =
        foldText(s.text.slice(0, span.start))
          .trim()
          .split(/\s+/)
          .pop()
          ?.replace(/[^a-z]/g, "") ?? "";
      const looseHead = [
        "studio",
        "estudio",
        "casa",
        "vila",
        "villa",
        "residencial",
        "chacara",
        "sitio",
        "suite",
        "cabana",
        "house",
      ];
      const inside = looseHead.includes(first) && span.tokens.length >= 2;
      if (!inside && !looseHead.includes(before)) continue;
      const m: UnitMention = {
        kind: "head_name",
        form: normalizeUnitName(inside ? span.text : `${before} ${span.text}`),
        sentence: 0,
        at: 0,
        end: 0,
        offer: false,
      };
      if (!isPrimary(m)) return true;
    }
  }
  return false;
}
