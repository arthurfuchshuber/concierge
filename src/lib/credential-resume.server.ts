/**
 * RETOMADA QUANDO A CREDENCIAL VOLTA AO CADASTRO (M7.1-CREDS-04, 25/12/2026). Só servidor.
 *
 * Quando a IA não pôde entregar o acesso porque ele não estava cadastrado, a conversa vai para a equipe e o hóspede fica
 * sem o dado (com ou sem resposta ao resto da pergunta). Cadastrado o dado, nada a retomava. Agora:
 *  1. no ato da transferência grava-se um fato por mensagem de origem (`guest_ai.credential_pending`): ids e TIPOS
 *     pedidos e existentes, nunca valor, rótulo ou texto; e se a credencial foi o ÚNICO motivo da transferência;
 *  2. no ciclo da varredura pós-pausa, quando TODOS os tipos que faltavam passam a existir, relê-se o estado atual e a
 *     D9 e a IA recebe um turno normal na ÚLTIMA mensagem do hóspede ("ok, aguardo" inclusive): lê a conversa inteira,
 *     sabe o que voltou e decide o que ainda vale, até calar. O texto barrado é descartado, nunca reenviado.
 *
 * A pendência se encerra quando alguém da equipe fala depois dela ou quando todos os tipos foram entregues com envio
 * confirmado (`guest_ai.credential_delivered`). Na dúvida (transferência por outro assunto junto, campo ausente, leitura
 * com falha, geração em andamento) a conversa fica com a equipe.
 *
 * Os fatos são gravados sempre; a retomada só roda com `GUEST_AI_CREDENTIAL_RESUME=on` (só o titular liga). Uma tentativa
 * por pendência, reservada ANTES do disparo: prefere-se perder a retomada a repeti-la. A mesma reserva é o marco que o
 * turno confere para poder falar depois da própria resposta parcial. O chamado não é encerrado aqui.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { claimSystemEvent, eventIdOf, recordSystemEvent } from "@/lib/audit/events.server";
import {
  missingTypes,
  presentTypes,
  type CredentialPendingTypes,
} from "@/lib/guest-ai/credential-pending";
import { CREDENTIAL_UNAVAILABLE_REASON } from "@/lib/guest-ai/credential-delivery";
import { isHumanSender } from "@/lib/guest-ai/send-barrier";
import {
  deliveryWaitMs,
  isGuest,
  resumeConversation,
  visibleInOrder,
  type ResumableConversation,
  type SweepDeps,
  type SweepGeneration,
  type SweepMessage,
} from "@/lib/post-pause-sweep.server";

export const CREDENTIAL_PENDING_EVENT = "guest_ai.credential_pending";
/** Registra a TENTATIVA de retomada, nunca o resultado dela. */
export const CREDENTIAL_RESUME_ATTEMPT_EVENT = "guest_ai.credential_resume_attempt";
/** Tipos entregues ao hóspede num turno, gravado só depois do envio confirmado. */
export const CREDENTIAL_DELIVERED_EVENT = "guest_ai.credential_delivered";
/** Tempo em que o turno de uma reserva ainda pode estar rodando (espera da reserva, geração e envio, com folga). */
export const RESUME_IN_FLIGHT_MS = 5 * 60_000;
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
    pending: CredentialPendingTypes & {
      turnId: string | null;
      partial: boolean;
      exclusive: boolean;
    };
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
    id: eventIdOf(CREDENTIAL_PENDING_EVENT, p.messageId),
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
      exclusive: p.pending.exclusive,
      contract_version: 2,
    },
  });
}

/** Grava o que foi entregue. Chamar SÓ depois do envio confirmado. Nunca lança; sem o registro a pendência segue aberta. */
export async function recordCredentialDelivered(
  db: unknown,
  p: {
    types: readonly string[];
    channel: "airbnb" | "guide_chat";
    tenantId: string | null | undefined;
    propertyId: string;
    conversationId: string;
    messageId: string | null | undefined;
  },
): Promise<boolean> {
  if (!p.tenantId || !p.messageId || p.types.length === 0) return false;
  return recordSystemEvent(db as SupabaseClient, {
    // a mesma mensagem pode ter dois turnos que entregam (o que voltou e, antes, o resto): o conjunto entra na chave
    id: eventIdOf(CREDENTIAL_DELIVERED_EVENT, `${p.messageId}:${[...p.types].sort().join(",")}`),
    tenantId: p.tenantId,
    actorType: "AI_AGENT",
    eventType: CREDENTIAL_DELIVERED_EVENT,
    eventCategory: "CONVERSATION",
    source: "guest_ai",
    channel: p.channel,
    conversationId: p.conversationId,
    propertyId: p.propertyId,
    metadata: { origin_message_id: p.messageId, delivered: p.types, contract_version: 1 },
  });
}

export function credentialResumeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env["GUEST_AI_CREDENTIAL_RESUME"] === "on";
}

/**
 * O turno disparado confere a própria reserva: sem ela, com outra âncora ou vencida, não há exceção nenhuma na barreira
 * nem fato no contexto. `since` = instante da reserva no banco (o mesmo relógio das mensagens).
 */
export async function readCredentialResume(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  p: {
    originMessageId: string | undefined;
    conversationId: string;
    anchorMessageId: string | null;
    now?: number;
  },
): Promise<{ since: string; types: string[] } | null> {
  if (!p.originMessageId || !p.anchorMessageId) return null;
  try {
    const { data, error } = await db
      .from("ai_system_events")
      .select("created_at, metadata")
      .eq("id", eventIdOf(CREDENTIAL_RESUME_ATTEMPT_EVENT, p.originMessageId))
      .eq("event_type", CREDENTIAL_RESUME_ATTEMPT_EVENT)
      .eq("conversation_id", p.conversationId)
      .maybeSingle();
    if (error || !data) return null;
    const meta = (data.metadata ?? {}) as Record<string, unknown>;
    const since = text(data.created_at);
    const types = list(meta["types"]);
    if (!since || !types?.length || meta["anchor_message_id"] !== p.anchorMessageId) return null;
    const age = (p.now ?? Date.now()) - Date.parse(since);
    return age <= RESUME_IN_FLIGHT_MS ? { since, types } : null;
  } catch {
    return null;
  }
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

/** Fato legível, com algo comprovadamente ausente e sem outro assunto junto; o resto nunca dispara. */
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
  if (!requested || !present || meta["exclusive"] !== true) return null;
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
      const attemptId = (f: PendingFact) => eventIdOf(CREDENTIAL_RESUME_ATTEMPT_EVENT, f.messageId);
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

interface ResumeGeneration extends SweepGeneration {
  id: string;
  trigger_message_id: string;
  handoff_needed: boolean | null;
  internal_question: string | null;
}
interface ResumeEvent {
  event_type: string;
  created_at: string | null;
  metadata: Record<string, unknown> | null;
}

/**
 * Decisão PURA. Âncora = última mensagem do hóspede desde a de origem. `null` = a pendência se encerrou, algo ainda está
 * em andamento ou a âncora tem assunto próprio com a equipe.
 */
export function planCredentialResume(p: {
  fact: Pick<PendingFact, "messageId" | "missing">;
  messages: readonly SweepMessage[];
  generations: readonly ResumeGeneration[];
  events: readonly ResumeEvent[];
  nowMs: number;
}): { triggerId: string; triggerCreatedAt: string; types: string[]; generationId: string } | null {
  const rows = visibleInOrder(p.messages);
  const from = rows.findIndex((r) => r.m.id === p.fact.messageId);
  if (from < 0 || p.nowMs - rows[from]!.t > CREDENTIAL_RESUME_MAX_AGE_MS) return null;
  const since = rows.slice(from);
  // alguém da equipe falou depois: assumiu o assunto
  if (since.some((r) => isHumanSender(r.m))) return null;

  const delivered = p.events
    .filter((e) => e.event_type === CREDENTIAL_DELIVERED_EVENT)
    .filter((e) => Date.parse(e.created_at ?? "") >= rows[from]!.t)
    .flatMap((e) => list(e.metadata?.["delivered"]) ?? []);
  const types = missingTypes(p.fact.missing, delivered);
  if (types.length === 0) return null;

  // outro turno desta conversa pode estar gerando ou enviando: fica para o próximo ciclo
  const dispatched = p.events.some(
    (e) =>
      e.event_type === CREDENTIAL_RESUME_ATTEMPT_EVENT &&
      !(p.nowMs - Date.parse(e.created_at ?? "") > RESUME_IN_FLIGHT_MS),
  );
  if (dispatched || p.generations.some((g) => g.state === "generating")) return null;
  if (deliveryWaitMs(p.generations, p.nowMs) > 0) return null;

  const anchor = since.filter((r) => isGuest(r.m)).at(-1);
  const turn = p.generations.find((g) => g.trigger_message_id === anchor?.m.id);
  // sem turno terminado, o da própria mensagem ainda vem; com encaminhamento, a linha guarda outro assunto da equipe
  if (!anchor || !turn || turn.handoff_needed !== false || turn.internal_question) return null;
  const answered = turn.state === "available";
  const silent = turn.state === "no_suggestion" && anchor.m.id !== p.fact.messageId;
  if (!answered && !silent) return null;
  return {
    triggerId: anchor.m.id,
    triggerCreatedAt: anchor.m.created_at as string,
    types,
    generationId: turn.id,
  };
}

/** O estado ATUAL decide: ninguém da equipe conduzindo, a pendência ainda aberta e a D9 autorizando. */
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
      "id, property_id, status, assigned_to, guest_name, guest_session_id, ai_paused, paused_until, handoff_reason",
    )
    .eq("id", f.conversationId)
    .maybeSingle();
  if (convErr) throw new Error("conversation_read_failed");
  const c = conv as (ResumableConversation & { handoff_reason: string | null }) | null;
  if (!c || c.property_id !== f.propertyId || c.assigned_to) return false;
  if (c.status !== "needs_human" && c.status !== "ai") return false;
  // o chamado aberto já é por outro motivo (ou também por outro): fica com a equipe
  if (c.status === "needs_human" && c.handoff_reason !== CREDENTIAL_UNAVAILABLE_REASON)
    return false;
  const { isGuideSession } = await import("@/lib/guide-turn.server");
  const onGuide = isGuideSession(c.guest_session_id);
  if (!onGuide && !(c.guest_session_id ?? "").startsWith("airbnb:")) return false;

  const [msgs, gens, events] = await Promise.all([
    db
      .from("property_chat_messages")
      .select("id, role, sender_type, created_at, is_internal_note")
      .eq("conversation_id", c.id)
      .order("created_at", { ascending: false })
      .limit(60),
    db
      .from("guest_ai_turns")
      .select(
        "id, trigger_message_id, created_at, state, outcome_code, generation_finished_at, handoff_needed, internal_question",
      )
      .eq("conversation_id", c.id)
      .order("created_at", { ascending: false })
      .limit(60),
    db
      .from("ai_system_events")
      .select("event_type, created_at, metadata")
      .eq("conversation_id", c.id)
      .in("event_type", [CREDENTIAL_DELIVERED_EVENT, CREDENTIAL_RESUME_ATTEMPT_EVENT])
      .gte("created_at", new Date(nowMs - CREDENTIAL_RESUME_MAX_AGE_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(PAGE),
  ]);
  if (msgs.error || gens.error || events.error) throw new Error("state_read_failed");
  const plan = planCredentialResume({
    fact: f,
    messages: (msgs.data ?? []) as SweepMessage[],
    generations: (gens.data ?? []) as ResumeGeneration[],
    events: (events.data ?? []) as ResumeEvent[],
    nowMs,
  });
  if (!plan) return false;

  const windowOpen =
    deps.windowOpen ??
    (await import("@/lib/guest-ai/turn/credential-window.server")).isCredentialWindowOpen;
  const surface = onGuide ? ("guide_chat" as const) : ("airbnb" as const);
  const allowed = await windowOpen({
    surface,
    conversationId: c.id,
    messageId: plan.triggerId,
    expectedOwnerId: f.tenantId,
  });
  if (allowed !== true) return false;

  return resumeConversation(
    db,
    c,
    {
      triggerId: plan.triggerId,
      triggerCreatedAt: plan.triggerCreatedAt,
      discardBefore: new Date(nowMs).toISOString(),
      credentialResumeOf: f.messageId,
    },
    deps,
    () =>
      claimSystemEvent(db as SupabaseClient, {
        id: eventIdOf(CREDENTIAL_RESUME_ATTEMPT_EVENT, f.messageId),
        tenantId: f.tenantId,
        actorType: "CRON_JOB",
        eventType: CREDENTIAL_RESUME_ATTEMPT_EVENT,
        eventCategory: "CONVERSATION",
        source: "guest_ai",
        channel: surface,
        conversationId: c.id,
        propertyId: f.propertyId,
        result: "pending",
        metadata: {
          origin_message_id: f.messageId,
          anchor_message_id: plan.triggerId,
          replaced_turn_id: plan.generationId,
          types: plan.types,
          contract_version: 2,
        },
      }),
  );
}
