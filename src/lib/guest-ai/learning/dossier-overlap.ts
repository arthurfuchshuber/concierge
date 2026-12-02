/**
 * DOSSIÊ × DOCUMENTO VIVO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 8) — PURO, sem nome de coluna
 * secreta (a especificação dos campos graváveis fica fora do módulo, em `guest-ai-learning/dossier-fields.ts`).
 *
 *  - `statesDossierValue`: a frase AFIRMA um valor do cadastro (horário de check-in/out, nome ou senha do Wi-Fi,
 *    código numérico de acesso)? Dica prática que só cita portão, cofre ou check-in NÃO é duplicata. Usada por
 *    `evaluateCandidate` (recusa `dossier_value`) e `normalizeLivingRows` (supressão na projeção);
 *  - `dossierValueFromStatement`: para o reparo retroativo, o valor cadastral NÃO secreto que uma frase antiga
 *    afirma (horários oficiais e nome da rede);
 *  - `normalizeTime`: "15h", "15:00", "15h30" ⇒ "HH:MM".
 */

/** Campos não secretos que o reparo consegue ler de uma frase. */
export type CadastralTextField = "checkin_time" | "checkout_time" | "wifi_ssid";

/** "15h", "15:00", "15h30" ⇒ "HH:MM"; "3 da tarde" não; só hora clara de 0 a 23. */
export function normalizeTime(raw: string): string | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})\s*(?:h|:|hs|horas?)?\s*(\d{2})?\s*(?:h|hs|min)?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const TIME = String.raw`\b([01]?\d|2[0-3])\s*(?::\s*([0-5]\d)|h\s*([0-5]\d)?\b)`;
const CHECKIN_TIME = new RegExp(String.raw`\b(check-?\s?in|horario de entrada|entrada (?:e|a partir) )[^.;]{0,40}?${TIME}`);
const CHECKOUT_TIME = new RegExp(String.raw`\b(check-?\s?out|horario de saida|saida (?:e|ate) )[^.;]{0,40}?${TIME}`);
const WIFI_NAME = /\b(?:wi-?fi|rede)\b[^.;]{0,25}?\b(?:se chama|nome(?: da rede)?(?: e)?|ssid(?: e)?)\s*[:"“']?\s*([^\s"”',.;]{2,40})/;
const WIFI_PASS = /\bsenha\b[^.;]{0,25}?\bwi-?fi\b|\bwi-?fi\b[^.;]{0,25}?\bsenha\b\s*(?:e|:)?\s*\S{3,}/;
const ACCESS_CODE = /\b(?:codigo|senha|pin)\b[^.;]{0,30}?\b\d{3,}\b/;

/**
 * A frase afirma um VALOR que pertence ao Dossiê? (só então ela é duplicata e sai da projeção do Documento Vivo).
 * Citar portão, cofre, check-in ou vaga sem afirmar o valor cadastral é dica prática e continua valendo.
 */
export function statesDossierValue(statement: string): boolean {
  const s = fold(statement);
  return CHECKIN_TIME.test(s) || CHECKOUT_TIME.test(s) || WIFI_NAME.test(s) || WIFI_PASS.test(s) || ACCESS_CODE.test(s);
}

/** Valor cadastral afirmado por uma frase antiga (reparo retroativo). Só horários e nome da rede, campo a campo. */
export function dossierValueFromStatement(statement: string): Partial<Record<CadastralTextField, string>> {
  const s = fold(statement);
  const out: Partial<Record<CadastralTextField, string>> = {};
  const time = (m: RegExpMatchArray | null) => (m ? normalizeTime(`${m[2]}:${m[3] ?? m[4] ?? "00"}`) : null);
  const ci = time(s.match(CHECKIN_TIME));
  if (ci) out.checkin_time = ci;
  const co = time(s.match(CHECKOUT_TIME));
  if (co) out.checkout_time = co;
  const wifi = statement.normalize("NFC").match(new RegExp(WIFI_NAME.source, "i"));
  // o nome da rede vem do texto ORIGINAL (maiúsculas e acentos preservados); só se não for a senha
  if (wifi && !/\bsenha\b/i.test(statement)) {
    const v = wifi[1]!.replace(/["'“”‘’.]+$/g, "");
    if (v.length >= 2 && v.length <= 64) out.wifi_ssid = v;
  }
  return out;
}
