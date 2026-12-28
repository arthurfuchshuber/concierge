/**
 * VARREDURA PÓS-PAUSA (16/11/2026, titular: "assim que a pausa acabar a IA já assume a conversa").
 *
 * Problema: o hóspede escreve enquanto a pausa humana (10 min) está vigente. O webhook só registra e avisa a equipe;
 * passada a pausa nada reabria o turno, e a mensagem ficava sem resposta até o hóspede escrever de novo. Aqui, a cada
 * poucos minutos, a IA volta nessas mensagens, lendo a conversa inteira (inclusive o que a equipe disse na pausa).
 *
 * Quando uma conversa é elegível (tudo precisa valer; `planPostPauseSweep` é PURA):
 *  - a ÚLTIMA fala da conversa é do hóspede (ninguém, humano ou IA, falou depois; mensagem automática não conta);
 *  - antes dela houve fala HUMANA, e a mensagem chegou DENTRO da janela de pausa dessa fala (humano + 10 min);
 *  - a janela já venceu há pelo menos `graceMs` e no máximo `maxAgeMs` (não responde conversa velha);
 *  - ainda não houve turno da IA depois da pausa (nenhuma geração criada depois do fim da janela).
 * Tudo o mais (posse humana, chamado aberto, decisão pendente, barreira pré-envio, tetos de custo, chave
 * `GUEST_AI_AUTONOMOUS`, anúncio com a IA ligada) é decidido pelo MESMO turno do webhook (`runAirbnbAiTurn`).
 *
 * A sugestão que o IA gerou DURANTE a pausa (não enviada, para a equipe) é descartada antes: o banco só aceita
 * uma geração por mensagem, e a nova precisa ler o contexto atual. Nunca lança; nunca fala sem passar pela barreira.
 * Desligável com GUEST_AI_POST_PAUSE_SWEEP=off.
 *
 * DEVOLUÇÃO PELO BOTÃO (M7.5.23, 24/12/2026, titular: ao devolver, a IA continua o que estiver pendente).
 * `resumeAfterRelease` usa a MESMA retomada na hora do clique, sem esperar os 10 minutos. A varredura segue como rede
 * de segurança e não repete o turno que a devolução já deu (`decidedNotToWrite`).
 */
import type { DecisionOption } from "@/lib/guest-ai-decision";
import { metaOf } from "@/lib/team-decision";
import { isPausedNow, resumePatch } from "@/lib/chat/pause";
import { HUMAN_PAUSE_WINDOW_MS } from "@/lib/guest-ai/policy/human-pause";

export interface SweepMessage {
  id: string;
  role: string | null;
  sender_type: string | null;
  created_at: string | null;
  is_internal_note?: boolean | null;
}

export interface SweepConfig {
  enabled: boolean;
  /** Folga depois do fim da pausa (evita correr com uma fala humana ainda a caminho). */
  graceMs: number;
  /** Mensagens esperando há mais que isto (após o fim da pausa) não são retomadas. */
  maxAgeMs: number;
  /** Máximo de conversas por execução (cada turno leva segundos). */
  perRun: number;
}

export function sweepConfig(env: Record<string, string | undefined> = process.env): SweepConfig {
  const num = (k: string, d: number, lo: number, hi: number) => {
    const v = Number(env[k]);
    return Number.isFinite(v) && v >= lo && v <= hi ? v : d;
  };
  return {
    enabled: env["GUEST_AI_POST_PAUSE_SWEEP"] !== "off",
    graceMs: num("GUEST_AI_POST_PAUSE_GRACE_SEC", 30, 0, 600) * 1000,
    maxAgeMs: num("GUEST_AI_POST_PAUSE_MAX_AGE_MIN", 180, 5, 1440) * 60_000,
    perRun: num("GUEST_AI_POST_PAUSE_PER_RUN", 3, 1, 10),
  };
}

export interface SweepPlan {
  /** Mensagem do hóspede a responder. */
  triggerId: string;
  triggerCreatedAt: string;
  /** Fim da janela de pausa (última fala humana + 10 min). */
  pauseEndsAt: string;
}

export const ms = (v: string | null | undefined): number | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

export const isGuest = (m: SweepMessage) => m.role === "user" && m.sender_type === "guest";
export const isHuman = (m: SweepMessage) => m.sender_type === "human" && m.role === "assistant";

/** Mensagens visíveis em ordem (nota interna fora); empate de horário resolvido pelo id. */
export function visibleInOrder(messages: readonly SweepMessage[]): Array<{ m: SweepMessage; t: number }> {
  return messages
    .filter((m) => m.is_internal_note !== true && m.sender_type !== "internal_note")
    .map((m) => ({ m, t: ms(m.created_at) }))
    .filter((r): r is { m: SweepMessage; t: number } => r.t !== null)
    .sort((a, b) => a.t - b.t || (a.m.id < b.m.id ? -1 : 1));
}

/** Última FALA da conversa. Mensagem automática (boas-vindas, lembrete) não responde ninguém e não conta (M7.5.68). */
export function lastSpeech(messages: readonly SweepMessage[]): { m: SweepMessage; t: number } | undefined {
  return visibleInOrder(messages)
    .filter((r) => r.m.sender_type !== "system")
    .at(-1);
}

/** Geração já gravada para a mensagem-gatilho. */
export interface SweepGeneration {
  id?: string;
  outcome_kind?: string | null;
  suggested_text?: string | null;
  created_at: string | null;
  state?: string | null;
  outcome_code?: string | null;
  generation_finished_at?: string | null;
  context_human_in_command?: boolean | null;
}

/**
 * A IA já avaliou esta mensagem SEM a equipe no comando e decidiu não escrever (silêncio ou só encaminhar)? Então a vez
 * dela já foi: nem a devolução nem a varredura repetem. Não conta a geração que falhou, a feita com a equipe no comando,
 * nem a resposta pronta que a barreira não deixou sair (se tivesse saído, a última mensagem seria da IA).
 */
export function decidedNotToWrite(g: SweepGeneration): boolean {
  if (g.context_human_in_command !== false) return false;
  return g.state === "no_suggestion" || (g.state === "available" && g.outcome_code === "no_question_ack");
}

/** Idade máxima da mensagem retomada pelo botão: a devolução é ordem expressa da equipe (a varredura segue em 3 h). */
export const RELEASE_RESUME_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Tempo, depois de pronta a resposta, em que ela ainda pode estar saindo (carência de 4 s, última barreira e envio ao
 * Airbnb) sem aparecer na conversa. Dentro dele a devolução espera e relê, para não abrir um segundo turno.
 */
export const DELIVERY_IN_FLIGHT_MS = 20_000;

/** Quanto falta esperar até nenhuma resposta pronta poder estar em trânsito (0 = nada em trânsito). */
export function deliveryWaitMs(generations: readonly SweepGeneration[], nowMs: number): number {
  return generations.reduce((wait, g) => {
    const end = g.state === "available" ? ms(g.generation_finished_at) : null;
    return end === null ? wait : Math.max(wait, Math.min(DELIVERY_IN_FLIGHT_MS, end + DELIVERY_IN_FLIGHT_MS - nowMs));
  }, 0);
}

/**
 * Decisão PURA da devolução: a última mensagem visível é do hóspede, tem até 24 h, a IA não decidiu calar sobre ela e
 * não há geração em curso (essa mesma cuida da entrega).
 */
export function planReleaseResume(
  messages: readonly SweepMessage[],
  generations: (triggerId: string) => readonly SweepGeneration[],
  nowMs: number,
  maxAgeMs: number = RELEASE_RESUME_MAX_AGE_MS,
): { triggerId: string; triggerCreatedAt: string } | null {
  const last = lastSpeech(messages);
  if (!last || !isGuest(last.m)) return null;
  if (nowMs - last.t > maxAgeMs) return null;
  if (generations(last.m.id).some((g) => g.state === "generating" || decidedNotToWrite(g))) return null;
  return { triggerId: last.m.id, triggerCreatedAt: last.m.created_at as string };
}

/**
 * Decisão PURA. `messages` = mensagens da conversa (qualquer ordem). `generationsCreatedAt` = instantes de criação das
 * gerações (sugestões) da mensagem-gatilho, para saber se a IA já teve a vez depois da pausa.
 */
export function planPostPauseSweep(
  messages: readonly SweepMessage[],
  generationsCreatedAt: (triggerId: string) => readonly string[],
  nowMs: number,
  cfg: SweepConfig,
): SweepPlan | null {
  if (!cfg.enabled) return null;
  const rows = visibleInOrder(messages);
  const last = lastSpeech(messages);
  if (!last || !isGuest(last.m)) return null; // alguém (humano ou IA) já falou depois do hóspede
  const humans = rows.filter((r) => isHuman(r.m));
  if (!humans.length) return null;
  const lastHuman = humans[humans.length - 1]!;
  if (lastHuman.t >= last.t) return null;
  const pauseEnd = lastHuman.t + HUMAN_PAUSE_WINDOW_MS;
  if (last.t > pauseEnd) return null; // chegou depois da pausa: o webhook já deu o turno normal à IA
  const waited = nowMs - pauseEnd;
  if (waited < cfg.graceMs || waited > cfg.maxAgeMs) return null;
  // a IA já teve a vez depois da pausa (geração criada depois do fim da janela)?
  if (generationsCreatedAt(last.m.id).some((c) => (ms(c) ?? 0) >= pauseEnd)) return null;
  return { triggerId: last.m.id, triggerCreatedAt: last.m.created_at as string, pauseEndsAt: new Date(pauseEnd).toISOString() };
}

// ── Reserva da vez (M7.5.94) ──────────────────────────────────────────────────────────────────────────────────

export const PAUSE_RESUME_EVENT = "guest_ai.pause_resume";
/**
 * Sem geração, o disparo pode ainda estar na fila: até 180 s atrás do lote anterior (maior prazo de uma rotina), mais
 * 45 s de espera da reserva e 95 s de turno = 320 s. Não encurte sem ler a fila: turno na fila não é turno morto.
 */
export const NO_GENERATION_MIN_MS = 330_000;
/** Quanto vale cada reserva. Vencida sem geração, o turno morreu: a tentativa seguinte pode vir; depois da última, a equipe. */
export const PAUSE_RESUME_LEASES_MS = [NO_GENERATION_MIN_MS, 2 * NO_GENERATION_MIN_MS, NO_GENERATION_MIN_MS] as const;

/** Fim da pausa em que a última fala do hóspede chegou; `null` = ela não chegou durante uma pausa. */
export function pauseEndOf(messages: readonly SweepMessage[]): { messageId: string; endsAt: string } | null {
  const last = lastSpeech(messages);
  if (!last || !isGuest(last.m)) return null;
  const human = visibleInOrder(messages).filter((r) => isHuman(r.m) && r.t < last.t).at(-1);
  if (!human || last.t > human.t + HUMAN_PAUSE_WINDOW_MS) return null;
  return { messageId: last.m.id, endsAt: new Date(human.t + HUMAN_PAUSE_WINDOW_MS).toISOString() };
}

/**
 * Decisão PURA: qual tentativa pode ser reservada agora. `at[n]` = quando a tentativa n foi reservada. Geração encerrada
 * depois da reserva prova que aquele turno terminou, e a vez fica livre antes do prazo.
 */
export function nextPauseAttempt(
  at: ReadonlyArray<number | null>,
  generations: readonly SweepGeneration[],
  nowMs: number,
  leases: readonly number[] = PAUSE_RESUME_LEASES_MS,
): number | "wait" | "exhausted" {
  const used = at.reduce<number>((last, x, n) => (x !== null ? n : last), -1);
  if (used < 0) return 0;
  const since = at[used]!;
  const over = generations.some((g) => g.state !== "generating" && (ms(g.created_at) ?? -Infinity) >= since);
  if (!over && nowMs - since < leases[Math.min(used, leases.length - 1)]!) return "wait";
  return used + 1 < PAUSE_RESUME_LEASES_MS.length ? used + 1 : "exhausted";
}

type PauseKey = { messageId: string; endsAt: string };
/** O fim da pausa entra na chave: fala nova da equipe abre outra espera, com reservas próprias. */
const attemptKey = (k: PauseKey, n: number) => `${k.messageId}:${k.endsAt}:${n + 1}`;

/** Quando cada tentativa foi reservada. Lança se não deu para ler: sem saber, ninguém retoma. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readPauseAttempts(db: any, k: PauseKey, type = PAUSE_RESUME_EVENT): Promise<Array<number | null>> {
  const { eventIdOf } = await import("@/lib/audit/events.server");
  const ids = PAUSE_RESUME_LEASES_MS.map((_, n) => eventIdOf(type, attemptKey(k, n)));
  const { data, error } = await db.from("ai_system_events").select("id, created_at").in("id", ids);
  if (error || !Array.isArray(data)) throw new Error("attempts_read_failed");
  const seen = new Map((data as Array<{ id: string; created_at: string | null }>).map((e) => [e.id, ms(e.created_at) ?? Infinity]));
  return ids.map((id) => seen.get(id) ?? null);
}

/** Reserva a tentativa `n` (0 = primeira). A chave da tabela garante um dono só, mesmo com execuções simultâneas. */
export async function claimPauseAttempt(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  c: ResumableConversation,
  k: PauseKey,
  n: number,
  origin: "sweep" | "release" | { type: string; teamUntil: string },
): Promise<"inserted" | "exists" | "failed"> {
  const { eventIdOf, tryClaimSystemEvent } = await import("@/lib/audit/events.server");
  const { data: prop } = await db.from("properties").select("owner_id").eq("id", c.property_id).maybeSingle();
  const type = typeof origin === "string" ? PAUSE_RESUME_EVENT : origin.type;
  return await tryClaimSystemEvent(db, {
    id: eventIdOf(type, attemptKey(k, n)),
    tenantId: (prop as { owner_id?: string | null } | null)?.owner_id ?? null,
    actorType: "AI_AGENT",
    eventType: type,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: k.messageId,
    source: "guest_ai",
    result: "pending",
    conversationId: c.id,
    propertyId: c.property_id,
    metadata: { attempt: n + 1, pause_ends_at: k.endsAt, ...(typeof origin === "string" ? { origin } : { team_until: origin.teamUntil }), contract_version: 1 },
  });
}

export interface SweepResult {
  checked: number;
  eligible: number;
  answered: number;
  skipped: number;
}

export interface SweepDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db?: any;
  now?: () => number;
  env?: Record<string, string | undefined>;
  /** Teste: substitui o turno real da IA. */
  runTurn?: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db: any,
    turn: import("@/lib/channex-messages.server").AirbnbAiTurn,
  ) => Promise<void>;
  /** Espera de uma resposta em trânsito (testes). */
  sleep?: (ms: number) => Promise<void>;
}

export interface ResumableConversation {
  id: string;
  property_id: string;
  status: string | null;
  assigned_to: string | null;
  guest_name: string | null;
  guest_session_id: string | null;
  ai_paused: boolean | null;
  paused_until: string | null;
}

export const RESUMABLE_COLS = "id, property_id, status, assigned_to, guest_name, guest_session_id, ai_paused, paused_until";

/**
 * A conversa como está AGORA, ou `null` se ela deixou de ser retomável: outra pessoa a assumiu, ela saiu do estado em que
 * foi escolhida (só a volta para a IA é aceita) ou a leitura falhou.
 */
export async function rereadConversation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  listed: ResumableConversation,
): Promise<ResumableConversation | null> {
  const { data, error } = await db.from("property_chat_conversations").select(RESUMABLE_COLS).eq("id", listed.id).maybeSingle();
  if (error || !data) return null;
  const c = data as ResumableConversation;
  if (c.status !== "ai" && (c.status !== listed.status || c.assigned_to)) return null;
  return c;
}

/**
 * Retoma UMA conversa pela mensagem indicada (varredura, só Airbnb; devolução pelo botão, Airbnb e chat do guia). Relê
 * a pausa e se a IA atende naquele canal (chave do anúncio; ou guia publicado e plano com chat), descarta a geração não
 * enviada e dispara o turno do canal. Devolve `false` quando não é hora ou a IA está desligada; lança quando o descarte
 * falha (sem descarte não há disparo) ou o disparo do guia falha. `claim` reserva a vez depois das conferências e antes
 * de descartar qualquer geração: sem a reserva, nada é tocado.
 */
export async function resumeConversation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  listed: ResumableConversation,
  plan: { triggerId: string; triggerCreatedAt: string; discardBefore: string; credentialResumeOf?: string; afterTeam?: string },
  deps: SweepDeps,
  claim?: () => Promise<boolean>,
): Promise<boolean> {
  // M7.5.68: a varredura leu a conversa há segundos ou mais; a equipe pode ter falado, assumido ou encerrado desde então
  const c = await rereadConversation(db, listed);
  if (!c) return false;
  // pausa ainda vigente por outra via (coluna) ⇒ não é hora
  const { resolvePause, shouldReleaseHostTakeover } = await import("@/lib/chat/pause");
  const paused = await resolvePause(db, c.id, c as never);
  if (paused) return false;
  const guide = await import("@/lib/guide-turn.server");
  const onGuide = guide.isGuideSession(c.guest_session_id);
  const guideProp = onGuide ? await guide.openGuideProperty(db, c.property_id) : null;
  if (onGuide && !guideProp) return false;
  const { data: prop } = await db.from("properties").select("name, owner_id").eq("id", c.property_id).maybeSingle();
  const { data: listing } = onGuide ? { data: null } : await db.from("property_listing_raw_data").select("airbnb_ai_enabled").eq("property_id", c.property_id);
  const aiOn = ((listing ?? []) as Array<{ airbnb_ai_enabled: boolean | null }>).some((l) => l.airbnb_ai_enabled === true);
  if (!prop || (!aiOn && !onGuide)) return false;
  if (shouldReleaseHostTakeover(c as never, paused)) {
    const { data: released, error } = await db
      .from("property_chat_conversations")
      .update({ status: "ai" })
      .eq("id", c.id)
      .eq("status", "assigned")
      .is("assigned_to", null)
      .eq("ai_paused", false)
      .select("id");
    // a equipe voltou entre a leitura e a gravação ⇒ a conversa é dela
    if (error || !Array.isArray(released) || released.length === 0) return false;
  }
  const threadId = (c.guest_session_id ?? "").replace(/^airbnb:/, "");
  if (!threadId) return false;
  // sem o texto da mensagem não há turno (e nada é descartado)
  const { data: trig, error: trigErr } = await db.from("property_chat_messages").select("content").eq("id", plan.triggerId).maybeSingle();
  if (trigErr || !trig) throw new Error("trigger_read_failed");
  if (claim && !(await claim())) return false;
  // descarta a sugestão da pausa (não enviada); a geração nova lê o contexto de agora. O papel de serviço só LÊ
  // a tabela, então o descarte é uma função do banco. Sem descartar não há turno: o banco só aceita uma geração
  // por mensagem e a IA cairia na contingência (encaminhamento à equipe).
  const rel = await db.rpc("guest_ai_release_unsent_turn", {
    p_conversation_id: c.id,
    p_trigger_message_id: plan.triggerId,
    p_before: plan.discardBefore,
  });
  if (rel?.error) throw new Error("release_failed");
  const { data: left } = await db
    .from("guest_ai_turns")
    .select("created_at")
    .eq("conversation_id", c.id)
    .eq("trigger_message_id", plan.triggerId);
  if (Array.isArray(left) && left.length > 0) throw new Error("suggestion_still_there");

  if (guideProp) {
    const sent = await guide.dispatchGuideResume(
      db,
      {
        conversationId: c.id,
        messageId: plan.triggerId,
        prop: guideProp,
        guestName: c.guest_name,
        guestMessage: (trig as { content?: string | null }).content ?? "",
        ...(c.status === "needs_human" ? { awaitingTeam: true as const } : {}),
        ...(plan.credentialResumeOf ? { credentialResumeOf: plan.credentialResumeOf } : {}),
      },
      deps.env,
    );
    if (!sent) throw new Error("dispatch_failed");
    return true;
  }
  const turn = {
    convId: c.id,
    threadId,
    guestName: c.guest_name,
    guestContent: (trig as { content?: string | null }).content ?? "",
    propertyId: c.property_id,
    ownerId: ((prop as { owner_id?: string | null }).owner_id ?? null) as string | null,
    propertyName: ((prop as { name?: string | null }).name ?? "") as string,
    guestMessageId: plan.triggerId,
    guestCreatedAt: plan.triggerCreatedAt,
    ...(plan.afterTeam ? { afterTeam: plan.afterTeam } : {}),
    ...(plan.credentialResumeOf ? { credentialResumeOf: plan.credentialResumeOf } : {}),
  };
  // mesmo disparo do webhook (17/11/2026): turno em requisição própria, com o prazo longo; falhou ⇒ roda aqui
  const run =
    deps.runTurn ??
    (async (d, t) => {
      await (await import("@/lib/channex-messages.server")).dispatchAirbnbAiTurn(d, t);
    });
  await run(db, turn);
  return true;
}

export async function runPostPauseSweep(deps: SweepDeps = {}): Promise<SweepResult> {
  const res: SweepResult = { checked: 0, eligible: 0, answered: 0, skipped: 0 };
  try {
    const cfg = sweepConfig(deps.env ?? process.env);
    if (!cfg.enabled) return res;
    const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const nowMs = (deps.now ?? Date.now)();
    // só conversas com movimento dentro da janela máxima (+ a própria pausa)
    const since = new Date(nowMs - cfg.maxAgeMs - 2 * HUMAN_PAUSE_WINDOW_MS).toISOString();
    const { data: convs } = await db
      .from("property_chat_conversations")
      .select(RESUMABLE_COLS)
      .like("guest_session_id", "airbnb:%")
      .in("status", ["ai", "assigned"])
      .gte("last_message_at", since)
      .order("last_message_at", { ascending: false })
      .limit(100);
    const rows = (convs ?? []) as ResumableConversation[];
    res.checked = rows.length;

    const quiet: Array<{ c: ResumableConversation; list: SweepMessage[] }> = [];
    for (const c of rows) {
      if (res.answered + res.skipped >= cfg.perRun) break;
      // conversa assumida por uma PESSOA no painel: não é resíduo do Airbnb, a IA não retoma
      if ((c.status ?? "").toLowerCase() === "assigned" && c.assigned_to) continue;
      try {
        const { data: msgs } = await db
          .from("property_chat_messages")
          .select("id, role, sender_type, created_at, is_internal_note")
          .eq("conversation_id", c.id)
          .order("created_at", { ascending: false })
          .limit(60);
        const list = (msgs ?? []) as SweepMessage[];
        // só consulta as gerações quando a conversa já passou nos filtros baratos
        const cheap = planPostPauseSweep(list, () => [], nowMs, cfg);
        if (!cheap) {
          quiet.push({ c, list });
          continue;
        }
        const { data: gens } = await db
          .from("guest_ai_turns")
          .select("created_at, state, outcome_code, context_human_in_command")
          .eq("conversation_id", c.id)
          .eq("trigger_message_id", cheap.triggerId);
        const generations = (gens ?? []) as SweepGeneration[];
        // a devolução pelo botão já deu a vez à IA nesta mensagem (mesmo que ela tenha decidido calar)
        if (generations.some(decidedNotToWrite)) continue;
        const created = generations.map((g) => g.created_at ?? "");
        const plan = planPostPauseSweep(list, () => created, nowMs, cfg);
        if (!plan) continue;
        // M7.5.94: a execução anterior já reservou esta mensagem e o turno dela ainda pode estar na fila ou gerando
        const key = { messageId: plan.triggerId, endsAt: plan.pauseEndsAt };
        const attempt = nextPauseAttempt(await readPauseAttempts(db, key), generations, nowMs);
        if (typeof attempt === "string") continue; // esgotadas: `runDeadTurnResume` avisa a equipe
        res.eligible++;

        let claimed = false;
        const claim = async () => {
          claimed = true;
          return (await claimPauseAttempt(db, c, key, attempt, "sweep")) === "inserted";
        };
        try {
          if (!(await resumeConversation(db, c, { ...plan, discardBefore: plan.pauseEndsAt }, deps, claim))) continue;
        } catch (e) {
          // falhou antes de reservar: a tentativa conta assim mesmo, para a próxima esperar a vez
          if (!claimed) await claim();
          throw e;
        }
        res.answered++;
      } catch (e) {
        res.skipped++;
        console.error("[post-pause-sweep] conversa falhou", e instanceof Error ? e.name : "erro");
      }
    }
    // depois de quem espera resposta, e com limite próprio: a leitura nunca adia uma retomada
    const { checkForgotten, FORGOTTEN_PER_RUN } = await import("@/lib/forgotten-question.server");
    let reads = 0;
    for (const { c, list } of quiet) {
      if (reads >= FORGOTTEN_PER_RUN) break;
      try {
        const seen = await checkForgotten(db, c, list, nowMs, cfg, deps);
        if (seen !== "none") reads++;
        if (seen === "resumed") res.answered++;
      } catch (e) {
        reads++;
        console.error("[post-pause-sweep] leitura falhou", e instanceof Error ? e.name : "erro");
      }
    }
  } catch (e) {
    console.error("[post-pause-sweep] falhou", e instanceof Error ? e.name : "erro");
  }
  return res;
}

/** Conversas soltas por execução (só leitura e um UPDATE por conversa; nenhum modelo). */
export const TAKEOVER_RELEASE_PER_RUN = 25;

const TAKEOVER_COLS = "id, property_id, reservation_id, guest_name, status, assigned_to, ai_paused, paused_until, last_message_at";
interface TakeoverRow {
  id: string;
  property_id: string;
  reservation_id: string | null;
  guest_name: string | null;
  status: string | null;
  assigned_to: string | null;
  ai_paused: boolean | null;
  paused_until: string | null;
  last_message_at: string | null;
}

/**
 * Decisão PURA (M7.5.49): a fala da equipe no Airbnb pôs a conversa em "Humano" sem responsável, a pausa venceu e nada
 * ficou esperando. Volta à IA só com a última fala visível NÃO sendo do hóspede (essa é da varredura acima), sem decisão
 * pendente e, havendo ocorrência aberta, só se a equipe falou DEPOIS de ela abrir (o caso já está com ela).
 */
export function canReleaseTakeover(i: {
  conv: Pick<TakeoverRow, "status" | "assigned_to" | "ai_paused" | "paused_until">;
  messages: readonly SweepMessage[];
  pendingDecisions: number;
  openIncidentsAt: ReadonlyArray<string | undefined>;
  nowMs: number;
}): boolean {
  if ((i.conv.status ?? "").toLowerCase() !== "assigned" || i.conv.assigned_to) return false;
  if (isPausedNow(i.conv, i.nowMs)) return false;
  const rows = visibleInOrder(i.messages);
  const last = rows.at(-1);
  if (!last || isGuest(last.m) || i.pendingDecisions > 0) return false;
  const lastHuman = rows.filter((r) => isHuman(r.m)).at(-1)?.t ?? null;
  return i.openIncidentsAt.every((o) => {
    const opened = ms(o);
    return opened !== null && lastHuman !== null && lastHuman > opened;
  });
}

/**
 * Tira de "Humano" a conversa que ninguém está atendendo (M7.5.49, 26/12/2026). Antes, o estado só mudava quando o
 * hóspede escrevia de novo. Não envia mensagem, não chama modelo e não fecha ocorrência. Leitura com falha ⇒ não mexe.
 * O UPDATE só vale se a conversa continua como foi lida (estado, responsável, pausa e última mensagem).
 */
export async function releaseExpiredTakeovers(deps: Pick<SweepDeps, "db" | "now" | "env"> = {}): Promise<{ checked: number; released: number }> {
  const res = { checked: 0, released: 0 };
  try {
    if (!sweepConfig(deps.env ?? process.env).enabled) return res;
    const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const now = deps.now ?? Date.now;
    const { data, error } = await db
      .from("property_chat_conversations")
      .select(TAKEOVER_COLS)
      .like("guest_session_id", "airbnb:%")
      .eq("status", "assigned")
      .is("assigned_to", null)
      .order("last_message_at", { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return res;
    const { readOpenIncidents } = await import("@/lib/guest-ai-incidents/store.server");
    for (const c of data as TakeoverRow[]) {
      if (res.released >= TAKEOVER_RELEASE_PER_RUN) break;
      if (isPausedNow(c, now())) continue;
      res.checked++;
      try {
        const [msgs, decisions, incidents] = await Promise.all([
          db
            .from("property_chat_messages")
            .select("id, role, sender_type, created_at, is_internal_note")
            .eq("conversation_id", c.id)
            .order("created_at", { ascending: false })
            .limit(60),
          db.from("guest_ai_human_decisions").select("id, options").eq("conversation_id", c.id).eq("status", "pending").limit(1),
          readOpenIncidents(db, { id: c.id, propertyId: c.property_id, reservationId: c.reservation_id, guestName: c.guest_name }),
        ]);
        if (msgs.error || !Array.isArray(msgs.data) || decisions.error || !Array.isArray(decisions.data) || incidents === null) continue;
        const ok = canReleaseTakeover({
          conv: c,
          messages: msgs.data as SweepMessage[],
          // registrar o que já foi combinado (M7.5.67) não prende a conversa com a equipe
          pendingDecisions: (decisions.data as Array<{ options?: DecisionOption[] | null }>).filter((d) => !metaOf(d.options)?.registers).length,
          openIncidentsAt: incidents.map((x) => x.openedAt),
          nowMs: now(),
        });
        if (!ok) continue;
        const same = <Q extends { eq: (k: string, v: unknown) => Q; is: (k: string, v: null) => Q }>(q: Q, k: string, v: string | null): Q =>
          v === null ? q.is(k, null) : q.eq(k, v);
        let q = db.from("property_chat_conversations").update({ status: "ai", ...resumePatch() }).eq("id", c.id).eq("status", "assigned").is("assigned_to", null);
        q = same(q, "last_message_at", c.last_message_at);
        q = same(q, "paused_until", c.paused_until);
        const upd = await q.select("id");
        if (!upd.error && Array.isArray(upd.data) && upd.data.length === 1) res.released++;
      } catch (e) {
        console.error("[humano-vencido] conversa falhou", e instanceof Error ? e.name : "erro");
      }
    }
  } catch (e) {
    console.error("[humano-vencido] falhou", e instanceof Error ? e.name : "erro");
  }
  return res;
}

export type ReleaseResume = "resumed" | "not_eligible" | "failed";

/**
 * A equipe devolveu a conversa à IA: se a última fala é do hóspede e ficou sem resposta, a IA assume agora, lendo a
 * conversa inteira. Chamar SÓ depois de a devolução estar gravada e só por quem fez a transição. Relê tudo do banco.
 * Nunca lança: uma falha aqui não desfaz a devolução. Vale para o Airbnb e o chat do guia; WhatsApp está em espera.
 */
export async function resumeAfterRelease(conversationId: string, deps: SweepDeps = {}): Promise<ReleaseResume> {
  try {
    const first = await tryResume(conversationId, deps, true);
    if (typeof first === "string") return first;
    await (deps.sleep ?? ((t: number) => new Promise<void>((r) => setTimeout(r, t))))(first.waitMs);
    const second = await tryResume(conversationId, deps, false);
    return typeof second === "string" ? second : "not_eligible";
  } catch (e) {
    console.error("[retomada-devolucao] falhou", e instanceof Error ? e.message : "erro");
    return "failed";
  }
}

/** Uma leitura completa e, se for o caso, o turno. `{ waitMs }` = há resposta pronta que ainda pode estar saindo. */
async function tryResume(conversationId: string, deps: SweepDeps, mayWait: boolean): Promise<ReleaseResume | { waitMs: number }> {
  if (!sweepConfig(deps.env ?? process.env).enabled) return "not_eligible";
  const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const nowMs = (deps.now ?? Date.now)();
  const { data: conv, error: convErr } = await db
    .from("property_chat_conversations")
    .select(RESUMABLE_COLS)
    .eq("id", conversationId)
    .maybeSingle();
  if (convErr) throw new Error("conversation_read_failed");
  const c = conv as ResumableConversation | null;
  // alguém voltou a falar, assumiu ou encerrou depois do clique ⇒ não é mais da IA
  if (!c || c.status !== "ai") return "not_eligible";
  const { isGuideSession } = await import("@/lib/guide-turn.server");
  if (!(c.guest_session_id ?? "").startsWith("airbnb:") && !isGuideSession(c.guest_session_id)) return "not_eligible";
  const { data: msgs, error: msgsErr } = await db
    .from("property_chat_messages")
    .select("id, role, sender_type, created_at, is_internal_note")
    .eq("conversation_id", c.id)
    .order("created_at", { ascending: false })
    .limit(60);
  if (msgsErr) throw new Error("messages_read_failed");
  const list = (msgs ?? []) as SweepMessage[];
  const candidate = planReleaseResume(list, () => [], nowMs);
  if (!candidate) return "not_eligible";
  const { data: gens, error: gensErr } = await db
    .from("guest_ai_turns")
    .select("created_at, state, outcome_code, generation_finished_at, context_human_in_command")
    .eq("conversation_id", c.id)
    .eq("trigger_message_id", candidate.triggerId);
  if (gensErr) throw new Error("generations_read_failed");
  const generations = (gens ?? []) as SweepGeneration[];
  const plan = planReleaseResume(list, () => generations, nowMs);
  if (!plan) return "not_eligible";
  const waitMs = mayWait ? deliveryWaitMs(generations, nowMs) : 0;
  if (waitMs > 0) return { waitMs };
  // M7.5.94: a devolução e a varredura disputam a mesma reserva; a ordem da equipe só espera um turno que pode estar vivo
  const key = pauseEndOf(list);
  const claim = async (): Promise<boolean> => {
    if (!key) return true;
    const attempt = nextPauseAttempt(await readPauseAttempts(db, key), generations, nowMs, [NO_GENERATION_MIN_MS]);
    if (attempt === "wait") return false;
    return attempt === "exhausted" || (await claimPauseAttempt(db, c, key, attempt, "release")) !== "exists";
  };
  const ok = await resumeConversation(db, c, { ...plan, discardBefore: new Date(nowMs).toISOString() }, deps, claim);
  return ok ? "resumed" : "not_eligible";
}
