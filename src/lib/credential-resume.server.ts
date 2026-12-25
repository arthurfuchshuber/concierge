/**
 * RETOMADA QUANDO A CREDENCIAL VOLTA AO CADASTRO (M7.1-CREDS-04, etapa A, 25/12/2026). Só servidor.
 *
 * Quando a IA não pôde entregar o acesso porque ele não estava cadastrado, o hóspede fica sem resposta e a conversa vai
 * para a equipe. Cadastrado o dado, nada a retomava. Agora:
 *  1. no ato da transferência grava-se um fato por mensagem de origem (`guest_ai.credential_pending`): ids e TIPOS
 *     pedidos e existentes, nunca valor, rótulo ou texto;
 *  2. no ciclo da varredura pós-pausa, quando TODOS os tipos que faltavam passam a existir, relê-se o estado atual e a
 *     D9 e a IA recebe um turno normal: lê a conversa inteira e decide o que ainda vale, inclusive calar. O texto
 *     barrado é descartado, nunca reenviado.
 *
 * O fato é gravado sempre; a retomada só roda com `GUEST_AI_CREDENTIAL_RESUME=on` (só o titular liga). Uma tentativa por
 * mensagem, reservada ANTES do disparo: prefere-se perder a retomada a repeti-la. O chamado não é encerrado aqui.
 * Resposta parcial (chave da UX-8) é a etapa B: até ela existir, com as duas chaves ligadas a retomada não roda.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventIdFor } from "@/lib/audit/event-id";
import { claimSystemEvent, recordSystemEvent } from "@/lib/audit/events.server";
import {
  missingTypes,
  presentTypes,
  type CredentialPendingTypes,
} from "@/lib/guest-ai/credential-pending";
import { credentialDecisionEnabled } from "@/lib/guest-ai/turn/credential-decision-flag";
import {
  planReleaseResume,
  resumeConversation,
  type ResumableConversation,
  type SweepDeps,
  type SweepGeneration,
  type SweepMessage,
} from "@/lib/post-pause-sweep.server";

export const CREDENTIAL_PENDING_EVENT = "guest_ai.credential_pending";
/** Registra a TENTATIVA de retomada, nunca o resultado dela. */
export const CREDENTIAL_RESUME_ATTEMPT_EVENT = "guest_ai.credential_resume_attempt";
/** Idade máxima da mensagem do hóspede (parecer de 25/12/2026). */
export const CREDENTIAL_RESUME_MAX_AGE_MS = 48 * 60 * 60_000;
/** Tamanho da página de leitura; lê-se até o fim da janela. */
const PAGE = 200;
/** Turnos por ciclo (cada um leva segundos). */
const PER_RUN = 3;

/** Grava o fato. `false` = não ficou registrado e tudo segue como antes. Nunca lança. */
export async function recordCredentialPending(
  db: unknown,
  p: {
    pending: CredentialPendingTypes & { turnId: string | null; partial: boolean };
    channel: "airbnb" | "guide_chat";
    tenantId: string | null | undefined;
    propertyId: string;
    conversationId: string;
    messageId: string | null | undefined;
    /** O que a gravação do chamado fez: sem transferência comprovada não há pendência com a equipe. */
    persistence: string | null | undefined;
  },
): Promise<boolean> {
  if (!p.tenantId || !p.messageId) return false;
  if (p.persistence !== "gravado" && p.persistence !== "assumido_sem_gravar") return false;
  return recordSystemEvent(db as SupabaseClient, {
    id: eventIdFor(CREDENTIAL_PENDING_EVENT, p.messageId),
    tenantId: p.tenantId,
    actorType: "AI_AGENT",
    eventType: CREDENTIAL_PENDING_EVENT,
    eventCategory: "CONVERSATION",
    source: "guest_ai",
    channel: p.channel,
    severity: "notice",
    conversationId: p.conversationId,
    propertyId: p.propertyId,
    correlationId: p.pending.turnId,
    metadata: {
      origin_message_id: p.messageId,
      requested: p.pending.requested,
      present: p.pending.present,
      partial: p.pending.partial,
      contract_version: 1,
    },
  });
}

export function credentialResumeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env["GUEST_AI_CREDENTIAL_RESUME"] === "on" && !credentialDecisionEnabled(env);
}

interface PendingFact {
  tenantId: string;
  propertyId: string;
  conversationId: string;
  messageId: string;
  missing: string[];
}

const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const list = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;

/** Fato legível, de resposta silenciosa e com algo comprovadamente ausente; o resto nunca dispara. */
function factOf(row: Record<string, unknown>): PendingFact | null {
  const meta = (row["metadata"] ?? {}) as Record<string, unknown>;
  const [tenantId, propertyId, conversationId, messageId] = [
    text(row["tenant_id"]),
    text(row["property_id"]),
    text(row["conversation_id"]),
    text(meta["origin_message_id"]),
  ];
  const requested = list(meta["requested"]);
  const present = list(meta["present"]);
  if (!tenantId || !propertyId || !conversationId || !messageId) return null;
  if (!requested || !present || meta["partial"] !== false) return null;
  const missing = missingTypes(requested, present);
  return missing.length ? { tenantId, propertyId, conversationId, messageId, missing } : null;
}

/** Tipos cadastrados agora, só pela existência. `null` = não deu para ler. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readPresentTypes(db: any, propertyId: string): Promise<string[] | null> {
  const { readCredentialKindsPresence } = await import("@/lib/guest-ai/data/credentials.server");
  const { CREDENTIAL_ENTRY_PREFIX } = await import("@/lib/guest-ai/data/projections");
  const [kinds, extras] = await Promise.all([
    readCredentialKindsPresence(db, propertyId),
    db
      .from("property_playbook_entries")
      .select("field_key, custom_label")
      .eq("property_id", propertyId)
      .like("field_key", `${CREDENTIAL_ENTRY_PREFIX}%`)
      .not("value", "is", null)
      .neq("value", ""),
  ]);
  if (!kinds || extras.error || !Array.isArray(extras.data)) return null;
  const rows = extras.data as Array<{ field_key: string | null; custom_label: string | null }>;
  return presentTypes({
    kinds,
    // sem rótulo a credencial não é entregável
    extras: rows.flatMap((r) =>
      r.custom_label?.trim() ? [{ key: r.field_key ?? undefined, label: r.custom_label }] : [],
    ),
  });
}

/** Todos os fatos da janela ainda sem tentativa, dos mais antigos (que vencem antes) aos mais novos. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readOpenFacts(db: any, since: string): Promise<PendingFact[]> {
  const open: PendingFact[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("ai_system_events")
      .select("tenant_id, property_id, conversation_id, metadata")
      .eq("event_type", CREDENTIAL_PENDING_EVENT)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error("facts_read_failed");
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const facts = rows.flatMap((r) => factOf(r) ?? []);
    if (facts.length) {
      const attemptId = (f: PendingFact) =>
        eventIdFor(CREDENTIAL_RESUME_ATTEMPT_EVENT, f.messageId);
      const { data: tried, error: triedErr } = await db
        .from("ai_system_events")
        .select("id")
        .in("id", facts.map(attemptId));
      if (triedErr) throw new Error("attempts_read_failed");
      const done = new Set(((tried ?? []) as Array<{ id: string }>).map((r) => r.id));
      open.push(...facts.filter((f) => !done.has(attemptId(f))));
    }
    if (rows.length < PAGE) return open;
  }
}

export interface CredentialResumeResult {
  pending: number;
  resumed: number;
  failed: number;
}

export interface CredentialResumeDeps extends SweepDeps {
  /** Teste: a D9 autoriza agora? */
  windowOpen?: (req: {
    surface: "airbnb" | "guide_chat";
    conversationId: string;
    messageId: string;
    expectedOwnerId: string;
  }) => Promise<boolean>;
}

/** Um ciclo da retomada. Nunca lança. */
export async function runCredentialResume(
  deps: CredentialResumeDeps = {},
): Promise<CredentialResumeResult> {
  const res: CredentialResumeResult = { pending: 0, resumed: 0, failed: 0 };
  const env = deps.env ?? process.env;
  if (!credentialResumeEnabled(env)) return res;
  try {
    const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const nowMs = (deps.now ?? Date.now)();
    const open = await readOpenFacts(
      db,
      new Date(nowMs - CREDENTIAL_RESUME_MAX_AGE_MS).toISOString(),
    );
    res.pending = open.length;

    const present = new Map<string, string[] | null>();
    for (const f of open) {
      if (res.resumed + res.failed >= PER_RUN) break;
      try {
        if (!present.has(f.propertyId))
          present.set(f.propertyId, await readPresentTypes(db, f.propertyId));
        const now = present.get(f.propertyId);
        if (!now || missingTypes(f.missing, now).length) continue;
        if (await resumeOne(db, f, nowMs, deps)) res.resumed++;
      } catch (e) {
        res.failed++;
        console.error("[retomada-credencial] falhou", e instanceof Error ? e.message : "erro");
      }
    }
  } catch (e) {
    console.error("[retomada-credencial] ciclo falhou", e instanceof Error ? e.message : "erro");
  }
  return res;
}

/** O estado ATUAL decide: ninguém da equipe conduzindo, o hóspede ainda à espera desta mensagem e a D9 autorizando. */
async function resumeOne(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  f: PendingFact,
  nowMs: number,
  deps: CredentialResumeDeps,
): Promise<boolean> {
  const env = deps.env ?? process.env;
  const { autonomousEnabled, autonomousPropertyAllowed } =
    await import("@/lib/guest-ai/slot.server");
  if (!autonomousEnabled(env) || !autonomousPropertyAllowed(f.propertyId, env)) return false;
  const { data: conv, error: convErr } = await db
    .from("property_chat_conversations")
    .select(
      "id, property_id, status, assigned_to, guest_name, guest_session_id, ai_paused, paused_until",
    )
    .eq("id", f.conversationId)
    .maybeSingle();
  if (convErr) throw new Error("conversation_read_failed");
  const c = conv as ResumableConversation | null;
  if (!c || c.property_id !== f.propertyId || c.assigned_to) return false;
  if (c.status !== "needs_human" && c.status !== "ai") return false;
  const { isGuideSession } = await import("@/lib/guide-turn.server");
  const onGuide = isGuideSession(c.guest_session_id);
  if (!onGuide && !(c.guest_session_id ?? "").startsWith("airbnb:")) return false;

  const [msgs, gens] = await Promise.all([
    db
      .from("property_chat_messages")
      .select("id, role, sender_type, created_at, is_internal_note")
      .eq("conversation_id", c.id)
      .order("created_at", { ascending: false })
      .limit(60),
    db
      .from("guest_ai_turns")
      .select("created_at, state, outcome_code, generation_finished_at, context_human_in_command")
      .eq("conversation_id", c.id)
      .eq("trigger_message_id", f.messageId),
  ]);
  if (msgs.error || gens.error) throw new Error("state_read_failed");
  const plan = planReleaseResume(
    (msgs.data ?? []) as SweepMessage[],
    () => (gens.data ?? []) as SweepGeneration[],
    nowMs,
    CREDENTIAL_RESUME_MAX_AGE_MS,
  );
  // outra mensagem do hóspede já teve o próprio turno
  if (!plan || plan.triggerId !== f.messageId) return false;

  const windowOpen =
    deps.windowOpen ??
    (await import("@/lib/guest-ai/turn/credential-window.server")).isCredentialWindowOpen;
  const surface = onGuide ? ("guide_chat" as const) : ("airbnb" as const);
  const allowed = await windowOpen({
    surface,
    conversationId: c.id,
    messageId: f.messageId,
    expectedOwnerId: f.tenantId,
  });
  if (allowed !== true) return false;

  return resumeConversation(
    db,
    c,
    { ...plan, discardBefore: new Date(nowMs).toISOString() },
    deps,
    () =>
      claimSystemEvent(db as SupabaseClient, {
        id: eventIdFor(CREDENTIAL_RESUME_ATTEMPT_EVENT, f.messageId),
        tenantId: f.tenantId,
        actorType: "CRON_JOB",
        eventType: CREDENTIAL_RESUME_ATTEMPT_EVENT,
        eventCategory: "CONVERSATION",
        source: "guest_ai",
        channel: surface,
        conversationId: c.id,
        propertyId: f.propertyId,
        result: "pending",
        metadata: { origin_message_id: f.messageId, contract_version: 1 },
      }),
  );
}
