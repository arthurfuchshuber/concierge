/**
 * UX-8 v2 — AUTORIDADE DE EXECUÇÃO das credenciais (pura). A IA JULGA o que o hóspede precisa agora e declara
 * `credentialDecision`; este módulo só confere se o que ela declarou EXISTE nas credenciais já autorizadas pela D9
 * (o `CredentialGrant` fresco do momento da entrega) e devolve exatamente isso. Nenhuma palavra do texto decide nada.
 *
 *  - decisão ausente ⇒ nada (falha fechada); `ask`/`none` ⇒ nada, mesmo com itens (inconsistência registrada);
 *  - `deliver` sem itens ⇒ inválida, nada;
 *  - item inexistente, extra desconhecido ou sem valor ⇒ REJEITADO e a entrega INTEIRA é negada: nunca se substitui um
 *    item por outro nem se entrega uma parte sob uma frase que prometia mais;
 *  - o procedimento de acesso é recurso independente: só com a declaração própria E com pelo menos um item entregue.
 * Sem valores em motivo nenhum: os motivos são códigos fixos.
 */
import type { CredentialDecision, CredentialItem } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestCredentials } from "@/lib/guest-ai/types";
import { withoutPlaceholderValues } from "@/lib/guest-ai/credential-value";
import { extraIdFor } from "@/lib/guest-ai/credential-catalog";

export type CredentialRejectReason =
  | "decision_absent"
  | "decision_not_deliver"
  | "ask_or_none_with_items"
  | "deliver_without_items"
  | "no_credentials"
  | "not_registered"
  | "unknown_extra"
  | "ambiguous_extra"
  | "catalog_unavailable";

export interface CredentialAuthorization {
  items: Array<{ label: string; value: string; phrase?: string }>;
  instructions: string | null;
  /** Códigos fixos, sem valores. Vazio quando entregou. */
  rejected: Array<{ type: CredentialItem["type"]; reason: CredentialRejectReason }>;
  /** Algo foi entregue. */
  delivered: boolean;
  /** Motivo único da negativa total (sem valores). */
  reason: CredentialRejectReason | null;
}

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

const LABELS = { wifi: "Senha do Wi-Fi", lock: "Código da Porta", gate: "Código do Portão", pin: "PIN de acesso" } as const;

const none = (reason: CredentialRejectReason, rejected: CredentialAuthorization["rejected"] = []): CredentialAuthorization => ({
  items: [],
  instructions: null,
  rejected,
  delivered: false,
  reason,
});

function valueOf(creds: GuestCredentials, item: CredentialItem): { label: string; value: string; phrase?: string } | CredentialRejectReason {
  if (item.type === "extra") {
    // identidade = field_key (ou o rótulo, sem chave); mais de um registro com o mesmo id = ambíguo, nunca o primeiro
    const hits = (creds.extras ?? []).filter((x) => extraIdFor(x.key ?? x.label) === item.id);
    if (hits.length === 0) return "unknown_extra";
    if (hits.length > 1) return "ambiguous_extra";
    const hit = hits[0]!;
    return hit.value ? { label: hit.label, value: hit.value } : "not_registered";
  }
  const v = item.type === "wifi" ? creds.wifiPassword : item.type === "lock" ? creds.lockCode : item.type === "gate" ? creds.gateCode : creds.pinCode;
  return v ? { label: LABELS[item.type], value: v, phrase: PHRASES[item.type] } : "not_registered";
}

export function authorizeCredentialDecision(
  decision: CredentialDecision | null | undefined,
  creds: GuestCredentials | null | undefined,
): CredentialAuthorization {
  if (!decision) return none("decision_absent");
  if (decision.status === "ask" || decision.status === "none")
    return none(decision.items.length ? "ask_or_none_with_items" : "decision_not_deliver");
  if (decision.items.length === 0) return none("deliver_without_items");
  creds = withoutPlaceholderValues(creds);
  if (!creds) return none("no_credentials");
  const items: Array<{ label: string; value: string; phrase?: string }> = [];
  const rejected: CredentialAuthorization["rejected"] = [];
  const seen = new Set<string>();
  for (const it of decision.items) {
    const key = it.type === "extra" ? `extra:${it.id}` : it.type;
    if (seen.has(key)) continue;
    seen.add(key);
    const r = valueOf(creds, it);
    if (typeof r === "string") rejected.push({ type: it.type, reason: r });
    else items.push(r);
  }
  // rejeitou algum ⇒ nega TUDO (nunca entrega parte sob uma frase que prometia o conjunto)
  if (rejected.length) return none(rejected[0]!.reason, rejected);
  const proc = decision.includeAccessInstructions && creds.accessInstructions ? creds.accessInstructions.trim() : null;
  return { items, instructions: proc || null, rejected: [], delivered: true, reason: null };
}
