/**
 * M7.5.61 · CONFERÊNCIA DE SEGREDO POR FATO (PURO).
 *
 * O que decide é o valor estar cadastrado, nunca a frase em volta. Exceção confinada à B1, como a da M7.5.32: só
 * `credentials.server.ts` usa este módulo, e só o texto limpo sai de lá. Número que faz parte de um fato maior (data,
 * dinheiro, telefone, endereço, nome da unidade) fica; a decisão é por OCORRÊNCIA: um fato não libera o resto do texto.
 */
import { SECRET_MARKER, normalizeForScan } from "@/lib/guest-ai/secret-scrub";
import { noAccent, numWord, type Cls } from "./arrival-instruction-sanitize";

/** Abaixo disto, só conta quando a mensagem inteira é o valor. */
const MIN_LENGTH = 4;
/** Algarismos que precisam sobrar, fora os valores cadastrados, para um número longo ser outro número. */
const MIN_OTHER_DIGITS = 4;

interface Span {
  start: number;
  end: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const flat = (s: string) =>
  normalizeForScan(s)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const digits = (s: string) => s.replace(/\D/g, "");

/** Nomes de mês e de moeda como o próprio idioma os escreve (dados do ICU, não lista nossa). */
const LOCALES = ["pt-BR", "es", "en"];
const alternation = (names: string[]) =>
  [
    ...new Set(
      names.flatMap((n) => [n, noAccent(n)]).map((n) => n.toLowerCase().replace(/\.$/, "")),
    ),
  ]
    .sort((a, b) => b.length - a.length)
    .map(escapeRe)
    .join("|");
const MONTHS = alternation(
  LOCALES.flatMap((l) =>
    (["long", "short"] as const).flatMap((month) =>
      Array.from({ length: 12 }, (_, m) =>
        new Intl.DateTimeFormat(l, { month, timeZone: "UTC" }).format(Date.UTC(2026, m, 15)),
      ),
    ),
  ),
);
const CURRENCIES = alternation(
  LOCALES.flatMap((l) =>
    ["BRL", "USD", "EUR", "ARS", "PYG"].flatMap((currency) =>
      new Intl.NumberFormat(l, { style: "currency", currency, currencyDisplay: "name" })
        .formatToParts(2)
        .filter((p) => p.type === "currency")
        .flatMap((p) => [p.value, p.value.split(" ")[0]!]),
    ),
  ),
);

const DAY = "(?:0?[1-9]|[12]\\d|3[01])";
const MONTH = "(?:0?[1-9]|1[0-2])";
/** Formas que são um fato completo por si. */
const FACT_FORMS = [
  /\bhttps?:\/\/[^\s<>"'`)\]]+/giu,
  new RegExp(`(?<!\\d)\\d{4}-${MONTH}-${DAY}(?!\\d)`, "gu"),
  new RegExp(`(?<![\\d/])${DAY}\\/${MONTH}(?:\\/(?:\\d{4}|\\d{2}))?(?![\\d/])`, "gu"),
  new RegExp(`(?<!\\d)${DAY}([.-])${MONTH}\\1(?:\\d{4}|\\d{2})(?!\\d)`, "gu"),
  new RegExp(
    `(?<!\\d)${DAY}[ºª°]?\\s+(?:de\\s+)?(?:${MONTHS})(?!\\p{L})\\.?(?:,?\\s+(?:de\\s+|del\\s+)?\\d{4}(?!\\d))?`,
    "giu",
  ),
  new RegExp(
    `(?<!\\p{L})(?:${MONTHS})(?!\\p{L})\\.?(?:\\s+${DAY},)?(?:\\s+(?:de\\s+|del\\s+)?|\\/)\\d{4}(?!\\d)`,
    "giu",
  ),
  /(?<!\d)(?:[01]?\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?|\s?h(?:[0-5]\d)?)(?![\p{L}\d])/giu,
  /(?:\p{Sc}|(?<!\p{L})(?:BRL|USD|EUR))\s?\d+(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?(?!\d)/gu,
  /(?<!\d)\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)|(?<!\d)\d+,\d{2}(?!\d)/gu,
];
/** Número longo escrito como um só: telefone (com ou sem país e DDD), CEP, CPF, CNPJ. Só é outro número se sobrar algarismo. */
const LONG_NUMBERS = [
  /(?<![\p{L}\d])(?:\+?\d{1,3}[\s.-]?)?\(?\d{2}\)?[\s.-]?(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}(?![\p{L}\d])/gu,
  /(?<![\p{L}\d])\d+(?:[.\-/]\d+)+(?![\p{L}\d])/gu,
];
const MONEY_AFTER = new RegExp(`^\\s*(?:de\\s+)?(?:${CURRENCIES})(?!\\p{L})`, "iu");

/** Grandeza física logo depois do número: nomes do ICU e símbolos que ele não traz. */
const UNITS = alternation(
  LOCALES.flatMap((l) =>
    [
      "meter",
      "kilometer",
      "liter",
      "milliliter",
      "gram",
      "kilogram",
      "megabit",
      "gigabyte",
    ].flatMap((unit) =>
      (["long", "short"] as const).flatMap((unitDisplay) =>
        [1, 2].flatMap((n) =>
          new Intl.NumberFormat(l, { style: "unit", unit, unitDisplay })
            .formatToParts(n)
            .filter((p) => p.type === "unit")
            .map((p) => p.value),
        ),
      ),
    ),
  ).concat(["m²", "W", "kW", "VA", "Hz", "mAh", "BTU", "BTUs", "Mbps"]),
);
const UNIT_AFTER = new RegExp(`^\\s?(?:${UNITS})(?![\\p{L}\\d])`, "iu");
/** Número inteiro com tamanho de código. */
const CODE_SIZED = /(?<!\d|\d[.,])\d{4,8}(?!\d|[.,]\d)/gu;

function spansOf(re: RegExp, text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(re)) out.push({ start: m.index!, end: m.index! + m[0].length });
  return out;
}

/** Valor com ou sem separador entre os caracteres, sem diferenciar caixa. */
function valuePattern(value: string): RegExp {
  const chars = [...value].map(escapeRe);
  if (/^\d+$/.test(value))
    // código de reserva ou de voo (letra maiúscula colada) é outro dado
    return new RegExp(
      `(?<![\\d\\p{Lu}])(?:${chars.join("[\\s.\\-_/*]{0,3}")}|${chars.join("\\s*,\\s*")})(?![\\d\\p{L}])`,
      "gu",
    );
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${chars.join("[\\s.\\-_/*]{0,3}")}(?![\\p{L}\\p{N}])`,
    "giu",
  );
}

/** Valor sem algarismo: só escrito igual, sem separadores no meio. */
const writtenPattern = (value: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(value)}(?![\\p{L}\\p{N}])`, "giu");

interface Chunk extends Span {
  digits: string;
  spoken: boolean;
}

/** Números do texto em ordem, cada um com os algarismos que representa ("quarenta e oito" = 48; "meia" = 6). */
function numberChunks(text: string): Chunk[] {
  const toks = [...text.matchAll(/\p{L}+|\d+/gu)].map((m) => ({
    w: noAccent(m[0]),
    start: m.index!,
    end: m.index! + m[0].length,
  }));
  const out: Chunk[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    if (/^\d+$/.test(t.w)) {
      out.push({ ...t, digits: t.w, spoken: false });
      continue;
    }
    if (t.w === "meia") {
      out.push({ ...t, digits: "6", spoken: true });
      continue;
    }
    const first = numWord(t.w);
    if (!first) continue;
    let val = first.v;
    let last: Cls = first.cls;
    let end = t.end;
    for (;;) {
      const hasE = toks[i + 1]?.w === "e";
      const next = toks[i + (hasE ? 2 : 1)];
      const nw =
        next && /^[\s-]*$/u.test(text.slice(end, next.start).replace(/\be\b/iu, ""))
          ? numWord(next.w)
          : null;
      if (!nw) break;
      const joins =
        (last === "m" && nw.cls !== "m") ||
        (nw.cls === "m" && last !== "m" && !hasE && val < 1000) ||
        (hasE &&
          ((last === "c" && nw.cls !== "c" && nw.cls !== "m") || (last === "d" && nw.cls === "u")));
      if (!joins) break;
      val = nw.cls === "m" ? val * 1000 : val + nw.v;
      last = nw.cls;
      end = next!.end;
      i += hasE ? 2 : 1;
    }
    out.push({ start: t.start, end, digits: String(val), spoken: true });
  }
  return out;
}

/** Quatro ou mais algarismos ditos ou escritos um a um. Enumeração crescente ("1, 2, 3 e 4") é lista, não código. */
function digitByDigit(text: string, chunks: readonly Chunk[]): boolean {
  let run: Chunk[] = [];
  const isCode = () => {
    if (run.length < MIN_LENGTH) return false;
    const listed = run.every(
      (c, i) =>
        i === 0 ||
        (Number(c.digits) > Number(run[i - 1]!.digits) &&
          /,|\be\b/iu.test(text.slice(run[i - 1]!.end, c.start))),
    );
    return !listed;
  };
  for (const c of chunks) {
    const last = run.at(-1);
    const joined = last && /^[\s,.\-_/*]*(?:e\s+)?$/iu.test(text.slice(last.end, c.start));
    if (c.digits.length === 1 && joined) {
      run.push(c);
      continue;
    }
    if (isCode()) return true;
    run = c.digits.length === 1 ? [c] : [];
  }
  return isCode();
}

/** Valor dito por extenso, inteiro ou algarismo a algarismo, no todo ou em parte. */
function spokenSpans(text: string, chunks: readonly Chunk[], values: ReadonlySet<string>): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < chunks.length; i++) {
    let acc = "";
    let spoken = false;
    for (let j = i; j < chunks.length && acc.length < 16; j++) {
      if (
        j > i &&
        !/^[\s,.\-_/*]*(?:e\s+)?$/iu.test(text.slice(chunks[j - 1]!.end, chunks[j]!.start))
      )
        break;
      acc += chunks[j]!.digits;
      spoken ||= chunks[j]!.spoken;
      if (spoken && values.has(acc)) out.push({ start: chunks[i]!.start, end: chunks[j]!.end });
    }
  }
  return out;
}

export interface RegisteredFacts {
  /** Nomes das unidades e endereços: o número que faz parte deles fica. */
  names: readonly string[];
  addresses: readonly string[];
}

export interface RegisteredValueMatcher {
  /** Trechos do texto que são um valor cadastrado e não fazem parte de um fato maior. */
  find(text: string): Span[];
  /** Há número com tamanho de código que nenhum fato conhecido explica? Só para texto que ficaria guardado. */
  hasUnexplainedNumber(text: string): boolean;
}

export function createRegisteredValueMatcher(
  rawValues: readonly string[],
  facts: RegisteredFacts,
): RegisteredValueMatcher {
  const all = new Set<string>();
  const written = new Set<string>();
  for (const raw of rawValues) {
    const whole = flat(raw);
    if (!whole) continue;
    // sem algarismo, só escrito igual: com separadores soltos, palavras comuns seriam apagadas
    if (whole.length >= MIN_LENGTH && !/\d/.test(whole)) {
      written.add(normalizeForScan(raw).trim());
      continue;
    }
    all.add(whole);
    // campo com o valor e um comentário: cada pedaço com algarismo também é valor
    for (const piece of raw.split(/[\s,;|/]+/u).map(flat))
      if (piece.length >= MIN_LENGTH && /\d/.test(piece)) all.add(piece);
  }
  const values = [...all].filter((v) => v.length >= MIN_LENGTH).sort((a, b) => b.length - a.length);
  const short = new Set([...all].filter((v) => v.length < MIN_LENGTH));
  const numeric = values.filter((v) => /^\d+$/.test(v));
  const numericSet = new Set(numeric);
  const patterns = [...values.map(valuePattern), ...[...written].map(writtenPattern)];
  const known = [
    ...facts.names.filter((n) => /\d/.test(n)).map((n) => n.trim()),
    // do nome e do endereço, cada número junto da palavra que o antecede
    ...[...facts.names, ...facts.addresses].flatMap((a) =>
      [...a.matchAll(/\p{L}{2,}[^\p{L}\d]{1,6}\d+/gu)].map((m) => m[0]),
    ),
  ].map(
    (x) =>
      new RegExp(
        `(?<![\\p{L}\\d])${normalizeForScan(x)
          .split(/[\s,.]+/u)
          .filter(Boolean)
          .map(escapeRe)
          .join("[\\s,.]+")}(?![\\p{L}\\d])`,
        "giu",
      ),
  );

  const otherNumber = (s: string) => {
    let rest = digits(s);
    for (const v of numeric) rest = rest.split(v).join("");
    return rest.length >= MIN_OTHER_DIGITS;
  };

  const view = (text: string) => {
    const v = text.replace(/\p{Nd}/gu, (d) => (d.length === 1 ? d.normalize("NFKC") : d));
    return v.length === text.length ? v : text;
  };
  const factsIn = (scan: string) =>
    [...FACT_FORMS, ...known]
      .flatMap((re) => spansOf(re, scan))
      .concat(
        LONG_NUMBERS.flatMap((re) => spansOf(re, scan)).filter((x) =>
          otherNumber(scan.slice(x.start, x.end)),
        ),
      );

  return {
    hasUnexplainedNumber(text) {
      const scan = view(text);
      if (digitByDigit(scan, numberChunks(scan))) return true;
      const factual = factsIn(scan);
      return spansOf(CODE_SIZED, scan).some((n) => {
        const after = scan.slice(n.end, n.end + 40);
        if (MONEY_AFTER.test(after) || UNIT_AFTER.test(after)) return false;
        return !factual.some((f) => f.start <= n.start && n.end <= f.end);
      });
    },
    find(text) {
      if (!all.size && !written.size) return [];
      const scan = view(text);
      if (short.has(flat(scan))) return [{ start: 0, end: text.length }];
      const hits = patterns.flatMap((re) => spansOf(re, scan));
      if (numeric.length) hits.push(...spokenSpans(scan, numberChunks(scan), numericSet));
      if (!hits.length) return [];
      const factual = factsIn(scan);
      const inFact = (h: Span) => {
        if (MONEY_AFTER.test(scan.slice(h.end, h.end + 40))) return true;
        for (let k = h.start; k < h.end; k++)
          if (/[\p{L}\d]/u.test(scan[k]!) && !factual.some((f) => f.start <= k && k < f.end))
            return false;
        return true;
      };
      const out: Span[] = [];
      for (const h of hits
        .filter((x) => !inFact(x))
        .sort((a, b) => a.start - b.start || b.end - a.end)) {
        const prev = out[out.length - 1];
        if (prev && h.start < prev.end) prev.end = Math.max(prev.end, h.end);
        else out.push({ ...h });
      }
      return out;
    },
  };
}

/** Troca os valores pelos marcadores numa sequência de textos lidos como um só (valor partido entre mensagens). */
export function scrubRegistered(
  matcher: RegisteredValueMatcher,
  textsIn: readonly string[],
  marker: string = SECRET_MARKER,
): { texts: string[]; found: number } {
  const clean = textsIn.map((t) => normalizeForScan(t));
  const joined = clean.join("\n");
  const spans = matcher.find(joined);
  if (!spans.length) return { texts: [...textsIn], found: 0 };
  let base = 0;
  const texts = clean.map((t, i) => {
    const from = base;
    base += t.length + 1;
    let out = "";
    let at = 0;
    for (const s of spans) {
      const a = Math.max(0, s.start - from);
      const b = Math.min(t.length, s.end - from);
      if (b <= a || !/[\p{L}\p{N}]/u.test(t.slice(a, b))) continue;
      out += t.slice(at, a) + marker;
      at = b;
    }
    return at === 0 && !out ? textsIn[i]! : out + t.slice(at);
  });
  return { texts, found: spans.length };
}
