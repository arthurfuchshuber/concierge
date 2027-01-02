/**
 * TURNO MORTO SEM DONO (M7.5.68, 26/12/2026). O servidor pode encerrar um atendimento no meio (limite de recursos) ou o
 * disparo pode se perder: nada é enviado, nenhum erro é tratado e a mensagem do hóspede fica sem resposta. Aqui a IA
 * ganha UMA nova vez sobre a mesma mensagem, pelo caminho de sempre. Se essa também morrer, a equipe é avisada.
 *
 * Silêncio, recusa, bloqueio e orçamento gravam desfecho próprio e não são turno morto. Sem linha de geração não dá para
 * saber por que nada foi gravado: a nova vez refaz o turno inteiro, e quem decide calar é a IA.
 *
 * M7.5.88 (27/12/2026), só no chat do guia: resposta escrita que nunca foi gravada na conversa, sem registro do motivo,
 * segue o mesmo caminho. O texto antigo não é reaproveitado: a IA lê a conversa de agora e escreve de novo.
 */
import { isPausedNow } from "@/lib/chat/pause";
import { HUMAN_PAUSE_WINDOW_MS } from "@/lib/guest-ai/policy/human-pause";
import {
  isGuest,
  isHuman,
  lastSpeech,
  ms,
  nextPauseAttempt,
  NO_GENERATION_MIN_MS,
  pauseEndOf,
  readPauseAttempts,
  rereadConversation,
  RESUMABLE_COLS,
  resumeConversation,
  sweepConfig,
  visibleInOrder,
  type ResumableConversation,
  type SweepDeps,
  type SweepGeneration,
  type SweepMessage,
} from "@/lib/post-pause-sweep.server";

export const DEAD_TURN_RESUME_EVENT = "guest_ai.dead_turn_resume";
export const DEAD_TURN_ALERT_EVENT = "guest_ai.dead_turn_alert";
export const DEAD_TURN_ALERTED_EVENT = "guest_ai.dead_turn_alerted";
export const MODEL_STAGE_EVENT = "guest_ai.turn_stage";

export const DEAD_TURN_REASON =
  "O atendimento automático foi interrompido duas vezes por falha técnica e a última mensagem do hóspede segue sem resposta.";

export const UNDELIVERED_REASON =
  "A resposta da IA não chegou ao hóspede por falha técnica e a última mensagem dele segue sem resposta.";

export const PAUSE_RESUME_FAILED_REASON =
  "A IA não conseguiu retomar a conversa depois da pausa, por falha técnica, e a última mensagem do hóspede segue sem resposta.";

export { NO_GENERATION_MIN_MS };
/** Geração aberta há mais que isto não está viva: o turno longo entrega a contingência em 95 s. */
export const DEAD_GENERATION_MIN_MS = 3 * 60_000;
/** O aviso à equipe pode vir depois da idade máxima da retomada, nunca muito depois. */
const ALERT_EXTRA_MS = 60 * 60_000;
export const DEAD_TURN_ALERT_ATTEMPTS = 3;
const PER_RUN = 3;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** A geração morreu? `generating` ainda não: a rotina do banco a converte em falha por tempo antes desta varredura. */
const isDead = (g: SweepGeneration) => g.state === "generation_failed" && g.outcome_code === "generation_timeout";

/**
 * A IA escreveu uma resposta? Silêncio, `no_question_ack` (calada de propósito) e geração sem fim registrado não contam.
 * Se ela chegou ao hóspede, quem diz é a conversa: a última fala seria da IA.
 */
const wroteReply = (g: SweepGeneration) =>
  g.state === "available" &&
  g.outcome_kind === "reply" &&
  g.outcome_code !== "no_question_ack" &&
  !!g.suggested_text?.trim() &&
  ms(g.generation_finished_at) !== null;

export type DeadTurnStep = "resume" | "alert" | null;

/**
 * Decisão PURA sobre a última mensagem do hóspede. `resumedAt` = quando a nova vez foi reservada (`null` = ainda não).
 * `sweepCovers` = o canal tem a varredura pós-pausa, dona das mensagens escritas durante a pausa.
 */
export function planDeadTurn(i: {
  messages: readonly SweepMessage[];
  generations: readonly SweepGeneration[];
  resumedAt: number | null;
  sweepCovers: boolean;
  /** M7.5.88: o canal retoma resposta escrita e não gravada, e nenhum motivo foi registrado para ela não sair. */
  recoverWritten?: boolean;
  /** M7.5.94: a varredura pós-pausa esgotou as tentativas dela nesta mensagem. */
  pauseAttemptsOver?: boolean;
  nowMs: number;
  maxAgeMs: number;
}): { step: DeadTurnStep; triggerId: string; triggerCreatedAt: string; generationAt: string | null; undelivered: string | null; pauseFailed?: true } | null {
  const last = lastSpeech(i.messages);
  if (!last || !isGuest(last.m)) return null;
  if (i.nowMs - last.t > i.maxAgeMs + (i.resumedAt === null ? 0 : ALERT_EXTRA_MS)) return null;
  // qualquer geração viva ou com desfecho próprio ⇒ a mensagem tem dono
  const written = (g: SweepGeneration) => i.recoverWritten === true && wroteReply(g);
  if (!i.generations.every((g) => isDead(g) || written(g))) return null;
  const at = (g: SweepGeneration) => ms(g.created_at) ?? i.nowMs;
  /** Desde quando ela está parada: a escrita conta do fim da geração, quando a entrega começou. */
  const idleSince = (g: SweepGeneration) => (written(g) ? ms(g.generation_finished_at)! : at(g));
  const newest = [...i.generations].sort((a, b) => at(b) - at(a))[0] ?? null;
  const out = {
    triggerId: last.m.id,
    triggerCreatedAt: last.m.created_at as string,
    generationAt: newest?.created_at ?? null,
    undelivered: newest && written(newest) ? (newest.id ?? null) : null,
  };
  if (newest && written(newest) && !newest.id) return null;
  if (i.resumedAt !== null) {
    const again = newest !== null && at(newest) >= i.resumedAt;
    const dead = again ? i.nowMs - idleSince(newest) >= DEAD_GENERATION_MIN_MS : i.nowMs - i.resumedAt >= NO_GENERATION_MIN_MS;
    return dead ? { ...out, step: "alert" } : null;
  }
  const human = visibleInOrder(i.messages).filter((r) => isHuman(r.m) && r.t < last.t).at(-1);
  const pauseEnd = human && last.t <= human.t + HUMAN_PAUSE_WINDOW_MS ? human.t + HUMAN_PAUSE_WINDOW_MS : null;
  if (pauseEnd !== null && i.sweepCovers && !(newest && at(newest) >= pauseEnd)) return i.pauseAttemptsOver ? { ...out, undelivered: null, step: "alert", pauseFailed: true } : null;
  const dead = newest
    ? i.nowMs - idleSince(newest) >= DEAD_GENERATION_MIN_MS
    : i.nowMs - Math.max(last.t, pauseEnd ?? 0) >= NO_GENERATION_MIN_MS;
  return dead ? { ...out, step: "resume" } : null;
}

/**
 * A IA já estava ligada quando a mensagem chegou? Mensagem anterior à ligação não é turno morto, e hora desconhecida
 * conta como "não". Chave nunca tocada e IA já atuando no imóvel antes da mensagem ⇒ estava ligada.
 */
async function aiWasOn(db: Db, propertyId: string, messageAt: string): Promise<boolean> {
  const { data, error } = await db
    .from("property_listing_raw_data")
    .select("airbnb_ai_enabled, airbnb_ai_toggled_at")
    .eq("property_id", propertyId);
  if (error || !Array.isArray(data)) throw new Error("listing_read_failed");
  const on = (data as Array<{ airbnb_ai_enabled: boolean | null; airbnb_ai_toggled_at: string | null }>).filter(
    (l) => l.airbnb_ai_enabled === true,
  );
  if (on.some((l) => (ms(l.airbnb_ai_toggled_at) ?? Infinity) <= Date.parse(messageAt))) return true;
  if (!on.some((l) => l.airbnb_ai_toggled_at === null)) return false;
  const { data: earlier, error: e } = await db
    .from("guest_ai_turns")
    .select("id")
    .eq("property_id", propertyId)
    .eq("surface", "airbnb")
    .lt("created_at", messageAt)
    .limit(1);
  if (e || !Array.isArray(earlier)) throw new Error("generations_read_failed");
  return earlier.length > 0;
}

interface Owner {
  propertyId: string;
  tenantId: string | null;
  name: string | null;
}

async function ownerOf(db: Db, propertyId: string): Promise<Owner> {
  const { data, error } = await db.from("properties").select("name, owner_id").eq("id", propertyId).maybeSingle();
  if (error || !data) throw new Error("property_read_failed");
  return { propertyId, tenantId: data.owner_id ?? null, name: data.name ?? null };
}

const eventOf = (type: string, id: string, i: { conversationId: string; messageId: string; owner: Owner }) => ({
  id,
  tenantId: i.owner.tenantId,
  actorType: "AI_AGENT" as const,
  eventType: type,
  eventCategory: "CONVERSATION" as const,
  entityType: "property_chat_message",
  entityId: i.messageId,
  source: "guest_ai",
  conversationId: i.conversationId,
  propertyId: i.owner.propertyId,
});

/** Avisa a equipe uma vez. Só conta como avisado quando a transferência ficou gravada; senão, outra tentativa depois. */
async function alertOnce(
  db: Db,
  c: ResumableConversation,
  messageId: string,
  seen: ReadonlyMap<string, number>,
  nowMs: number,
  why: { text: string; code: string },
): Promise<boolean> {
  const { claimSystemEvent, eventIdOf, recordSystemEvent } = await import("@/lib/audit/events.server");
  if (seen.has(eventIdOf(DEAD_TURN_ALERTED_EVENT, messageId))) return false;
  const ids = Array.from({ length: DEAD_TURN_ALERT_ATTEMPTS }, (_, n) => eventIdOf(DEAD_TURN_ALERT_EVENT, `${messageId}:${n + 1}`));
  const next = ids.find((id) => !seen.has(id));
  if (!next) return false;
  // conversa que a equipe devolveu, assumiu ou pausou desde a leitura tem outro dono; aqui só a que segue com a IA
  const fresh = await rereadConversation(db, c);
  if (fresh?.status !== "ai" || isPausedNow(fresh, nowMs)) return false;
  const owner = await ownerOf(db, c.property_id);
  const { data: msg, error } = await db.from("property_chat_messages").select("content").eq("id", messageId).maybeSingle();
  if (error) throw new Error("trigger_read_failed");
  const ref = { conversationId: c.id, messageId, owner };
  if (!(await claimSystemEvent(db, { ...eventOf(DEAD_TURN_ALERT_EVENT, next, ref), severity: "error", result: "pending" }))) return false;
  const { alertTeam } = await import("@/lib/guest-turn-handoff.server");
  const { plan } = await alertTeam(db, {
    conversationId: c.id,
    property: { id: c.property_id, name: owner.name },
    reason: why.text,
    urgency: "normal",
    guestMessage: msg?.content ?? null,
    guest: async () => ({ name: c.guest_name, checkinDate: null }),
    notifiedUserIds: undefined,
    keepAssigned: true,
    pushFailureLog: "[turno-morto] push falhou",
  });
  if (plan.persistence !== "gravado" && plan.persistence !== "assumido_sem_gravar") return false;
  await recordSystemEvent(db, {
    ...eventOf(DEAD_TURN_ALERTED_EVENT, eventIdOf(DEAD_TURN_ALERTED_EVENT, messageId), ref),
    severity: "error",
    reason: why.code,
  });
  // o leitor de ocorrências morreu junto, nas duas vezes: a releitura da falha (M7.5.8) olha a grave que ficou sem dono
  const { rereadAfterReplyFailure } = await import("@/lib/guest-ai-incidents/detector.server");
  await rereadAfterReplyFailure(db, { tenantId: owner.tenantId, propertyId: owner.propertyId, conversationId: c.id, messageId });
  return true;
}

export interface DeadTurnResult {
  checked: number;
  resumed: number;
  alerted: number;
  failed: number;
}

/** Roda no cron da varredura pós-pausa, depois dela. Leitura com falha ⇒ não mexe na conversa. Nunca lança. */
export async function runDeadTurnResume(deps: SweepDeps = {}): Promise<DeadTurnResult> {
  const res: DeadTurnResult = { checked: 0, resumed: 0, alerted: 0, failed: 0 };
  try {
    const cfg = sweepConfig(deps.env ?? process.env);
    if (!cfg.enabled) return res;
    const db: Db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const now = deps.now ?? Date.now;
    const { data, error } = await db
      .from("property_chat_conversations")
      .select(RESUMABLE_COLS)
      // `needs_human` sem ninguém que a tenha assumido segue atendida pela IA: turno morto ali também deixa o hóspede mudo
      .in("status", ["ai", "assigned", "needs_human"])
      .is("assigned_to", null)
      .gte("last_message_at", new Date(now() - cfg.maxAgeMs - ALERT_EXTRA_MS).toISOString())
      .order("last_message_at", { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return res;
    const { isGuideSession } = await import("@/lib/guide-turn.server");
    const { claimSystemEvent, eventIdOf } = await import("@/lib/audit/events.server");
    const { claimGuideDelivery, REPLY_NOT_SENT_EVENT } = await import("@/lib/guest-turn-records.server");
    for (const c of data as ResumableConversation[]) {
      if (res.resumed + res.failed >= PER_RUN) break;
      const airbnb = (c.guest_session_id ?? "").startsWith("airbnb:");
      if ((!airbnb && !isGuideSession(c.guest_session_id)) || isPausedNow(c, now())) continue;
      res.checked++;
      try {
        const msgs = await db
          .from("property_chat_messages")
          .select("id, role, sender_type, created_at, is_internal_note")
          .eq("conversation_id", c.id)
          .order("created_at", { ascending: false })
          .limit(60);
        if (msgs.error || !Array.isArray(msgs.data)) continue;
        const messages = msgs.data as SweepMessage[];
        const last = lastSpeech(messages);
        if (!last || !isGuest(last.m) || now() - last.t < DEAD_GENERATION_MIN_MS) continue;
        const messageId = last.m.id;
        const resumeId = eventIdOf(DEAD_TURN_RESUME_EVENT, messageId);
        const [gens, events, notSent] = await Promise.all([
          db
            .from("guest_ai_turns")
            .select("id, created_at, state, outcome_kind, outcome_code, suggested_text, generation_finished_at")
            .eq("conversation_id", c.id)
            .eq("trigger_message_id", messageId),
          db
            .from("ai_system_events")
            .select("id, created_at")
            .in("id", [
              resumeId,
              eventIdOf(DEAD_TURN_ALERTED_EVENT, messageId),
              ...Array.from({ length: DEAD_TURN_ALERT_ATTEMPTS }, (_, n) => eventIdOf(DEAD_TURN_ALERT_EVENT, `${messageId}:${n + 1}`)),
            ]),
          airbnb
            ? null
            : db
                .from("ai_system_events")
                .select("metadata")
                .eq("conversation_id", c.id)
                .eq("event_type", REPLY_NOT_SENT_EVENT)
                .eq("entity_id", messageId),
        ]);
        if (gens.error || !Array.isArray(gens.data) || events.error || !Array.isArray(events.data)) continue;
        if (notSent && (notSent.error || !Array.isArray(notSent.data))) continue;
        // `duplicate` (perdeu a reserva para esta retomada) e `failed` (a gravação falhou) não explicam o silêncio: são
        // prova de que o hóspede ficou sem resposta. Se ela entrou apesar do erro, a última fala é da IA.
        const explained = ((notSent?.data ?? []) as Array<{ metadata: { reason?: string } | null }>).some(
          (e) => e.metadata?.reason !== "duplicate" && e.metadata?.reason !== "failed",
        );
        const seen = new Map<string, number>(
          (events.data as Array<{ id: string; created_at: string | null }>).map((e) => [e.id, ms(e.created_at) ?? now()]),
        );
        // só o Airbnb tem a varredura; leitura que falha lança e a conversa fica para a próxima execução
        const pause = airbnb ? pauseEndOf(messages) : null;
        const pauseAttemptsOver = pause !== null && nextPauseAttempt(await readPauseAttempts(db, pause), gens.data as SweepGeneration[], now()) === "exhausted";
        const plan = planDeadTurn({
          messages,
          generations: gens.data as SweepGeneration[],
          resumedAt: seen.get(resumeId) ?? null,
          sweepCovers: airbnb,
          recoverWritten: !airbnb && !explained,
          pauseAttemptsOver,
          nowMs: now(),
          maxAgeMs: cfg.maxAgeMs,
        });
        if (!plan) continue;
        if (plan.step === "alert") {
          const why = plan.pauseFailed
            ? { text: PAUSE_RESUME_FAILED_REASON, code: "retomada_apos_pausa" }
            : plan.undelivered !== null
              ? { text: UNDELIVERED_REASON, code: "resposta_nao_entregue" }
              : { text: DEAD_TURN_REASON, code: "segunda_interrupcao" };
          if (await alertOnce(db, c, messageId, seen, now(), why)) res.alerted++;
          continue;
        }
        // aguardando a equipe, só se retoma geração que MORREU: sem geração, pode ter sido uma trava que calou de propósito
        if (c.status === "needs_human" && plan.generationAt === null) continue;
        if (airbnb && plan.generationAt === null && !(await aiWasOn(db, c.property_id, plan.triggerCreatedAt))) continue;
        const owner = await ownerOf(db, c.property_id);
        const { undelivered } = plan;
        const claim = async () => {
          const mine = await claimSystemEvent(db, {
            ...eventOf(DEAD_TURN_RESUME_EVENT, resumeId, { conversationId: c.id, messageId, owner }),
            severity: "warning",
            result: "pending",
            reason: undelivered ? "resposta_nao_entregue" : plan.generationAt === null ? "sem_geracao" : "geracao_interrompida",
            ...(undelivered ? { metadata: { turn_id: undelivered } } : {}),
          });
          if (!mine || !undelivered) return mine;
          // o turno que escreveu ainda pode estar vivo: sem ficar com a gravação dela, não retoma
          const origin = { channel: "guide_chat" as const, tenantId: owner.tenantId, propertyId: c.property_id, conversationId: c.id, messageId };
          return (await claimGuideDelivery(db, { ...origin, turnId: undelivered }, "retomada")) === "inserted";
        };
        // descarta só a geração morta que foi lida; uma nova, aberta neste meio-tempo, fica e impede o segundo turno
        const discardBefore = new Date((ms(plan.generationAt) ?? last.t) + 1).toISOString();
        if (await resumeConversation(db, c, { triggerId: messageId, triggerCreatedAt: plan.triggerCreatedAt, discardBefore }, deps, claim))
          res.resumed++;
      } catch (e) {
        res.failed++;
        console.error("[turno-morto] conversa falhou", c.id, e instanceof Error ? e.message : "erro");
      }
    }
  } catch (e) {
    console.error("[turno-morto] falhou", e instanceof Error ? e.name : "erro");
  }
  return res;
}

/** Marca de etapa do turno: vai chamar o modelo. Só identificadores e o tempo gasto até aqui. */
export async function recordAiStage(i: {
  turn: { tenantId: string; propertyId: string; conversationId: string; messageId: string };
  suggestionId: string;
  attempt: number;
  elapsedMs: number;
}): Promise<void> {
  const db: Db = (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { recordSystemEvent } = await import("@/lib/audit/events.server");
  await recordSystemEvent(db, {
    tenantId: i.turn.tenantId,
    actorType: "AI_AGENT",
    eventType: MODEL_STAGE_EVENT,
    eventCategory: "AI_DECISION",
    entityType: "property_chat_message",
    entityId: i.turn.messageId,
    source: "guest_ai",
    conversationId: i.turn.conversationId,
    propertyId: i.turn.propertyId,
    reason: "antes_do_modelo",
    metadata: { turn_id: i.suggestionId, attempt: i.attempt, elapsed_ms: Math.round(i.elapsedMs) },
  });
}
