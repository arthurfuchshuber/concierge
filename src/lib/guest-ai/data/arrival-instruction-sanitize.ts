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

export type ArrivalInstructionWithheldReason = "empty" | "ambiguous" | "blocked" | "spelled_number" | "code_left" | "error";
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

export function sanitizeArrivalInstruction(
  text: string | null | undefined,
  knownCodes: ReadonlyArray<string | null | undefined>,
  deps: { scan?: (t: string) => ScrubResult } = {},
): ArrivalInstructionResult {
  try {
    const original = normalizeForScan(String(text ?? "")).trim();
    if (!original) return { status: "withheld", reason: "empty" };
    if (original.length > ARRIVAL_INSTRUCTION_MAX_CHARS) return { status: "withheld", reason: "ambiguous" };
    const patterns = knownCodes.map((c) => (c ? codePattern(String(c)) : null)).filter((p): p is RegExp => p !== null);
    // 1) remoção por igualdade de todos os códigos reais do imóvel
    let work = original;
    for (const p of patterns) work = work.replace(p, SECRET_MARKER);
    // 2) número por extenso perto de rótulo: ambíguo, retém tudo
    if (SPELLED_NEAR_LABEL.test(work)) return { status: "withheld", reason: "spelled_number" };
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
    return { status: "ok", text: out };
  } catch {
    /* silent — falha fechada: o texto inteiro fica retido */
    return { status: "withheld", reason: "error" };
  }
}
