/**
 * M7.1-CREDS-01: CONDUÇÃO PARCIAL. Puro, sem banco nem rede. Só no contrato v8.
 *
 * A credencial que a resposta entregaria pode faltar na hora do envio. O que não depende dela não pode se perder
 * junto. Quem julga o que se sustenta sozinho é a IA: ela copia da própria resposta os trechos que continuam
 * verdadeiros e úteis sem a entrega (`independentParts`). O código só prova a estrutura: cada trecho está na resposta
 * uma única vez, em frases inteiras, na ordem, sem espaço de valor nem dado sensível.
 *
 * Trecho não declarado é tratado como dependente. Qualquer dúvida ⇒ `null`: vale o comportamento de sempre (nada sai e
 * a equipe é avisada). Nenhuma frase é escrita aqui.
 */
import { hasCredentialMarker } from "@/lib/guest-ai/credential-delivery";
import { hasValueSlot } from "@/lib/guest-ai/credential-slots";
import { commitmentKindsOf, type ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { needsCredentialLookup } from "@/lib/guest-ai/outbound-text";

/** Emoji, ênfase, aspas e parênteses que podem vir depois do ponto final. */
const TRAILING_DECORATION =
  /(?:\s|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|[*_"'”’)\]])+$/u;
const endsSentence = (t: string) => /[.!?…]$/u.test(t.replace(TRAILING_DECORATION, ""));

/** Resposta só com os trechos independentes, na ordem original; `null` = não provado. */
export function independentReply(
  reply: string,
  parts: readonly string[] | undefined,
): string | null {
  if (!parts?.length) return null;
  let out = "";
  let cursor = 0;
  for (const raw of parts) {
    const part = raw.trim();
    const at = reply.indexOf(part);
    if (!part || at < cursor || reply.indexOf(part, at + 1) >= 0) return null;
    if (hasValueSlot(part) || hasCredentialMarker(part) || needsCredentialLookup(part)) return null;
    const before = reply.slice(0, at).replace(/[ \t]+$/u, "");
    const after = reply.slice(at + part.length).replace(/^[ \t]+/u, "");
    // frase inteira: um pedaço poderia inverter o sentido ("não use o portão" ⇒ "use o portão")
    if (before && !before.endsWith("\n") && !endsSentence(before)) return null;
    if (after && !after.startsWith("\n") && !endsSentence(part)) return null;
    // "Para entrar:" só apresenta o que viria depois
    if (/:$/u.test(part.replace(TRAILING_DECORATION, ""))) return null;
    const gap = reply.slice(cursor, at);
    out += out ? (/\n\s*\n/u.test(gap) ? "\n\n" : gap.includes("\n") ? "\n" : " ") : "";
    out += part;
    cursor = at + part.length;
  }
  return out;
}

/**
 * A mesma decisão, como ela ficaria sem a entrega, para passar de novo pelos validadores de sempre. `null` quando não
 * há parte provada ou quando a resposta assume outro compromisso: o código não sabe em qual trecho ele está.
 */
export function decisionWithoutDelivery(d: ModelDecision): ModelDecision | null {
  if (d.credentialDecision?.status !== "deliver") return null;
  if ((commitmentKindsOf(d) ?? []).some((k) => k !== "credential_release")) return null;
  const reply = independentReply(d.reply, d.credentialDecision.independentParts);
  if (!reply) return null;
  return {
    ...d,
    reply,
    credentialIntent: "none",
    commitments: [],
    commitmentKinds: [],
    promisedTimes: [],
    credentialDecision: { status: "none", items: [], includeAccessInstructions: false },
  };
}
