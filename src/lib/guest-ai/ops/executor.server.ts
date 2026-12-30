/**
 * GATE G2 · EXECUTOR das ações operacionais (servidor; nunca lança).
 *
 * Roda depois da geração da IA (D-G2-4: mesma chamada ao modelo, custo novo zero), com a decisão JÁ
 * validada pela cadeia. Lê o estado (somente leitura, `data/ops-state.server.ts`), aplica a política
 * determinística (`ops/policy.ts`) e, conforme `GUEST_AI_OPS_MODE`:
 *  - `live` (ou `on`) — G2c: recusa ⇒ `guest_ai_ops_record` (`refused`); ação aprovada ⇒ `guest_ai_ops_claim`
 *    (reserva idempotente por mensagem + ação: reentrega nunca aplica duas vezes) → escrita no card pela porta
 *    `apply` (fora do módulo, rotinas oficiais do painel) → `guest_ai_ops_finish` (`applied` com a foto depois,
 *    ou `refused` com o motivo da recusa do painel);
 *  - `shadow` — só registra (`would_apply`/`refused`), sem escrever em card;
 *  - qualquer outro valor — nada.
 * A resposta ao hóspede continua sendo só a sugestão da IA (D-G2-1); `slot.server.ts` devolve `null`.
 * Logs só com códigos fechados — nunca texto do hóspede ou do modelo.
 */
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { GuestEta, ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { NO_AI_HANDOFF_REASON } from "@/lib/guest-ai/slot.server";
import type { StayPhase, ValidatedTurn } from "@/lib/guest-ai/types";
import { getGuestAiOpsRpc, type GuestAiOpsRpc } from "@/lib/guest-ai/data/client.server";
import { fetchOpsState, type OpsState } from "@/lib/guest-ai/data/ops-state.server";
import {
  OPS_MODE_ENV,
  OPS_PROPERTIES_ENV,
  type OpsAction,
  type OpsEvaluation,
  type OpsMode,
  type OpsRefusalCode,
} from "./contracts";
import {
  evaluateAccessSetupPending,
  type AccessSetupInput,
  type AccessSetupRefusal,
  type AccessSetupTask,
} from "./access-setup";
import { todayInTZ } from "@/lib/property-timezone";
import { addDaysIso } from "../policy/wall-clock";
import { quotesClockTime, timeAppearsInQuote } from "./lexical";
import { evaluateOpsSignals, isMadrugada, quotedInCurrentTurn, signalInDoubt, type DoubtfulSignal, type OpsHistoryEntry, type OpsPolicyInput } from "./policy";
import {
  evaluateDeferredMaintenance,
  type DeferredMaintenanceRefusal,
  type DeferredMaintenanceTask,
} from "./deferred-maintenance";

type Env = Record<string, string | undefined>;

/** Pedido de escrita entregue à porta `apply` (implementação: `src/lib/guest-ai-ops-apply.server.ts`). */
export type OpsApplyPortRequest =
  | { action: "checkin_done" | "checkout_done"; propertyId: string; reservationId: string }
  | {
      action: "early_departure";
      propertyId: string;
      reservationId: string;
      today: string;
      checkoutDate: string;
    }
  | {
      action: "eta_checkin" | "eta_checkout";
      propertyId: string;
      reservationId: string;
      time: string;
    };
export type OpsApplyPortResult =
  | { ok: true; cardAfter: Record<string, unknown> }
  | {
      ok: false;
      code:
        | "panel_refused"
        | "entry_waiting_previous_stay"
        | "card_done"
        | "apply_failed"
        | "staff_prediction_race";
    };
export type OpsApplyPort = (req: OpsApplyPortRequest) => Promise<OpsApplyPortResult>;

/** Modo efetivo: `live`/`on` ⇒ ação real; `shadow` ⇒ observação; qualquer outro valor ⇒ `off`. */
export function opsMode(env: Env = process.env): OpsMode {
  const v = env[OPS_MODE_ENV];
  // Ausente ⇒ `live` (decisão do titular de 06/11/2026: a IA age de verdade nos cards). Antes, a ausência do
  // segredo desligava os bastidores em silêncio. Para desligar: qualquer valor explícito (ex.: `off`); `shadow` só registra.
  if (v === undefined) return "live";
  if (v === "live" || v === "on") return "live";
  if (v === "shadow") return "shadow";
  return "off";
}

/** Piloto opcional por imóvel (lista separada por vírgula); vazia/ausente ⇒ todos. */
export function opsPropertyAllowed(propertyId: string, env: Env = process.env): boolean {
  const raw = (env[OPS_PROPERTIES_ENV] ?? "").trim();
  if (!raw) return true;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(propertyId);
}

export interface OpsRunInput {
  turn: ValidatedTurn;
  /** Só os sinais operacionais (decisão da IA ou extrator dos bastidores). */
  decision: Pick<ModelDecision, "hospitalityMilestone" | "milestoneQuote" | "guestEtas"> & Partial<ModelDecision>;
  history: HistoryResult | null;
  /** Releitura do conjunto: o turno corrente vai desta mensagem até o fim do histórico (`currentGuestBatch`). */
  sinceMessageId?: string | null;
  phase: StayPhase;
  timezone: string | null;
  suggestionId: string | null;
  /** Sinais já confirmados por uma segunda leitura (quem chama já leu de novo). */
  confirmed?: OpsPolicyInput["confirmed"];
  /** Só estas ações podem ser avaliadas e executadas (M7.5.38: a leitura em silêncio só dá baixa). Ausente ⇒ todas. */
  only?: readonly OpsAction[];
}

export interface OpsRunDeps {
  env?: Env;
  now?: () => Date;
  loadState?: (turn: ValidatedTurn) => Promise<OpsState>;
  rpc?: GuestAiOpsRpc;
  apply?: OpsApplyPort;
  /** Segunda leitura da conversa quando a redação deixa dúvida (`signalInDoubt`). `null` ⇒ sem leitura, nada é gravado. */
  reread?: (input: OpsRunInput, state: OpsState, now: Date) => Promise<ReadSignals | null>;
}

export type ReadSignals = Pick<ModelDecision, "hospitalityMilestone" | "milestoneQuote" | "guestEtas">;

/** Horário que é uma conta ("em uma hora"): duas leituras independentes podem arredondar diferente. */
const COMPUTED_TIME_TOLERANCE_MIN = 15;

type Cited = { evidence: readonly string[]; quote?: string | null };

/**
 * A segunda leitura viu o MESMO que a primeira (mesmo marco, ou mesmo dia e horário previstos), apoiada na mesma fala?
 * Precisa haver uma mensagem do turno atual citada pelas duas em que os dois trechos existam. O recorte do trecho
 * pode ser diferente.
 */
export function signalConfirmed(
  kind: DoubtfulSignal,
  first: ReadSignals,
  second: ReadSignals | null,
  turn: { history: readonly OpsHistoryEntry[]; sinceMessageId?: string | null; checkinDate?: string | null },
): boolean {
  if (!second) return false;
  const sameSpeech = (a: Cited, c: Cited) =>
    a.evidence.some(
      (id) => c.evidence.includes(id) && [a, c].every((x) => quotedInCurrentTurn(turn.history, turn.sinceMessageId, [id], x.quote)),
    );
  if (kind === "checkout_done") {
    const cited = (d: ReadSignals): Cited => ({ evidence: d.hospitalityMilestone?.evidence ?? [], quote: d.milestoneQuote });
    return second.hospitalityMilestone?.kind === "checkout_confirmed" && sameSpeech(cited(first), cited(second));
  }
  const card = kind === "eta_checkin" ? "checkin" : "checkout";
  const eta = (d: ReadSignals) => (d.guestEtas ?? []).find((e) => e.card === card);
  const a = eta(first);
  const b = eta(second);
  if (!a || !b || !sameSpeech(a, b)) return false;
  // chegada de madrugada é da noite da data de entrada, também quando a leitura usou a data civil (como na política)
  const arrival = card === "checkin";
  const night = (e: GuestEta) =>
    arrival && turn.checkinDate && isMadrugada(e.time) && e.date === addDaysIso(turn.checkinDate, 1) ? turn.checkinDate : e.date;
  if (night(a) !== night(b)) return false;
  if (a.time === b.time) return true;
  // horário de relógio no trecho ⇒ exato; só a conta pura tem margem
  if ([a, b].some((e) => quotesClockTime(e.quote) || timeAppearsInQuote(e.quote, e.time))) return false;
  const min = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
  const gap = Math.abs(min(a.time) - min(b.time));
  // na mesma noite de entrada, 23:55 e 00:05 estão a 10 min
  return (arrival ? Math.min(gap, 24 * 60 - gap) : gap) <= COMPUTED_TIME_TOLERANCE_MIN;
}

/** Prazo da segunda leitura: roda depois da resposta entregue, na mesma requisição. */
const REREAD_DEADLINE_MS = 8_000;

/** O leitor dos bastidores, com a conversa inteira. Se o hóspede escreveu de novo, não vale: a fala nova pode corrigir. */
async function defaultReread(input: OpsRunInput, state: OpsState, now: Date): Promise<ReadSignals | null> {
  const last = input.history?.status === "available" ? input.history.entries.at(-1) : undefined;
  if (!last) return null;
  const { readOpsSignals } = await import("@/lib/guest-ai/turn/ops-extractor.server");
  const started = Date.now();
  const signal = AbortSignal.timeout(REREAD_DEADLINE_MS);
  const noon = (d: string | null | undefined) => (d ? `${d}T12:00:00Z` : null);
  const { signals } = await readOpsSignals({
    history: input.history,
    sinceMessageId: input.sinceMessageId ?? null,
    phase: input.phase,
    timezone: input.timezone,
    checkInAt: noon(state.reservation?.checkinDate),
    checkOutAt: noon(state.reservation?.checkoutDate),
    now,
    traceId: input.suggestionId ?? input.turn.messageId,
    cost: input.suggestionId
      ? { origin: "guest_reply.ops_signals", turnId: input.suggestionId }
      : { origin: "guest_reply.ops_signals", conversationId: input.turn.conversationId, messageId: input.turn.messageId },
    remainingMs: () => Math.max(0, REREAD_DEADLINE_MS - (Date.now() - started)),
    signal,
  });
  if (!signals) return null;
  const { hasNewerGuestMessage } = await import("@/lib/guest-ai/data/newer-guest-message.server");
  const newer = await hasNewerGuestMessage(input.turn, { signal, after: { messageId: last.messageId, at: last.at } });
  return newer === "none" ? signals : null;
}

export type OpsRunSummary = {
  evaluations: OpsEvaluation[];
  recorded: number;
  applied: number;
  refused: number;
  skipped: number;
  failed: number;
};
export type OpsRunResult =
  | { status: "off" | "no_signal" | "property_not_in_pilot" }
  | ({ status: "done"; mode: "shadow" | "live" } & OpsRunSummary)
  | { status: "error" };

export function opsHistoryEntries(h: HistoryResult | null): OpsHistoryEntry[] {
  if (!h || h.status !== "available") return [];
  return h.entries.map((e) => ({
    ref: e.ref,
    messageId: e.messageId,
    speaker: e.speaker,
    text: e.text,
    at: e.at,
  }));
}

const ok = (r: { data: unknown; error: unknown }, ...accepted: string[]) => {
  const result = (r.data as { result?: unknown } | null)?.result;
  return !r.error && typeof result === "string" && accepted.includes(result) ? result : null;
};

async function defaultApply(req: OpsApplyPortRequest): Promise<OpsApplyPortResult> {
  const { applyOpsAction } = await import("@/lib/guest-ai-ops-apply.server");
  return await applyOpsAction(req, { holdEntry: true });
}

export async function runOps(input: OpsRunInput, deps: OpsRunDeps = {}): Promise<OpsRunResult> {
  try {
    const env = deps.env ?? process.env;
    const mode = opsMode(env);
    if (mode === "off") return { status: "off" };
    const d = input.decision;
    const history = opsHistoryEntries(input.history);
    // sinal da IA, ou mensagem da equipe no histórico (possível late checkout concedido)
    if (
      !d.hospitalityMilestone &&
      !(d.guestEtas ?? []).length &&
      !history.some((e) => e.speaker === "team")
    )
      return { status: "no_signal" };
    if (!opsPropertyAllowed(input.turn.propertyId, env)) return { status: "property_not_in_pilot" };

    const now = (deps.now ?? (() => new Date()))();
    const state = await (deps.loadState ?? ((t) => fetchOpsState(t)))(input.turn);
    const policyInput: OpsPolicyInput = {
      decision: d,
      history,
      sinceMessageId: input.sinceMessageId ?? null,
      phase: input.phase,
      timezone: input.timezone,
      now,
      reservation: state.reservation,
      conversation: state.conversation,
      cards: state.cards,
      property: state.property,
      defaultHandoffReason: NO_AI_HANDOFF_REASON,
      confirmed: input.confirmed ?? [],
      ...(state.agreements ? { agreements: state.agreements } : {}),
    };
    const evaluate = (p: OpsPolicyInput) => evaluateOpsSignals(p).filter((ev) => !input.only || input.only.includes(ev.action));
    let evaluations = evaluate(policyInput);
    // M7.5.65: a redação só levanta a dúvida (saída, ou horário que é uma conta); quem resolve é uma segunda leitura da IA
    const doubts = [...new Set(evaluations.flatMap((ev) => signalInDoubt(ev, d.guestEtas) ?? []))].filter((k) => !input.confirmed?.includes(k));
    if (doubts.length > 0) {
      const second = await (deps.reread ?? defaultReread)(input, state, now).catch(() => null);
      const confirmed = doubts.filter((k) => signalConfirmed(k, d, second, { history, sinceMessageId: input.sinceMessageId ?? null, checkinDate: state.reservation?.checkinDate ?? null }));
      if (confirmed.length > 0) evaluations = evaluate({ ...policyInput, confirmed: [...policyInput.confirmed!, ...confirmed] });
    }
    if (evaluations.length === 0) return { status: "no_signal" };
    const rpc = deps.rpc ?? (await getGuestAiOpsRpc());
    const apply = deps.apply ?? defaultApply;
    const scope = {
      p_tenant_id: input.turn.tenantId,
      p_property_id: input.turn.propertyId,
      p_conversation_id: input.turn.conversationId,
      p_trigger_message_id: input.turn.messageId,
      p_reservation_id: state.reservation?.id ?? null,
      p_suggestion_id: input.suggestionId,
    };
    const summary: OpsRunSummary = {
      evaluations,
      recorded: 0,
      applied: 0,
      refused: 0,
      skipped: 0,
      failed: 0,
    };

    for (const ev of evaluations) {
      const signal = {
        p_action: ev.action,
        p_evidence_message_id: ev.evidenceMessageId,
        p_proposed_date: ev.proposedDate,
        p_proposed_time: ev.proposedTime,
        p_madrugada: ev.madrugada,
        p_card_before: ev.cardBefore ? { exists: true, ...ev.cardBefore } : { exists: false },
      };
      // observação, ou recusa da política em qualquer modo: só registro
      if (mode === "shadow" || ev.outcome === "refused") {
        const r = await rpc.call("guest_ai_ops_record", {
          ...scope,
          ...signal,
          p_mode: mode,
          p_outcome: ev.outcome,
          p_code: ev.code,
        });
        if (ok(r, "recorded", "exists")) {
          summary.recorded += 1;
          if (ev.outcome === "refused") summary.refused += 1;
        } else summary.failed += 1;
        continue;
      }

      // live + aprovada: reserva ANTES de escrever (nunca duas vezes para a mesma mensagem + ação)
      const reservationId = state.reservation?.id;
      if (!reservationId) {
        summary.failed += 1;
        continue;
      }
      const claim = await rpc.call("guest_ai_ops_claim", {
        p_tenant_id: scope.p_tenant_id,
        p_property_id: scope.p_property_id,
        p_conversation_id: scope.p_conversation_id,
        p_trigger_message_id: scope.p_trigger_message_id,
        p_reservation_id: reservationId,
        p_suggestion_id: scope.p_suggestion_id,
        ...signal,
      });
      const claimed = ok(claim, "claimed", "exists");
      if (claimed === "exists") {
        summary.skipped += 1;
        continue;
      }
      const id = (claim.data as { id?: unknown } | null)?.id;
      if (!claimed || typeof id !== "string") {
        summary.failed += 1;
        continue;
      }
      const req: OpsApplyPortRequest =
        ev.action === "eta_checkin" || ev.action === "eta_checkout"
          ? {
              action: ev.action,
              propertyId: input.turn.propertyId,
              reservationId,
              time: ev.proposedTime!,
            }
          : ev.action === "early_departure"
            ? {
                action: "early_departure",
                propertyId: input.turn.propertyId,
                reservationId,
                today: ev.proposedDate!,
                checkoutDate: state.reservation!.checkoutDate!,
              }
            : {
                action: ev.action as "checkin_done" | "checkout_done",
                propertyId: input.turn.propertyId,
                reservationId,
              };
      let res: OpsApplyPortResult;
      try {
        res = await apply(req);
      } catch {
        res = { ok: false, code: "apply_failed" };
      }
      const fin = await rpc.call("guest_ai_ops_finish", {
        p_id: id,
        p_outcome: res.ok ? "applied" : "refused",
        p_code: res.ok ? null : res.code,
        p_card_after: res.ok ? res.cardAfter : null,
      });
      if (res.ok) summary.applied += 1;
      else summary.refused += 1;
      if (!ok(fin, "finished")) summary.failed += 1;
    }
    if (summary.failed) console.warn("[guest-ai:ops] auditoria incompleta", summary.failed);
    return { status: "done", mode, ...summary };
  } catch {
    console.error("[guest-ai:ops] falha interna");
    return { status: "error" };
  }
}

// ───────────── Manutenção adiável (01/12/2026): pendência de prioridade baixa para o próximo checkout ─────────────

export interface DeferredMaintenanceWriteRequest {
  /** Conta dona do imóvel (`properties.owner_id`, derivada do turno validado). */
  accountOwnerId: string;
  propertyId: string;
  task: DeferredMaintenanceTask;
}
export type DeferredMaintenanceWriteResult =
  | { ok: true; status: "created" | "exists" | "limit_reached" }
  | { ok: false; code: string };
export type DeferredMaintenanceWritePort = (req: DeferredMaintenanceWriteRequest) => Promise<DeferredMaintenanceWriteResult>;

export interface DeferredMaintenanceRunInput {
  turn: ValidatedTurn;
  decision: Pick<ModelDecision, "handoff"> & Partial<ModelDecision>;
  history: HistoryResult | null;
  phase: StayPhase;
  timezone?: string | null;
}
/** Desfecho em código fechado (M7.5.107): sem ele não se sabe se o modelo não declara ou se algo recusa. */
export type DeferredMaintenanceOutcome =
  | "created"
  | "already_exists"
  | "limit"
  | "error"
  | `rejected:${DeferredMaintenanceRefusal | "invalid_signal" | "off" | "shadow" | "property_not_in_pilot"}`;
export interface DeferredMaintenanceTrace {
  tenantId: string;
  propertyId: string;
  conversationId: string;
  messageId: string;
  phase: StayPhase;
  outcome: DeferredMaintenanceOutcome;
}
export interface DeferredMaintenanceRunDeps {
  env?: Env;
  now?: () => number;
  /** Rastro do desfecho. Padrão: `recordDeferredMaintenance`, só quando a escrita também é a padrão. */
  record?: (i: DeferredMaintenanceTrace) => Promise<void>;
  loadState?: (turn: ValidatedTurn) => Promise<OpsState>;
  write?: DeferredMaintenanceWritePort;
}
export type DeferredMaintenanceRunResult =
  | { status: "no_signal" | "invalid_signal" | "off" | "shadow" | "property_not_in_pilot" }
  | { status: "refused"; code: DeferredMaintenanceRefusal }
  | { status: "written"; result: DeferredMaintenanceWriteResult }
  | { status: "error" };

async function defaultMaintenanceWrite(req: DeferredMaintenanceWriteRequest): Promise<DeferredMaintenanceWriteResult> {
  const { writeDeferredMaintenanceTask } = await import("@/lib/guest-ai-maintenance-task.server");
  return await writeDeferredMaintenanceTask(req);
}

const WRITE_OUTCOMES = { created: "created", exists: "already_exists", limit_reached: "limit" } as const;

function maintenanceOutcome(r: DeferredMaintenanceRunResult): DeferredMaintenanceOutcome | null {
  if (r.status === "no_signal") return null;
  if (r.status === "error") return "error";
  if (r.status === "written") return r.result.ok ? WRITE_OUTCOMES[r.result.status] : "error";
  return `rejected:${r.status === "refused" ? r.code : r.status}`;
}

/**
 * Registra NA HORA a pendência de um detalhe menor relatado pelo hóspede (lâmpada, torneira pingando), presa ao
 * checkout desta reserva e visível no checklist da limpeza. Segue o modo dos bastidores (`GUEST_AI_OPS_MODE`): só
 * escreve em `live`. Nunca lança; a escrita acontece FORA deste módulo (somente leitura), pela porta `write`.
 */
export async function runDeferredMaintenance(
  input: DeferredMaintenanceRunInput,
  deps: DeferredMaintenanceRunDeps = {},
): Promise<DeferredMaintenanceRunResult> {
  const result = await applyDeferredMaintenance(input, deps);
  const outcome = maintenanceOutcome(result);
  const record = deps.record ?? (deps.write ? null : async (i: DeferredMaintenanceTrace) => (await import("@/lib/guest-ai-maintenance-task.server")).recordDeferredMaintenance(i));
  if (outcome && record) {
    const { tenantId, propertyId, conversationId, messageId } = input.turn;
    await record({ tenantId, propertyId, conversationId, messageId, phase: input.phase, outcome }).catch(() => undefined);
  }
  return result;
}

async function applyDeferredMaintenance(input: DeferredMaintenanceRunInput, deps: DeferredMaintenanceRunDeps): Promise<DeferredMaintenanceRunResult> {
  try {
    const signal = input.decision.deferredMaintenance;
    if (!signal) return { status: input.decision.deferredMaintenanceInvalid ? "invalid_signal" : "no_signal" };
    const env = deps.env ?? process.env;
    const mode = opsMode(env);
    if (mode === "off") return { status: "off" };
    if (!opsPropertyAllowed(input.turn.propertyId, env)) return { status: "property_not_in_pilot" };
    const state = await (deps.loadState ?? ((t) => fetchOpsState(t)))(input.turn);
    const ev = evaluateDeferredMaintenance({
      signal,
      handoffUrgency: input.decision.handoff?.urgency ?? null,
      phase: input.phase,
      today: input.timezone ? todayInTZ(input.timezone, new Date((deps.now ?? Date.now)())) : null,
      reservation: state.reservation,
      history: opsHistoryEntries(input.history),
    });
    if (!ev.ok) return { status: "refused", code: ev.code };
    if (mode === "shadow") return { status: "shadow" };
    const write = deps.write ?? defaultMaintenanceWrite;
    const result = await write({ accountOwnerId: input.turn.tenantId, propertyId: input.turn.propertyId, task: ev.task });
    return { status: "written", result };
  } catch {
    console.error("[guest-ai:ops] manutenção adiável falhou");
    return { status: "error" };
  }
}

// ───────────── M7.5.2 (17/12/2026): pendência à equipe para cadastrar o código de acesso antes da chegada ─────────────

export interface AccessSetupWriteRequest {
  /** Conta dona do imóvel (`properties.owner_id`, derivada do turno validado). */
  accountOwnerId: string;
  propertyId: string;
  task: AccessSetupTask;
}
export type AccessSetupWriteResult = { ok: true; status: "created" | "exists" } | { ok: false; code: string };
export type AccessSetupWritePort = (req: AccessSetupWriteRequest) => Promise<AccessSetupWriteResult>;

export interface AccessSetupRunInput {
  turn: ValidatedTurn;
  access: AccessSetupInput["access"];
  phase: StayPhase | null;
  stay: AccessSetupInput["stay"];
  nowMs?: number;
}
export type AccessSetupRunResult =
  | { status: "off" | "shadow" | "property_not_in_pilot" }
  | { status: "refused"; code: AccessSetupRefusal }
  | { status: "written"; result: AccessSetupWriteResult }
  | { status: "error" };

async function defaultAccessSetupWrite(req: AccessSetupWriteRequest): Promise<AccessSetupWriteResult> {
  const { writeAccessSetupTask } = await import("@/lib/guest-ai-access-setup-task.server");
  return await writeAccessSetupTask(req);
}

/**
 * Entrada autônoma sem código cadastrado a até 24 h do check-in ⇒ UMA pendência de prioridade alta para a equipe
 * (idempotente por reserva). Sem handoff, sem push, sem texto ao hóspede; a IA segue na conversa. Segue o modo dos
 * bastidores (`GUEST_AI_OPS_MODE`): só escreve em `live`. Nunca lança; a escrita é FORA deste módulo (porta `write`).
 */
export async function runAccessSetupPending(
  input: AccessSetupRunInput,
  deps: { env?: Env; write?: AccessSetupWritePort } = {},
): Promise<AccessSetupRunResult> {
  try {
    const env = deps.env ?? process.env;
    const mode = opsMode(env);
    if (mode === "off") return { status: "off" };
    if (!opsPropertyAllowed(input.turn.propertyId, env)) return { status: "property_not_in_pilot" };
    const ev = evaluateAccessSetupPending({
      access: input.access,
      phase: input.phase,
      stay: input.stay,
      nowMs: input.nowMs ?? Date.now(),
    });
    if (!ev.ok) return { status: "refused", code: ev.code };
    if (mode === "shadow") return { status: "shadow" };
    const write = deps.write ?? defaultAccessSetupWrite;
    const result = await write({ accountOwnerId: input.turn.tenantId, propertyId: input.turn.propertyId, task: ev.task });
    return { status: "written", result };
  } catch {
    console.error("[guest-ai:ops] pendência de código de acesso falhou");
    return { status: "error" };
  }
}

export interface OpsNoAdvanceInput {
  turn: ValidatedTurn;
  phase: StayPhase;
  /** Motivo fechado do leitor (`reader_*`) ou da política. */
  code: OpsRefusalCode;
  suggestionId: string | null;
}
export type OpsNoAdvanceResult =
  | { status: "off" | "property_not_in_pilot" | "no_pending_card" | "no_state" }
  | { status: "recorded" | "exists" }
  | { status: "error" };

/**
 * OBSERVABILIDADE TOTAL (14/11/2026): quando o leitor dos bastidores avaliou o turno e NÃO avançou nenhum card
 * (sem sinal, leitura falha, prazo, orçamento…), o motivo exato fica em `guest_ai_ops_actions` (`refused` +
 * código `reader_*`). A linha é sobre o card que ainda está pendente: o de entrada (antes/durante a estadia) ou,
 * não havendo, o de saída. Sem card pendente não há o que avançar ⇒ não grava (limita o volume). Nunca lança.
 * A chave é mensagem + ação; se a ação já foi registrada por outro caminho no mesmo turno, o banco devolve
 * `exists` e nada é sobrescrito.
 */
export async function recordOpsNoAdvance(
  input: OpsNoAdvanceInput,
  deps: OpsRunDeps = {},
): Promise<OpsNoAdvanceResult> {
  try {
    const env = deps.env ?? process.env;
    const mode = opsMode(env);
    if (mode === "off") return { status: "off" };
    if (!opsPropertyAllowed(input.turn.propertyId, env)) return { status: "property_not_in_pilot" };
    const state = await (deps.loadState ?? ((t) => fetchOpsState(t)))(input.turn);
    const pending = (c: { status: string | null; doneAt: string | null } | null) =>
      !c || !(c.status === "done" || c.status === "no_show" || c.doneAt);
    const cards = state.cards;
    if (!state.reservation || !cards) return { status: "no_state" };
    const action: OpsAction | null =
      (input.phase === "pre_stay" || input.phase === "in_stay") && pending(cards.checkin)
        ? "checkin_done"
        : (input.phase === "in_stay" || input.phase === "post_checkout") && pending(cards.checkout)
          ? "checkout_done"
          : null;
    if (!action) return { status: "no_pending_card" };
    const card = action === "checkin_done" ? cards.checkin : cards.checkout;
    const rpc = deps.rpc ?? (await getGuestAiOpsRpc());
    const r = await rpc.call("guest_ai_ops_record", {
      p_tenant_id: input.turn.tenantId,
      p_property_id: input.turn.propertyId,
      p_conversation_id: input.turn.conversationId,
      p_trigger_message_id: input.turn.messageId,
      p_reservation_id: state.reservation.id,
      p_suggestion_id: input.suggestionId,
      p_action: action,
      p_evidence_message_id: null,
      p_proposed_date: null,
      p_proposed_time: null,
      p_madrugada: false,
      p_card_before: card ? { exists: true, ...card } : { exists: false },
      p_mode: mode,
      p_outcome: "refused",
      p_code: input.code,
    });
    const res = ok(r, "recorded", "exists");
    return res ? { status: res as "recorded" | "exists" } : { status: "error" };
  } catch {
    console.error("[guest-ai:ops] registro de não avanço falhou");
    return { status: "error" };
  }
}
