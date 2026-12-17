/**
 * M7.5.7.2 A3 · rastro individual de cada encaminhamento de pedido formal (alteração/cancelamento) — parte pura.
 *
 * Um evento `guest_ai.formal_change_handoff` em `ai_system_events` por mensagem do hóspede que gerou encaminhamento
 * com tipos formais. Registra O QUE o sistema fez (tipos, origens, desfecho real do canal, push), nunca texto.
 * Contrato do GPT (17/12/2026, 2 rodadas): lista fechada validada em runtime (o banco não tem CHECK), metadata
 * construída como objeto NOVO só com campos permitidos, `result` = falha técnica (nunca a barreira ou o assumido),
 * primeiro desfecho terminal prevalece (sem atualização). A auditoria não decide nada: é montada depois da decisão.
 */

export const FORMAL_CHANGE_EVENT_TYPE = "guest_ai.formal_change_handoff";
export const FORMAL_CHANGE_CONTRACT_VERSION = 1;

/** Tipos formais (mesmas chaves de `FORMAL_CHANGE_LABEL` do slot). */
export const FORMAL_KINDS = [
  "cancellation",
  "cancellation_exception",
  "commercial_exception",
  "dates",
  "early_checkin",
  "guest_count",
  "guest_substitution",
  "late_checkout",
  "other_conditions",
  "price",
] as const;
export type FormalKind = (typeof FORMAL_KINDS)[number];

/** Origens que contribuíram para o encaminhamento (todas, sem precedência). */
export const FORMAL_ORIGINS = [
  "modelo",
  "modelo_handoff",
  "slot_4b",
  "decisao_1_clique",
  "decisao_1_clique_pendente",
  "virada_mesmo_dia",
  "fallback_sem_modelo",
] as const;
export type FormalOrigin = (typeof FORMAL_ORIGINS)[number];

export const CHANNEL_OUTCOMES = [
  "encaminhamento_registrado",
  "mesmo_problema_fundido",
  "problema_novo",
  "atendente_ja_assumiu",
  "barrado_humano",
  "falha_encaminhamento",
] as const;
export type ChannelOutcome = (typeof CHANNEL_OUTCOMES)[number];

export const HANDOFF_FAILURES = ["gravacao_falhou", "nao_confirmado", "disputa_esgotada"] as const;
export type HandoffFailure = (typeof HANDOFF_FAILURES)[number];

export const PUSH_OUTCOMES = ["enviado", "suprimido_mesmo_problema", "sem_destinatario", "nao_aplicavel", "falhou"] as const;
export type PushOutcome = (typeof PUSH_OUTCOMES)[number];

export const URGENCIES = ["low", "normal", "high"] as const;
export type Urgency = (typeof URGENCIES)[number];

/** Resultado da gravação do encaminhamento (`applyHandoffAlert`). */
export type HandoffPersistence = "gravado" | "assumido_sem_gravar" | HandoffFailure;

export type FormalChangeChannel = "airbnb" | "guide_chat";

const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Tipos finais: só os da lista fechada, sem repetição, ordenados. Entrada que não é lista ⇒ vazio. */
export function finalFormalKinds(raw: unknown): FormalKind[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((k): k is FormalKind => has(FORMAL_KINDS, k)))].sort();
}

/** Origens válidas, sem repetição, na ordem da lista fechada. */
export function finalOrigins(raw: unknown): FormalOrigin[] {
  if (!Array.isArray(raw)) return [];
  return FORMAL_ORIGINS.filter((o) => raw.includes(o));
}

/** Origem do 4a para cada código de `openHumanDecision` (mapeamento explícito; o resto não contribui). */
export function decisionOrigin(open: { opened?: boolean; code?: string } | null | undefined): FormalOrigin | null {
  if (!open) return null;
  if (open.opened) return "decisao_1_clique";
  if (open.code === "pending_exists" || open.code === "exists") return "decisao_1_clique_pendente";
  if (open.code === "same_day_turnover") return "virada_mesmo_dia";
  return null;
}

export function channelOutcome(p: {
  barred: boolean;
  persistence?: HandoffPersistence | null;
  sameOpenHandoff?: boolean;
  sameProblem?: boolean;
}): { outcome: ChannelOutcome; failure: HandoffFailure | null } {
  if (p.barred) return { outcome: "barrado_humano", failure: null };
  if (p.persistence === "assumido_sem_gravar") return { outcome: "atendente_ja_assumiu", failure: null };
  if (p.persistence === "gravado") {
    if (!p.sameOpenHandoff) return { outcome: "encaminhamento_registrado", failure: null };
    return { outcome: p.sameProblem ? "mesmo_problema_fundido" : "problema_novo", failure: null };
  }
  // sem persistência conhecida = não comprovado
  return { outcome: "falha_encaminhamento", failure: has(HANDOFF_FAILURES, p.persistence) ? p.persistence : "nao_confirmado" };
}

/** Resultado efetivo do push (nunca inferido pela chamada). */
export type PushAttempt =
  | { kind: "not_attempted" }
  | { kind: "sent"; sent: number; failed: number }
  | { kind: "threw" };

export function pushOutcome(p: { barred: boolean; planPush: boolean; sameProblem: boolean; attempt: PushAttempt }): PushOutcome {
  if (p.barred) return "nao_aplicavel";
  if (!p.planPush) return p.sameProblem ? "suprimido_mesmo_problema" : "nao_aplicavel";
  const a = p.attempt;
  if (a.kind === "threw") return "falhou";
  if (a.kind === "not_attempted") return "falhou";
  if (a.sent > 0) return "enviado";
  return a.failed > 0 ? "falhou" : "sem_destinatario";
}

export interface FormalChangeEventInput {
  channel: FormalChangeChannel;
  tenantId: string;
  propertyId: string;
  conversationId: string;
  messageId: string;
  turnId?: string | null;
  handoff: boolean;
  kinds: unknown;
  origins: unknown;
  urgency: unknown;
  outcome: ChannelOutcome;
  failure: HandoffFailure | null;
  push: PushOutcome;
}

export interface FormalChangeEventRow {
  tenant_id: string;
  organization_id: string;
  actor_type: "AI_AGENT";
  event_type: typeof FORMAL_CHANGE_EVENT_TYPE;
  event_category: "AI_DECISION";
  entity_type: "property_chat_message";
  entity_id: string;
  action: typeof FORMAL_CHANGE_EVENT_TYPE;
  description: null;
  reason: null;
  source: "guest_ai";
  channel: FormalChangeChannel;
  metadata: FormalChangeMetadata;
  severity: "notice";
  conversation_id: string;
  property_id: string;
  correlation_id: string | null;
  result: "success" | "failure";
}

export interface FormalChangeMetadata {
  kinds: FormalKind[];
  origins: FormalOrigin[];
  urgency: Urgency;
  channel_outcome: ChannelOutcome;
  handoff_failure?: HandoffFailure;
  push: PushOutcome;
  contract_version: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Monta a linha do evento ou `null` (sem evento). Objeto NOVO, campo a campo: nada da entrada é copiado em bloco.
 */
export function buildFormalChangeEvent(input: FormalChangeEventInput): FormalChangeEventRow | null {
  if (!input.handoff) return null;
  const kinds = finalFormalKinds(input.kinds);
  if (kinds.length === 0) return null;
  if (!has(CHANNEL_OUTCOMES, input.outcome) || !has(PUSH_OUTCOMES, input.push)) return null;
  if (input.channel !== "airbnb" && input.channel !== "guide_chat") return null;
  for (const id of [input.tenantId, input.propertyId, input.conversationId, input.messageId]) {
    if (typeof id !== "string" || !UUID.test(id)) return null;
  }
  const metadata: FormalChangeMetadata = {
    kinds,
    origins: finalOrigins(input.origins),
    urgency: has(URGENCIES, input.urgency) ? input.urgency : "normal",
    channel_outcome: input.outcome,
    push: input.push,
    contract_version: FORMAL_CHANGE_CONTRACT_VERSION,
  };
  if (input.outcome === "falha_encaminhamento") {
    metadata.handoff_failure = has(HANDOFF_FAILURES, input.failure) ? input.failure : "nao_confirmado";
  }
  return {
    tenant_id: input.tenantId,
    organization_id: input.tenantId,
    actor_type: "AI_AGENT",
    event_type: FORMAL_CHANGE_EVENT_TYPE,
    event_category: "AI_DECISION",
    entity_type: "property_chat_message",
    entity_id: input.messageId,
    action: FORMAL_CHANGE_EVENT_TYPE,
    description: null,
    reason: null,
    source: "guest_ai",
    channel: input.channel,
    metadata,
    severity: "notice",
    conversation_id: input.conversationId,
    property_id: input.propertyId,
    correlation_id: typeof input.turnId === "string" && UUID.test(input.turnId) ? input.turnId : null,
    result: input.outcome === "falha_encaminhamento" ? "failure" : "success",
  };
}
