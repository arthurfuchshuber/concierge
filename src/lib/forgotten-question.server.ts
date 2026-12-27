/**
 * Pergunta esquecida (M7.5.94, regra do titular de 27/12/2026): a equipe respondeu uma parte e outra pergunta do hóspede
 * ficou sem retorno. Ao fim da espera, uma leitura barata diz se sobrou algo fora das ocorrências; só o sim dá a vez à IA.
 * Quem entende a conversa é a IA; aqui ficam os fatos, as contas e a reserva. Leitura que falha ou fica em dúvida é refeita,
 * com recuo e limite; esgotada, fica registrada e a IA não fala.
 */
import { HUMAN_PAUSE_WINDOW_MS } from "@/lib/guest-ai/policy/human-pause";
import { sentenceContaining } from "@/lib/guest-ai/ops/lexical";
import type { ReadingMessage } from "@/lib/host-milestone/reading";
import {
  claimPauseAttempt,
  isGuest,
  isHuman,
  nextPauseAttempt,
  readPauseAttempts,
  resumeConversation,
  visibleInOrder,
  type ResumableConversation,
  type SweepDeps,
  type SweepMessage,
} from "@/lib/post-pause-sweep.server";
import { propertyTimeZoneOrNull } from "@/lib/property-timezone";
import { metaOf } from "@/lib/team-decision";
import { eventIdOf, recordSystemEvent } from "@/lib/audit/events.server";

/** Uma tentativa de leitura (a reserva). */
export const FORGOTTEN_CHECK_EVENT = "guest_ai.forgotten_check";
/** A leitura foi feita, com o resultado: encerra o assunto daquela espera. */
export const FORGOTTEN_READ_EVENT = "guest_ai.forgotten_read";

/**
 * Teto do titular: US$ 1 por mês. Uma leitura custa até US$ 0,0022 (ao dobro do preço de dezembro) e uma resposta, perto
 * de US$ 0,10: 120 leituras e 7 respostas somam US$ 0,96.
 */
export const FORGOTTEN_MONTHLY = { reads: 120, turns: 7 } as const;

/** Leituras por execução da varredura, à parte do limite das retomadas. */
export const FORGOTTEN_PER_RUN = 2;

export function forgottenEnabled(env: Record<string, string | undefined>): boolean {
  return (env["GUEST_AI_FORGOTTEN_CHECK"] ?? "on").trim().toLowerCase() !== "off";
}

export interface ForgottenPlan {
  /** Última mensagem do hóspede antes da fala da equipe: é por ela que o turno abre. */
  triggerId: string;
  triggerCreatedAt: string;
  pauseEndsAt: string;
  /** Até que fala da equipe a leitura foi feita: outra mais nova cala a IA. */
  teamUntil: string;
  /** Mensagens do hóspede desde a última resposta da IA. */
  guestIds: string[];
}

/** A última fala é da equipe, a espera dela acabou e havia mensagem do hóspede que a IA não respondeu. */
export function planForgotten(
  messages: readonly SweepMessage[],
  nowMs: number,
  cfg: { graceMs: number; maxAgeMs: number },
): ForgottenPlan | null {
  const rows = visibleInOrder(messages).filter((r) => r.m.sender_type !== "system");
  const last = rows.at(-1);
  if (!last || !isHuman(last.m)) return null;
  const pauseEnd = last.t + HUMAN_PAUSE_WINDOW_MS;
  const waited = nowMs - pauseEnd;
  if (waited < cfg.graceMs || waited > cfg.maxAgeMs) return null;
  const answered = rows.reduce((at, r, i) => (!isGuest(r.m) && !isHuman(r.m) ? i : at), -1);
  const guest = rows.slice(answered + 1).filter((r) => isGuest(r.m));
  const trigger = guest.at(-1);
  if (!trigger) return null;
  return {
    triggerId: trigger.m.id,
    triggerCreatedAt: trigger.m.created_at as string,
    pauseEndsAt: new Date(pauseEnd).toISOString(),
    teamUntil: last.m.created_at as string,
    guestIds: guest.map((r) => r.m.id),
  };
}

export interface MonthEvent {
  event_type: string;
  metadata: Record<string, unknown> | null;
}
/** Ainda cabe no teto do mês? */
export function withinMonthlyCap(events: readonly MonthEvent[]): boolean {
  const reads = events.filter((e) => e.event_type === FORGOTTEN_CHECK_EVENT).length;
  const turns = events.filter(
    (e) => e.event_type === FORGOTTEN_READ_EVENT && e.metadata?.["forgotten"] === true,
  ).length;
  return reads < FORGOTTEN_MONTHLY.reads && turns < FORGOTTEN_MONTHLY.turns;
}

export interface TranscriptLine {
  id: string;
  /** Data e hora do imóvel, como a pessoa as viu. */
  at?: string;
  who: "HÓSPEDE" | "EQUIPE" | "IA" | "MENSAGEM PROGRAMADA";
  text: string;
}

export function forgottenMessages(
  transcript: readonly TranscriptLine[],
  openTopics: readonly string[],
  moment: string,
): ReadingMessage[] {
  return [
    {
      role: "system",
      content:
        "Você lê uma conversa de hospedagem em que a equipe falou por último e diz se alguma pergunta ou pedido do HÓSPEDE ficou sem retorno.\n" +
        "Entenda a conversa inteira. Resposta que cobre só uma parte não responde o resto. Não ficou esquecido o que a equipe já respondeu, em qualquer redação, o que ela disse que vai ver, o que está perguntando ou tratando com ele, o que perdeu o sentido ou o que ele mesmo deixou de lado; agradecimento e comentário não pedem retorno. " +
        "Veja em que momento da estadia a pessoa está agora: o que a chegada, a saída ou o tempo já resolveu ou tornou inútil não ficou esquecido. " +
        "Problemas da estadia são da equipe: um problema relatado, aberto ou em andamento, nunca conta aqui.\n" +
        'Responda só JSON: {"forgotten":true|false|null,"quote":"trecho literal da mensagem do hóspede que ficou sem retorno, ou null"}. null em forgotten = não dá para saber.',
    },
    {
      role: "user",
      content:
        (openTopics.length
          ? `Assuntos que já estão com a equipe (não contam): ${openTopics.join("; ")}\n`
          : "") +
        `${moment}\nConversa (mais antiga para mais recente):\n${transcript.map((l) => `${l.who}${l.at ? ` (${l.at})` : ""}: ${l.text}`).join("\n")}\n\nResponda em JSON.`,
    },
  ];
}

/** `null` = sem leitura (fora do formato, em dúvida ou com trecho que o hóspede não escreveu): tenta de novo depois. */
export function parseForgotten(raw: unknown, guestTexts: readonly string[]): boolean | null {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (o["forgotten"] === false) return false;
  if (o["forgotten"] !== true || typeof o["quote"] !== "string") return null;
  const quote = o["quote"];
  return guestTexts.some((t) => sentenceContaining(t, quote) !== null) ? true : null;
}

const DIGITS = /\b\d{4,}\b/g; // códigos e senhas nunca vão a esta leitura
const WHO: Record<string, TranscriptLine["who"]> = {
  guest: "HÓSPEDE",
  human: "EQUIPE",
  ai: "IA",
  system: "MENSAGEM PROGRAMADA",
};

const localStamp = (t: number, timeZone: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    year: "numeric",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(t);

/**
 * Em que ponto da estadia a pessoa está, só com fatos do banco e na hora do imóvel. `null` = não deu para ler, ou o fuso
 * não está comprovado: sem isso não se julga.
 */
async function stayMoment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  c: ResumableConversation,
  nowMs: number,
): Promise<{ text: string; timeZone: string } | null> {
  const [conv, prop] = await Promise.all([
    db.from("property_chat_conversations").select("reservation_id").eq("id", c.id).maybeSingle(),
    db
      .from("properties")
      .select("city, country, checkin_time, checkout_time")
      .eq("id", c.property_id)
      .maybeSingle(),
  ]);
  if (conv?.error || !conv?.data || prop?.error || !prop?.data) return null;
  const p = prop.data as Record<string, string | null>;
  const timeZone = propertyTimeZoneOrNull(p["city"], p["country"]);
  if (!timeZone) return null;
  const now = `Agora: ${localStamp(nowMs, timeZone)}.`;
  const reservationId = (conv.data as { reservation_id?: string | null }).reservation_id;
  if (!reservationId) return { text: `${now} A pessoa ainda não tem reserva.`, timeZone };
  const [stay, cards] = await Promise.all([
    db
      .from("property_reservations")
      .select("status, checkin_date, checkout_date")
      .eq("id", reservationId)
      .maybeSingle(),
    db.from("guest_arrival_status").select("kind, status").eq("reservation_id", reservationId),
  ]);
  if (stay?.error || !stay?.data || cards?.error || !Array.isArray(cards?.data)) return null;
  const done = (kind: string) =>
    (cards.data as Array<{ kind: string; status: string }>).some(
      (x) => x.kind === kind && x.status === "done",
    );
  const r = stay.data as Record<string, string | null>;
  const from = p["checkin_time"] ? ` a partir das ${p["checkin_time"]}` : "";
  const until = p["checkout_time"] ? ` até as ${p["checkout_time"]}` : "";
  return {
    text: `${now} Reserva (${r["status"]}): entrada em ${r["checkin_date"]}${from}${done("checkin") ? ", já registrada" : ""}; saída em ${r["checkout_date"]}${until}${done("checkout") ? ", já registrada" : ""}.`,
    timeZone,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readForgotten(
  db: any,
  c: ResumableConversation,
  plan: ForgottenPlan,
  moment: { text: string; timeZone: string },
): Promise<boolean | null> {
  const [msgs, cases, cards] = await Promise.all([
    db
      .from("property_chat_messages")
      .select("id, sender_type, content, is_internal_note, created_at")
      .eq("conversation_id", c.id)
      .order("created_at", { ascending: false })
      .limit(30),
    db
      .from("guest_ai_incidents")
      .select("summary")
      .eq("conversation_id", c.id)
      .eq("status", "open")
      .limit(10),
    db
      .from("guest_ai_human_decisions")
      .select("options, question_text")
      .eq("conversation_id", c.id)
      .eq("status", "pending")
      .limit(10),
  ]);
  if ([msgs, cases, cards].some((x) => x?.error || !Array.isArray(x?.data))) return null;
  const lines = (
    msgs.data as Array<{
      id: string;
      sender_type: string | null;
      content: string | null;
      is_internal_note: boolean | null;
      created_at: string;
    }>
  )
    .filter((m) => m.is_internal_note !== true && WHO[m.sender_type ?? ""])
    .reverse()
    .map((m) => ({
      id: m.id,
      at: localStamp(Date.parse(m.created_at), moment.timeZone),
      who: WHO[m.sender_type!]!,
      text: (m.content ?? "").replace(DIGITS, "[código]").slice(0, 800),
    }));
  const guestTexts = lines.filter((l) => plan.guestIds.includes(l.id)).map((l) => l.text);
  if (guestTexts.length === 0) return null;
  const { chatJson } = await import("@/lib/llm/gateway.server");
  const topics = [
    ...(cases.data as Array<{ summary: string | null }>).map((x) => x.summary ?? ""),
    // o que já foi perguntado à equipe em cartão volta pela resposta dela, não por aqui
    ...(
      cards.data as Array<{ options: Parameters<typeof metaOf>[0]; question_text: string | null }>
    ).map((x) => metaOf(x.options)?.ask ?? x.question_text ?? ""),
  ]
    .filter(Boolean)
    .map((x) => x.replace(DIGITS, "[código]"));
  // mesma categoria de custo da leitura da fala da equipe: uma categoria nova exigiria mudança no banco
  const { data } = await chatJson<unknown>(
    "content",
    forgottenMessages(lines, topics, moment.text),
    {
      cost: { origin: "ops.host_milestone", conversationId: c.id },
    },
  );
  return parseForgotten(data, guestTexts);
}

/**
 * Uma conversa em que a equipe falou por último. `true` = a IA recebeu a vez. Uma leitura encerrada por espera; o turno
 * é o de sempre, com a barreira avisada de que as falas da equipe até `teamUntil` já eram conhecidas.
 */
export async function checkForgotten(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  c: ResumableConversation,
  messages: readonly SweepMessage[],
  nowMs: number,
  cfg: { graceMs: number; maxAgeMs: number },
  deps: SweepDeps,
): Promise<"none" | "read" | "resumed"> {
  if (!forgottenEnabled(deps.env ?? process.env)) return "none";
  const plan = planForgotten(messages, nowMs, cfg);
  if (!plan) return "none";
  const key = { messageId: plan.triggerId, endsAt: plan.pauseEndsAt };
  const attempt = nextPauseAttempt(
    await readPauseAttempts(db, key, FORGOTTEN_CHECK_EVENT),
    [],
    nowMs,
  );
  if (typeof attempt === "string") return "none";
  const readId = eventIdOf(FORGOTTEN_READ_EVENT, `${key.messageId}:${key.endsAt}`);
  const month = new Date(nowMs).toISOString().slice(0, 7);
  const { data: spent, error } = await db
    .from("ai_system_events")
    .select("id, event_type, metadata")
    .in("event_type", [FORGOTTEN_CHECK_EVENT, FORGOTTEN_READ_EVENT])
    .gte("created_at", `${month}-01T00:00:00.000Z`)
    .limit(500);
  if (error || !Array.isArray(spent)) return "none";
  if (
    (spent as Array<{ id: string }>).some((e) => e.id === readId) ||
    !withinMonthlyCap(spent as MonthEvent[])
  )
    return "none";
  // sem a IA ligada no anúncio, ou com a equipe atendendo, não há quem responda: nem lê
  const { data: listing } = await db
    .from("property_listing_raw_data")
    .select("airbnb_ai_enabled")
    .eq("property_id", c.property_id);
  if (
    !((listing ?? []) as Array<{ airbnb_ai_enabled: boolean | null }>).some(
      (l) => l.airbnb_ai_enabled === true,
    )
  )
    return "none";
  const { resolvePause } = await import("@/lib/chat/pause");
  if (await resolvePause(db, c.id, c as never)) return "none";
  const moment = await stayMoment(db, c, nowMs);
  if (!moment) return "none"; // sem chamada não há tentativa nem gasto a contar
  if (
    (await claimPauseAttempt(db, c, key, attempt, {
      teamUntil: plan.teamUntil,
      type: FORGOTTEN_CHECK_EVENT,
    })) !== "inserted"
  )
    return "none";

  const forgotten = await readForgotten(db, c, plan, moment);
  if (forgotten === null) return "read"; // em aberto: a próxima tentativa vem depois do recuo
  if (forgotten) {
    // o registro vem depois da vez dada: se o disparo falha, a tentativa seguinte ainda pode dá-la
    const afterTeam = eventIdOf(
      FORGOTTEN_CHECK_EVENT,
      `${key.messageId}:${key.endsAt}:${attempt + 1}`,
    );
    if (
      !(await resumeConversation(
        db,
        c,
        {
          triggerId: plan.triggerId,
          triggerCreatedAt: plan.triggerCreatedAt,
          discardBefore: plan.pauseEndsAt,
          afterTeam,
        },
        deps,
      ))
    )
      return "read";
  }
  const { data: prop } = await db
    .from("properties")
    .select("owner_id")
    .eq("id", c.property_id)
    .maybeSingle();
  await recordSystemEvent(db, {
    id: readId,
    tenantId: (prop as { owner_id?: string | null } | null)?.owner_id ?? null,
    actorType: "AI_AGENT",
    eventType: FORGOTTEN_READ_EVENT,
    eventCategory: "CONVERSATION",
    entityType: "property_chat_message",
    entityId: plan.triggerId,
    source: "guest_ai",
    conversationId: c.id,
    propertyId: c.property_id,
    metadata: {
      forgotten,
      attempt: attempt + 1,
      pause_ends_at: plan.pauseEndsAt,
      contract_version: 1,
    },
  });
  return forgotten ? "resumed" : "read";
}

/** O disparo pode esperar na fila até 320 s, e a leitura vem antes dele. */
const CHECK_VALID_MS = 8 * 60_000;
/** O relógio do banco pode estar um pouco à frente do servidor. */
const CLOCK_SKEW_MS = 60_000;

/** O turno confere a própria reserva: sem ela, de outra mensagem ou vencida, a barreira não abre exceção nenhuma. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readForgottenReserve(
  db: any,
  p: { reserveId: string; conversationId: string; messageId: string | null },
): Promise<string | null> {
  try {
    const { data, error } = await db
      .from("ai_system_events")
      .select("created_at, metadata")
      .eq("id", p.reserveId)
      .eq("event_type", FORGOTTEN_CHECK_EVENT)
      .eq("conversation_id", p.conversationId)
      .eq("entity_id", p.messageId)
      .maybeSingle();
    if (error || !data) return null;
    const age = Date.now() - Date.parse(data.created_at);
    if (!(age >= -CLOCK_SKEW_MS && age <= CHECK_VALID_MS)) return null;
    const until = (data.metadata as Record<string, unknown> | null)?.["team_until"];
    return typeof until === "string" ? until : null;
  } catch {
    return null;
  }
}
