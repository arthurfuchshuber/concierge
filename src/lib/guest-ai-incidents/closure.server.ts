/**
 * "CONCLUIR CHAMADO" (M7.5.17, etapa A, 25/12/2026) — o ato explícito da equipe que encerra UM assunto da conversa:
 * uma ocorrência aberta ou uma decisão que uma pessoa assumiu. Antes, só dava para concluir uma ocorrência escrevendo ao
 * hóspede e esperando o leitor entender; "Resolver" encerra a conversa e não toca nela.
 *
 * Não mexe no que a IA fecha sozinha, na fila nem no estado da conversa, e nada chega ao hóspede. Sem migration: a
 * ocorrência termina na própria tabela; a decisão assumida termina pelo evento, porque a tabela dela só muda por RPC.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import {
  CASE_CONCLUDED_EVENT,
  CASE_ENTITY,
  loadDecisionCases,
  loadScope,
  markResolved,
  readOpenIncidents,
  siblingConversationIds,
} from "./store.server";

export type CaseKind = keyof typeof CASE_ENTITY;

export interface OpenCaseItem {
  kind: CaseKind;
  id: string;
  topic: string;
  grave: boolean;
  openedAt: string | null;
}

export type ConcludeResult = "concluded" | "already" | "failed";

/** Assuntos que a equipe pode concluir nesta conversa (e nas da mesma reserva). `null` = não foi possível ler. */
export async function listOpenCases(
  db: GuestAiDb,
  conversationId: string,
): Promise<{ items: OpenCaseItem[]; tenantId: string; propertyId: string } | null> {
  const scope = await loadScope(db, conversationId);
  if (!scope?.tenantId) return null;
  const [incidents, decisions] = await Promise.all([
    readOpenIncidents(db, scope),
    siblingConversationIds(db, scope).then((ids) => loadDecisionCases(db, ids)),
  ]);
  if (!incidents || !decisions.available) return null;
  return {
    tenantId: scope.tenantId,
    propertyId: scope.propertyId,
    items: [
      ...incidents.map((x) => ({
        kind: "incident" as const,
        id: x.id,
        topic: x.summary,
        grave: x.severity === "grave",
        openedAt: x.openedAt ?? null,
      })),
      // a decisão pendente tem os próprios botões; aqui só a que uma pessoa assumiu
      ...decisions.cases
        .filter((d) => d.status === "assumed")
        .map((d) => ({
          kind: "decision" as const,
          id: d.id,
          topic: d.topic,
          grave: false,
          openedAt: null,
        })),
    ],
  };
}

/**
 * Conclui um item. Quem chama já conferiu a permissão de atendimento na conversa. O item precisa estar aberto NESTA
 * conversa agora: dois cliques, ou o clique depois de a IA fechar, devolvem `already` e nada é regravado.
 */
export async function concludeCase(
  input: { conversationId: string; kind: CaseKind; id: string; userId: string },
  deps: {
    db: GuestAiDb;
    now?: () => Date;
    record?: (e: SystemEventInput) => Promise<boolean>;
  },
): Promise<ConcludeResult> {
  const { db } = deps;
  const open = await listOpenCases(db, input.conversationId);
  if (!open) return "failed";
  const item = open.items.find((x) => x.kind === input.kind && x.id === input.id);
  if (!item) return "already";
  const record =
    deps.record ?? ((e: SystemEventInput) => recordSystemEvent(db as unknown as SupabaseClient, e));

  if (input.kind === "incident") {
    const nowIso = (deps.now ?? (() => new Date()))().toISOString();
    const closed = await markResolved(db, input.id, "human", "Concluído pela equipe.", nowIso);
    if (!closed) {
      const after = await listOpenCases(db, input.conversationId);
      const gone = !!after && !after.items.some((x) => x.kind === input.kind && x.id === input.id);
      return gone ? "already" : "failed";
    }
  }
  const saved = await record({
    tenantId: open.tenantId,
    userId: input.userId,
    actorType: "USER",
    actorId: input.userId,
    eventType: CASE_CONCLUDED_EVENT,
    eventCategory: "CONVERSATION",
    entityType: CASE_ENTITY[input.kind],
    entityId: input.id,
    source: "atendimento",
    severity: "notice",
    conversationId: input.conversationId,
    propertyId: open.propertyId,
    metadata: { grave: item.grave, contract_version: 1 },
  });
  // ocorrência: o estado já está na tabela dela e o evento é só a autoria; decisão: sem evento, não foi concluída
  return saved || input.kind === "incident" ? "concluded" : "failed";
}
