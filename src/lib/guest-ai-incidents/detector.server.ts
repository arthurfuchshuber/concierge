/**
 * DETECTOR DE OCORRÊNCIA (15/11/2026): depois de cada fala do hóspede (ou da equipe, quando há chamado aberto), um
 * modelo barato lê a conversa CENTRAL (WhatsApp + plataforma + guia) e decide abrir, reabrir ou fechar o chamado.
 * Roda em segundo plano: nunca atrasa nem derruba a resposta. Texto passa pela varredura de segredos antes do modelo.
 * Abrir um chamado também encaminha a conversa à equipe (status `needs_human`, urgência alta) e envia o push.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmMessage, LlmResult } from "@/lib/guest-ai/llm/contracts";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { getGuestAiDb, type GuestAiDb } from "@/lib/guest-ai/data/client.server";
import {
  buildDetectorMessages,
  incidentGate,
  incidentHandoffReason,
  parseDetectorOutput,
  type CentralMessage,
  type DetectorAction,
  type DetectorTrigger,
  type IncidentView,
} from "./contracts";
import { CLOSURE_PROPOSALS_ON, assumedByPerson, proposeClosure, readProposals } from "./closure-proposal.server";
import {
  insertIncident,
  loadCentralMessages,
  loadEntryState,
  loadOpenIncidents,
  loadRecentlyResolved,
  loadScope,
  markReopened,
  markResolved,
  siblingConversationIds,
} from "./store.server";

export interface DetectorDeps {
  db?: GuestAiDb;
  llm?: (messages: LlmMessage[]) => Promise<LlmResult>;
  now?: () => number;
  /** Encaminha a conversa à equipe e envia o push ao abrir (padrão: handoff real). */
  notifyOpened?: (p: { conversationId: string; propertyId: string; guestName: string | null; summary: string; severity: string }) => Promise<void>;
  enabled?: boolean;
  /** Teste: liga as propostas de encerramento (padrão: `CLOSURE_PROPOSALS_ON`). */
  proposals?: boolean;
}

export type DetectorOutcome =
  | { status: "skipped"; reason: string }
  | { status: "none" }
  | { status: "applied"; action: DetectorAction["action"]; incidentId: string | null }
  | { status: "blocked"; reason: string }
  | { status: "error" };

export interface DetectorInput {
  conversationId: string;
  trigger: DetectorTrigger;
  messageId?: string | null;
  /** Releitura (M7.5.8): a IA falhou e a fala ficou sem resposta. Só serve para abrir ocorrência grave. */
  replyFailed?: boolean;
}

export function incidentsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_INCIDENTS"] !== "off";
}

async function defaultNotify(db: GuestAiDb, p: { conversationId: string; propertyId: string; guestName: string | null; summary: string; severity: string }) {
  const reason = incidentHandoffReason(p.summary);
  await db
    .from("property_chat_conversations")
    .update({ status: "needs_human", handoff_reason: reason, handoff_urgency: "high", handoff_at: new Date().toISOString() })
    .eq("id", p.conversationId)
    .neq("status", "assigned");
  const { getPropertyNotifiableUsers, sendHandoffPush } = await import("@/lib/handoff.server");
  const userIds = await getPropertyNotifiableUsers(db as never, p.propertyId);
  await sendHandoffPush(db as never, {
    userIds, conversationId: p.conversationId, propertyName: null, guestName: p.guestName, guestMessage: null,
    checkinDate: null, reason, urgency: "high",
  } as never);
}

export async function runIncidentDetector(
  input: DetectorInput,
  deps: DetectorDeps = {},
): Promise<DetectorOutcome> {
  try {
    if (!(deps.enabled ?? incidentsEnabled())) return { status: "skipped", reason: "off" };
    const db = deps.db ?? (await getGuestAiDb());
    const nowMs = (deps.now ?? Date.now)();
    const scope = await loadScope(db, input.conversationId);
    if (!scope || !scope.tenantId) return { status: "skipped", reason: "scope" };

    const [open, resolved] = await Promise.all([loadOpenIncidents(db, scope), loadRecentlyResolved(db, scope, nowMs)]);
    // a equipe só pode FECHAR: sem chamado aberto não há o que avaliar (poupa custo)
    if (input.trigger === "team" && open.length === 0) return { status: "skipped", reason: "no_open_incident" };

    const alreadyOpened = (xs: readonly IncidentView[]) => !!input.messageId && xs.some((x) => x.openedMessageId === input.messageId);
    if (input.replyFailed && alreadyOpened(open)) return { status: "skipped", reason: "already_open" };

    const ids = await siblingConversationIds(db, scope);
    const [raw, entry] = await Promise.all([loadCentralMessages(db, ids, 30), loadEntryState(db, scope)]);
    // mensagem automática é contexto: quem "falou por último" é sempre hóspede, equipe ou IA
    const last = raw.filter((m) => m.speaker !== "system").at(-1);
    if (!last) return { status: "skipped", reason: "no_messages" };
    if (last.speaker === "ai") return { status: "skipped", reason: "last_is_ai" };
    // só vale enquanto a última fala é a que ficou sem resposta: a mais nova tem a própria leitura e a própria resposta
    const superseded = (xs: readonly CentralMessage[]) => xs.filter((m) => m.speaker !== "system").at(-1)?.id !== input.messageId;
    if (input.replyFailed && superseded(raw)) return { status: "skipped", reason: "superseded" };
    const messages = raw.map((m) => ({ ...m, text: SECRET_SCRUBBER.apply(m.text) }));

    // propostas (M7.5.17, etapa B): `null` = recusas ilegíveis; a trava abaixo não deixa propor nem fechar sem elas
    const proposalsOn = deps.proposals ?? CLOSURE_PROPOSALS_ON;
    const known = proposalsOn ? await readProposals(db, ids, open.map((x) => x.id)) : null;
    const prompt = buildDetectorMessages({
      trigger: input.trigger, messages, open, recentlyResolved: resolved, entry,
      ...(proposalsOn ? { proposals: { declined: known?.declined ?? new Set<string>() } } : {}),
      ...(input.replyFailed ? { replyFailed: true } : {}),
    });
    const r = deps.llm
      ? await deps.llm(prompt)
      : await generateGuestLlm({
          purpose: "guest_classification",
          model: GUEST_AI_RESERVE_MODEL,
          messages: prompt,
          maxOutputTokens: 400,
          reasoningEffort: "low",
          responseFormat: "json",
          timeoutMs: 12_000,
          traceId: "guest-incident-detector",
          cost: { origin: "incident.detection", conversationId: input.conversationId },
        });
    if (!r.ok || r.finishReason !== "stop") return { status: "error" };

    const action = parseDetectorOutput(r.text, { open: open.map((x) => x.id), resolved: resolved.map((x) => x.id), proposals: proposalsOn });
    // rastro sem texto de hóspede: separa erro do modelo de contexto que faltou
    console.info("[guest-ai:incidents]", { trigger: input.trigger, ...(input.replyFailed ? { replyFailed: true } : {}), action: action.action, entry, systemMessages: raw.filter((m) => m.speaker === "system").length });
    if (action.action === "none") return { status: "none" };
    // o resto já foi julgado na primeira leitura desta mesma fala
    if (input.replyFailed && !(action.action === "open" && action.severity === "grave")) return { status: "none" };
    const gate = incidentGate(action, {
      trigger: input.trigger,
      open,
      ...(proposalsOn ? { proposals: { assumed: known ? await assumedByPerson(db, ids) : null } } : {}),
    });
    if (!gate.allowed) return { status: "blocked", reason: gate.reason ?? "gate" };

    if (gate.propose && (action.action === "resolve" || action.action === "propose")) {
      if (!last.id) return { status: "error" };
      const saved = await proposeClosure(db, { scope, conversationIds: ids, incidentId: action.incidentId, basis: { messageId: last.id, at: last.at } });
      return saved ? { status: "applied", action: "propose", incidentId: action.incidentId } : { status: "blocked", reason: "proposal_not_recorded" };
    }
    if (action.action === "propose") return { status: "none" };

    const nowIso = new Date(nowMs).toISOString();
    if (action.action === "open") {
      if (input.replyFailed) {
        // enquanto esta leitura corria, a primeira pode ter aberto ou alguém pode ter falado
        const [openNow, rawNow] = await Promise.all([loadOpenIncidents(db, scope), loadCentralMessages(db, ids, 30)]);
        if (alreadyOpened(openNow)) return { status: "skipped", reason: "already_open" };
        if (superseded(rawNow)) return { status: "skipped", reason: "superseded" };
      }
      const id = await insertIncident(db, { tenantId: scope.tenantId, scope, summary: action.summary, severity: action.severity, category: action.category, messageId: input.messageId ?? null });
      if (!id) return { status: "error" };
      try {
        await (deps.notifyOpened
          ? deps.notifyOpened({ conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: action.summary, severity: action.severity })
          : defaultNotify(db, { conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: action.summary, severity: action.severity }));
      } catch {
        /* o chamado existe; o vigia de handoff cobra a equipe */
      }
      return { status: "applied", action: "open", incidentId: id };
    }
    if (action.action === "resolve") {
      const ok = await markResolved(db, action.incidentId, gate.resolvedBy ?? "ai", action.reason, nowIso);
      return ok ? { status: "applied", action: "resolve", incidentId: action.incidentId } : { status: "error" };
    }
    const ok = await markReopened(db, action.incidentId, nowIso);
    if (ok) {
      try {
        const inc = resolved.find((x) => x.id === action.incidentId);
        await (deps.notifyOpened
          ? deps.notifyOpened({ conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: inc?.summary ?? "Ocorrência reaberta", severity: inc?.severity ?? "normal" })
          : defaultNotify(db, { conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: `Reaberta: ${inc?.summary ?? ""}`, severity: inc?.severity ?? "normal" }));
      } catch {
        /* idem */
      }
    }
    return ok ? { status: "applied", action: "reopen", incidentId: action.incidentId } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

/** Dispara em segundo plano (nunca lança, nunca atrasa quem chama). */
export async function triggerIncidentDetector(input: DetectorInput): Promise<void> {
  try {
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(async () => {
      await runIncidentDetector(input);
    });
  } catch {
    /* melhor esforço */
  }
}

export const INCIDENT_REREAD_EVENT = "guest_ai.incident_reread";

/**
 * A IA falhou e a fala do hóspede ficou sem resposta (M7.5.8): UMA releitura por mensagem, em segundo plano, para que
 * quem está do lado de fora não fique só com o aviso normal. O canal chama DEPOIS do aviso à equipe, para a urgência
 * alta não ser sobrescrita. Vez não gravada ou leitura com falha ⇒ nada muda, só o registro técnico. Nunca lança.
 */
export async function rereadAfterReplyFailure(
  db: unknown,
  p: { tenantId: string | null | undefined; propertyId: string; conversationId: string; messageId: string | null | undefined },
  deps: DetectorDeps = {},
): Promise<void> {
  const { messageId, tenantId } = p;
  if (!messageId || !tenantId || !(deps.enabled ?? incidentsEnabled())) return;
  try {
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(async () => {
      try {
        const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
        const claimed = await claimSystemEvent(db as SupabaseClient, {
          id: eventIdOf(INCIDENT_REREAD_EVENT, messageId),
          tenantId,
          actorType: "AI_AGENT",
          eventType: INCIDENT_REREAD_EVENT,
          eventCategory: "CONVERSATION",
          entityType: "property_chat_message",
          entityId: messageId,
          source: "guest_ai",
          severity: "info",
          conversationId: p.conversationId,
          propertyId: p.propertyId,
        });
        const outcome: DetectorOutcome = claimed
          ? await runIncidentDetector({ conversationId: p.conversationId, trigger: "guest", messageId, replyFailed: true }, deps)
          : { status: "skipped", reason: "not_claimed" };
        console.info("[guest-ai:incidents] releitura", { status: outcome.status, ...("reason" in outcome ? { reason: outcome.reason } : {}) });
      } catch {
        console.warn("[guest-ai:incidents] releitura falhou");
      }
    });
  } catch {
    /* melhor esforço */
  }
}
