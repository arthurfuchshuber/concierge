/**
 * "CONCLUIR CHAMADO" (M7.5.17, etapa A, 25/12/2026) — o ato explícito da equipe que encerra UM assunto da conversa:
 * uma ocorrência aberta, uma decisão que uma pessoa assumiu ou um problema que a IA transferiu. Antes, só dava para concluir uma ocorrência escrevendo ao
 * hóspede e esperando o leitor entender; "Resolver" encerra a conversa e não toca nela.
 *
 * Não mexe no que a IA fecha sozinha, na fila nem no estado da conversa, e nada chega ao hóspede. Sem migration: a
 * ocorrência termina na própria tabela; a decisão assumida e o problema transferido terminam pelo evento.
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
  readOpenIncident,
  readOpenIncidents,
  siblingConversationIds,
} from "./store.server";
import {
  CLOSURE_PROPOSALS_ON,
  readProposals,
  type ClosureProposal,
} from "./closure-proposal.server";
import { PROBLEM_CASES_READ, loadProblemCases } from "./problem-transfer.server";

export type CaseKind = keyof typeof CASE_ENTITY;

export interface OpenCaseItem {
  kind: CaseKind;
  id: string;
  topic: string;
  grave: boolean;
  openedAt: string | null;
  /** A IA propôs encerrar e espera a equipe (M7.5.17, etapa B). */
  proposal?: ClosureProposal;
}

export type ConcludeResult = "concluded" | "already" | "failed";

/** Assuntos que a equipe pode concluir nesta conversa (e nas da mesma reserva). `null` = não foi possível ler. */
export async function listOpenCases(
  db: GuestAiDb,
  conversationId: string,
  readProblems: boolean = PROBLEM_CASES_READ,
  withProposals: boolean = CLOSURE_PROPOSALS_ON,
): Promise<OpenCaseItem[] | null> {
  const scope = await loadScope(db, conversationId);
  if (!scope?.tenantId) return null;
  const ids = await siblingConversationIds(db, scope);
  const [incidents, decisions, problems] = await Promise.all([
    readOpenIncidents(db, scope),
    loadDecisionCases(db, ids),
    readProblems ? loadProblemCases(db, ids) : null,
  ]);
  if (!incidents || !decisions.available || decisions.closuresUnread) return null;
  if (problems && !problems.available) return null;
  // sem conseguir ler as propostas, o chamado aparece sem elas: continua podendo ser concluído
  const proposals = withProposals
    ? await readProposals(
        db,
        ids,
        incidents.map((x) => x.id),
      )
    : null;
  return [
    ...incidents.map((x) => ({
      kind: "incident" as const,
      id: x.id,
      topic: x.summary,
      grave: x.severity === "grave",
      openedAt: x.openedAt ?? null,
      ...(proposals?.pending.has(x.id) ? { proposal: proposals.pending.get(x.id)! } : {}),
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
    ...(problems?.cases ?? []).map((p) => ({
      kind: "problem" as const,
      id: p.id,
      topic: p.topic,
      grave: false,
      openedAt: p.openedAt,
    })),
  ];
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
  const scope = await loadScope(db, input.conversationId);
  if (!scope?.tenantId) return "failed";
  const record =
    deps.record ?? ((e: SystemEventInput) => recordSystemEvent(db as unknown as SupabaseClient, e));

  let grave = false;
  if (input.kind === "incident") {
    // pelo id, não pela lista: a lista tem limite e um chamado além dele pareceria já concluído
    const open = await readOpenIncident(db, scope, input.id);
    if (open === null) return "failed";
    if (!open) return "already";
    grave = open.severity === "grave";
    const nowIso = (deps.now ?? (() => new Date()))().toISOString();
    if (!(await markResolved(db, input.id, "human", "Concluído pela equipe.", nowIso)))
      return (await readOpenIncident(db, scope, input.id)) === undefined ? "already" : "failed";
  } else if (input.kind === "problem") {
    const problems = await loadProblemCases(db, await siblingConversationIds(db, scope), {
      id: input.id,
    });
    if (!problems.available) return "failed";
    if (!problems.cases.some((p) => p.id === input.id)) return "already";
  } else {
    const ids = await siblingConversationIds(db, scope);
    const decisions = await loadDecisionCases(db, ids);
    if (!decisions.available || decisions.closuresUnread) return "failed";
    if (!decisions.cases.some((d) => d.status === "assumed" && d.id === input.id)) return "already";
  }
  const saved = await record({
    tenantId: scope.tenantId,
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
    propertyId: scope.propertyId,
    metadata: { grave, contract_version: 1 },
  });
  // ocorrência: o estado já está na tabela dela e o evento é só a autoria; decisão e problema: sem evento, não foi concluído
  return saved || input.kind === "incident" ? "concluded" : "failed";
}
