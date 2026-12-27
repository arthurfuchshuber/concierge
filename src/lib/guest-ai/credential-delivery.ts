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
 *  - com credenciais (M7.5.62): a mensagem inteira é da IA; o código só põe o VALOR no ponto do marcador, sem partir a
 *    frase, sem frase pronta por tipo e sem colar a instrução cadastrada (a IA a recebe sem senha, no contexto);
 *  - sem credenciais (D9 negou agora, falha de leitura, imóvel sem código cadastrado): a frase do marcador é
 *    REMOVIDA (nenhum aviso improvisado) e a conversa SEMPRE é encaminhada à equipe — o slot nem envia o texto;
 *  - rede de segurança final (`stripCredentialMarker`): nenhuma variação do marcador sai para o canal.
 * Nada aqui vai para log; os valores só existem no texto devolvido ao canal.
 */
import { withoutPlaceholderValues } from "@/lib/guest-ai/credential-value";
import { CREDENTIAL_MARKER } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestCredentials, GuestSurface } from "@/lib/guest-ai/types";

/** Motivo do chamado quando a entrega automática não foi possível. */
export const CREDENTIAL_UNAVAILABLE_REASON =
  "Acesso não entregue automaticamente (credencial indisponível) — enviar os dados de acesso ao hóspede.";

/** Qualquer variação do marcador (caixa, espaços, colchetes simples ou duplos). */
const MARKER_ANY = /\[{1,2}\s*credenciais?\s*\]{1,2}/giu;

export const hasCredentialMarker = (text: string): boolean => {
  MARKER_ANY.lastIndex = 0;
  return text.includes(CREDENTIAL_MARKER) || MARKER_ANY.test(text);
};

// Correspondência sempre por PALAVRA INTEIRA (M7.5.63, item 1); o plural simples vale como a própria palavra.
const WIFI = /(?<![\p{L}\p{N}])(?:wi-?\s?fi|internet|rede)(?![\p{L}\p{N}])/iu;
/** Ponto de entrada nomeado (sem "código"/"senha"/"acesso", que qualquer credencial tem). */
const ACCESS_PLACE = /(?<![\p{L}\p{N}])(?:porta|portao|cofre|cadeado|fechadura|chave|entrada|lockbox|portaria)s?(?![\p{L}\p{N}])/gu;

const foldText = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (t: string): string[] => foldText(t).split(/[^a-z0-9]+/).filter(Boolean);
const placesIn = (t: string): string[] => foldText(t).match(ACCESS_PLACE) ?? [];
/** O rótulo é de um ponto de entrada (entra no bloco de acesso)? */
export const isAccessPlaceLabel = (label: string): boolean => placesIn(label).length > 0;
const LABEL_STOP = new Set(["senha", "codigo", "code", "pin", "do", "da", "de", "dos", "das", "the", "of", "para", "acesso"]);
/** O texto cita o rótulo da credencial? (termos próprios do rótulo, palavra inteira) */
function citesLabel(label: string, text: string): boolean {
  const said = new Set(wordsOf(text));
  return wordsOf(label).some((w) => w.length >= 4 && !LABEL_STOP.has(w) && (said.has(w) || said.has(`${w}s`)));
}

interface CredentialRequest {
  access: boolean;
  wifi: boolean;
  /** Texto que decidiu o tipo: a frase do marcador, a resposta ou, por último, a mensagem do hóspede. */
  scope: string;
  /** Frase da IA em que o marcador está. */
  sentence: string;
}

/** Frase da IA em volta do marcador (uma quebra simples não separa "A senha é:" do valor). */
function markerSentence(reply: string): string {
  const at = reply.indexOf(CREDENTIAL_MARKER);
  if (at < 0) return "";
  const head = reply.slice(0, at).split(/[.!?…]\s|\n\s*\n/u);
  const tail = reply.slice(at + CREDENTIAL_MARKER.length).split(/[.!?…](?:\s|$)|\n/u);
  return `${head[head.length - 1]} ${tail[0]}`;
}

/**
 * Tipos que a resposta entrega. Manda quem está mais perto do valor: a frase da IA em que o marcador está, depois a
 * resposta inteira e só então a fala do hóspede. O primeiro que nomeia um tipo decide sozinho: na dúvida vai um tipo a
 * menos, nunca a mais. Ninguém nomeou nada ⇒ acesso, como sempre.
 */
function requestOf(reply: string, guestText: string, labels: readonly string[]): CredentialRequest {
  const sentence = markerSentence(reply);
  for (const scope of [sentence, reply.split(CREDENTIAL_MARKER).join(" "), guestText]) {
    const wifi = WIFI.test(scope);
    const access = isAccessPlaceLabel(scope);
    if (wifi || access || labels.some((l) => citesLabel(l, scope))) return { access, wifi, scope, sentence };
  }
  return { access: true, wifi: false, scope: "", sentence };
}

/** A frase nomeia esta credencial? O PIN não tem outro nome além do próprio. */
const names = (label: string, sentence: string): boolean => (label === "PIN" ? wordsOf(sentence).includes("pin") : citesLabel(label, sentence));

/** Há mais de uma credencial de acesso para entregar e a frase do marcador não diz qual é? (nomes, sem valor) */
export function accessUnnamed(reply: string, labels: { access: readonly string[]; others: readonly string[] } | undefined): boolean {
  if (!labels || labels.access.length < 2 || !hasCredentialMarker(reply)) return false;
  const want = requestOf(reply.replace(MARKER_ANY, CREDENTIAL_MARKER), "", labels.others);
  return want.access && !labels.access.some((l) => names(l, want.sentence));
}

/**
 * M7.5.95: o marcador pede algo que o cadastro lido neste turno não tem? Usa a MESMA escolha da entrega, só com nomes.
 * Lista não lida ou incompleta, ou frase que não diz o que entrega havendo algo cadastrado ⇒ não acusa.
 */
export function credentialNotRegistered(
  reply: string,
  labels: { access: readonly string[]; others: readonly string[]; names?: { lock?: string; gate?: string }; incomplete?: true } | undefined,
): boolean {
  if (!labels || labels.incomplete || !hasCredentialMarker(reply)) return false;
  if (labels.access.length + labels.others.length === 0) return true;
  const { lock, gate } = labels.names ?? {};
  const rest = [...labels.access, ...labels.others];
  const take = (name: string | undefined): string | null => {
    const at = name === undefined ? -1 : rest.indexOf(name);
    if (at < 0) return null;
    rest.splice(at, 1);
    return REGISTERED;
  };
  const registered: GuestCredentials = {
    lockLabel: lock,
    lockCode: take(lock),
    gateLabel: gate,
    gateCode: take(gate),
    pinCode: take("PIN"),
    wifiPassword: take("Wi-Fi"),
    extras: rest.map((label) => ({ label, value: REGISTERED })),
  };
  const text = reply.replace(MARKER_ANY, CREDENTIAL_MARKER);
  const want = requestOf(text, "", rest);
  if (!want.scope) return false;
  return credentialEntries(registered, { reply: text }).length === 0;
}
/**
 * M7.5.95: o pedido à equipe é por credenciais que o cadastro lido neste turno COMPROVADAMENTE tem? Mesma leitura da
 * entrega. Pedido que não nomeia nada, ou em que falta alguma das nomeadas ⇒ sem prova.
 */
export function requestedAreRegistered(question: string, labels: { access: readonly string[]; others: readonly string[] }): boolean {
  const all = [...labels.access, ...labels.others];
  const want = requestOf(question, "", all);
  if (!want.scope) return false;
  if (want.wifi && !labels.others.includes("Wi-Fi")) return false;
  return !want.access || placesIn(want.scope).every((w) => labels.access.some((l) => citesLabel(l, w) || wordsOf(l).includes(w)));
}

/** Marca de "existe no cadastro": nunca é valor e nunca sai daqui. */
const REGISTERED = "cadastrada";

/** Tipos que o marcador único pede, pela mesma escolha da entrega (`credentialEntries`). Sem marcador ⇒ nenhum. */
export function markerRequest(reply: string, guestText: string): Array<"access" | "wifi"> {
  if (!hasCredentialMarker(reply)) return [];
  const want = requestOf(reply.replace(MARKER_ANY, CREDENTIAL_MARKER), guestText, []);
  return [...(want.access ? (["access"] as const) : []), ...(want.wifi ? (["wifi"] as const) : [])];
}

/** Destaque do valor por canal: negrito nativo no WhatsApp (`*x*`), Markdown no guia (`**x**`), limpo no Airbnb. */
export function emphasize(value: string, surface: GuestSurface | undefined): string {
  if (surface === "whatsapp") return `*${value}*`;
  if (surface === "guide_chat") return `**${value}**`;
  return value;
}

export interface CredentialItem {
  /** Rótulo do cadastro ("Cadeado Cofre", "Código do alarme"); sem ele, o ponto de entrada. */
  label: string;
  value: string;
  wifi?: true;
}

/** Credenciais que a resposta entrega. Puro. */
export function credentialEntries(
  creds: GuestCredentials | null | undefined,
  ctx: { reply: string; guestText?: string },
): CredentialItem[] {
  creds = withoutPlaceholderValues(creds);
  if (!creds) return [];
  const extras = creds.extras ?? [];
  const want = requestOf(ctx.reply, ctx.guestText ?? "", extras.map((x) => x.label));
  let access: CredentialItem[] = [];
  if (want.access) {
    if (creds.lockCode) access.push({ label: creds.lockLabel?.trim() || "porta", value: creds.lockCode });
    if (creds.gateCode) access.push({ label: creds.gateLabel?.trim() || "portão", value: creds.gateCode });
    if (creds.pinCode) access.push({ label: "PIN", value: creds.pinCode });
  }
  // credenciais personalizadas do Dossiê (02/12/2026): entram quando o assunto cita o rótulo (alarme, portão dos
  // fundos) ou, se o rótulo é de acesso, no bloco de acesso
  const others: CredentialItem[] = [];
  for (const x of extras) {
    const item = { label: x.label, value: x.value };
    if (isAccessPlaceLabel(x.label)) {
      if (want.access) access.push(item);
    } else if (citesLabel(x.label, want.scope)) others.push(item);
  }
  // a frase da IA diz de qual entrada é o valor, e todo ponto que ela cita está no cadastro ⇒ só o daquela entrada
  const named = access.filter((x) => names(x.label, want.sentence));
  if (placesIn(want.sentence).every((w) => named.some((x) => citesLabel(x.label, w) || wordsOf(x.label).includes(w)))) {
    if (named.length > 0) access = named;
  }
  const wifi: CredentialItem[] = want.wifi && creds.wifiPassword ? [{ label: "Wi-Fi", value: creds.wifiPassword, wifi: true }] : [];
  return [...access, ...wifi, ...others];
}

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
  return applyEntries(canonical, credentialEntries(creds, { reply: canonical, guestText: ctx.guestText }), insideBold(canonical, canonical.indexOf(CREDENTIAL_MARKER), CREDENTIAL_MARKER.length) ? undefined : ctx.surface);
}

/** Trecho destacado pela IA: abre colado ao texto e fecha colado a ele, na mesma linha (o `*` de uma lista não abre). */
const BOLD_SPAN = /(\*{1,2})(?=[^\s*]).*?[^\s*]\1/gu;

/** O lugar do valor já está dentro de um trecho destacado pela IA? Então o valor não ganha destaque de novo. */
export function insideBold(text: string, at: number, length: number): boolean {
  const start = text.lastIndexOf("\n", at) + 1;
  const line = text.slice(start).split("\n")[0]!;
  return [...line.matchAll(BOLD_SPAN)].some((m) => start + m.index < at && at + length < start + m.index + m[0].length);
}

/** Valores para dentro de uma frase da IA: um só entra puro; vários dizem de onde é cada um. */
function inlineValues(items: readonly CredentialItem[], surface: GuestSurface | undefined): string {
  if (items.length === 1) return emphasize(items[0]!.value, surface);
  const parts = items.map((x) => `${emphasize(x.value, surface)} (${x.label})`);
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** O marcador ficou sozinho, fora de qualquer frase: o mínimo para o valor não sair solto. */
function standaloneValues(items: readonly CredentialItem[], surface: GuestSurface | undefined): string {
  if (items.length > 1) return items.map((x) => `${x.label.charAt(0).toUpperCase()}${x.label.slice(1)}: ${emphasize(x.value, surface)}`).join("\n");
  const x = items[0]!;
  return `${x.wifi ? "A senha do Wi-Fi" : "O código"} é ${emphasize(x.value, surface)}.`;
}

/**
 * Troca o marcador pelo valor (M7.5.62). Só a posição decide, nunca as palavras da frase: com texto da mesma frase antes
 * ou depois, o valor entra nela; sozinho entre frases encerradas, ganha a menor frase possível.
 */
function applyEntries(canonical: string, items: readonly CredentialItem[], surface: GuestSurface | undefined): CredentialDelivery {
  if (items.length === 0) return { text: stripCredentialMarker(canonical), delivered: false, fallback: true };
  const at = canonical.indexOf(CREDENTIAL_MARKER);
  // um marcador só vale: sobras (a cadeia já recusa repetição) somem
  const rawTail = canonical.slice(at + CREDENTIAL_MARKER.length).split(CREDENTIAL_MARKER).join("");
  const rawHead = canonical.slice(0, at);
  const head = rawHead.trimEnd();
  const tail = rawTail.trimStart();
  const joinsHead = head !== "" && !/[.!?…]$/u.test(head);
  const joinsTail = /^(?:[,;:)–-]\s*)?\p{Ll}/u.test(tail);
  const done = (text: string): CredentialDelivery => ({ text: tidy(text), delivered: true, fallback: false });

  if (!joinsHead && !joinsTail) {
    // a pontuação que fechava o marcador sozinho já vem na frase mínima
    const rest = tail.replace(/^[\s.,;:!?…]+/u, "");
    const block = standaloneValues(items, surface);
    // na mesma linha da frase seguinte, continua no parágrafo; em linha própria, segue em parágrafo próprio
    const sameLine = rest !== "" && !/^[^\S\n]*[.,;:!?…]*[^\S\n]*\n/u.test(rawTail);
    const before = head === "" ? "" : items.length > 1 || /\n\s*$/u.test(rawHead) ? `${head}\n\n` : `${head} `;
    return done(`${before}${block}${rest ? (sameLine && items.length === 1 ? " " : "\n\n") : ""}${rest}`);
  }

  const value = inlineValues(items, surface);
  // vários depois de "Seguem os dados:" ficam um por linha; um só continua na própria frase
  if (items.length > 1 && head.endsWith(":") && !joinsTail) {
    return done(`${head}\n${standaloneValues(items, surface)}\n\n${tail.replace(/^[\s.,;:!?…]+/u, "")}`);
  }
  const lead = head;
  const gapBefore = lead === "" ? "" : /[(\["“'*_]$/u.test(lead) ? "" : joinsHead || !/\n\s*$/u.test(rawHead) ? " " : "\n\n";
  if (joinsTail) return done(`${lead}${gapBefore}${value}${/^[,;:)]/u.test(tail) ? "" : " "}${tail}`);
  // a frase acaba no valor: fecha com a pontuação da IA ou com ponto final
  if (/^[.,;:!?…)\]"”'*_]/u.test(tail)) return done(`${lead}${gapBefore}${value}${tail}`);
  const ownLine = tail === "" || /^[^\S\n]*\n/u.test(rawTail);
  return done(`${lead}${gapBefore}${value}.${tail === "" ? "" : ownLine ? /^[^\S\n]*\n[^\S\n]*\n/u.test(rawTail) ? "\n\n" : "\n" : " "}${tail}`);
}
