/**
 * M7.5.32 (parte 2) · INSTRUÇÃO DE ENTRADA SEM SENHA (PURO).
 *
 * Titular (25/12/2026): a IA lê a instrução cadastrada da porta e do portão e conduz o hóspede com ela, mesmo sem
 * código; a senha continua só pelo marcador e na janela de 24 h (D9). Parecer do GPT (25/12): exceção NOMINAL à B1,
 * confinada a `credentials.server.ts`; falha fechada; remoção por IGUALDADE de todos os códigos reais do imóvel além do
 * filtro por estrutura; sem prova de que nada sobrou, o texto inteiro é retido (e a equipe é consultada pelo roteiro).
 *
 * Este módulo é puro: recebe o texto e os códigos reais, devolve só o texto higienizado ou o motivo da retenção. Nunca
 * devolve, registra nem lança com o texto original, e nunca guarda nenhum código fora da chamada.
 */
import { SECRET_MARKER, SECRET_SCRUBBER, normalizeForScan, type ScrubResult } from "@/lib/guest-ai/secret-scrub";

export type ArrivalInstructionWithheldReason = "empty" | "ambiguous" | "blocked" | "spelled_number" | "code_left" | "unknown_code" | "scattered_digits" | "error";
export type ArrivalInstructionResult = { status: "ok"; text: string; /** frase com possível senha ficou de fora (M7.5.62) */ partial?: true } | { status: "withheld"; reason: ArrivalInstructionWithheldReason };

export const ARRIVAL_INSTRUCTION_MAX_CHARS = 3_000;
/** Código real abaixo disto não é removido por igualdade (evita apagar palavra comum); o filtro por estrutura cobre. */
const MIN_CODE_LENGTH = 3;

const LABEL = "senha|c[oó]digo|pin\\b|teclado|cofre|cadeado|fechadura|lockbox|porta|port[aã]o";
const NUM_WORD = "zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez";
// número por extenso perto de rótulo de acesso (nas duas ordens) ⇒ ambíguo (parecer do GPT, condição ii)
const SPELLED_NEAR_LABEL = new RegExp(`(?:${LABEL}).{0,60}\\b(?:${NUM_WORD})\\b.{0,20}\\b(?:${NUM_WORD})\\b|\\b(?:${NUM_WORD})\\b.{0,20}\\b(?:${NUM_WORD})\\b.{0,60}(?:${LABEL})`, "i");

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const alnum = (s: string) => normalizeForScan(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Regex que acha o código com ou sem separadores entre os caracteres ("0 8 2 2", "08-22"), sem diferenciar caixa. */
function codePattern(code: string): RegExp | null {
  const chars = [...normalizeForScan(code).replace(/[^\p{L}\p{N}]/gu, "")];
  if (chars.length < MIN_CODE_LENGTH) return null;
  return new RegExp(chars.map(escapeRe).join("[\\s.\\-_/]*"), "giu");
}

// ---- Presunção de retenção (parecer do GPT de 25/12/2026, PR 724, rodadas 1 e 2): depois da remoção dos códigos
// conhecidos, o texto INTEIRO é medido (não por frase). Tira só os contextos inofensivos, delimitados e colados ao
// número (horário, unidade, andar, telefone), soma os algarismos e as palavras numéricas que sobraram (3 ou mais
// retêm), retém token que mistura letra e dígito, letras/algarismos soltos em sequência e rótulo de senha que não
// seja seguido pelo marcador de removido. Reter demais é aceitável: vira pergunta à equipe.
const UNIT_WORDS = /^(?:apartamento|apto|apt|ap|bloco|andar|torre|n[ºo°]|numero|número)$/iu;
const PHONE_WORDS = /^(?:tel|telefone|fone|whatsapp|zap|celular|cel|ligue|contato)$/iu;
const TIME_TOKEN = /^(?:(?:[01]?\d|2[0-3]):[0-5]\d|(?:[01]?\d|2[0-3])h(?:[0-5]\d)?)$/iu;
const MEASURE_TOKEN = /^\d{1,3}(?:km|m|kg|w|v|min|cm|mm|%|l)$/iu;
const ORDINAL_TOKEN = /^\d{1,3}[ºª°]$/u;
const LABEL_RE = /(?<![\p{L}\p{N}])(?:senha|codigo|código|combinacao|combinação|pin|passcode|password)(?![\p{L}\p{N}])/giu;
const LABEL_FILLER = new Set(["da", "de", "do", "das", "dos", "porta", "portao", "portão", "cofre", "fechadura", "acesso", "entrada", "e", "é", "eh", "sera", "será", "sao", "são", "fica", "esta", "está", "igual", "a", "o", "numero", "número", "nova", "novo", "geral", "temporaria", "temporária"]);
/** Só localizam a senha ("a senha do cofre…"); qualquer outra ligação pode estar atribuindo um valor. */
const PLACE_FILLER = new Set(["da", "de", "do", "das", "dos", "porta", "portao", "portão", "cofre", "fechadura", "acesso", "entrada"]);
const MIN_SPOKEN_WORDS = 4;
/** Verbo de teclado: na mesma frase, "um/uma/meia/meio" contam como algarismo e horário vira número digitado. */
const KEY_VERBS = new Set(["digite", "digitar", "tecle", "teclar", "aperte", "apertar", "pressione", "pressionar", "insira", "inserir", "informe", "marque", "toque"]);
export const noAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/gu, "").toLowerCase();
const NW_UNIT: Record<string, number> = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const NW_TEEN: Record<string, number> = { dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const NW_TENS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const NW_HUND: Record<string, number> = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };
export type Cls = "u" | "t" | "d" | "c" | "m";
export const numWord = (w: string): { cls: Cls; v: number } | null =>
  w in NW_UNIT ? { cls: "u", v: NW_UNIT[w]! } : w in NW_TEEN ? { cls: "t", v: NW_TEEN[w]! } : w in NW_TENS ? { cls: "d", v: NW_TENS[w]! } : w in NW_HUND ? { cls: "c", v: NW_HUND[w]! } : w === "mil" ? { cls: "m", v: 1000 } : null;

const bareTok = (t: string) => t.replace(/^[^\p{L}\p{N}*#]+|[^\p{L}\p{N}*#]+$/gu, "");
const digitsIn = (t: string) => (t.match(/\p{N}/gu) ?? []).length;
const hasLetter = (t: string) => /\p{L}/u.test(t);

/**
 * A frase só FALA da senha ("a senha precisa estar alinhada ao centro") sem dizer qual é? Filtro conservador, não prova
 * (parecer de 26/12/2026): sem algarismo, número por extenso, aspas nem palavra toda em maiúsculas; e, depois do rótulo,
 * nada que atribua valor e pelo menos quatro palavras seguidas (uma vírgula colada ao rótulo encerra a menção a ele).
 */
function onlyMentionsSecret(sentence: string): boolean {
  if (/[\p{N}"“”'‘’«»`*#]/u.test(sentence)) return false;
  const words = sentence.split(/\s+/u).map(bareTok).filter(Boolean);
  if (words.some((w) => numWord(noAccent(w)) !== null || (w.length > 1 && w === w.toUpperCase()))) return false;
  for (const m of sentence.matchAll(LABEL_RE)) {
    let rest = sentence.slice((m.index ?? 0) + m[0].length).toLowerCase();
    for (let k = 0; k < 4; k++) {
      const w = /^\s+([\p{L}]+)/u.exec(rest);
      if (!w || !PLACE_FILLER.has(w[1]!)) break;
      rest = rest.slice(w[0].length);
    }
    rest = rest.replace(/^,(?=\s)/u, "");
    if (!/^\s+\p{L}/u.test(rest)) return false;
    if (LABEL_FILLER.has(/^\s+([\p{L}]+)/u.exec(rest)![1]!)) return false;
    const run = rest.split(/[^\p{L}\s]|\se\s/u)[0]!.trim().split(/\s+/u);
    if (run.length < MIN_SPOKEN_WORDS) return false;
  }
  return true;
}

const splitSentences = (text: string): string[] => text.split(/(?<=[.!?;])\s+|\n+/u).map((x) => x.trim()).filter(Boolean);

/** Tira as frases em que um rótulo de senha pode estar dizendo o valor; o resto segue para a medição do texto inteiro. */
function withoutSecretSentences(text: string): { text: string; dropped: boolean } {
  const all = splitSentences(text);
  const kept = all.filter((x) => labelsFollowedByMarker(x) || onlyMentionsSecret(x));
  return { text: kept.join("\n"), dropped: kept.length < all.length };
}

export type ArrivalRetention = "unknown_code" | "scattered_digits";

/** Rótulo de senha: logo depois dele tem de vir o marcador de removido (marcador em outra parte não vale). */
function labelsFollowedByMarker(text: string): boolean {
  const low = text.toLowerCase();
  const marker = SECRET_MARKER.toLowerCase();
  for (const m of low.matchAll(LABEL_RE)) {
    let rest = low.slice((m.index ?? 0) + m[0].length);
    for (let k = 0; k < 5; k++) {
      rest = rest.replace(/^[\s:=\-–—,]+/u, "");
      if (rest.startsWith(marker)) break;
      const w = rest.match(/^[\p{L}]+/u)?.[0];
      if (!w || !LABEL_FILLER.has(w)) return false;
      rest = rest.slice(w.length);
    }
    if (!rest.replace(/^[\s:=\-–—,]+/u, "").startsWith(marker)) return false;
  }
  return true;
}

export function arrivalRetentionReason(text: string): ArrivalRetention | null {
  const norm = normalizeForScan(text);
  // c) frase com rótulo de senha: ou o valor foi removido, ou ela só menciona a senha
  if (!splitSentences(norm).every((x) => labelsFollowedByMarker(x) || onlyMentionsSecret(x))) return "unknown_code";
  const raw = norm.split(/\s+/u).filter(Boolean);
  const kb = new Array<boolean>(raw.length).fill(false);
  let kbActive = false;
  for (let i = 0; i < raw.length; i++) {
    kb[i] = kbActive;
    if (KEY_VERBS.has(noAccent(bareTok(raw[i]!)))) kbActive = true;
    if (/[.!?]$/u.test(raw[i]!)) kbActive = false;
  }
  const harmless = new Array<boolean>(raw.length).fill(false);
  for (let i = 0; i < raw.length; i++) {
    const t = bareTok(raw[i]!);
    if (!t) { harmless[i] = true; continue; }
    if ((TIME_TOKEN.test(t) && !kb[i]) || ORDINAL_TOKEN.test(t) || MEASURE_TOKEN.test(t)) harmless[i] = true;
    if (UNIT_WORDS.test(t) && i + 1 < raw.length && /^\d{1,4}[a-z]?$/iu.test(bareTok(raw[i + 1]!))) harmless[i + 1] = true;
    if (PHONE_WORDS.test(t)) {
      let j = i + 1; let d = 0; const idx: number[] = [];
      while (j < raw.length && /^[\d()+\-.]+$/u.test(bareTok(raw[j]!) || "x") && d + digitsIn(raw[j]!) <= 13) { d += digitsIn(raw[j]!); idx.push(j); j++; }
      if (d >= 8) for (const k of idx) harmless[k] = true;
    }
  }
  // b) token que mistura letra e dígito, fora dos contextos inofensivos
  for (let i = 0; i < raw.length; i++) {
    if (harmless[i]) continue;
    const t = bareTok(raw[i]!);
    if (hasLetter(t) && digitsIn(t) > 0) return "unknown_code";
    if (!hasLetter(t) && digitsIn(t) >= 3) return "unknown_code";
  }
  // b) letras ou algarismos soltos em sequência ("A-B-C-D", "A 1 B 2")
  const pieces = norm.split(/[\s\-–—_/.,;:]+/u).filter(Boolean);
  let run = 0;
  for (const w of pieces) {
    if (/^[\p{L}\p{N}]$/u.test(w) && !/^[aeoé]$/u.test(w)) { if (++run >= 3) return "scattered_digits"; } else run = 0;
  }
  // a) soma de algarismos e palavras numéricas em todo o texto
  const toks = raw.map((t, i) => ({ w: noAccent(bareTok(t)), digitsOnly: !hasLetter(bareTok(t)) && digitsIn(t) > 0, h: harmless[i]!, d: digitsIn(t) }));
  const isNumLike = (k: number) => k >= 0 && k < toks.length && !toks[k]!.h && (toks[k]!.digitsOnly || numWord(toks[k]!.w) !== null);
  const kbAt = (k: number) => kb[k] === true;
  let total = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    if (t.h) continue;
    if (t.digitsOnly) { total += t.d; continue; }
    if (kbAt(i) && (t.w === "meia" || t.w === "meio")) { total += 1; continue; }
    const first = numWord(t.w);
    if (!first) continue;
    let val = first.v; let last: Cls = first.cls; let j = i + 1; const start = i;
    for (;;) {
      let k = j; let hasE = false;
      if (k < toks.length && toks[k]!.w === "e") { hasE = true; k++; }
      const nw = k < toks.length && !toks[k]!.h ? numWord(toks[k]!.w) : null;
      if (!nw) break;
      const ok = (last === "m" && nw.cls !== "m") || (last === "u" && nw.cls === "m" && !hasE) || (hasE && ((last === "c" && ["d", "t", "u"].includes(nw.cls)) || (last === "d" && nw.cls === "u")));
      if (!ok) break;
      val = nw.cls === "m" ? val * 1000 : val + nw.v;
      last = nw.cls; j = k + 1;
    }
    const solo = j === start + 1 && (t.w === "um" || t.w === "uma");
    total += solo ? (kbAt(start) || isNumLike(start - 1) || isNumLike(start + 1) ? 1 : 0) : String(val).length;
    i = j - 1;
  }
  return total >= 3 ? "scattered_digits" : null;
}

/** Cada pedaço de 3+ caracteres com dígito dentro de um campo de credencial conta como código real. */
export function expandCredentialPieces(codes: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const c of codes) {
    if (!c) continue;
    const v = String(c);
    out.push(v);
    for (const piece of v.split(/[\s,;|/]+/u)) if (piece.length >= MIN_CODE_LENGTH && /\p{N}/u.test(piece)) out.push(piece);
  }
  return out;
}

export function sanitizeArrivalInstruction(
  text: string | null | undefined,
  knownCodesIn: ReadonlyArray<string | null | undefined>,
  deps: { scan?: (t: string) => ScrubResult } = {},
): ArrivalInstructionResult {
  try {
    const original = normalizeForScan(String(text ?? "")).trim();
    if (!original) return { status: "withheld", reason: "empty" };
    if (original.length > ARRIVAL_INSTRUCTION_MAX_CHARS) return { status: "withheld", reason: "ambiguous" };
    const knownCodes = expandCredentialPieces(knownCodesIn);
    const patterns = knownCodes.map((c) => (c ? codePattern(String(c)) : null)).filter((p): p is RegExp => p !== null);
    // 1) remoção por igualdade de todos os códigos reais do imóvel
    let work = original;
    for (const p of patterns) work = work.replace(p, SECRET_MARKER);
    // 1b) M7.5.62: a frase que pode dizer a senha fica de fora; as demais seguem
    const safe = withoutSecretSentences(work);
    if (!safe.text) return { status: "withheld", reason: "unknown_code" };
    if (safe.dropped) work = safe.text;
    // 2) número por extenso perto de rótulo: ambíguo, retém tudo
    if (SPELLED_NEAR_LABEL.test(work)) return { status: "withheld", reason: "spelled_number" };
    // 2b) presunção de retenção: número restante ou algarismos espalhados
    const retain = arrivalRetentionReason(work);
    if (retain) return { status: "withheld", reason: retain };
    // 3) filtro por estrutura
    const scan = deps.scan ?? ((t: string) => SECRET_SCRUBBER.scan(t));
    const r = scan(work);
    if (!r || typeof r.text !== "string" || !["safe", "sanitized", "ambiguous", "blocked"].includes(r.status)) return { status: "withheld", reason: "error" };
    if (r.status === "blocked") return { status: "withheld", reason: "blocked" };
    if (r.status === "ambiguous") return { status: "withheld", reason: "ambiguous" };
    const out = r.text.trim();
    if (!out) return { status: "withheld", reason: "empty" };
    // 4) prova de que nada sobrou: nenhum código real em nenhuma forma, e uma segunda varredura não muda o texto
    const flat = alnum(out);
    for (const c of knownCodes) {
      const a = c ? alnum(String(c)) : "";
      if (a.length >= MIN_CODE_LENGTH && flat.includes(a)) return { status: "withheld", reason: "code_left" };
    }
    const again = scan(out);
    if (!again || again.status !== "safe" || again.text !== out) return { status: "withheld", reason: "code_left" };
    // a saída é validada pela MESMA regra de retenção, não só pelo filtro permissivo
    const retainOut = arrivalRetentionReason(out);
    if (retainOut) return { status: "withheld", reason: retainOut };
    return { status: "ok", text: out, ...(safe.dropped ? { partial: true as const } : {}) };
  } catch {
    /* silent — falha fechada: o texto inteiro fica retido */
    return { status: "withheld", reason: "error" };
  }
}
