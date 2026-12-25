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
export type ArrivalInstructionResult = { status: "ok"; text: string } | { status: "withheld"; reason: ArrivalInstructionWithheldReason };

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

// ---- Presunção de retenção (parecer do GPT de 25/12/2026, PR 724): depois da remoção dos códigos conhecidos, número
// restante é tratado como código, salvo contexto inofensivo, delimitado e colado ao número. Reter demais é aceitável.
const HARMLESS_UNIT_WORDS = /^(?:apartamento|apto|apt|ap|bloco|andar|torre|n[ºo°]|numero|número|numeral)$/iu;
const HARMLESS_PHONE_WORDS = /^(?:tel|telefone|fone|whatsapp|zap|celular|cel|ligue|contato)$/iu;
const TIME_TOKEN = /^(?:[01]?\d|2[0-3])(?:[:h.][0-5]\d)?h?$/iu;
const DIGIT_WORD = /^\d$/u;
const SPELLED = new RegExp(`^(?:${NUM_WORD})$`, "iu");
const bare = (t: string) => t.replace(/^[^\p{L}\p{N}*#]+|[^\p{L}\p{N}*#]+$/gu, "");
const digitCount = (t: string) => (t.match(/\p{N}/gu) ?? []).length;

/** Sobra algum número com 3+ dígitos fora de contexto inofensivo? */
export function hasResidualCodeLike(text: string): boolean {
  const toks = normalizeForScan(text).split(/\s+/u).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = bare(toks[i]!);
    if (digitCount(t) < 3) continue;
    const prev = i > 0 ? bare(toks[i - 1]!) : "";
    const digitsOnly = t.replace(/\D/g, "");
    if (/^\d+[:h.]\d{2}$|^\d{1,2}h\d{0,2}$/iu.test(t) && TIME_TOKEN.test(t)) continue; // horário colado ao número
    if (/^\d{1,4}[a-z]?$/iu.test(t) && HARMLESS_UNIT_WORDS.test(prev) && digitsOnly.length <= 4) continue; // apto, bloco, andar, nº
    const nearPhoneWord = [1, 2, 3].some((k) => i - k >= 0 && HARMLESS_PHONE_WORDS.test(bare(toks[i - k]!)) && (k === 1 || /^[\d()+]{1,5}$/u.test(bare(toks[i - 1]!))));
    if (nearPhoneWord && digitsOnly.length >= 8 && digitsOnly.length <= 13 && /^[\d()\-+.]+$/u.test(t)) continue; // telefone
    return true;
  }
  return false;
}

/** Três ou mais algarismos isolados (dígito ou por extenso) na mesma frase retêm, com ou sem rótulo. */
export function hasScatteredDigits(text: string): boolean {
  for (const sentence of normalizeForScan(text).split(/[.!?\n]+/u)) {
    const toks = sentence.split(/\s+/u).filter(Boolean).map((t) => bare(t).toLowerCase());
    const isNum = (t: string) => DIGIT_WORD.test(t) || (SPELLED.test(t) && t !== "um" && t !== "uma");
    let n = 0;
    toks.forEach((t, i) => {
      if (isNum(t)) n++;
      else if ((t === "um" || t === "uma") && ((i > 0 && isNum(toks[i - 1]!)) || (i + 1 < toks.length && isNum(toks[i + 1]!)))) n++;
    });
    if (n >= 3) return true;
  }
  return false;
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
    // 2) número por extenso perto de rótulo: ambíguo, retém tudo
    if (SPELLED_NEAR_LABEL.test(work)) return { status: "withheld", reason: "spelled_number" };
    // 2b) presunção de retenção: número restante ou algarismos espalhados
    if (hasScatteredDigits(work)) return { status: "withheld", reason: "scattered_digits" };
    if (hasResidualCodeLike(work.split(SECRET_MARKER).join(" "))) return { status: "withheld", reason: "unknown_code" };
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
    if (hasScatteredDigits(out) || hasResidualCodeLike(out.split(SECRET_MARKER).join(" "))) return { status: "withheld", reason: "unknown_code" };
    return { status: "ok", text: out };
  } catch {
    /* silent — falha fechada: o texto inteiro fica retido */
    return { status: "withheld", reason: "error" };
  }
}
