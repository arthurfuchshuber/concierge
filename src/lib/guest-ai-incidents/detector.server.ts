/**
 * DETECTOR DE OCORRÊNCIA (15/11/2026): depois de cada fala do hóspede (ou da equipe, quando há chamado aberto), um
 * modelo barato lê a conversa CENTRAL (WhatsApp + plataforma + guia) e decide abrir, reabrir ou fechar o chamado.
 * Roda em segundo plano: nunca atrasa nem derruba a resposta. Texto passa pela varredura de segredos antes do modelo.
 * Abrir um chamado também encaminha a conversa à equipe (status `needs_human`; urgência alta só na grave) e envia o push.
 * M7.5.50: só abre com o problema constatado; enquanto cabe orientação, quem resolve é a IA na conversa.
 * M7.5.74: abrir e reabrir esperam a resposta da IA. O que ela não passou à equipe não vira ocorrência; risco não espera.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmMessage, LlmResult } from "@/lib/guest-ai/llm/contracts";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { conferenceUnavailable, fetchStoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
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
  type EntryState,
  type IncidentSeverity,
  type IncidentView,
  type NeedsPerson,
  type ReplyVerdict,
} from "./contracts";
import { CLOSURE_PROPOSALS_ON, assumedByPerson, proposeClosure, readProposals } from "./closure-proposal.server";
import { readQueue, releaseQueue } from "./queue-release.server";
import {
  CASE_ENTITY,
  insertIncident,
  loadCentralMessages,
  loadEntryState,
  loadOpenIncidents,
  loadRecentlyResolved,
  loadScope,
  markReopened,
  markResolved,
  siblingConversationIds,
  undoResolved,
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
  /** O que a resposta desta mesma fala fez com o problema (M7.5.74). Ausente = não há resposta a esperar. */
  reply?: Promise<ReplyVerdict>;
  /** Recebe a leitura do problema assim que ela existe (M7.5.89); quem responde consulta, nunca espera. */
  onReading?: (needsPerson: NeedsPerson | null) => void;
}

export function incidentsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_INCIDENTS"] !== "off";
}

/**
 * Põe a conversa na fila da equipe pelo mesmo caminho da transferência do turno: um alerta por problema aberto, urgência
 * nunca rebaixada, conversa assumida intocada. Só a ocorrência grave é urgente (M7.5.50); antes, toda abertura era.
 */
async function defaultNotify(db: GuestAiDb, p: { conversationId: string; propertyId: string; guestName: string | null; summary: string; severity: string }) {
  const { alertTeam } = await import("@/lib/guest-turn-handoff.server");
  await alertTeam(db, {
    conversationId: p.conversationId,
    property: { id: p.propertyId, name: null },
    reason: incidentHandoffReason(p.summary),
    urgency: p.severity === "grave" ? "high" : "normal",
    guestMessage: null,
    guest: async () => ({ name: p.guestName, checkinDate: null }),
    keepAssigned: true,
    notifiedUserIds: undefined,
    pushFailureLog: "[guest-ai:incidents] push da ocorrência falhou",
  });
}

export const INCIDENT_READING_EVENT = "guest_ai.incident_reading";

/** Rastro da condução (M7.5.50): mede se a IA segura demais. Só códigos, sem texto do hóspede. Nunca lança. */
async function logReading(db: GuestAiDb, i: { tenantId: string; propertyId: string; conversationId: string; messageId: string | null; needsPerson: string; severity: string; reply: ReplyVerdict | null }) {
  try {
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    await logSystemEvent(db as unknown as SupabaseClient, {
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: INCIDENT_READING_EVENT,
      eventCategory: "CONVERSATION",
      entityType: "property_chat_message",
      entityId: i.messageId,
      source: "guest_ai",
      severity: "info",
      conversationId: i.conversationId,
      propertyId: i.propertyId,
      metadata: { needs_person: i.needsPerson, incident_severity: i.severity, ...(i.reply ? { reply: i.reply.kind === "conducting" && i.reply.handedOff ? "handed_off" : i.reply.kind } : {}), contract_version: 1 },
    });
  } catch {
    /* melhor esforço */
  }
}

export const INCIDENT_CLOSED_EVENT = "guest_ai.incident_closed_by_ai";

/** Histórico da baixa: a reabertura limpa a linha do chamado, este registro fica. Sem texto do hóspede. Nunca lança. */
async function logClosure(db: GuestAiDb, i: { tenantId: string; propertyId: string; conversationId: string; incidentId: string; proofMessageId: string | null; teamAction: string | null; leftQueue: boolean; undoFailed?: true }) {
  try {
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    await logSystemEvent(db as unknown as SupabaseClient, {
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: INCIDENT_CLOSED_EVENT,
      eventCategory: "CONVERSATION",
      entityType: CASE_ENTITY.incident,
      entityId: i.incidentId,
      source: "guest_ai",
      severity: i.undoFailed ? "critical" : "notice",
      conversationId: i.conversationId,
      propertyId: i.propertyId,
      metadata: { proof_message_id: i.proofMessageId, team_action: i.teamAction, left_queue: i.leftQueue, ...(i.undoFailed ? { undo_failed: true } : {}), contract_version: 1 },
    });
  } catch {
    /* melhor esforço */
  }
}

/** O que o modelo leu numa leitura. */
interface ReadingView {
  raw: readonly CentralMessage[];
  open: readonly IncidentView[];
  resolved: readonly IncidentView[];
  entry: EntryState;
}

/**
 * Surgiu, durante a leitura, um chamado que ela não viu? Duas leituras da mesma conversa em paralelo falam do mesmo problema:
 * a segunda não abre outro. Se era outro assunto, segue sem chamado e a próxima fala o abre. A grave só para diante de grave.
 */
const openedMeanwhile = (seen: readonly IncidentView[], now: readonly IncidentView[], severity: IncidentSeverity) =>
  now.some((x) => !seen.some((s) => s.id === x.id) && (severity !== "grave" || x.severity === "grave"));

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

    // propostas (M7.5.17, etapa B): `null` = recusas ilegíveis; a trava abaixo não deixa propor nem fechar sem elas
    const proposalsOn = deps.proposals ?? CLOSURE_PROPOSALS_ON;
    const known = proposalsOn ? await readProposals(db, ids, open.map((x) => x.id)) : null;
    // só com chamado aberto há o que baixar, e só aí a fila importa
    const queue = open.length ? await readQueue(db, scope.id) : null;
    // M7.5.61: a mesma conferência com o cadastro; se ela não puder ser lida, vale o filtro de sempre e a leitura segue
    const guard = (await fetchStoredTextGuard(scope.propertyId, { db })) ?? conferenceUnavailable("ocorrencias");
    const conferred = (xs: ReadonlyArray<{ speaker: string; text: string }>) =>
      (guard ? guard.clean(xs) : xs.map((x) => x.text)).map((t) => SECRET_SCRUBBER.apply(t));
    /** Uma leitura do modelo. `null` = falhou ou veio sem decisão legível (`none` só vale quando ele disse `none`). */
    const readOnce = async (v: ReadingView): Promise<{ action: DetectorAction; clear: boolean } | null> => {
      const texts = conferred(v.raw);
      const prompt = buildDetectorMessages({
        trigger: input.trigger,
        messages: v.raw.map((m, i) => ({ ...m, text: texts[i]! })),
        open: v.open,
        recentlyResolved: v.resolved,
        entry: v.entry,
        queueReason: queue ? conferred([{ speaker: "queue", text: queue.reason }])[0]! : null,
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
      if (!r.ok || r.finishReason !== "stop") return null;
      const parsed = parseDetectorOutput(r.text, { open: v.open.map((x) => x.id), resolved: v.resolved.map((x) => x.id), proposals: proposalsOn });
      return { action: parsed, clear: parsed.action !== "none" || /"action"\s*:\s*"none"/.test(r.text) };
    };
    let view: ReadingView = { raw, open, resolved, entry };
    const first = await readOnce(view);
    if (!first) return { status: "error" };
    let action = first.action;
    if (action.action === "open" && last.id === input.messageId) input.onReading?.(action.needsPerson ?? null);

    // Quem sabe se o problema se resolve na conversa é a IA que responde: sem ela passar o assunto à equipe, nada é
    // registrado, e quem conduz é ela. Risco a alguém não espera.
    const waits = action.action === "reopen" || (action.action === "open" && action.needsPerson !== "risk" && action.needsPerson !== "not_yet");
    const reply = waits && input.reply ? await input.reply : null;
    if (reply && reply.kind !== "transferred") {
      if (action.action === "open") await logReading(db, { tenantId: scope.tenantId, propertyId: scope.propertyId, conversationId: scope.id, messageId: input.messageId ?? null, needsPerson: action.needsPerson ?? "ausente", severity: action.severity, reply });
      // sem resposta, a releitura da falha abre a grave; a que já existia ela não reabre, então é aqui
      const { incidentId } = action.action === "reopen" ? action : { incidentId: null };
      const reopened = resolved.find((x) => x.id === incidentId);
      if (!(reply.kind === "failed" && reopened?.severity === "grave")) return { status: "skipped", reason: reply.kind === "failed" ? "reply_failed" : "ai_conducting" };
    }
    /** A transferência da resposta já avisa a equipe; aqui só entra a urgência que ela não deu. */
    const alerts = (severity: IncidentSeverity) => reply?.kind !== "transferred" || (severity === "grave" && !reply.urgent);

    // O hóspede escreveu enquanto a leitura corria: relê UMA vez a conversa atualizada ("consegui" não abre). Se a releitura
    // falha, vale o que já estava constatado. Risco abre já.
    if (action.action === "open" && action.needsPerson !== "risk" && action.needsPerson !== "not_yet" && !input.replyFailed) {
      const rawNow = await loadCentralMessages(db, ids, 30);
      if (rawNow.some((m) => m.speaker === "guest" && m.at > last.at)) {
        const [openNow, resolvedNow, entryNow] = await Promise.all([loadOpenIncidents(db, scope), loadRecentlyResolved(db, scope, nowMs), loadEntryState(db, scope)]);
        const updated: ReadingView = { raw: rawNow, open: openNow, resolved: resolvedNow, entry: entryNow };
        const second = await readOnce(updated).catch(() => null);
        if (second?.clear) {
          // o que não for abrir ou reabrir fica com a leitura da própria fala nova
          if (second.action.action !== "open" && second.action.action !== "reopen") return { status: "skipped", reason: "superseded" };
          view = updated;
          action = second.action;
        }
      }
    }
    // rastro sem texto de hóspede: separa erro do modelo de contexto que faltou
    console.info("[guest-ai:incidents]", { trigger: input.trigger, ...(input.replyFailed ? { replyFailed: true } : {}), action: action.action, ...(action.action === "open" ? { needsPerson: action.needsPerson ?? "ausente" } : {}), entry: view.entry, systemMessages: view.raw.filter((m) => m.speaker === "system").length });
    if (action.action === "none") return { status: "none" };
    // o resto já foi julgado na primeira leitura desta mesma fala
    if (input.replyFailed && !(action.action === "open" && action.severity === "grave")) return { status: "none" };
    const closing = action.action === "resolve" ? action.evidence : undefined;
    const proof = closing?.proof ? (view.raw[Number(closing.proof.slice(1)) - 1] ?? null) : null;
    const gate = incidentGate(action, {
      trigger: input.trigger,
      open: view.open,
      proof,
      ...(action.action === "resolve" && input.trigger === "guest" ? { assumed: await assumedByPerson(db, ids) } : {}),
      ...(proposalsOn ? { proposals: { assumed: known ? await assumedByPerson(db, ids) : null } } : {}),
    });
    if (!gate.allowed) return { status: "blocked", reason: gate.reason ?? "gate" };

    if (action.action === "open") {
      const reading = { tenantId: scope.tenantId, propertyId: scope.propertyId, conversationId: scope.id, messageId: input.messageId ?? null, needsPerson: action.needsPerson ?? "ausente", severity: action.severity, reply };
      // sem resposta a caminho não há condução: a releitura da falha ignora o `not_yet`
      if (action.needsPerson === "not_yet" && !input.replyFailed) {
        // nada abre; o que a resposta fez fica registrado para medir quem transferiu cedo demais (M7.5.89)
        await logReading(db, { ...reading, reply: input.reply ? await input.reply : null });
        return { status: "skipped", reason: "not_yet" };
      }
      await logReading(db, reading);
    }

    if (gate.propose && (action.action === "resolve" || action.action === "propose")) {
      if (!last.id) return { status: "error" };
      const saved = await proposeClosure(db, { scope, conversationIds: ids, incidentId: action.incidentId, basis: { messageId: last.id, at: last.at } });
      return saved ? { status: "applied", action: "propose", incidentId: action.incidentId } : { status: "blocked", reason: "proposal_not_recorded" };
    }
    if (action.action === "propose") return { status: "none" };

    const nowIso = new Date(nowMs).toISOString();
    if (action.action === "open") {
      // enquanto esta leitura corria, outra (a da fala vizinha) pode ter aberto o chamado
      const openNow = await loadOpenIncidents(db, scope);
      if (input.replyFailed) {
        if (alreadyOpened(openNow)) return { status: "skipped", reason: "already_open" };
        if (superseded(await loadCentralMessages(db, ids, 30))) return { status: "skipped", reason: "superseded" };
      }
      if (openedMeanwhile(view.open, openNow, action.severity)) return { status: "skipped", reason: "already_open" };
      const id = await insertIncident(db, { tenantId: scope.tenantId, scope, summary: action.summary, severity: action.severity, category: action.category, messageId: input.messageId ?? null });
      if (!id) return { status: "error" };
      try {
        if (alerts(action.severity)) await (deps.notifyOpened
          ? deps.notifyOpened({ conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: action.summary, severity: action.severity })
          : defaultNotify(db, { conversationId: scope.id, propertyId: scope.propertyId, guestName: scope.guestName, summary: action.summary, severity: action.severity }));
      } catch {
        /* o chamado existe; o vigia de handoff cobra a equipe */
      }
      return { status: "applied", action: "open", incidentId: id };
    }
    if (action.action === "resolve") {
      const by = gate.resolvedBy ?? "ai";
      // o hóspede escreveu enquanto esta leitura corria ("na verdade, voltou"): a fala nova tem a própria leitura
      const guestSpokeAgain = async () => (await loadCentralMessages(db, ids, 30)).some((m) => m.speaker === "guest" && m.at > last.at);
      if (by === "ai" && (await guestSpokeAgain())) return { status: "skipped", reason: "superseded" };
      const ok = await markResolved(db, action.incidentId, by, action.reason, nowIso);
      if (!ok) return { status: "error" };
      // fala que chegou entre a conferência e a gravação foi lida com o chamado ainda aberto: ninguém o reabriria
      if (by === "ai" && (await guestSpokeAgain())) {
        const undo = await undoResolved(db, action.incidentId, nowIso);
        if (undo !== "failed") return { status: "skipped", reason: "superseded" };
        console.error("[guest-ai:incidents] baixa_nao_desfeita");
        await logClosure(db, { tenantId: scope.tenantId, propertyId: scope.propertyId, conversationId: scope.id, incidentId: action.incidentId, proofMessageId: proof?.id ?? null, teamAction: closing?.teamAction ?? null, leftQueue: false, undoFailed: true });
        return { status: "error" };
      }
      // sair da fila é outra decisão, com as próprias condições; não caber nela não desfaz a baixa
      const left = queue && closing?.queueReasonSettled ? await releaseQueue(db, { scope, conversationIds: ids, seen: queue, lastReadAt: last.at }) : false;
      if (by === "ai") await logClosure(db, { tenantId: scope.tenantId, propertyId: scope.propertyId, conversationId: scope.id, incidentId: action.incidentId, proofMessageId: proof?.id ?? null, teamAction: closing?.teamAction ?? null, leftQueue: left });
      return { status: "applied", action: "resolve", incidentId: action.incidentId };
    }
    const ok = await markReopened(db, action.incidentId, nowIso);
    if (ok) {
      try {
        const inc = view.resolved.find((x) => x.id === action.incidentId);
        if (alerts(inc?.severity ?? "normal")) await (deps.notifyOpened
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
