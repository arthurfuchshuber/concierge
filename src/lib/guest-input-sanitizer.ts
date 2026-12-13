/**
 * SANITIZADOR SEMÂNTICO DA ENTRADA DO HÓSPEDE (Fase 47, 13/12/2026 — defesa contra prompt injection).
 *
 * Puro e idempotente. Roda na mensagem do hóspede ANTES de ela ser gravada e chegar ao motor conversacional:
 *  1. remove o caractere nulo (`\0`), os demais caracteres de controle C0/C1 (mantém tabulação e quebra de linha),
 *     o DEL, os marcadores invisíveis de direção do texto (bidi) e o BOM; `\r\n`/`\r` e separadores Unicode
 *     viram `\n`;
 *  2. neutraliza delimitadores de papel/sistema usados para sequestrar o modelo, trocando os sinais ASCII por
 *     equivalentes tipográficos inofensivos (o texto continua legível para a equipe, mas deixa de ser o token
 *     que o modelo reconhece como instrução):
 *       `<|im_start|>` e afins → `‹|im_start|›`;  `[INST]`/`[/INST]`/`[SYS]` → `(INST)`/`(/INST)`/`(SYS)`;
 *       `<<SYS>>`/`<</SYS>>` → `«SYS»`/`«/SYS»`;  etiquetas `<system>`, `</dossies>`… → `‹system›`, `‹/dossies›`;
 *       rótulo de papel no início da linha (`### System:`, `Assistant:`, `Human:`, `User:`, `Developer:`,
 *       `Sistema:`, `Assistente:`, `Usuário:`) → `‹System›:` (sem os `#` de título).
 * Não interpreta, não bloqueia e não encaminha: só torna o texto literal. A autonomia da IA fica intacta.
 */

// C0 (menos \t e \n), DEL, C1, marcas bidi (LRM/RLM, embeddings/overrides, isolates) e BOM.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const ROLE_WORDS = "system|assistant|human|user|developer|sistema|assistente|usu[aá]rio";
const ROLE_LINE = new RegExp(`^([ \\t]*)(?:#{1,6}[ \\t]*)?(${ROLE_WORDS})([ \\t]*):`, "gimu");

export function neutralizePromptInjection(input: string): string {
  let s = String(input ?? "");
  s = s.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029\u0085]/g, "\n");
  s = s.replace(CONTROL_CHARS, "");
  // Tokens de modelo de chat: <|im_start|>, <|im_end|>, <|system|>, <|endoftext|>…
  s = s.replace(/<\|([^|<>\n]{0,40})\|>/g, "‹|$1|›");
  // Llama/Mistral: [INST], [/INST], [SYS], [/SYS], [SYSTEM]
  s = s.replace(/\[(\/?)(INST|SYS|SYSTEM)\]/gi, "($1$2)");
  // <<SYS>> / <</SYS>>
  s = s.replace(/<<(\/?)(SYS|SYSTEM)>>/gi, "«$1$2»");
  // Etiquetas no estilo XML (<system>, </dossies>, <documento_vivo/>): o prompt usa etiquetas como fronteira.
  s = s.replace(/<(\/?)([A-Za-z_][\w:-]{0,40})([ \t]*\/?)>/g, "‹$1$2$3›");
  // Rótulo de papel no início de linha (com ou sem "###").
  s = s.replace(ROLE_LINE, (_m, indent: string, role: string) => `${indent}‹${role}›:`);
  return s;
}

/** Mensagem pronta para gravar/enviar ao motor: neutralizada e aparada. */
export function sanitizeGuestMessage(input: string): string {
  return neutralizePromptInjection(input).trim();
}
