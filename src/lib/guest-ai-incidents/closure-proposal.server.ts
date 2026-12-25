/**
 * PROPOSTA DE ENCERRAMENTO (M7.5.17, etapa B, 25/12/2026) — na dúvida, a IA propõe e uma pessoa confirma.
 *
 * O leitor de ocorrências fecha sozinho o que está claro. Quando não cabe a ele fechar (dúvida, ocorrência grave que o
 * hóspede diz resolvida, conversa assumida por uma pessoa), registra uma proposta. Ela não encerra nada: a equipe conclui
 * ou responde "Ainda não". Só eventos em `ai_system_events`, com ids e sem a fala do hóspede.
 *
 * A proposta vale para o que foi lido: fala nova do hóspede a invalida, e a recusa vale para aquela proposta. Nada expira
 * fechando. Falha de leitura = desconhecido: não propõe, não mostra proposta e não conclui.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventIdOf, recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import {
  CASE_ENTITY,
  loadScope,
  readOpenIncident,
  siblingConversationIds,
  type ConversationScope,
} from "./store.server";

/**
 * Propor em vez de fechar só vale junto com a tela que mostra a proposta: sem ela, o que a IA fecha hoje ficaria aberto
 * sem ninguém ver. Até lá o leitor age como antes, com o mesmo texto de instrução.
 */
export const CLOSURE_PROPOSALS_ON: boolean = false;

export const CLOSURE_PROPOSED_EVENT = "guest_ai.closure_proposed";
export const CLOSURE_DECLINED_EVENT = "guest_ai.closure_declined";

/** Última fala lida pelo modelo: é o estado sobre o qual a proposta vale. */
export interface ProposalBasis {
  messageId: string;
  at: string;
}
export interface ClosureProposal {
  id: string;
  /** A tela mostra a fala lendo a mensagem; o evento não a copia. */
  basisMessageId: string;
  proposedAt: string;
}
export interface IncidentProposals {
  /** Propostas à espera da equipe, por ocorrência. */
  pending: ReadonlyMap<string, ClosureProposal>;
  /** Ocorrências cuja última proposta a equipe recusou. */
  declined: ReadonlySet<string>;
}

type Recorder = (e: SystemEventInput) => Promise<boolean>;
type Row = Record<string, unknown>;

/** O hóspede falou depois do que foi lido? `null` = não foi possível saber. */
async function guestSpokeAfter(
  db: GuestAiDb,
  conversationIds: readonly string[],
): Promise<((basis: ProposalBasis) => boolean) | null> {
  try {
    const { data, error } = await db
      .from("property_chat_messages")
      .select("id, created_at")
      .in("conversation_id", [...conversationIds])
      .eq("role", "user")
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data)) return null;
    const last = data[0] as { id?: unknown; created_at?: unknown } | undefined;
    // mesmo instante em outra mensagem conta como fala nova: na dúvida a proposta não vale
    return (b) =>
      !!last &&
      last.id !== b.messageId &&
      !(Date.parse(String(last.created_at)) < Date.parse(b.at));
  } catch {
    return null;
  }
}

/** Situação das propostas das ocorrências abertas informadas. `null` = não foi possível ler. */
export async function readProposals(
  db: GuestAiDb,
  conversationIds: readonly string[],
  incidentIds: readonly string[],
): Promise<IncidentProposals | null> {
  const pending = new Map<string, ClosureProposal>();
  const declined = new Set<string>();
  if (!incidentIds.length) return { pending, declined };
  try {
    const { data, error } = await db
      .from("ai_system_events")
      .select("id, event_type, entity_id, created_at, metadata")
      .in("event_type", [CLOSURE_PROPOSED_EVENT, CLOSURE_DECLINED_EVENT])
      .eq("entity_type", CASE_ENTITY.incident)
      .in("entity_id", [...incidentIds])
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(500);
    if (error || !Array.isArray(data)) return null;
    const rows = data as Row[];
    if (!rows.length) return { pending, declined };
    const spoke = await guestSpokeAfter(db, conversationIds);
    if (!spoke) return null;
    const meta = (r: Row) => (r["metadata"] ?? {}) as Row;
    const refused = new Set(
      rows
        .filter((r) => r["event_type"] === CLOSURE_DECLINED_EVENT)
        .map((r) => String(meta(r)["proposal_id"])),
    );
    const seen = new Set<string>();
    for (const r of rows) {
      const incidentId = String(r["entity_id"]);
      // a última proposta decide; o desempate por id já veio da consulta
      if (r["event_type"] !== CLOSURE_PROPOSED_EVENT || seen.has(incidentId)) continue;
      seen.add(incidentId);
      const id = String(r["id"]);
      const basis = {
        messageId: String(meta(r)["basis_message_id"]),
        at: String(meta(r)["basis_at"]),
      };
      if (refused.has(id)) declined.add(incidentId);
      else if (!spoke(basis))
        pending.set(incidentId, {
          id,
          basisMessageId: basis.messageId,
          proposedAt: String(r["created_at"]),
        });
    }
    return { pending, declined };
  } catch {
    return null;
  }
}

/** Alguma conversa desta estadia está assumida por uma pessoa? Sem conseguir ler ⇒ sim: a IA não fecha no escuro. */
export async function assumedByPerson(
  db: GuestAiDb,
  conversationIds: readonly string[],
): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("property_chat_conversations")
      .select("id, status")
      .in("id", [...conversationIds]);
    if (error || !Array.isArray(data)) return true;
    return data.some((c: { status?: unknown }) => c.status === "assigned");
  } catch {
    return true;
  }
}

const event = (
  scope: ConversationScope & { tenantId: string | null },
  incidentId: string,
  over: Pick<SystemEventInput, "id" | "actorType" | "eventType" | "source" | "metadata"> &
    Partial<SystemEventInput>,
): SystemEventInput => ({
  tenantId: scope.tenantId,
  eventCategory: "CONVERSATION",
  entityType: CASE_ENTITY.incident,
  entityId: incidentId,
  severity: "notice",
  conversationId: scope.id,
  propertyId: scope.propertyId,
  ...over,
});

/** Registra a proposta, se o que o modelo leu ainda vale. `false` = nada foi proposto. */
export async function proposeClosure(
  db: GuestAiDb,
  p: {
    scope: ConversationScope & { tenantId: string | null };
    conversationIds: readonly string[];
    incidentId: string;
    basis: ProposalBasis;
  },
  record: Recorder = (e) => recordSystemEvent(db as unknown as SupabaseClient, e),
): Promise<boolean> {
  const [open, spoke] = await Promise.all([
    readOpenIncident(db, p.scope, p.incidentId),
    guestSpokeAfter(db, p.conversationIds),
  ]);
  if (!open || !spoke || spoke(p.basis)) return false;
  return record(
    event(p.scope, p.incidentId, {
      // a mesma leitura dá sempre a mesma proposta: repetir não ressuscita a que foi recusada
      id: eventIdOf(CLOSURE_PROPOSED_EVENT, `${p.incidentId}:${p.basis.messageId}`),
      actorType: "AI_AGENT",
      eventType: CLOSURE_PROPOSED_EVENT,
      source: "guest_ai",
      metadata: {
        basis_message_id: p.basis.messageId,
        basis_at: p.basis.at,
        contract_version: 1,
      },
    }),
  );
}

export type DeclineResult = "declined" | "stale" | "failed";

/** "Ainda não": recusa ESTA proposta. A ocorrência segue aberta. Quem chama já conferiu a permissão na conversa. */
export async function declineProposal(
  input: { conversationId: string; incidentId: string; proposalId: string; userId: string },
  deps: { db: GuestAiDb; record?: Recorder },
): Promise<DeclineResult> {
  const { db } = deps;
  const scope = await loadScope(db, input.conversationId);
  if (!scope?.tenantId) return "failed";
  const open = await readOpenIncident(db, scope, input.incidentId);
  if (open === null) return "failed";
  if (!open) return "stale";
  const state = await readProposals(db, await siblingConversationIds(db, scope), [
    input.incidentId,
  ]);
  if (!state) return "failed";
  if (state.pending.get(input.incidentId)?.id !== input.proposalId) return "stale";
  const record =
    deps.record ?? ((e: SystemEventInput) => recordSystemEvent(db as unknown as SupabaseClient, e));
  const saved = await record(
    event(scope, input.incidentId, {
      id: eventIdOf(CLOSURE_DECLINED_EVENT, input.proposalId),
      actorType: "USER",
      userId: input.userId,
      actorId: input.userId,
      eventType: CLOSURE_DECLINED_EVENT,
      source: "atendimento",
      metadata: { proposal_id: input.proposalId, contract_version: 1 },
    }),
  );
  return saved ? "declined" : "failed";
}
