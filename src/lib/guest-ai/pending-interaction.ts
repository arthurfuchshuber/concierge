/**
 * INTERAÇÃO PENDENTE COM VALIDADE (M7.5.4, GUEST-ACK-NONANSWER-01; puro: sem banco, rede nem relógio).
 *
 * Caso L.: perguntamos algo às 19:04; às 20:24 o hóspede mandou só "Oiii". O anti-eco (`GREETING_ECHO_WINDOW_MS`,
 * 30 min) já não valia e a IA respondeu como conversa nova: cumprimento, nome e a mesma pergunta de novo. O GPT pediu
 * (27/11 e 16/12) não resolver só aumentando a janela: a pendência é um estado com validade e expiração em código.
 *
 * Regras:
 *  - Pendência = a ÚLTIMA pergunta de verdade (frase com "?", fora as de cortesia como "tudo bem?" ou "posso ajudar
 *    em algo mais?") no bloco de falas nossas (IA ou equipe) logo antes do turno atual do hóspede. Duas perguntas no
 *    bloco: vale a última.
 *  - Válida de 0 a `PENDING_VALIDITY_MS` entre a pergunta e a última mensagem do turno; horário ausente, inválido ou
 *    fora de ordem em QUALQUER mensagem nossa ou do hóspede desde a pergunta ⇒ sem pendência (fail-closed).
 *  - Nova solicitação ou qualquer conteúdo além de cumprimento encerra a pendência (o turno vai ao modelo como sempre);
 *    a resposta do hóspede, por definição, também (ele não respondeu se só cumprimentou).
 *  - Cumprimento solto DURANTE a pendência válida: até 30 min continua o silêncio anti-eco (`shouldSilenceBareAck`);
 *    depois disso a resposta retoma o assunto sem novo cumprimento, sem o nome e sem repetir a pergunta inteira
 *    (fato `ctx:pendencia_aberta` para o modelo + remoção do cumprimento de abertura na projeção).
 *  - Expirada: conversa normal (a retomada de contato de 3 h em diante continua valendo).
 */
import { GREETING_ECHO_WINDOW_MS, isPureGreeting, normalizeAck } from "./ack-silence";
import type { HistoryEntry } from "./history";

/** Validade da pergunta nossa sem resposta. */
export const PENDING_VALIDITY_MS = 12 * 60 * 60 * 1000;

/** Perguntas de cortesia: não abrem pendência. */
const COURTESY_QUESTION =
  /^(?:(?:e |e ai |entao )?(?:tudo (?:bem|certo|tranquilo|ok|joia|otimo)(?: por ai| com voces?| com vc)?|como (?:vai|esta|estao|foi a viagem)(?: voces?| vc)?|(?:posso|podemos) ajudar(?: em| com)? (?:algo|mais alguma coisa|mais algo)(?: mais)?|precisa(?:m)? de (?:algo|mais alguma coisa)(?: mais)?|(?:ficou|tem|teria) (?:alguma|mais alguma) duvida|(?:gostou|gostaram)(?: do (?:apartamento|imovel|studio|estudio|lugar))?|(?:esta|estao) gostando(?: da estadia)?|ok|certo|combinado))$/;

export type PendingInteraction = {
  question: string;
  askedAt: string;
  ageMs: number;
  messageId: string;
};

function questionsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/[^.!?\n]*\?/g)) {
    const q = m[0].trim();
    if (!q) continue;
    const n = normalizeAck(q.replace(/\?+$/, "")).replace(/^(?:e )?(?:ola|oi|bom dia|boa tarde|boa noite)\b[^a-z]*/, "").trim();
    if (!n || COURTESY_QUESTION.test(n)) continue;
    out.push(q);
  }
  return out;
}

/**
 * Da pergunta até a última mensagem do turno, todo horário relevante (nosso e do hóspede; sistema fica de fora) existe,
 * é válido e não volta no tempo (parecer do GPT, M7.5.4). Qualquer inversão invalida a pendência.
 */
function chronological(span: readonly HistoryEntry[]): boolean {
  let prev = -Infinity;
  for (const e of span) {
    if (e.speaker !== "legacy_ai" && e.speaker !== "team" && e.speaker !== "guest") continue;
    const t = Date.parse(e.at ?? "");
    if (!Number.isFinite(t) || t < prev) return false;
    prev = t;
  }
  return true;
}

/**
 * A pendência nossa ainda válida quando o turno atual do hóspede chegou (`null` = nenhuma, expirada ou horários
 * inválidos). Não olha o conteúdo do turno: quem decide o efeito é `greetingDuringPending`.
 */
export function pendingInteraction(entries: readonly HistoryEntry[]): PendingInteraction | null {
  let i = entries.length - 1;
  while (i >= 0 && entries[i]!.speaker === "guest") i--;
  if (i < 0 || i === entries.length - 1) return null;
  const lastAt = Date.parse(entries[entries.length - 1]!.at ?? "");
  if (!Number.isFinite(lastAt)) return null;
  // bloco de falas nossas logo antes do turno (a mais recente primeiro); mensagens de sistema são ignoradas
  for (let k = i; k >= 0; k--) {
    const e = entries[k]!;
    if (e.speaker === "guest") break;
    if (e.speaker !== "legacy_ai" && e.speaker !== "team") continue;
    const qs = questionsOf(e.text ?? "");
    if (qs.length === 0) continue;
    const askedAt = Date.parse(e.at ?? "");
    if (!Number.isFinite(askedAt)) return null;
    const ageMs = lastAt - askedAt;
    if (ageMs < 0 || ageMs > PENDING_VALIDITY_MS) return null;
    if (!chronological(entries.slice(k))) return null;
    return { question: qs[qs.length - 1]!, askedAt: e.at, ageMs, messageId: e.messageId };
  }
  return null;
}

/**
 * O turno atual do hóspede é só cumprimento, sem mídia, durante uma pendência válida e
 * já fora da janela anti-eco de 30 min? Então a resposta retoma a pendência: sem novo cumprimento, sem nome, sem a
 * pergunta inteira. Dentro dos 30 min, `shouldSilenceBareAck` já cala.
 */
export function greetingDuringPending(entries: readonly HistoryEntry[]): PendingInteraction | null {
  let i = entries.length - 1;
  const turn: HistoryEntry[] = [];
  while (i >= 0 && entries[i]!.speaker === "guest") turn.unshift(entries[i--]!);
  if (turn.length === 0 || turn.some((e) => e.media != null)) return null;
  // só cumprimento: "ok"/"sim" pode ser a própria resposta à pergunta (encerra a pendência), então não entra
  if (!turn.every((e) => isPureGreeting(e.text))) return null;
  const p = pendingInteraction(entries);
  if (!p || p.ageMs <= GREETING_ECHO_WINDOW_MS) return null;
  return p;
}
