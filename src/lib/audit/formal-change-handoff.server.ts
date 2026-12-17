/**
 * M7.5.7.2 A3 · gravador do rastro de encaminhamento de pedido formal (`ai_system_events`).
 *
 * Só INSERT (imutabilidade operacional por privilégio e disciplina de escrita: nenhum update/delete/upsert aqui; o
 * service_role ainda pode alterar a tabela, limitação conhecida). Lê o `{ error }` do supabase-js, que não lança:
 * uma recusa do banco nunca passa por gravada. Nunca lança: a auditoria não derruba a entrega, o encaminhamento nem
 * o push. Idempotência de melhor esforço por (`entity_id`, `event_type`): o primeiro desfecho terminal prevalece;
 * um reprocesso com outro desfecho só vai ao log técnico. Logs com enumerações e ids, nunca texto do hóspede.
 */
import {
  FORMAL_CHANGE_EVENT_TYPE,
  buildFormalChangeEvent,
  channelOutcome,
  pushOutcome,
  type FormalChangeChannel,
  type FormalChangeEventRow,
  type HandoffPersistence,
  type PushAttempt,
} from "./formal-change-handoff";

export type FormalChangeWriteStatus = "gravado" | "ja_existia" | "rejeitado_integridade" | "falhou";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const log = (msg: string) => console.warn(`[a3-audit] ${msg}`);

async function integrityOk(db: Db, ev: FormalChangeEventRow): Promise<boolean | null> {
  const { data: msg, error: e1 } = await db
    .from("property_chat_messages")
    .select("id, conversation_id")
    .eq("id", ev.entity_id)
    .maybeSingle();
  if (e1) return null;
  if (!msg || msg.conversation_id !== ev.conversation_id) return false;
  const { data: conv, error: e2 } = await db
    .from("property_chat_conversations")
    .select("id, property_id")
    .eq("id", ev.conversation_id)
    .maybeSingle();
  if (e2) return null;
  if (!conv || conv.property_id !== ev.property_id) return false;
  const { data: prop, error: e3 } = await db.from("properties").select("id, owner_id").eq("id", ev.property_id).maybeSingle();
  if (e3) return null;
  return !!prop && prop.owner_id === ev.tenant_id;
}

/** Grava o evento (ou não) e devolve o que aconteceu. Nunca lança. */
export async function recordFormalChangeHandoff(db: Db, ev: FormalChangeEventRow): Promise<FormalChangeWriteStatus> {
  try {
    const ok = await integrityOk(db, ev);
    if (ok === null) {
      log(`falhou leitura_integridade msg=${ev.entity_id}`);
      return "falhou";
    }
    if (!ok) {
      log(`rejeitado_integridade msg=${ev.entity_id} conv=${ev.conversation_id}`);
      return "rejeitado_integridade";
    }
    const { data: prior, error: e0 } = await db
      .from("ai_system_events")
      .select("id, metadata")
      .eq("conversation_id", ev.conversation_id)
      .eq("event_type", FORMAL_CHANGE_EVENT_TYPE)
      .eq("entity_id", ev.entity_id)
      .limit(2);
    if (e0) {
      log(`falhou leitura_existente msg=${ev.entity_id}`);
      return "falhou";
    }
    if (Array.isArray(prior) && prior.length > 0) {
      const before = prior[0]?.metadata?.channel_outcome;
      if (before !== ev.metadata.channel_outcome) {
        log(`divergencia msg=${ev.entity_id} primeiro=${String(before)} agora=${ev.metadata.channel_outcome}`);
      }
      if (prior.length > 1) log(`duplicidade msg=${ev.entity_id}`);
      return "ja_existia";
    }
    const { error } = await db.from("ai_system_events").insert(ev);
    if (error) {
      log(`falhou insert msg=${ev.entity_id} code=${String(error.code ?? "")}`);
      return "falhou";
    }
    return "gravado";
  } catch (e) {
    log(`falhou excecao msg=${ev.entity_id} ${e instanceof Error ? e.name : "erro"}`);
    return "falhou";
  }
}

export interface AuditFormalChangeTurnInput {
  channel: FormalChangeChannel;
  tenantId: string | null | undefined;
  propertyId: string;
  conversationId: string;
  messageId: string | null | undefined;
  reply: {
    handoff: boolean;
    handoffUrgency?: string | null;
    formalChange?: { kinds: readonly string[]; origins: readonly string[]; turnId?: string | null } | null;
  } | null;
  barred: boolean;
  plan?: { push: boolean; sameOpenHandoff: boolean; sameProblem: boolean; persistence?: HandoffPersistence } | null;
  push: PushAttempt;
}

/**
 * Ponto único dos canais: monta e grava o evento do turno, se houver pedido formal encaminhado. Nunca lança e não
 * devolve nada que o canal use para decidir (a decisão já foi tomada).
 */
export async function auditFormalChangeTurn(db: Db, input: AuditFormalChangeTurnInput): Promise<FormalChangeWriteStatus | null> {
  try {
    const fc = input.reply?.formalChange;
    if (!input.reply || !fc || !input.tenantId || !input.messageId) return null;
    const out = channelOutcome({
      barred: input.barred,
      persistence: input.plan?.persistence ?? null,
      sameOpenHandoff: input.plan?.sameOpenHandoff,
      sameProblem: input.plan?.sameProblem,
    });
    const ev = buildFormalChangeEvent({
      channel: input.channel,
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      turnId: fc.turnId ?? null,
      handoff: input.reply.handoff,
      kinds: fc.kinds,
      origins: fc.origins,
      urgency: input.reply.handoffUrgency,
      outcome: out.outcome,
      failure: out.failure,
      push: pushOutcome({
        barred: input.barred,
        planPush: input.plan?.push ?? false,
        sameProblem: input.plan?.sameProblem ?? false,
        attempt: input.push,
      }),
    });
    if (!ev) return null;
    return await recordFormalChangeHandoff(db, ev);
  } catch (e) {
    log(`falhou montagem ${e instanceof Error ? e.name : "erro"}`);
    return "falhou";
  }
}
