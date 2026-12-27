/**
 * M7.6.4-D — VALIDADOR DE SAÍDA MONETÁRIA (puro, determinístico, sem IA, sem banco, sem rede).
 *
 * Não AUTORIZA nada: só confere se a resposta respeita as autorizações produzidas pelo código
 * (`AuthorizedValue`, contrato M7.6.4-C). Falha fechada: dúvida = bloqueia.
 * Está DESLIGADO por padrão: `validateDecision` só o chama quando `input.monetary` existe (ativação = etapa F,
 * com cartão do titular). Nenhum prompt, IA ou produção usa isto ainda.
 *
 * Método: (1) a resposta normalizada tem os trechos autorizados (frase do valor, verbatim) mascarados;
 * (2) o que sobra não pode conter menção monetária (símbolo/moeda, número por extenso, número com âncora
 * monetária), operação derivada (soma, total, multiplicação, desconto, fração, parcela), aproximação,
 * faixa, comparação, gratuidade, repasse/comissão; (3) valor dito pelo hóspede só com atribuição
 * ("você mencionou") e nunca confirmado.
 */
import {
  isConfirmedValue,
  isUsableIn,
  type AuthorizedValue,
  type GuestClaim,
  type UseContext,
} from "@/lib/authorized-values";

export type MonetaryInput = {
  authorized: ReadonlyArray<AuthorizedValue>;
  guestClaims: ReadonlyArray<GuestClaim>;
  /** Contexto do USO (imóvel, datas, reserva, relógio). O amountKind vem de cada valor. */
  useContext: UseContext;
};

export type MonetaryRule =
  | "input_invalid"
  | "R1_unauthorized_mention"
  | "R3_derived_operation"
  | "R5_range_or_comparison"
  | "R7_guest_claim_confirmed"
  | "R8_payout_or_platform_fee"
  | "R11_free_or_included_claim";

export type MonetaryReport = { ok: boolean; findings: MonetaryRule[] };

// ───────────────────────────── normalização do texto ─────────────────────────────

const strip = (s: string) =>
  s
    .normalize("NFKC")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const AUTH_TOKEN = " [[auth]] ";
const CLAIM_TOKEN = " [[claim]] ";
const NEUTRAL = " [[x]] ";

/** Datas, horários e sequências longas de dígitos (telefone, código) não são dinheiro. */
const MONEY_BEFORE = /(?:r\$|us\$|\$|€|usd|brl|eur)\s?$/;
const MONEY_WORD_BEFORE = new RegExp(
  `\\b(?:taxa|taxas|diaria|diarias|valor|valores|preco|precos|custo|custos|custa|custam|cobra|cobram|cobramos|cobrado|cobrada|cobranca|tarifa|tarifas|limpeza|pet|pets|caucao|deposito|pagar|pagamento|pago|saldo|reembolso|orcamento)\\b\\W+(?:\\w+\\W+){0,3}$`,
);
const isRealDayMonth = (d: string, m: string) => {
  const dd = Number(d);
  const mm = Number(m);
  return dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12;
};

/** Datas, horários e sequências longas de dígitos (telefone, código) não são dinheiro. */
function maskNonMoney(s: string): string {
  return s
    .replace(
      /\b(\d{1,2})([/.-])(\d{1,2})(?:[/.-]\d{2,4})?\b(?!\s?(?:reais|real|r\$))/g,
      (m, d: string, sep: string, mo: string, off: number, all: string) => {
        const before = all.slice(Math.max(0, off - 40), off);
        // Fração "1/2 da taxa" nunca é data.
        if (/^\d\/\d$/.test(m) && /^\s?d[aeo]s?\b/.test(all.slice(off + m.length))) return m;
        // Precisa ser dia/mês reais; "1.50" ou "R$ 1.50" não são datas.
        if (!isRealDayMonth(d, mo)) return m;
        // Com ponto (ambíguo com decimal), moeda ou âncora monetária antes mantém o número como possível valor.
        if (sep === "." && (MONEY_BEFORE.test(before) || MONEY_WORD_BEFORE.test(before))) return m;
        if (MONEY_BEFORE.test(before)) return m;
        return NEUTRAL;
      },
    )
    .replace(/\b\d{1,2}\s?(?:h|hs|horas?)\s?\d{0,2}\b/g, NEUTRAL)
    .replace(/\b\d{1,2}:\d{2}\b/g, NEUTRAL)
    .replace(/\+?\d[\d\s().-]{8,}\d/g, (m) => (m.replace(/\D/g, "").length >= 8 ? NEUTRAL : m));
}

// ───────────────────────────── números ─────────────────────────────

const WORD_NUM = [
  "zero",
  "um",
  "uma",
  "dois",
  "duas",
  "tres",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "catorze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
  "cem",
  "cento",
  "duzentos",
  "duzentas",
  "trezentos",
  "trezentas",
  "quatrocentos",
  "quinhentos",
  "quinhentas",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
  "mil",
  "milhao",
  "milhoes",
  // inglês (valor por extenso em outro idioma continua valor)
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
  "hundred",
  "thousand",
  "million",
];
const WORD_VAL: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  catorze: 14,
  quatorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
};
const WORD_ALT = WORD_NUM.join("|");
const WORD_NUM_RE = new RegExp(`\\b(?:(?:${WORD_ALT})(?:\\s+e\\s+|\\s+)?)*(?:${WORD_ALT})\\b`, "g");

/** Valor inteiro (em unidades) de uma sequência por extenso; null se não conseguir ter certeza. */
export function wordsToInt(seq: string): number | null {
  const toks = seq.split(/\s+/).filter((t) => t && t !== "e");
  let total = 0;
  let cur = 0;
  for (const t of toks) {
    if (t === "mil") {
      total += (cur || 1) * 1000;
      cur = 0;
    } else if (t === "milhao" || t === "milhoes") {
      total += (cur || 1) * 1_000_000;
      cur = 0;
    } else if (t in WORD_VAL) cur += WORD_VAL[t];
    else return null;
  }
  const v = total + cur;
  return Number.isSafeInteger(v) ? v : null;
}

/** Centavos de um número escrito em dígitos ("1.234,50", "1234.5", "150", "1,5"). Ambíguo = null. */
export function digitsToCents(raw: string, mult = 1): number | null {
  let s = raw;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = Math.max(lastDot, lastComma);
    s = s.slice(0, dec).replace(/[.,]/g, "") + "." + s.slice(dec + 1);
  } else if (lastComma >= 0 || lastDot >= 0) {
    const i = Math.max(lastDot, lastComma);
    const frac = s.slice(i + 1);
    const only = s.split(/[.,]/).length === 2;
    if (only && frac.length <= 2) s = s.slice(0, i) + "." + frac;
    else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
    else return null;
  }
  const n = Number(s) * mult;
  if (!Number.isFinite(n) || n < 0) return null;
  const c = Math.round(n * 100);
  if (!Number.isSafeInteger(c) || Math.abs(n * 100 - c) > 1e-6) return null;
  return c;
}

// ───────────────────────────── menções ─────────────────────────────

type Currency = "BRL" | "USD" | "EUR" | "AMBIGUOUS";
type Mention = {
  start: number;
  end: number;
  cents: number | null;
  currency: Currency | null;
  articleOnly: boolean;
};

const CUR_BEFORE = /(r\$|us\$|\$|€|usd|brl|eur)\s?$/;
const CUR_AFTER = /^\s?(reais|real|dolares?|euros?|usd|brl|eur|r\$)(?![a-z])/;
function curOf(tok: string): Currency {
  if (tok === "r$" || tok === "brl" || tok === "real" || tok === "reais") return "BRL";
  if (tok === "us$" || tok === "usd" || tok.startsWith("dolar")) return "USD";
  if (tok === "€" || tok === "eur" || tok.startsWith("euro")) return "EUR";
  return "AMBIGUOUS";
}

const ANCHORS = new Set(
  "taxa taxas diaria diarias valor valores preco precos custo custos custa custam cobra cobram cobramos cobrado cobrada cobranca tarifa tarifas limpeza pet pets caucao deposito pagar pagamento pago saldo reembolso orcamento tarifario diaria".split(
    " ",
  ),
);
const ID_BEFORE = new Set(
  "quarto studio apto apt apartamento ap unidade casa bloco numero n no codigo pin senha telefone whatsapp ramal reserva andar vaga as das dia ate".split(
    " ",
  ),
);
const UNIT_AFTER = new Set(
  "h hs hora horas min minutos pessoas pessoa hospedes hospede camas cama quartos noites noite dias dia anos ano m2 m metros km vagas andar banheiros suites estrelas pets animais criancas adultos pontos kg graus".split(
    " ",
  ),
);

const tokensBefore = (s: string, idx: number, n: number) =>
  s
    .slice(0, idx)
    .split(/[^a-z0-9$€]+/)
    .filter(Boolean)
    .slice(-n);
const tokensAfter = (s: string, idx: number, n: number) =>
  s
    .slice(idx)
    .split(/[^a-z0-9$€]+/)
    .filter(Boolean)
    .slice(0, n);
const clauseOf = (s: string, a: number, b: number) => {
  const l = Math.max(
    s.lastIndexOf(". ", a),
    s.lastIndexOf("; ", a),
    s.lastIndexOf("? ", a),
    s.lastIndexOf("! ", a),
    s.lastIndexOf("\n", a),
  );
  const rr = [
    s.indexOf(". ", b),
    s.indexOf("; ", b),
    s.indexOf("? ", b),
    s.indexOf("! ", b),
    s.indexOf("\n", b),
  ].filter((x) => x >= 0);
  return [l + 1, rr.length ? Math.min(...rr) : s.length] as const;
};

function findMentions(s: string): Mention[] {
  const out: Mention[] = [];
  const digit =
    /(?<![\w.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d+)?)(?:\s?(mil|k)\b)?(?![\d])/g;
  for (const m of s.matchAll(digit)) {
    const start = m.index as number;
    const end = start + m[0].length;
    const mult = m[2] ? 1000 : 1;
    out.push({ start, end, cents: digitsToCents(m[1], mult), currency: null, articleOnly: false });
  }
  for (const m of s.matchAll(WORD_NUM_RE)) {
    const start = m.index as number;
    const end = start + m[0].length;
    if (out.some((o) => start < o.end && end > o.start)) continue;
    const seq = m[0];
    const articleOnly = /^(?:um|uma)$/.test(seq);
    const v = wordsToInt(seq);
    out.push({ start, end, cents: v === null ? null : v * 100, currency: null, articleOnly });
  }
  const res: Mention[] = [];
  for (const o of out.sort((a, b) => a.start - b.start)) {
    const before = CUR_BEFORE.exec(s.slice(Math.max(0, o.start - 6), o.start));
    const after = CUR_AFTER.exec(s.slice(o.end, o.end + 12));
    const curTok = before?.[1] ?? after?.[1] ?? null;
    let currency: Currency | null = curTok ? curOf(curTok) : null;
    if (curTok === "$") currency = "AMBIGUOUS";
    const start = before ? o.start - before[0].length : o.start;
    const end = after ? o.end + after[0].length : o.end;
    let money = !!curTok;
    if (!money && !o.articleOnly) {
      const [a, b] = clauseOf(s, o.start, o.end);
      const prev = tokensBefore(s.slice(a), o.start - a, 5);
      const next = tokensAfter(s, o.end, 4).filter(
        (t, i) => i >= 0 && s.slice(o.end, b).includes(t),
      );
      const idBefore = prev.length > 0 && ID_BEFORE.has(prev[prev.length - 1]);
      const unitAfter = next.length > 0 && UNIT_AFTER.has(next[0]);
      const anchored =
        prev.slice(-4).some((t) => ANCHORS.has(t)) || next.slice(0, 4).some((t) => ANCHORS.has(t));
      money = anchored && !idBefore && !unitAfter;
    }
    if (money) res.push({ start, end, cents: o.cents, currency, articleOnly: false });
  }
  return res;
}

const readable = (text: string) => maskNonMoney(` ${strip(text)} `);

/** O texto cita algum valor em dinheiro? A mesma leitura do validador, sem autorizar nem recusar. */
export function citesAmount(text: string): boolean {
  return findMentions(readable(text)).length > 0;
}

/** Texto dobrado sem o que é valor, data, hora ou telefone: o número que sobra é só um número. */
export function withoutAmountsAndDates(text: string): string {
  let t = readable(text);
  for (const m of findMentions(t).reverse()) t = t.slice(0, m.start) + NEUTRAL + t.slice(m.end);
  return t;
}

// ───────────────────────────── regras de linguagem ─────────────────────────────

const MONEY_ANCHOR_RE = new RegExp(`\\b(?:${[...ANCHORS].join("|")})\\b`);
const hasMoneySignal = (sentence: string) =>
  sentence.includes("[[auth]]") ||
  sentence.includes("[[claim]]") ||
  /\b(?:r\$|us\$|\$|€|reais|real|dolares?|euros?)/.test(sentence) ||
  MONEY_ANCHOR_RE.test(sentence);

const DERIVED =
  /\b(?:total|totaliza\w*|soma|somad\w*|somando|somar|tudo junto|ficaria|ficam|ficar[aã]o|multiplic\w*|vezes|descont\w*|dobro|triplo|quadruplo|quintuplo|arredond\w*|convert\w*|conversao|equivalen\w*|cambio|cotacao|subtra\w*|diminu\w*|reduz\w*|reduc\w*|aument\w*|abat\w*|deduz\w*|deduc\w*|adicion\w*|acresc\w*|por cento|parcel\w*|dividid\w*|dividir|rateio|rateado|acrescid\w*|acrescent\w*|incluindo|mais a taxa|mais as taxas)\b|%|\b(?:mais|menos)\s+(?:\[\[auth\]\]|\d)|\bx\s?\d|\d\s?x\b|\bmetade (?:d[aeo]s? )?(?:taxa|valor|preco|diaria)|\bmeio real\b|\bmeia diaria\b|\bum quarto d[aeo] (?:valor|taxa|preco|diaria)|\b\d\/\d\b/;
const STRONG_DERIVED =
  /\b(?:dobro|triplo|quadruplo|quintuplo|arredond\w*|convert\w*|conversao|cambio|parcel\w*|dividid\w*|rateio|rateado|descont\w*|metade|multiplic\w*)\b|%/;
const GRATIS =
  /\b(?:gratis|gratuit[oa]s?|sem custo|sem taxa|sem cobranca|cortesia|taxa inclus[ao]|inclus[ao] no preco|nao cobramos|nao cobra|isent[oa]s?|cobranca dispensada|de graca)\b/;
const PAYOUT =
  /\b(?:repasse|comissao|payout|liquido|taxa de servico|imposto|impostos|iss|tributo)\b/;
const COMPARE =
  /\b(?:mais barat[oa]|mais car[oa]|menos que|mais que|abaixo de|acima de|em torno de|aproximadamente|quase|no maximo|no minimo|a partir de|desde|cerca de|uns|umas|por volta de|na faixa de|entre)\b/;
const RANGE_CONNECT = /\b(?:entre|de)\b[^.]{0,40}\b(?:e|ate|a)\b/;
const CLAIM_ATTR =
  /\bvoce (?:mencionou|citou|disse|falou|comentou|informou)(?: que)?(?: o valor de| um valor de| de)?\s*$/;
const CONFIRMING =
  /\b(?:confirmo|isso mesmo|exato|correto|certo|exatamente|combinado|esse e o valor|esse valor mesmo)\b/;

function sentencesOf(s: string): string[] {
  return s
    .split(/[.!?;\n]+(?=\s|$)/)
    .map((x) => x.trim())
    .filter(Boolean);
}

// ───────────────────────────── API ─────────────────────────────

const isValidInput = (m: unknown): m is MonetaryInput => {
  if (!m || typeof m !== "object") return false;
  const x = m as Partial<MonetaryInput>;
  if (!Array.isArray(x.authorized) || !Array.isArray(x.guestClaims)) return false;
  if (!x.useContext || typeof x.useContext !== "object") return false;
  if (typeof x.useContext.propertyId !== "string" || !x.useContext.propertyId) return false;
  if (!(x.useContext.now instanceof Date) || !Number.isFinite(x.useContext.now.getTime()))
    return false;
  if (!x.authorized.every((a) => isConfirmedValue(a))) return false;
  if (!x.guestClaims.every((c) => c && (c as GuestClaim).kind === "guest_claim")) return false;
  return true;
};

export function validateMonetaryOutput(args: { reply: string; monetary: unknown }): MonetaryReport {
  const findings = new Set<MonetaryRule>();
  const fail = (r: MonetaryRule) => findings.add(r);
  if (!isValidInput(args.monetary)) return { ok: false, findings: ["input_invalid"] };
  const { authorized, guestClaims, useContext } = args.monetary;
  if (typeof args.reply !== "string") return { ok: false, findings: ["input_invalid"] };

  // 1) Só valores AINDA utilizáveis neste contexto têm frase autorizada.
  const phrases = authorized
    .filter((v) => isUsableIn(v, { ...useContext, amountKind: v.amountKind }))
    .map((v) => strip(v.phrase))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  let text = ` ${strip(args.reply)} `;
  text = maskNonMoney(text);
  for (const p of phrases) {
    let i = text.indexOf(p);
    while (i >= 0) {
      const after = text.slice(i + p.length, i + p.length + 1);
      const before = text.slice(i - 1, i);
      if (!/[a-z0-9]/.test(after) && !/[a-z0-9$]/.test(before)) {
        text = text.slice(0, i) + AUTH_TOKEN + text.slice(i + p.length);
        i = text.indexOf(p, i + AUTH_TOKEN.length);
      } else i = text.indexOf(p, i + 1);
    }
  }

  // 2) Menções que sobram: só como valor do HÓSPEDE, atribuído e não confirmado.
  const claimCents = new Set(
    guestClaims
      .map((c) => (c.amount ? digitsToCents(c.amount) : null))
      .filter((c): c is number => c !== null),
  );
  const mentions = findMentions(text);
  for (const m of [...mentions].reverse()) {
    const attributed = CLAIM_ATTR.test(text.slice(Math.max(0, m.start - 60), m.start));
    const matches = m.cents !== null && claimCents.has(m.cents) && m.currency !== "AMBIGUOUS";
    if (attributed && matches) {
      const [a, b] = clauseOf(text, m.start, m.end);
      if (CONFIRMING.test(text.slice(a, b))) fail("R7_guest_claim_confirmed");
      text = text.slice(0, m.start) + CLAIM_TOKEN + text.slice(m.end);
    } else fail("R1_unauthorized_mention");
  }

  // 3) Linguagem monetária sem número (sobre o que restou, com as frases autorizadas mascaradas).
  // Operação derivada em outra frase da MESMA resposta que cita valor (ex.: "o dobro disso"): vale o vocabulário forte.
  const replyHasMoney = sentencesOf(text).some(hasMoneySignal);
  for (const sent of sentencesOf(text)) {
    const signal = hasMoneySignal(sent);
    if (!signal && replyHasMoney && STRONG_DERIVED.test(sent)) fail("R3_derived_operation");
    if (GRATIS.test(sent)) fail("R11_free_or_included_claim");
    if (PAYOUT.test(sent)) fail("R8_payout_or_platform_fee");
    if (!signal) continue;
    if (DERIVED.test(sent)) fail("R3_derived_operation");
    if (
      COMPARE.test(sent) &&
      (/\[\[(?:auth|claim)\]\]/.test(sent) || /\d/.test(sent) || MONEY_ANCHOR_RE.test(sent))
    )
      fail("R5_range_or_comparison");
    if (RANGE_CONNECT.test(sent) && (sent.match(/\[\[(?:auth|claim)\]\]/g)?.length ?? 0) >= 2)
      fail("R5_range_or_comparison");
  }
  return { ok: findings.size === 0, findings: [...findings] };
}
