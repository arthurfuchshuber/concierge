/**
 * M7.5.13 · MODO SOMBRA da evidência de presença (servidor; nunca lança).
 *
 * `GUEST_AI_PRESENCE_MODE=shadow` liga a observação; AUSENTE ou qualquer outro valor ⇒ desligado (a chave é criada
 * pelo titular, só depois de aplicar o SQL da tabela de auditoria). Em sombra o código roda TODAS as validações
 * (`ops/presence-evidence.ts`) e grava o que teria feito e qual trava recusou em `guest_ai_presence_shadow`, SEM
 * escrever em card, SEM mexer no caminho literal do check-in e SEM tocar a resposta ao hóspede. Passar a modo direto
 * é outra etapa: exige evidência da conferência semanal e autorização específica do titular.
 *
 * A leitura do modelo só é paga quando as travas objetivas (reserva ativa, fase, card pendente) já permitiriam
 * concluir. A auditoria guarda versões (política, contrato, prompt), o resultado por item (tipo, proveniência,
 * tempo, confiança) e a contagem. Nunca guarda texto, citação, credencial nem conteúdo de imagem.
 */
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { ValidatedTurn, StayPhase } from "@/lib/guest-ai/types";
import { getGuestAiPresenceRpc } from "@/lib/guest-ai/data/client.server";
import { fetchOpsState, type OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { opsPropertyAllowed } from "./executor.server";
import {
  PRESENCE_CONTRACT_VERSION,
  PRESENCE_POLICY_VERSION,
  evaluatePresence,
  presencePrecheck,
  type PresenceEvaluation,
  type PresenceHistoryEntry,
  type PresenceReading,
} from "./presence-evidence";
import {
  presencePromptHash,
  readPresenceEvidence,
  type PresenceReaderInput,
} from "@/lib/guest-ai/turn/presence-reader.server";

type Env = Record<string, string | undefined>;
export const PRESENCE_MODE_ENV = "GUEST_AI_PRESENCE_MODE";

export function presenceMode(env: Env = process.env): "off" | "shadow" {
  return env[PRESENCE_MODE_ENV] === "shadow" ? "shadow" : "off";
}

export interface PresenceShadowInput {
  turn: ValidatedTurn;
  history: HistoryResult | null;
  phase: StayPhase;
  timezone: string | null;
  checkInAt: string | null;
  suggestionId: string | null;
  /** O caminho literal já avaliou algum sinal neste turno (só informativo na auditoria). */
  regularEvaluated: boolean;
  traceId: string;
  remainingMs: () => number;
  signal: AbortSignal;
}

export interface PresenceRecordArgs {
  p_tenant_id: string;
  p_property_id: string;
  p_conversation_id: string;
  p_trigger_message_id: string;
  p_reservation_id: string | null;
  p_suggestion_id: string | null;
  p_outcome: "would_conclude" | "refused";
  p_code: string | null;
  p_evidence_message_id: string | null;
  p_items: unknown;
  p_item_count: number;
  p_counted_count: number;
  p_policy_version: string;
  p_contract_version: string;
  p_prompt_hash: string;
  p_regular_path: "evaluated" | "none";
}
export type PresenceRecordPort = (args: PresenceRecordArgs) => Promise<{ data: unknown; error: unknown }>;

export interface PresenceShadowDeps {
  env?: Env;
  now?: () => Date;
  loadState?: (turn: ValidatedTurn) => Promise<OpsState>;
  read?: (i: PresenceReaderInput) => Promise<PresenceReading | null>;
  record?: PresenceRecordPort;
}

export type PresenceShadowResult =
  | { status: "off" | "property_not_in_pilot" | "no_history" | "error" }
  | { status: "skipped"; code: string }
  | { status: "recorded" | "record_failed"; evaluation: PresenceEvaluation };

async function defaultRecord(args: PresenceRecordArgs): Promise<{ data: unknown; error: unknown }> {
  const rpc = await getGuestAiPresenceRpc();
  return await rpc.call("guest_ai_presence_record", { ...args });
}

export async function runPresenceShadow(
  input: PresenceShadowInput,
  deps: PresenceShadowDeps = {},
): Promise<PresenceShadowResult> {
  try {
    const env = deps.env ?? process.env;
    if (presenceMode(env) === "off") return { status: "off" };
    if (!opsPropertyAllowed(input.turn.propertyId, env)) return { status: "property_not_in_pilot" };
    const h = input.history;
    if (!h || h.status !== "available") return { status: "no_history" };
    const entries: PresenceHistoryEntry[] = h.entries.map((e) => ({
      ref: e.ref,
      messageId: e.messageId,
      speaker: e.speaker,
      text: e.text,
      at: e.at,
      mediaKind: e.media?.kind ?? null,
    }));
    const now = (deps.now ?? (() => new Date()))();
    const state = await (deps.loadState ?? ((t) => fetchOpsState(t)))(input.turn);
    const base = {
      history: entries,
      phase: input.phase,
      timezone: input.timezone,
      now,
      reservation: state.reservation,
      conversation: state.conversation,
      card: state.cards ? state.cards.checkin : null,
      cardsLoaded: !!state.cards,
      ...(state.agreements ? { agreements: state.agreements } : {}),
    };
    // travas objetivas ANTES de pagar a leitura do modelo
    const pre = presencePrecheck(base);
    if (pre) return { status: "skipped", code: pre };
    const readFn =
      deps.read ??
      ((i: PresenceReaderInput) => readPresenceEvidence(i));
    const reading = await readFn({
      history: h,
      phase: input.phase,
      timezone: input.timezone,
      checkInAt: input.checkInAt,
      now,
      traceId: input.traceId,
      cost: input.suggestionId
        ? { origin: "guest_reply.ops_signals", turnId: input.suggestionId }
        : { origin: "guest_reply.ops_signals", conversationId: input.turn.conversationId, messageId: input.turn.messageId },
      remainingMs: input.remainingMs,
      signal: input.signal,
    });
    const evaluation = evaluatePresence({ ...base, reading });
    const record = deps.record ?? defaultRecord;
    const r = await record({
      p_tenant_id: input.turn.tenantId,
      p_property_id: input.turn.propertyId,
      p_conversation_id: input.turn.conversationId,
      p_trigger_message_id: input.turn.messageId,
      p_reservation_id: state.reservation?.id ?? null,
      p_suggestion_id: input.suggestionId,
      p_outcome: evaluation.outcome,
      p_code: evaluation.code,
      p_evidence_message_id: evaluation.evidenceMessageId,
      p_items: evaluation.items.map((i) => ({
        kind: i.kind,
        provenance: i.provenance,
        temporal: i.temporal,
        confidence: i.confidence,
        counted: i.counted,
        code: i.code,
      })),
      p_item_count: evaluation.itemCount,
      p_counted_count: evaluation.countedCount,
      p_policy_version: PRESENCE_POLICY_VERSION,
      p_contract_version: PRESENCE_CONTRACT_VERSION,
      p_prompt_hash: await presencePromptHash(),
      p_regular_path: input.regularEvaluated ? "evaluated" : "none",
    });
    const result = (r.data as { result?: unknown } | null)?.result;
    const okResult = !r.error && (result === "recorded" || result === "exists");
    if (!okResult) console.warn("[guest-ai:presence] auditoria não gravada");
    return { status: okResult ? "recorded" : "record_failed", evaluation };
  } catch {
    console.error("[guest-ai:presence] falha interna");
    return { status: "error" };
  }
}
