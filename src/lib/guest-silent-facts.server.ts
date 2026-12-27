/**
 * LEITURA EM SILÊNCIO (M7.5.38): execução. Regras em `guest-silent-facts.ts`.
 *
 * Chamada pelos canais quando a IA está calada porque uma pessoa da equipe falou. Usa o MESMO leitor (`readOpsSignals`),
 * a MESMA política e o MESMO executor (`runOps`) do turno. Não escreve ao hóspede, não reivindica turno, não abre
 * chamado, não muda a conversa e não avisa ninguém além do aviso de baixa que a rotina oficial já manda.
 *
 * O resultado da leitura fica em `ai_system_events`, NÃO em `guest_ai_ops_actions`: lá a chave é mensagem + ação, e uma
 * recusa daqui impediria a baixa quando a IA retomar a mesma mensagem depois da pausa. Só a baixa aprovada passa por lá.
 * Nunca lança.
 *
 * SEGUNDA LEITURA DA ENTRADA (M7.5.39): a mesma execução, depois de uma resposta da IA que saiu sem registrar a entrada
 * no dia dela. Aí a mensagem não volta a ser lida por ninguém, e o motivo final vai para a auditoria do card.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { AIRBNB_BURST_QUIET_MS } from "@/lib/chat/burst-guard";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { OpsNoAdvanceInput, OpsRunInput } from "@/lib/guest-ai/ops/executor.server";
import type { OpsRefusalCode } from "@/lib/guest-ai/ops/contracts";
import type { OpsExtractorInput, OpsReading } from "@/lib/guest-ai/turn/ops-extractor.server";
import type { GuestSurface, StayPhase, ValidatedTurn } from "@/lib/guest-ai/types";
import { SILENT_READS_PER_DAY, silentBurstStart, silentKinds, type SilentKind, type SilentMode } from "@/lib/guest-silent-facts";

export const SILENT_READ_EVENT = "guest_ai.silent_read";
export const SILENT_RESULT_EVENT = "guest_ai.silent_read_result";
export const SILENT_LIMIT_EVENT = "guest_ai.silent_read_limit";

/** Teto da tarefa inteira (o trabalho em segundo plano do webhook vive ~30 s) e folga para gravar depois da leitura. */
export const SILENT_DEADLINE_MS = 25_000;
export const SILENT_TAIL_MS = 4_000;

export interface SilentRequest {
  surface: GuestSurface;
  conversationId: string;
  messageId: string;
  expectedOwnerId: string | null;
}

export interface SilentContext {
  phase: StayPhase;
  timezone: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  /** Etapas de chegada do imóvel (só lidas quando a entrada está em jogo). */
  loadArrivalSteps: () => Promise<string | null>;
}

export type SilentReadOutcome =
  | "off"
  | "scope_refused"
  | "newer_message"
  | "not_eligible"
  | "daily_limit"
  | "unavailable"
  | "no_milestone"
  | "refused"
  | "applied"
  | "not_applied"
  | "failed";

export interface SilentPorts {
  enabled: (propertyId: string) => boolean;
  validate: (req: SilentRequest) => Promise<ValidatedTurn>;
  newerGuestMessage: (turn: ValidatedTurn, signal: AbortSignal) => Promise<"newer" | "none" | "unknown">;
  loadState: (turn: ValidatedTurn, signal: AbortSignal) => Promise<OpsState>;
  loadContext: (turn: ValidatedTurn, signal: AbortSignal) => Promise<SilentContext>;
  loadHistory: (turn: ValidatedTurn, signal: AbortSignal) => Promise<HistoryResult>;
  /** Reserva uma das leituras do dia. `limit` ⇒ teto atingido (e registrado). `unavailable` ⇒ sem prova, não lê. */
  claimRead: (turn: ValidatedTurn, day: string) => Promise<"claimed" | "limit" | "unavailable">;
  read: (input: OpsExtractorInput) => Promise<OpsReading>;
  run: (input: OpsRunInput, state: OpsState, now: Date) => Promise<{ status: string; applied?: number; failed?: number }>;
  /** Desfaz a espera criada pela IA (nunca a do anfitrião). */
  undoEntryHold: (turn: ValidatedTurn) => Promise<unknown>;
  record: (turn: ValidatedTurn, outcome: SilentReadOutcome, code: string | null, kinds: readonly SilentKind[]) => Promise<void>;
}

const ACTIONS = { checkin: "checkin_done", checkout: "checkout_done" } as const;
const MILESTONES = { checkin: "checkin_confirmed", checkout: "checkout_confirmed" } as const;

export async function readGuestFacts(
  req: SilentRequest,
  ports: SilentPorts,
  o: { mode?: SilentMode; suggestionId?: string | null; now?: () => number; quiet?: () => Promise<void>; schedule?: (fn: () => void, ms: number) => () => void } = {},
): Promise<SilentReadOutcome> {
  const now = o.now ?? Date.now;
  const mode = o.mode ?? "silent";
  const started = now();
  const controller = new AbortController();
  const schedule = o.schedule ?? ((fn: () => void, ms: number) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); });
  const cancel = schedule(() => controller.abort(), SILENT_DEADLINE_MS);
  const { signal } = controller;
  try {
    let turn: ValidatedTurn;
    try {
      turn = await ports.validate(req);
    } catch {
      return "scope_refused";
    }
    if (!turn.reservationId || !ports.enabled(turn.propertyId)) return "off";
    // Rajada: respiro curto (depois da resposta ele já passou) e só a fala mais nova lê o conjunto.
    if (mode === "silent") await (o.quiet ?? (() => new Promise<void>((r) => setTimeout(r, AIRBNB_BURST_QUIET_MS))))();
    if ((await ports.newerGuestMessage(turn, signal)) === "newer") return "newer_message";

    const [state, ctx] = await Promise.all([ports.loadState(turn, signal), ports.loadContext(turn, signal)]);
    const at = new Date(now());
    const kinds = silentKinds(state, { phase: ctx.phase, timezone: ctx.timezone, now: at, mode });
    if (kinds.length === 0) return "not_eligible";
    const history = await ports.loadHistory(turn, signal);
    if (history.status !== "available") return "unavailable";

    const { currentGuestBatch, localDate } = await import("@/lib/guest-ai/ops/policy");
    // A fala que disparou a leitura tem de estar no histórico, dentro do conjunto atual. Senão, nem reserva a vaga do dia.
    const sinceMessageId = silentBurstStart(history.entries, turn.messageId);
    if (!sinceMessageId || !currentGuestBatch(history.entries, sinceMessageId).some((e) => e.messageId === turn.messageId)) return "unavailable";
    const claim = await ports.claimRead(turn, localDate(at, ctx.timezone!)!);
    if (claim !== "claimed") return claim === "limit" ? "daily_limit" : "unavailable";
    const done = async (outcome: SilentReadOutcome, code: string | null): Promise<SilentReadOutcome> => {
      await ports.record(turn, outcome, code, kinds);
      return outcome;
    };
    try {
      const arrivalSteps = kinds.includes("checkin") ? await ctx.loadArrivalSteps().catch(() => null) : null;
      const readInput: OpsExtractorInput = {
        history,
        sinceMessageId,
        phase: ctx.phase,
        timezone: ctx.timezone,
        checkInAt: ctx.checkInAt,
        checkOutAt: ctx.checkOutAt,
        now: at,
        arrivalSteps,
        traceId: turn.messageId,
        cost: { origin: "guest_reply.ops_signals", conversationId: turn.conversationId, messageId: turn.messageId },
        remainingMs: () => Math.max(0, SILENT_DEADLINE_MS - SILENT_TAIL_MS - (now() - started)),
        signal,
      };
      const reading = await ports.read(readInput);
      const milestone = reading.signals?.hospitalityMilestone ?? null;
      if (!milestone) {
        // Só o retorno explícito do leitor desfaz a espera; prazo, erro e falta de sinal nunca.
        if (reading.reason === "reader_abstain_access_unresolved" && state.cards?.checkin?.standby === "ai") await ports.undoEntryHold(turn);
        return await done("no_milestone", reading.reason ?? "reader_no_signal");
      }
      const kind = kinds.find((k) => MILESTONES[k] === milestone.kind);
      if (!kind) return await done("refused", "milestone_not_expected_today");
      const input: OpsRunInput = {
        turn,
        decision: { hospitalityMilestone: milestone, milestoneQuote: reading.signals!.milestoneQuote ?? null, guestEtas: [] },
        history,
        sinceMessageId,
        phase: ctx.phase,
        timezone: ctx.timezone,
        suggestionId: o.suggestionId ?? null,
        only: [ACTIONS[kind]],
      };
      // M7.5.65: a redação da saída deixou dúvida ⇒ segunda leitura da IA, antes das conferências finais
      if (kind === "checkout") {
        const { signalInDoubt } = await import("@/lib/guest-ai/ops/policy");
        const { signalConfirmed, opsHistoryEntries } = await import("@/lib/guest-ai/ops/executor.server");
        const code = (await policyVerdict(input, state, at)) as OpsRefusalCode | null;
        if (signalInDoubt({ action: ACTIONS.checkout, code }) && signalConfirmed("checkout_done", input.decision, (await ports.read(readInput)).signals, { history: opsHistoryEntries(history), sinceMessageId }))
          input.confirmed = ["checkout_done"];
      }

      // Antes de gravar, tudo de novo: outra fala do hóspede, IA retomando, card já baixado, reserva mudada.
      const newer = await ports.newerGuestMessage(turn, signal);
      if (newer !== "none") return newer === "newer" ? await done("newer_message", "reader_newer_message") : await done("unavailable", "newer_message_unknown");
      const fresh = await ports.loadState(turn, signal);
      const writeAt = new Date(now());
      if (!silentKinds(fresh, { phase: ctx.phase, timezone: ctx.timezone, now: writeAt, mode }).includes(kind))
        return await done("not_eligible", "eligibility_lost");

      const verdict = await policyVerdict(input, fresh, writeAt);
      if (verdict) return await done("refused", verdict);
      if (signal.aborted) return await done("failed", "reader_deadline");
      const r = await ports.run(input, fresh, writeAt);
      // Baixa feita com o fechamento da auditoria falhando continua sendo baixa, com o motivo no registro.
      if (r.applied) return await done("applied", r.failed ? "audit_incomplete" : null);
      if (r.status === "error" || r.failed) return await done("failed", "reader_write_failed");
      return await done("not_applied", "card_done_or_refused");
    } catch {
      return await done("failed", signal.aborted ? "reader_deadline" : "unexpected");
    }
  } catch {
    console.warn("[leitura-em-silencio] interrompida");
    return "failed";
  } finally {
    cancel();
  }
}

/** A MESMA política do executor, consultada antes: recusa daqui não pode ocupar a chave mensagem + ação. */
async function policyVerdict(input: OpsRunInput, state: OpsState, now: Date): Promise<string | null> {
  const { evaluateOpsSignals } = await import("@/lib/guest-ai/ops/policy");
  const { NO_AI_HANDOFF_REASON } = await import("@/lib/guest-ai/slot.server");
  const { opsHistoryEntries } = await import("@/lib/guest-ai/ops/executor.server");
  const ev = evaluateOpsSignals({
    ...state,
    decision: input.decision,
    history: opsHistoryEntries(input.history),
    sinceMessageId: input.sinceMessageId,
    phase: input.phase,
    timezone: input.timezone,
    now,
    defaultHandoffReason: NO_AI_HANDOFF_REASON,
    confirmed: input.confirmed ?? [],
  }).find((e) => input.only!.includes(e.action));
  if (!ev) return "no_evaluation";
  return ev.outcome === "refused" ? (ev.code ?? "refused") : null;
}

export async function undoEntryHoldOf(turn: ValidatedTurn): Promise<void> {
  if (turn.reservationId) await (await import("@/lib/host-milestone/standby.server")).undoAiEntryHold(turn.propertyId, turn.reservationId);
}

type EventDb = SupabaseClient;

/** Uma das `SILENT_READS_PER_DAY` vagas do dia: cada vaga é um evento de id fixo, e a chave da tabela impede repetição. */
export async function claimDailyRead(db: EventDb, turn: ValidatedTurn, day: string): Promise<"claimed" | "limit" | "unavailable"> {
  const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
  const ids = Array.from({ length: SILENT_READS_PER_DAY }, (_, i) => eventIdOf(SILENT_READ_EVENT, `${turn.conversationId}:${day}:${i + 1}`));
  const used = async (): Promise<Set<string> | null> => {
    const { data, error } = await db.from("ai_system_events").select("id").in("id", ids);
    return error || !data ? null : new Set((data as Array<{ id: string }>).map((r) => r.id));
  };
  const event = (id: string, eventType: string, metadata: Record<string, unknown>) => ({
    id,
    tenantId: turn.tenantId,
    actorType: "AI_AGENT" as const,
    eventType,
    eventCategory: "CONVERSATION" as const,
    entityType: "property_chat_message",
    entityId: turn.messageId,
    source: "guest_ai",
    conversationId: turn.conversationId,
    propertyId: turn.propertyId,
    metadata,
  });
  const taken = await used();
  if (!taken) return "unavailable";
  for (const [i, id] of ids.entries())
    if (!taken.has(id) && (await claimSystemEvent(db, event(id, SILENT_READ_EVENT, { day, read: i + 1 })))) return "claimed";
  // Nenhuma vaga: ou o teto foi atingido, ou o banco recusou. Só o primeiro caso é registrado como teto.
  if (((await used())?.size ?? 0) < SILENT_READS_PER_DAY) return "unavailable";
  const limitId = eventIdOf(SILENT_LIMIT_EVENT, `${turn.conversationId}:${day}`);
  await claimSystemEvent(db, { ...event(limitId, SILENT_LIMIT_EVENT, { day, limit: SILENT_READS_PER_DAY }), severity: "notice" });
  return "limit";
}

export async function productionPorts(db: EventDb, mode: SilentMode = "silent"): Promise<SilentPorts> {
  const [scope, client, stateMod, historyMod, newerMod, contextMod, dossierMod, accessMod, reader, executor, slot, events] = await Promise.all([
    import("@/lib/guest-ai/data/scope.server"),
    import("@/lib/guest-ai/data/client.server"),
    import("@/lib/guest-ai/data/ops-state.server"),
    import("@/lib/guest-ai/data/history.server"),
    import("@/lib/guest-ai/data/newer-guest-message.server"),
    import("@/lib/guest-ai/context/conversation-context.server"),
    import("@/lib/guest-ai/data/property-dossier.server"),
    import("@/lib/guest-ai/data/property-access.server"),
    import("@/lib/guest-ai/turn/ops-extractor.server"),
    import("@/lib/guest-ai/ops/executor.server"),
    import("@/lib/guest-ai/slot.server"),
    import("@/lib/audit/events.server"),
  ]);
  const guestDb = await client.getGuestAiDb();
  return {
    // as mesmas chaves do atendimento: IA desligada, ou bastidores desligados, ⇒ nada é lido
    enabled: (propertyId) =>
      slot.autonomousEnabled() &&
      slot.autonomousPropertyAllowed(propertyId) &&
      executor.opsMode() === "live" &&
      executor.opsPropertyAllowed(propertyId),
    validate: (req) => scope.validateTurnScope(req, { db: guestDb }),
    newerGuestMessage: (turn, signal) => newerMod.hasNewerGuestMessage(turn, { db: guestDb, signal }),
    loadState: (turn, signal) => stateMod.fetchOpsState(turn, { db: guestDb, signal }),
    loadHistory: (turn, signal) => historyMod.fetchConversationHistory(turn, { db: guestDb, signal }),
    loadContext: async (turn, signal) => {
      const ctx = await contextMod.loadConversationContext(
        { surface: turn.surface, conversationId: turn.conversationId, messageId: turn.messageId, expectedOwnerId: turn.tenantId, mode: "shadow", traceId: turn.conversationId },
        { db: client.abortableDb(guestDb, signal), validateTurnScope: async () => turn },
        signal,
      );
      const { guest } = ctx;
      return {
        phase: guest.phase,
        timezone: guest.stay?.timezone ?? guest.property.timezone ?? null,
        checkInAt: guest.stay?.checkInAt ?? null,
        checkOutAt: guest.stay?.checkOutAt ?? null,
        loadArrivalSteps: async () =>
          reader.arrivalStepsFrom((await dossierMod.fetchPropertyDossier(accessMod.primaryDossierTarget(turn, guest.audiences), { db: guestDb, signal })).entries),
      };
    },
    claimRead: (turn, day) => claimDailyRead(db, turn, day),
    read: (input) => reader.readOpsSignals(input),
    run: (input, state, now) => executor.runOps(input, { loadState: async () => state, now: () => now }),
    undoEntryHold: undoEntryHoldOf,
    record: async (turn, outcome, code, kinds) => {
      await events.recordSystemEvent(db, {
        id: events.eventIdOf(SILENT_RESULT_EVENT, mode === "silent" ? turn.messageId : `${turn.messageId}:${mode}`),
        tenantId: turn.tenantId,
        actorType: "AI_AGENT",
        eventType: SILENT_RESULT_EVENT,
        eventCategory: "CONVERSATION",
        entityType: "property_chat_message",
        entityId: turn.messageId,
        reason: code,
        source: "guest_ai",
        severity: outcome === "failed" ? "warning" : "info",
        conversationId: turn.conversationId,
        propertyId: turn.propertyId,
        metadata: { outcome, kinds: [...kinds], mode },
      });
    },
  };
}

/** Porta dos canais: roda em segundo plano e nunca derruba nem atrasa o recebimento da mensagem. */
export async function readGuestFactsInSilence(db: unknown, req: Omit<SilentRequest, "messageId"> & { messageId: string | null | undefined }): Promise<void> {
  const { messageId } = req;
  if (!messageId) return;
  try {
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(async () => {
      try {
        const outcome = await readGuestFacts({ ...req, messageId }, await productionPorts(db as EventDb));
        console.info("[leitura-em-silencio]", outcome);
      } catch {
        console.warn("[leitura-em-silencio] falhou");
      }
    });
  } catch {
    /* melhor esforço: a mensagem já está gravada e a equipe já foi avisada */
  }
}

/** Motivos desta execução que não são códigos da auditoria do card: lá fica o motivo da resposta (`code`). */
const OWN_CODES: ReadonlySet<string> = new Set([
  "milestone_not_expected_today",
  "newer_message_unknown",
  "eligibility_lost",
  "card_done_or_refused",
  "audit_incomplete",
  "no_evaluation",
  "unexpected",
  "refused",
]);

export interface EntryRereadInput {
  turn: ValidatedTurn;
  /** Por que a resposta não registrou a entrada. `null` ⇒ o turno já tem linha de auditoria: não grava outra. */
  code: OpsRefusalCode | null;
  suggestionId: string | null;
}

/**
 * SEGUNDA LEITURA DA ENTRADA (M7.5.39). Nunca lança. A linha de "não avançou" é gravada AQUI, no fim: gravada antes,
 * ocuparia a chave mensagem + ação e impediria a própria baixa.
 */
export async function rereadEntry(
  i: EntryRereadInput,
  ports: SilentPorts,
  noAdvance: (input: OpsNoAdvanceInput) => Promise<unknown>,
  o: { now?: () => number; schedule?: (fn: () => void, ms: number) => () => void } = {},
): Promise<SilentReadOutcome> {
  const { turn } = i;
  let code: string | null = null;
  const outcome = await readGuestFacts(
    { surface: turn.surface, conversationId: turn.conversationId, messageId: turn.messageId, expectedOwnerId: turn.tenantId },
    { ...ports, validate: async () => turn, record: async (t, out, c, kinds) => ((code = c), ports.record(t, out, c, kinds)) },
    { ...o, mode: "after_reply", suggestionId: i.suggestionId },
  );
  if (outcome === "applied" || !i.code) return outcome;
  if (outcome === "newer_message") code = "reader_newer_message";
  try {
    await noAdvance({
      turn,
      phase: "in_stay",
      code: code === null || OWN_CODES.has(code) ? i.code : (code as OpsRefusalCode),
      suggestionId: i.suggestionId,
    });
  } catch {
    console.warn("[segunda-leitura] auditoria falhou");
  }
  return outcome;
}

/** Porta da geração: em segundo plano, sem atrasar nem mudar a resposta ao hóspede. */
export async function rereadEntryAfterReply(i: EntryRereadInput): Promise<void> {
  try {
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(async () => {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { recordOpsNoAdvance } = await import("@/lib/guest-ai/ops/executor.server");
        const outcome = await rereadEntry(i, await productionPorts(supabaseAdmin as unknown as EventDb, "after_reply"), recordOpsNoAdvance);
        console.info("[segunda-leitura]", outcome);
      } catch {
        console.warn("[segunda-leitura] falhou");
      }
    });
  } catch {
    /* melhor esforço: a resposta já foi gerada */
  }
}
