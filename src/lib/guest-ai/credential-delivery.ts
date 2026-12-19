/**
 * ENTREGA DE CREDENCIAIS NA SAÍDA (14/11/2026 · caso Renan: a mensagem saiu para o hóspede com o texto literal
 * "[[CREDENCIAIS]]"). Puro, sem banco nem rede.
 *
 * O modelo NUNCA vê códigos: quando a D9 permite, ele só declara `credentialIntent = would_deliver` e escreve o
 * marcador `[[CREDENCIAIS]]` uma vez. Quem troca o marcador pelos dados reais é a camada de saída
 * (`slot.server.ts`), DEPOIS de a cadeia validar a resposta e SÓ com as credenciais obtidas por um
 * `CredentialGrant` emitido numa reavaliação nova da D9 (`credential-delivery.server.ts`).
 *
 * Regras:
 *  - com credenciais: o marcador vira o bloco de acesso (cofre/fechadura, portão, PIN; Wi-Fi só se o assunto for
 *    Wi-Fi); o procedimento completo (instruções) só quando o hóspede pergunta como entrar ou relata dificuldade;
 *  - sem credenciais (D9 negou agora, falha de leitura, imóvel sem código cadastrado): a frase do marcador é
 *    REMOVIDA (nenhum aviso improvisado) e a conversa SEMPRE é encaminhada à equipe — o slot nem envia o texto;
 *  - rede de segurança final (`stripCredentialMarker`): nenhuma variação do marcador sai para o canal.
 * Nada aqui vai para log; os valores só existem no texto devolvido ao canal.
 */
import { withoutPlaceholderValues } from "@/lib/guest-ai/credential-value";
import { CREDENTIAL_MARKER } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestCredentials, GuestSurface } from "@/lib/guest-ai/types";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { authorizeCredentialDecision } from "@/lib/guest-ai/credential-authority";

/**
 * Frase neutra por TIPO de credencial (fixa, nunca derivada da conversa): o valor entra numa frase, não numa linha
 * "Rótulo: valor" (caso de 18/12/2026, orientação UX-5: sem saída cartorial no Airbnb e no WhatsApp).
 */
export const PHRASES = {
  lock: "O código da porta é",
  gate: "O código do portão é",
  pin: "O PIN de acesso é",
  wifi: "A senha do Wi-Fi é",
} as const;

/** Motivo do chamado quando a entrega automática não foi possível. */
export const CREDENTIAL_UNAVAILABLE_REASON =
  "Acesso não entregue automaticamente (credencial indisponível) — enviar os dados de acesso ao hóspede.";

/** Qualquer variação do marcador (caixa, espaços, colchetes simples ou duplos). */
const MARKER_ANY = /\[{1,2}\s*credenciais?\s*\]{1,2}/giu;

export const hasCredentialMarker = (text: string): boolean => {
  MARKER_ANY.lastIndex = 0;
  return text.includes(CREDENTIAL_MARKER) || MARKER_ANY.test(text);
};

const WIFI = /wi-?\s?fi|internet|\brede\b/iu;
/**
 * O hóspede relatou dificuldade ou perguntou COMO entrar (pt/es/en). Só então o procedimento completo do dossiê
 * (accessInstructions) acompanha os códigos; na chegada simples vão só os códigos e o modelo conduz um passo por vez
 * (caso Juan, 27/11/2026: a chegada recebeu o procedimento inteiro de cofre, portão e alarme de uma vez).
 */
const HOW_OR_TROUBLE =
  /\b(como|c[oó]mo|how)\b|n[aã]o\s+(?:consig|abr|funcion|d[aá])|no\s+(?:puedo|abre|funciona|logro|consigo|anda)|can'?t|cannot|won'?t|doesn'?t|not\s+(?:open|work)|travad|trancad|emperr|problema|dificuldade|dificultad|ayuda|help|ajuda|passo a passo|paso a paso|instru[cç]/iu;
const ACCESS = /porta|port[aã]o|cofre|cadeado|fechadura|chave|entrar|entrada|acesso|c[oó]digo|pin\b|senha da (?:porta|entrada)|lockbox/iu;

/** Wi-Fi só quando o assunto é Wi-Fi: na resposta ou na mensagem do hóspede, e sem pedido de acesso. */
function wantsWifi(reply: string, guestText: string): { wifi: boolean; access: boolean } {
  const talk = `${reply}\n${guestText}`;
  const wifi = WIFI.test(talk);
  const access = ACCESS.test(talk);
  return { wifi, access: access || !wifi };
}

const foldText = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Rótulo que nomeia um ponto de entrada (sem "código"/"senha", que qualquer credencial tem). */
const ACCESS_PLACE = /porta|portao|cofre|cadeado|fechadura|chave|entrada|lockbox|portaria/;
const LABEL_STOP = new Set(["senha", "codigo", "code", "pin", "do", "da", "de", "dos", "das", "the", "of", "para", "acesso"]);
/** O rótulo da credencial personalizada aparece na conversa? (termos próprios do rótulo, sem "senha", "código"…) */
function labelInTalk(label: string, talk: string): boolean {
  const t = foldText(talk);
  const terms = foldText(label).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !LABEL_STOP.has(w));
  return terms.length > 0 && terms.some((w) => t.includes(w));
}

/** Destaque do valor por canal: negrito nativo no WhatsApp (`*x*`), Markdown no guia (`**x**`), limpo no Airbnb. */
export function emphasize(value: string, surface: GuestSurface | undefined): string {
  if (surface === "whatsapp") return `*${value}*`;
  if (surface === "guide_chat") return `**${value}**`;
  return value;
}

/** Credenciais que a resposta entrega (rótulo + valor) e, se couber, o procedimento completo. Puro. */
export function credentialEntries(
  creds: GuestCredentials | null | undefined,
  ctx: { reply: string; guestText?: string },
): { items: Array<{ label: string; value: string; phrase?: string }>; instructions: string | null } {
  creds = withoutPlaceholderValues(creds);
  if (!creds) return { items: [], instructions: null };
  const talk = `${ctx.reply.split(CREDENTIAL_MARKER).join(" ")}\n${ctx.guestText ?? ""}`;
  const want = wantsWifi(ctx.reply.split(CREDENTIAL_MARKER).join(" "), ctx.guestText ?? "");
  const items: Array<{ label: string; value: string; phrase?: string }> = [];
  if (want.access) {
    if (creds.lockCode) items.push({ label: "Código da Porta", value: creds.lockCode, phrase: PHRASES.lock });
    if (creds.gateCode) items.push({ label: "Código do Portão", value: creds.gateCode, phrase: PHRASES.gate });
    if (creds.pinCode) items.push({ label: "PIN de acesso", value: creds.pinCode, phrase: PHRASES.pin });
  }
  if (want.wifi && creds.wifiPassword) items.push({ label: "Senha do Wi-Fi", value: creds.wifiPassword, phrase: PHRASES.wifi });
  // credenciais personalizadas do Dossiê (02/12/2026): entram quando o assunto cita o rótulo (alarme, portão dos
  // fundos) ou, se o rótulo é de acesso, no bloco de acesso
  for (const x of creds.extras ?? []) {
    if (labelInTalk(x.label, talk) || (want.access && ACCESS_PLACE.test(foldText(x.label)))) items.push({ label: x.label, value: x.value });
  }
  const instructions =
    want.access && creds.accessInstructions && HOW_OR_TROUBLE.test(ctx.guestText ?? "") ? creds.accessInstructions.trim() : null;
  return { items, instructions };
}

/** Bloco de acesso rotulado a partir das entradas; `null` quando não há nenhum dado utilizável. */
function blockFromEntries(
  entries: { items: Array<{ label: string; value: string; phrase?: string }>; instructions: string | null },
  surface: GuestSurface | undefined,
): string | null {
  const b = (v: string) => emphasize(v, surface);
  // Sem frase por tipo (caminho v8 e extras do Dossiê): forma de sempre, "Rótulo: valor" (Airbnb sem marcador de lista).
  const dot = surface === "airbnb" ? "" : "• ";
  if (!entries.items.some((x) => x.phrase)) {
    const lines = entries.items.map((x) => `${dot}${x.label}: ${b(x.value)}`);
    if (entries.instructions) lines.push(entries.instructions);
    return lines.length > 0 ? lines.join("\n") : null;
  }
  // Caminho atual: frases seguidas no mesmo parágrafo ("O código da porta é X. A senha do Wi-Fi é Y."); credencial
  // personalizada do Dossiê, sem tipo fixo, mantém "Rótulo: valor".
  const sentences = entries.items.map((x) => (x.phrase ? `${x.phrase} ${b(x.value)}.` : `${dot}${x.label}: ${b(x.value)}`));
  const parts: string[] = [sentences.join(entries.items.every((x) => x.phrase) ? " " : "\n")];
  if (entries.instructions) parts.push(entries.instructions);
  return parts.join("\n\n");
}

/** Monta o bloco de acesso rotulado; `null` quando não há nenhum dado utilizável. */
export function renderCredentialBlock(
  creds: GuestCredentials | null | undefined,
  ctx: { reply: string; guestText?: string; surface?: GuestSurface },
): string | null {
  return blockFromEntries(credentialEntries(creds, { reply: ctx.reply, guestText: ctx.guestText }), ctx.surface);
}

/**
 * ENTREGA FLUIDA (05/12/2026, caso Studio 103 / Izabela: "Para abri-lo, utilize o código:\nCódigo da fechadura/
 * cofre: 2610"). A frase que antecede o marcador já apresenta o dado quando termina com um termo de credencial
 * (código, senha, PIN…) seguido de no máximo cinco palavras ("A senha do Wi-Fi é", "A senha para abrir o cadeado
 * é", "utilize o código"). Com UMA credencial e sem procedimento, o marcador vira só o valor, na mesma frase.
 */
const INLINE_INTRO =
  /\b(codigo|senha|pin|password|passcode|code|contrasena|clave|combinacao|combinacion)\b(?:\s+[^\s.!?:;]+){0,5}\s*:?\s*$/u;
export function introducesCredential(head: string): boolean {
  const lastSentence = foldText(head.trimEnd()).split(/[.!?\n]/u).pop() ?? "";
  return INLINE_INTRO.test(lastSentence.trimEnd());
}
/**
 * Lista (várias credenciais, ou uma com o procedimento) depois de "… o código"/"… a senha" repetiria o rótulo ("código:\nCódigo da
 * fechadura…"): o fim da introdução vira "os dados abaixo". Só o artigo + termo colado no fim; o resto da frase fica.
 */
const TRAILING_SINGULAR_INTRO = /\s+(?:o|a)\s+(?:c[oó]digo|senha|pin)\s*(?:[eé]\s*)?:?\s*$/iu;

/** Linha só de pontuação (".", ",", "!"…) que sobrou de um corte: nunca chega ao hóspede (caso Carolina, 03/12/2026). */
export const ORPHAN_PUNCT_LINE = /^[ \t]*[.,;:!?…]+[ \t]*$/gm;

const tidy = (s: string) =>
  s.replace(/[ \t]+\n/g, "\n").replace(ORPHAN_PUNCT_LINE, "").replace(/\n{3,}/g, "\n\n").trim();


/** Frase (limites . ! ? e quebra de linha) que contém o marcador, substituída pelo texto dado. */
function replaceMarkerSentence(text: string, replacement: string): string {
  const at = text.indexOf(CREDENTIAL_MARKER);
  if (at < 0) return text;
  const isEnd = (c: string) => c === "." || c === "!" || c === "?" || c === "\n";
  let start = at;
  while (start > 0 && !isEnd(text[start - 1]!)) start -= 1;
  let end = at + CREDENTIAL_MARKER.length;
  while (end < text.length && !isEnd(text[end]!)) end += 1;
  if (end < text.length && text[end] !== "\n") end += 1; // pontuação final faz parte da frase
  const before = text.slice(0, start).trimEnd();
  const after = text.slice(end).trimStart();
  return tidy([before, replacement, after].filter(Boolean).join(" "));
}

/** Rede de segurança: remove qualquer variação do marcador, sem deixar a frase quebrada. */
export function stripCredentialMarker(text: string): string {
  if (!hasCredentialMarker(text)) return text;
  const normalized = text.replace(MARKER_ANY, CREDENTIAL_MARKER);
  // sem credencial para entregar NÃO se improvisa frase no lugar do marcador (14/11/2026): a frase do marcador some
  return replaceMarkerSentence(normalized, "").replace(MARKER_ANY, "").trim();
}

export interface CredentialDelivery {
  text: string;
  /** Marcador presente e substituído pelos dados reais. */
  delivered: boolean;
  /** Marcador presente, mas sem dado para entregar: foi trocado pelo aviso seguro (exige encaminhamento). */
  fallback: boolean;
}

/** Troca o marcador pelos dados reais ou, sem dados, pelo aviso seguro. Sem marcador, devolve o texto igual. */
export function applyCredentials(
  text: string,
  creds: GuestCredentials | null | undefined,
  ctx: { guestText?: string; surface?: GuestSurface } = {},
): CredentialDelivery {
  if (!hasCredentialMarker(text)) return { text, delivered: false, fallback: false };
  const canonical = text.replace(MARKER_ANY, CREDENTIAL_MARKER);
  return applyEntries(canonical, credentialEntries(creds, { reply: canonical, guestText: ctx.guestText }), ctx.surface);
}

/**
 * UX-8 v2: o mesmo trabalho de entrega, mas o QUE entra vem do julgamento da IA (`credentialDecision`) conferido pela
 * autoridade (`authorizeCredentialDecision`), nunca de palavras. Sem decisão, `ask`, `none`, decisão incoerente ou item
 * que a autoridade rejeita ⇒ nada é entregue (a frase do marcador some e a conversa vai para a equipe).
 */
export function applyCredentialDecision(
  text: string,
  creds: GuestCredentials | null | undefined,
  decision: CredentialDecision | null | undefined,
  ctx: { surface?: GuestSurface } = {},
): CredentialDelivery {
  if (!hasCredentialMarker(text)) return { text, delivered: false, fallback: false };
  const canonical = text.replace(MARKER_ANY, CREDENTIAL_MARKER);
  const auth = authorizeCredentialDecision(decision, creds);
  return applyEntries(canonical, { items: auth.items, instructions: auth.instructions }, ctx.surface);
}

/** Núcleo comum: troca o marcador pelas entradas (ou pelo aviso seguro quando não há nenhuma). */
function applyEntries(
  canonical: string,
  entries: { items: Array<{ label: string; value: string; phrase?: string }>; instructions: string | null },
  surface: GuestSurface | undefined,
): CredentialDelivery {
  const ctx = { surface };
  const block = blockFromEntries(entries, surface);
  if (!block) return { text: stripCredentialMarker(canonical), delivered: false, fallback: true };
  const [first, ...rest] = canonical.split(CREDENTIAL_MARKER);
  // UMA credencial, sem procedimento, e a frase já a apresenta: o valor entra no lugar do marcador, sem rótulo
  // nem quebra de linha ("Para abri-lo, utilize o código 2610.").
  if (entries.items.length === 1 && !entries.instructions && introducesCredential(first ?? "")) {
    const inlineHead = (first ?? "").replace(/\s*:\s*$/u, "").trimEnd();
    const afterFirst = rest.join(" ").replace(MARKER_ANY, "");
    const value = emphasize(entries.items[0]!.value, ctx.surface);
    const sep = inlineHead && !/\s$/u.test(inlineHead) ? " " : "";
    const after = afterFirst.replace(/^[ \t]+(?=[.,;:!?…])/u, "");
    // a frase terminava no marcador (quebra de linha ou fim do texto): ganha o ponto final
    const close = after.trim() === "" || /^[ \t]*\n/u.test(after) ? "." : "";
    return { text: tidy(`${inlineHead}${sep}${value}${close}${after}`), delivered: true, fallback: false };
  }
  // um marcador só vale; sobras (a cadeia já recusa repetição) viram o aviso seguro, nunca outro marcador
  // A pontuação que fechava a frase do marcador ("é [[CREDENCIAIS]].") pertence à frase, não ao trecho seguinte:
  // sai do início do resto, senão vira uma linha só com "." (caso Carolina, 03/12/2026).
  const tail = rest
    .join(" ")
    .replace(MARKER_ANY, "")
    .replace(/^[\s.,;:!?…]+/u, "")
    .trim();
  let head = (first ?? "").trimEnd();
  if (TRAILING_SINGULAR_INTRO.test(head)) head = head.replace(TRAILING_SINGULAR_INTRO, " os dados abaixo:");
  // Introdução sem pontuação final ("A senha é", "Seguem os dados de", "Seguem os dados") continua no bloco: ganha
  // ":" e o bloco entra na linha seguinte. Frase já encerrada (".", "!", "?") abre parágrafo novo.
  const open = head !== "" && !/[.!?…:]$/u.test(head);
  if (open) head = `${head}:`;
  const opening = head ? (head.endsWith(":") ? `${head}\n${block}` : `${head}\n\n${block}`) : block;
  const out = tidy([opening, tail].filter(Boolean).join("\n\n"));
  return { text: out, delivered: true, fallback: false };
}
