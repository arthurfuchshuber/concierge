/**
 * M7.1-CREDS-04 (25/12/2026) — QUAIS TIPOS de credencial a resposta barrada pedia e quais existiam. Puro; só nomes de
 * tipo, nunca valores nem rótulos. É o que permite saber, depois, que o que faltava voltou ao cadastro.
 *
 * Tipos: `lock`, `gate`, `pin`, `wifi`, `instructions`, `extra:<id>` e `access`, que é o pedido genérico de acesso do
 * marcador único (`[[CREDENCIAIS]]`): qualquer código de entrada o atende, como na entrega.
 */
import { extraIdFor } from "@/lib/guest-ai/credential-catalog";
import { isAccessPlaceLabel, markerRequest } from "@/lib/guest-ai/credential-delivery";
import { withoutPlaceholderValues } from "@/lib/guest-ai/credential-value";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { GuestCredentials } from "@/lib/guest-ai/types";

export interface CredentialPendingTypes {
  requested: string[];
  present: string[];
}

/** Existência por tipo, no formato do catálogo. */
export interface CredentialPresence {
  kinds: { wifi: boolean; lock: boolean; gate: boolean; pin: boolean; accessInstructions: boolean };
  /** `key` = `field_key` do Dossiê; o id é derivado dela, como na entrega. */
  extras: ReadonlyArray<{ key?: string; label: string }>;
}

export function presentTypes(p: CredentialPresence): string[] {
  const { wifi, lock, gate, pin, accessInstructions } = p.kinds;
  const access = lock || gate || pin || p.extras.some((x) => isAccessPlaceLabel(x.label));
  return [
    ...(lock ? ["lock"] : []),
    ...(gate ? ["gate"] : []),
    ...(pin ? ["pin"] : []),
    ...(wifi ? ["wifi"] : []),
    ...(accessInstructions ? ["instructions"] : []),
    ...(access ? ["access"] : []),
    ...new Set(p.extras.map((x) => `extra:${extraIdFor(x.key ?? x.label)}`)),
  ];
}

export function missingTypes(requested: readonly string[], present: readonly string[]): string[] {
  return requested.filter((t) => !present.includes(t));
}

/**
 * O que faltou nesta entrega. `null` = nada comprovado como ausente: a leitura foi negada ou falhou (não se sabe o que
 * existe), ou o motivo da recusa foi outro.
 */
export function credentialPendingOf(p: {
  /** Texto da IA antes da troca dos marcadores. */
  text: string;
  guestText?: string;
  credentials: GuestCredentials | null | undefined;
  /** Decisão estruturada (chave da UX-8 ligada); `undefined` = marcador único. */
  decision?: CredentialDecision | null;
}): CredentialPendingTypes | null {
  const creds = withoutPlaceholderValues(p.credentials);
  if (!creds) return null;
  let requested: string[];
  if (p.decision === undefined) requested = markerRequest(p.text, p.guestText ?? "");
  else if (p.decision?.status === "deliver")
    requested = [
      ...new Set(p.decision.items.map((i) => (i.type === "extra" ? `extra:${i.id}` : i.type))),
      ...(p.decision.includeAccessInstructions ? ["instructions"] : []),
    ];
  else return null;
  const present = presentTypes({
    kinds: {
      wifi: !!creds.wifiPassword,
      lock: !!creds.lockCode,
      gate: !!creds.gateCode,
      pin: !!creds.pinCode,
      accessInstructions: !!creds.accessInstructions,
    },
    extras: creds.extras ?? [],
  });
  return missingTypes(requested, present).length ? { requested, present } : null;
}
