/**
 * UX-5 (PR 2): ESPAÇOS TIPADOS do contrato v8. Puro, sem banco nem rede.
 *
 * A IA escreve a frase inteira e põe um espaço no ponto exato de cada dado ("a senha é [[valor:wifi]]"). O código
 * confere a autoridade e coloca só o valor ali: não escreve rótulo, frase nem lista.
 *
 * A conferência é só ESTRUTURAL: cada item declarado tem o seu espaço, cada espaço tem o seu item, e nenhum valor
 * oculto ou marcador fica no texto. Relevância, tom, tamanho e estilo não são assunto deste módulo.
 * Os motivos são códigos fixos, sem valores.
 */
import { authorizeCredentialDecision } from "@/lib/guest-ai/credential-authority";
import { emphasize, hasCredentialMarker } from "@/lib/guest-ai/credential-delivery";
import { isPlaceholderCredentialValue } from "@/lib/guest-ai/credential-value";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { finalizeForChannel } from "@/lib/guest-ai/turn/channel-format";
import type { GuestCredentials, GuestSurface } from "@/lib/guest-ai/types";

/** Espaço do procedimento de acesso (`includeAccessInstructions`). */
export const INSTRUCTIONS_SLOT = "acesso";

/** Qualquer tentativa de espaço, bem escrita ou não. */
const SLOT_ANY = /\[{1,2}\s*valor\s*:[^\]\n]*\]{1,2}/giu;
/** Única forma aceita. */
const SLOT_EXACT = /^\[\[valor:(wifi|lock|gate|pin|acesso|extra:x[0-9a-f]{6})\]\]$/u;
/** Ênfase escrita pela IA em volta do espaço: quem destaca o valor é o canal. */
const SLOT_EMPHASIS = /(\*{1,2}|_{1,2}|`)(\[\[valor:[a-z0-9:]+\]\])\1/gu;
const BRACKETED = /\[([^[\]\n]{1,60})\]/gu;
const ANY_TAG = /\[\[[^\]]*\]\]|\{\{[^}]*\}\}/u;

export type SlotProblem =
  | "slot_malformed"
  | "slot_duplicated"
  | "slot_without_item"
  | "item_without_slot"
  | "slot_without_delivery"
  | "marker_mixed"
  | "masked_value";

/** Chave do espaço de cada item declarado. */
function declaredSlots(decision: CredentialDecision): Set<string> {
  const keys = new Set(decision.items.map((i) => (i.type === "extra" ? `extra:${i.id}` : i.type)));
  if (decision.includeAccessInstructions) keys.add(INSTRUCTIONS_SLOT);
  return keys;
}

export function hasValueSlot(text: string): boolean {
  return (text.match(SLOT_ANY) ?? []).length > 0;
}

/** Troca cada espaço pelo texto dado, para as conferências que leem só a frase. */
export function replaceValueSlots(text: string, replacement: string): string {
  return text.replace(SLOT_ANY, () => replacement);
}

/** A resposta e a decisão contam a mesma história? Vazio = sim. */
export function slotProblems(
  text: string,
  decision: CredentialDecision | null | undefined,
): SlotProblem[] {
  const problems = new Set<SlotProblem>();
  const found = new Set<string>();
  for (const raw of text.match(SLOT_ANY) ?? []) {
    const key = SLOT_EXACT.exec(raw)?.[1];
    if (!key) problems.add("slot_malformed");
    else if (found.has(key)) problems.add("slot_duplicated");
    else found.add(key);
  }
  if (hasCredentialMarker(text)) problems.add("marker_mixed");
  for (const m of text.matchAll(BRACKETED))
    if (isPlaceholderCredentialValue(m[1])) problems.add("masked_value");
  if (decision?.status === "deliver") {
    const declared = declaredSlots(decision);
    for (const k of found) if (!declared.has(k)) problems.add("slot_without_item");
    for (const k of declared) if (!found.has(k)) problems.add("item_without_slot");
  } else if (found.size > 0) problems.add("slot_without_delivery");
  return [...problems];
}

/** Sinal interno que guarda o lugar de um valor enquanto o resto do texto é tratado. */
const HOLD = (i: number) => `\uE000${i}\uE001`;
const HOLD_ANY = /\uE000(\d+)\uE001/gu;

export interface PreparedSlots {
  /** Texto com os lugares guardados, sem nenhum valor. */
  text: string;
  /** Coloca os valores. Última etapa: nada mais mexe no texto depois dela. */
  fill: (text: string) => string;
  delivered: boolean;
  /** A entrega não fecha: nada sai e a conversa vai para a equipe. */
  failed: boolean;
}

export function prepareValueSlots(
  text: string,
  creds: GuestCredentials | null | undefined,
  decision: CredentialDecision | null | undefined,
  surface: GuestSurface | undefined,
): PreparedSlots {
  const clean = text.replace(/[\uE000\uE001]/gu, "").replace(SLOT_EMPHASIS, "$2");
  const fail: PreparedSlots = {
    text: replaceValueSlots(clean, ""),
    fill: (t) => t,
    delivered: false,
    failed: true,
  };
  if (slotProblems(clean, decision).length > 0) return fail;
  if (decision?.status !== "deliver")
    return { text: clean, fill: (t) => t, delivered: false, failed: false };

  const auth = authorizeCredentialDecision(decision, creds);
  if (!auth.delivered) return fail;
  const values = new Map<string, string>();
  for (const it of auth.items) {
    // um valor com cara de marcador seria cortado adiante e chegaria quebrado
    if (ANY_TAG.test(it.value)) return fail;
    values.set(it.key, emphasize(it.value, surface));
  }
  if (decision.includeAccessInstructions) {
    const procedure = finalizeForChannel(auth.instructions ?? "", surface);
    if (!procedure || ANY_TAG.test(procedure)) return fail;
    values.set(INSTRUCTIONS_SLOT, procedure);
  }

  const held: string[] = [];
  let missing = false;
  const template = clean.replace(SLOT_ANY, (raw) => {
    const value = values.get(SLOT_EXACT.exec(raw)?.[1] ?? "");
    if (value === undefined) {
      missing = true;
      return "";
    }
    held.push(value);
    return HOLD(held.length - 1);
  });
  if (missing) return fail;
  return {
    text: template,
    fill: (t) => t.replace(HOLD_ANY, (_m, i: string) => held[Number(i)] ?? ""),
    delivered: true,
    failed: false,
  };
}

/** Conferência final: todos os lugares guardados chegaram inteiros até a hora de colocar os valores. */
export function slotsIntact(before: string, after: string): boolean {
  const ids = (t: string) => (t.match(HOLD_ANY) ?? []).join("");
  return ids(before) === ids(after) && !/[\uE000\uE001]/u.test(after.replace(HOLD_ANY, ""));
}
