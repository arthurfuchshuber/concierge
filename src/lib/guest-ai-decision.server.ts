/**
 * DECISÃO HUMANA COM 1 CLIQUE — servidor (10/11/2026, SQL e mockup aprovados pelo titular).
 *
 * Fica FORA de `src/lib/guest-ai/` de propósito (aquele módulo é somente leitura), como `guest-ai-ops-apply`.
 *  - `hasPendingDecision`: o slot consulta antes de qualquer geração; pendente ⇒ silêncio absoluto da IA.
 *  - `openHumanDecision`: o pedido de exceção vira UMA decisão pendente (RPC `guest_ai_decision_open`) com
 *    pergunta curta e botões; a IA não diz nada ao hóspede (nada de frase de espera).
 *  - `decideHumanDecision`: o clique. Trava atômica no banco (`guest_ai_decision_claim`, em nome do usuário logado)
 *    ⇒ ação oficial (late check-out: `internal_set_late_checkout` em nome de quem clicou; o banco confere a
 *    permissão) ⇒ UMA resposta da IA pelo canal de origem ⇒ `guest_ai_decision_mark_reply`.
 *    "Eu assumo a conversa" ⇒ a conversa passa a ser de quem clicou e a IA fica em silêncio (`silent`).
 * Tabela ausente (migração ainda não aplicada) ou erro de leitura ⇒ comportamento de antes (encaminhamento
 * normal). D9 intocada: nenhuma credencial é lida para o hóspede; as do imóvel só entram como valores proibidos.
 */
import { spokeToGuestRecently, stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { settleDecisionItem } from "@/lib/handoff-alert";
import { staffAgreementEnabled } from "@/lib/staff-agreement";
import { loadAgreements } from "@/lib/staff-agreement-store.server";
import {
  buildDecisionOptions,
  FACT_QUESTION_PREFIX,
  factQuestionOf,
  buildDecisionQuestion,
  declaresBothStayRequests,
  decisionHandoffReason,
  decisionKindFromRequests,
  parseBurstRequests,
  requestsFromBurst,
  stayTimeFact,
  writtenTimes,
  DECISION_COLUMNS,
  type DecisionKind,
  type DecisionOption,
  type HumanDecisionRow,
} from "@/lib/guest-ai-decision";
import {
  buildTeamOptions,
  cardTiming,
  grantedTime,
  metaOf,
  officialInstant,
  relateToPending,
  stayEndsAt,
  SUBJECT_KIND,
  withMeta,
  type CardTiming,
  type DecisionMeta,
  type StayMoment,
  type TeamDecisionSignal,
  type TeamSubject,
} from "@/lib/team-decision";
import { channelVoiceOf } from "@/lib/guest-ai/turn/channel-voice";
import { normalizeReservationStatus } from "@/lib/guest-ai/policy/status";
import { resolvePropertyTimezone } from "@/lib/guest-ai/policy/timezone-source";
import type { DecisionReplyInput } from "@/lib/guest-ai-decision-reply.server";
import type { AccessMethod } from "@/lib/guest-ai/data/credentials.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface DecisionDb {
  from(table: string): any;
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: { message?: string } | null }>;
}

async function adminDb(): Promise<DecisionDb> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as DecisionDb;
}

export const PROPERTY_COLUMNS = "id, name, owner_id, checkout_time, checkin_time, checkin_time_max, country, state, wifi_password, gate_code, lock_code, pin_code";

/** Há decisão pendente na conversa? Erro de leitura (ou tabela ausente) ⇒ `false` (segue o fluxo de antes). */
/** Uma decisão pendente só cala a IA por até 2 h (caso Carlos, 12/11/2026: ficou pendente por 21 h). */
export const PENDING_DECISION_TTL_MS = 2 * 3600 * 1000;

/**
 * Há decisão PENDENTE que ainda cala a IA nesta conversa? Só se foi aberta há menos de 2 h E nenhum atendente
 * humano falou com o hóspede depois dela (fala humana = pendência tratada; a IA volta nas mensagens seguintes).
 * O cartão continua no painel até alguém decidir; só deixa de bloquear a IA. Falha de leitura ⇒ não bloqueia.
 */
export async function hasPendingDecision(
  conversationId: string,
  deps: { db?: DecisionDb; now?: () => number } = {},
): Promise<boolean> {
  try {
    const db = deps.db ?? (await adminDb());
    const nowMs = (deps.now ?? Date.now)();
    const since = new Date(nowMs - PENDING_DECISION_TTL_MS).toISOString();
    const { data, error } = await db
      .from("guest_ai_human_decisions")
      .select("id, created_at")
      .eq("conversation_id", conversationId)
      .eq("status", "pending")
      .gt("created_at", since)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error || !Array.isArray(data) || data.length === 0) return false;
    const openedAt = (data[0] as { created_at?: string }).created_at;
    if (!openedAt) return true;
    const human = await db
      .from("property_chat_messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("role", "assistant")
      .eq("sender_type", "human")
      .gt("created_at", openedAt)
      .limit(1);
    if (human.error) return true; // não sabe se a equipe falou: mantém a pendência (cartão recente)
    return !(Array.isArray(human.data) && human.data.length > 0);
  } catch {
    return false;
  }
}

export interface OpenDecisionInput {
  conversationId: string;
  triggerMessageId: string;
  /** `formalChangeRequests` da decisão do modelo. */
  formalChangeRequests: readonly string[];
  internalQuestion: string | null;
  /** M7.5.54: pergunta e opções montadas pela IA para o assunto. */
  teamDecision?: TeamDecisionSignal | null;
  /** A IA leu a mensagem como parte do assunto que já está com a equipe. */
  relatedToPending?: boolean;
  /**
   * M7.5.19 (P0a): `fallback_lexical` = o pedido veio do plano B por palavras (sem o modelo). Esse caminho só abre
   * cartão se a leitura COM os horários oficiais do imóvel também achar o pedido.
   */
  origin?: "fallback_lexical";
}

/** `both`: um cartão só para entrada e saída. */
type CardRef = { kind: DecisionKind; both: boolean; reason: string };
export type OpenDecisionResult =
  | ({ opened: true; id: string } & CardRef)
  /** Já há cartão pendente do MESMO assunto: ele continua valendo. */
  | ({ opened: false; code: "pending_exists" | "exists" } & CardRef)
  /** Há cartão pendente de OUTRO assunto: a pergunta segue pelo encaminhamento comum. */
  | { opened: false; code: "pending_other" }
  | { opened: false; code: "not_an_exception" | "already_authorized" | "invalid" | "error" }
  /**
   * Chegada depois do limite da janela em imóvel com acesso AUTÔNOMO (decisão do titular, 01/12/2026, GOVERNANCE.md
   * Pilar 4.4): a IA orienta a chegada; não há cartão nem encaminhamento.
   */
  | { opened: false; code: "autonomous_late_arrival" }
  /** Saída tardia com hóspede entrando no dia (Pilar 4.1): nada a decidir. */
  | { opened: false; code: "same_day_turnover"; reason: string };

/** Assunto de cada tipo de cartão aberto por um pedido formal. */
const KIND_SUBJECT: Readonly<Record<DecisionKind, TeamSubject>> = {
  early_checkin: "entry_time",
  late_checkout: "exit_time",
  commercial_exception: "commercial",
  guest_substitution: "reservation",
  cancellation_exception: "reservation",
  fact_confirmation: "property_fact",
  operational_concession: "other",
  general_decision: "other",
};
/** Troca de hóspede e cancelamento têm botões próprios (GOVERNANCE.md 4.6): a IA não os escreve. */
const OWN_BUTTONS: ReadonlySet<DecisionKind> = new Set(["guest_substitution", "cancellation_exception"]);
/** Datas, hóspedes, preço e cancelamento seguem a regra fixa e o caminho da plataforma (4.5): não viram pergunta. */
const FIXED_RULE_REQUESTS = ["dates", "guest_count", "price", "cancellation"];

type StayRow = { id: string; property_id?: string | null; status: string | null; checkin_date: string | null; checkout_date: string | null };
async function readStay(db: DecisionDb, reservationId: string): Promise<StayRow | null> {
  const { data, error } = await db.from("property_reservations").select("id, property_id, status, checkin_date, checkout_date").eq("id", reservationId).maybeSingle();
  if (error) throw new Error("stay_read_failed");
  return (data as StayRow | null) ?? null;
}
export type PropertyTimes = { checkin_time?: string | null; checkout_time?: string | null; country?: string | null; state?: string | null };
export const zoneOf = (p: PropertyTimes): string | null => resolvePropertyTimezone({ country: p.country, state: p.state }).timezone;
/** O momento da estadia de que o assunto trata (entrada ou saída); `null` nos assuntos sem horário. */
export function momentOf(subject: TeamSubject, stay: StayRow | null, p: PropertyTimes): StayMoment | null {
  if (subject === "entry_time") return { subject, day: stay?.checkin_date ?? null, officialTime: p.checkin_time ?? null, timezone: zoneOf(p) };
  if (subject === "exit_time") return { subject, day: stay?.checkout_date ?? null, officialTime: p.checkout_time ?? null, timezone: zoneOf(p) };
  return null;
}

export type CardValidity = { valid: true; moment: StayMoment | null; timing: CardTiming } | { valid: false };
/**
 * O cartão ainda vale? A reserva é a que o servidor gravou ao abrir, continua na conversa e ativa, e o prazo do assunto não
 * passou. Lança quando não consegue ler: quem chama não conclui nada.
 */
export async function cardValidity(
  db: DecisionDb,
  i: { meta: DecisionMeta; createdAt: string; conversationReservationId: string | null; property: PropertyTimes; nowMs: number },
): Promise<CardValidity> {
  const { meta } = i;
  if (meta.reservation_id !== i.conversationReservationId) return { valid: false };
  const stay = meta.reservation_id ? await readStay(db, meta.reservation_id) : null;
  if (meta.reservation_id && normalizeReservationStatus(stay?.status) !== "valid") return { valid: false };
  const moment = momentOf(meta.subject, stay, i.property);
  if (moment && !stay) return { valid: false };
  const timing = cardTiming({
    openedAtMs: Date.parse(i.createdAt),
    moment,
    askedTime: meta.asked_time,
    stayEndsAtMs: stay ? stayEndsAt(momentOf("exit_time", stay, i.property)!) : null,
  });
  return { valid: true, moment, timing };
}

/**
 * Viradas no mesmo dia da reserva da conversa (11/11/2026): outra reserva CONFIRMADA do mesmo imóvel chegando no
 * dia da nossa saída, ou saindo no dia da nossa entrada. Anúncios gêmeos (`channex_twin_links`) não têm imóvel
 * próprio no ConciergeIA: as reservas deles já entram no `property_id` do imóvel principal, então a consulta
 * por imóvel cobre as duas listagens. Sem reserva ou falha de leitura ⇒ `null` (desconhecido).
 */
export async function loadTurnoverFlags(
  db: DecisionDb,
  propertyId: string,
  reservationId: string | null,
): Promise<{ sameDayArrival: boolean | null; sameDayDeparture: boolean | null }> {
  const unknown = { sameDayArrival: null, sameDayDeparture: null };
  if (!reservationId) return unknown;
  try {
    const { data: res } = await db.from("property_reservations").select("checkin_date, checkout_date").eq("id", reservationId).maybeSingle();
    const checkin = typeof res?.checkin_date === "string" ? res.checkin_date : null;
    const checkout = typeof res?.checkout_date === "string" ? res.checkout_date : null;
    const other = async (col: "checkin_date" | "checkout_date", date: string | null) => {
      if (!date) return null;
      const { data, error } = await db
        .from("property_reservations")
        .select("id")
        .eq("property_id", propertyId)
        .eq(col, date)
        .neq("id", reservationId)
        .eq("status", "confirmed")
        .limit(1);
      if (error) return null;
      return Array.isArray(data) ? data.length > 0 : null;
    };
    const [sameDayArrival, sameDayDeparture] = await Promise.all([other("checkin_date", checkout), other("checkout_date", checkin)]);
    return { sameDayArrival, sameDayDeparture };
  } catch {
    return unknown;
  }
}

/** Janela da rajada: mensagens do hóspede desde a última resposta (IA/equipe), no máximo 3 minutos antes do gatilho. */
export const BURST_WINDOW_MS = 3 * 60_000;

/** Mesma leitura da rajada com o cliente administrativo padrão (o slot não conhece cliente de banco). */
export async function loadGuestBurstFor(conversationId: string, triggerMessageId: string): Promise<string[]> {
  return loadGuestBurst(await adminDb(), conversationId, triggerMessageId);
}

/** Textos das mensagens do hóspede da rajada que termina em `triggerMessageId` (da mais antiga à mais nova). */
export async function loadGuestBurst(
  db: DecisionDb,
  conversationId: string,
  triggerMessageId: string,
): Promise<string[]> {
  const { data: trig } = await db
    .from("property_chat_messages")
    .select("id, content, created_at")
    .eq("id", triggerMessageId)
    .eq("conversation_id", conversationId)
    .maybeSingle();
  if (!trig?.created_at) return typeof trig?.content === "string" ? [trig.content] : [];
  const since = new Date(Date.parse(trig.created_at) - BURST_WINDOW_MS).toISOString();
  const { data } = await db
    .from("property_chat_messages")
    .select("id, content, created_at, sender_type, is_internal_note")
    .eq("conversation_id", conversationId)
    .gte("created_at", since)
    .lte("created_at", trig.created_at)
    .order("created_at", { ascending: false })
    .limit(15);
  const out: string[] = [];
  for (const m of (data ?? []) as Array<{ content: string | null; sender_type: string | null; is_internal_note: boolean | null }>) {
    if (m.is_internal_note) continue;
    if (m.sender_type !== "guest") break; // resposta da IA/equipe encerra a rajada
    if (typeof m.content === "string" && m.content.trim()) out.push(m.content);
  }
  if (out.length === 0 && typeof trig.content === "string") out.push(trig.content);
  return out.reverse();
}

/** Ponto único em que um cartão nasce no banco: um por mensagem, um pendente por conversa. */
export const openCardRow = (
  db: DecisionDb,
  c: { tenantId: string; propertyId: string; conversationId: string; messageId: string; kind: DecisionKind; question: string; options: DecisionOption[] },
) =>
  db.rpc("guest_ai_decision_open", {
    p_tenant_id: c.tenantId,
    p_property_id: c.propertyId,
    p_conversation_id: c.conversationId,
    p_trigger_message_id: c.messageId,
    p_kind: c.kind,
    p_question_text: c.question,
    p_options: c.options,
  });

/** O preparo do imóvel, para quem decide. Só o que o registro prova. */
const SITUATION_TEXT: Readonly<Record<string, string>> = {
  pronto: "**Imóvel pronto.**",
  em_preparo: "**Preparo ainda não concluído.**",
  aguardando_liberacao: "**A saída anterior ainda não teve baixa.**",
  preparo_previsto: "**Há preparo previsto antes da entrada.**",
};

/** Fato que impediu o cartão (M7.5.30). O código confere fatos; não muda o tipo que a IA declarou. */
export type DecisionBlockFact =
  | "sem_reserva"
  | "dentro_do_horario_oficial"
  | "ja_concedido"
  | "acesso_autonomo"
  | "entrada_no_dia_da_saida"
  | "decisao_ja_aberta";

/** Registro do julgamento do pedido: só enumerações e ids, nunca a fala do hóspede. */
export interface DecisionJudgment {
  tenantId: string;
  propertyId: string;
  conversationId: string;
  messageId: string;
  declared: readonly string[];
  /** Tipo do cartão encaminhado (`null` = nenhum cartão novo). */
  forwarded: DecisionKind | null;
  blockedBy: DecisionBlockFact | null;
  planB: boolean;
}

export const DECISION_JUDGMENT_EVENT = "guest_ai.exception_judgment";

/** Grava o julgamento em `ai_system_events`. Nunca lança (a auditoria não derruba o atendimento). */
export async function recordDecisionJudgment(j: DecisionJudgment): Promise<void> {
  try {
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    await logSystemEvent((await adminDb()) as never, {
      tenantId: j.tenantId,
      actorType: "AI_AGENT",
      eventType: DECISION_JUDGMENT_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "property_chat_message",
      entityId: j.messageId,
      source: "guest_ai",
      severity: "notice",
      conversationId: j.conversationId,
      propertyId: j.propertyId,
      metadata: { declared: [...j.declared], forwarded: j.forwarded, blocked_by: j.blockedBy, plan_b: j.planB, contract_version: 1 },
    });
  } catch {
    // sem registro: o atendimento segue
  }
}

/**
 * Abre a decisão pendente para um pedido de exceção do hóspede. Nunca lança.
 * M7.5.30 (25/12/2026): o TIPO é o que a IA declarou; palavras da rajada não trocam nem vetam. O código só confere
 * fatos (reserva, horário oficial, exceção já concedida, virada no mesmo dia, acesso autônomo, decisão já aberta).
 */
export async function openHumanDecision(
  input: OpenDecisionInput,
  deps: {
    db?: DecisionDb;
    accessMethod?: (propertyId: string) => Promise<AccessMethod>;
    now?: () => number;
    /** Preparo do imóvel agora; com banco de teste e sem este, não é lido. */
    situation?: (i: { reservationId: string; propertyId: string; entryDay: string; timezone: string | null }) => Promise<string | null>;
    /** Registro do julgamento; com banco de teste injetado e sem este, nada é gravado. */
    record?: (j: DecisionJudgment) => Promise<void>;
  } = {},
): Promise<OpenDecisionResult> {
  const formalKind = decisionKindFromRequests(input.formalChangeRequests);
  const proposal = input.teamDecision ?? null;
  // sem pedido formal com cartão, vale o assunto da pergunta, salvo o que tem regra fixa
  const fixedRule = input.formalChangeRequests.some((k) => FIXED_RULE_REQUESTS.includes(k)) && proposal?.subject !== "property_fact";
  const declaredKind = formalKind ?? (proposal && !fixedRule ? SUBJECT_KIND[proposal.subject] : null);
  if (!declaredKind) return { opened: false, code: "not_an_exception" };
  const planB = input.origin === "fallback_lexical";
  try {
    const db = deps.db ?? (await adminDb());
    const { data: conv } = await db
      .from("property_chat_conversations")
      .select("id, property_id, guest_name, reservation_id")
      .eq("id", input.conversationId)
      .maybeSingle();
    if (!conv?.property_id) return { opened: false, code: "invalid" };
    const { data: prop } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", conv.property_id).maybeSingle();
    if (!prop?.owner_id) return { opened: false, code: "invalid" };
    const { data: msg } = await db
      .from("property_chat_messages")
      .select("id, content")
      .eq("id", input.triggerMessageId)
      .eq("conversation_id", input.conversationId)
      .maybeSingle();
    const triggerText = typeof msg?.content === "string" ? msg.content : "";
    // RAJADA: o pedido é lido em todas as mensagens do hóspede desde a última resposta, não só na última.
    const burstTexts = await loadGuestBurst(db, input.conversationId, input.triggerMessageId).catch(() => [triggerText]);
    const guestTexts = burstTexts.length > 0 ? burstTexts : [triggerText];
    const guestMessage = guestTexts.join("\n");
    const official = {
      officialCheckin: prop.checkin_time ?? null,
      officialCheckinMax: prop.checkin_time_max ?? null,
      officialCheckout: prop.checkout_time ?? null,
    };
    const record = deps.record ?? (deps.db ? async () => {} : recordDecisionJudgment);
    const note = (forwarded: DecisionKind | null, blockedBy: DecisionBlockFact | null) =>
      record({
        tenantId: prop.owner_id, propertyId: conv.property_id, conversationId: input.conversationId, messageId: input.triggerMessageId,
        declared: planB ? [] : input.formalChangeRequests, forwarded, blockedBy, planB,
      }).catch(() => {});

    // Com a IA respondendo, vale o que ela declarou. No plano B não há declaração: vale a leitura com os horários
    // oficiais, e só se ela confirmar o pedido.
    let requests = input.formalChangeRequests;
    if (planB) {
      requests = requestsFromBurst(parseBurstRequests(guestTexts, official));
      const confirmed = declaredKind === "operational_concession" ? requests.length > 0 : requests.includes(declaredKind);
      if (!confirmed) return { opened: false, code: "not_an_exception" };
    }
    const kind = decisionKindFromRequests(requests) ?? declaredKind;
    const both = declaresBothStayRequests(requests);
    const stay = kind === "late_checkout" || kind === "early_checkin";

    // Pilar 4.4 (01/12/2026): acesso autônomo ⇒ a chegada tardia é orientada pela IA, sem cartão. Com a IA
    // respondendo, é o ÚNICO uso da leitura por palavras aqui: só diz QUAL cartão atende o pedido já declarado (ou
    // nenhum), nunca o tipo. Só a EXISTÊNCIA de credencial cadastrada é lida (nunca o valor). `in_person`, `unknown` e
    // `autonomous_unconfigured` (autônomo sem código cadastrado: a IA não tem como orientar) ⇒ segue o cartão.
    let lateArrivalCard = false;
    if (!both && (kind === "operational_concession" || kind === "early_checkin")) {
      const said = parseBurstRequests(guestTexts, official);
      if (said.lateArrival && !said.late && !said.early) {
        const method = await (deps.accessMethod
          ? deps.accessMethod(conv.property_id)
          : (async () => {
              const { fetchAccessMethod } = await import("@/lib/guest-ai/data/credentials.server");
              return fetchAccessMethod({ propertyId: conv.property_id }, { db: db as never });
            })()
        ).catch(() => "unknown" as const);
        if (method === "autonomous") {
          await note(null, "acesso_autonomo");
          return { opened: false, code: "autonomous_late_arrival" };
        }
        // rotulada como entrada antecipada, segue adiante: o horário escrito contradiz o tipo e não há cartão
        lateArrivalCard = kind === "operational_concession";
      }
    }
    // Sem reserva vinculada não existe exceção de estadia (M7.5.19). Os demais tipos ficam como estão.
    if (stay && !conv.reservation_id) {
      await note(null, "sem_reserva");
      return { opened: false, code: "not_an_exception" };
    }
    // Único horário escrito dentro do oficial contradiz a exceção. Dois pedidos juntos: não se sabe de qual é a hora.
    const fact = stay && !both ? stayTimeFact(kind, guestTexts, official, !planB && !!proposal && SUBJECT_KIND[proposal.subject] === kind) : { time: null, withinOfficial: false };
    // M7.5.54: quem sai ANTES do oficial não precisa de liberação ("sair mais cedo, às 10h"); a IA que oferece extensão desfaz
    const said = kind === "late_checkout" && !both ? writtenTimes(guestTexts) : null;
    const leavesEarly = !!said && !said.doubt && said.times.length === 1 && said.times[0]! >= "07:00" && !!official.officialCheckout && said.times[0]! < official.officialCheckout.slice(0, 5)
      && !proposal?.options?.some((o) => (o.time ?? "") > official.officialCheckout!.slice(0, 5) || o.inMinutes);
    if (fact.withinOfficial || leavesEarly) {
      await note(null, "dentro_do_horario_oficial");
      return { opened: false, code: "not_an_exception" };
    }
    const written = lateArrivalCard ? writtenTimes(guestTexts) : null;
    const time = written ? (!written.doubt && written.times.length === 1 ? written.times[0]! : null) : fact.time;

    // late check-out já concedido no card ⇒ não há o que decidir (a IA responde normalmente)
    if (kind === "late_checkout" && !both) {
      const { data: card } = await db
        .from("guest_arrival_status")
        .select("late_checkout_time")
        .eq("reservation_id", conv.reservation_id)
        .eq("kind", "checkout")
        .limit(1);
      if ((card as Array<{ late_checkout_time?: string | null }> | null)?.[0]?.late_checkout_time) {
        // M7.5.67: o card ainda tem o horário, mas a equipe voltou atrás no chat
        const refused = staffAgreementEnabled() && (await loadAgreements(db, { conversationId: input.conversationId, reservationId: conv.reservation_id }).catch(() => null))?.exit_time?.verdict === "refused";
        if (!refused) {
          await note(null, "ja_concedido");
          return { opened: false, code: "already_authorized" };
        }
      }
    }
    // Viradas no mesmo dia (saída: outra entrada; entrada: outra saída), consideradas as listagens gêmeas.
    const { sameDayArrival, sameDayDeparture } = await loadTurnoverFlags(db, conv.property_id, conv.reservation_id ?? null);
    // Pilar 4.1 (titular, 26/12/2026): a saída tardia só vai à equipe sem hóspede entrando no dia
    if (kind === "late_checkout" && !both && sameDayArrival === true) {
      await note(null, "entrada_no_dia_da_saida");
      return { opened: false, code: "same_day_turnover", reason: "Pediu para sair mais tarde, e há entrada de outro hóspede no mesmo dia." };
    }
    // os dois pedidos juntos seguem num cartão só, como concessão
    const cardKind: DecisionKind = both ? "operational_concession" : kind;
    const subject = both ? "other" : proposal && SUBJECT_KIND[proposal.subject] === cardKind ? proposal.subject : KIND_SUBJECT[cardKind];
    // a pergunta e as opções da IA só valem para o assunto deste cartão, e nunca trazem segredo
    let asked = proposal && !both && !lateArrivalCard && !OWN_BUTTONS.has(cardKind) && (proposal.subject === subject || (cardKind === "operational_concession" && proposal.subject === "other")) ? proposal : null;
    if (asked) {
      const { SECRET_SCRUBBER } = await import("@/lib/guest-ai/secret-scrub");
      if ([asked.question, ...(asked.options ?? []).map((o) => o.text)].some((t) => t && SECRET_SCRUBBER.scan(t).status !== "safe")) asked = null;
    }
    const reservation = conv.reservation_id ? await readStay(db, conv.reservation_id) : null;
    const nowMs = (deps.now ?? Date.now)();
    const moment = momentOf(subject, reservation, prop);
    const readSituation = deps.situation ?? (deps.db ? null : async (i: { reservationId: string; propertyId: string; entryDay: string; timezone: string | null }) => {
      const { loadPropertyLiveStates } = await import("@/lib/property-live-state.server");
      return (await loadPropertyLiveStates(db, [i], new Date(nowMs).toISOString())).get(i.reservationId)?.preparation ?? null;
    });
    const situation = subject === "entry_time" && reservation?.checkin_date && readSituation
      ? await readSituation({ reservationId: reservation.id, propertyId: conv.property_id, entryDay: reservation.checkin_date, timezone: zoneOf(prop) }).catch(() => null)
      : null;
    const meta: DecisionMeta = { subject, reservation_id: conv.reservation_id ?? null, ask: asked?.question ?? null, asked_time: stay && !both ? time : null, situation, ...(asked?.lasting ? { lasting: true } : {}) };
    // uma pergunta sobre o imóvel sem respostas possíveis não vira cartão
    if (cardKind === "fact_confirmation" && !(asked?.question && asked.options)) return { opened: false, code: "invalid" };
    const conflict = kind === "early_checkin" ? sameDayDeparture === true : kind === "late_checkout" ? sameDayArrival === true : false;
    const own = asked ? buildTeamOptions(asked, meta, { moment, nowIso: new Date(nowMs).toISOString(), conflict }) : null;
    const reason = decisionHandoffReason(cardKind, time);
    const card: CardRef = { kind: cardKind, both, reason };

    // Um cartão pendente por conversa: o do mesmo assunto continua, muda só se o pedido mudou; o de outro nunca é sobrescrito.
    const pendingRow = async () => {
      const { data: rows } = await db.from("guest_ai_human_decisions").select("id, kind, options").eq("conversation_id", input.conversationId).eq("status", "pending").limit(1);
      return ((rows ?? []) as Array<Pick<HumanDecisionRow, "id" | "kind" | "options">>)[0] ?? null;
    };
    const lastRow = async () => {
      const { data: rows } = await db.from("guest_ai_human_decisions").select("id, kind, options").eq("conversation_id", input.conversationId).order("created_at", { ascending: false }).limit(1);
      return ((rows ?? []) as Array<Pick<HumanDecisionRow, "id" | "kind" | "options">>)[0] ?? null;
    };
    const relation = (row: Pick<HumanDecisionRow, "kind" | "options">) => {
      const own = metaOf(row.options);
      // perguntar se um texto programado valia não responde ao hóspede: o pedido dele abre o cartão próprio
      // o toque que desfaz o registro já é a equipe tratando deste horário
      const about = own?.registers && own.subject === subject ? own.registers : null;
      if (about?.undo) return "same";
      if (about && !about.confirmed) return "changed";
      return relateToPending({ kind: row.kind, meta: own }, { kind: cardKind, meta, related: input.relatedToPending === true });
    };
    const before = await pendingRow();
    if (before) {
      // M7.5.67: o horário pedido é o que a equipe já combinou no chat e só falta registrar: não há o que decidir
      const own = metaOf(before.options);
      if (own?.registers?.confirmed && own.subject === subject && (meta.asked_time === null || meta.asked_time === own.asked_time)) return await note(null, "ja_concedido"), { opened: false, code: "already_authorized" };
      const rel = relation(before);
      if (rel === "other") return await note(null, "decisao_ja_aberta"), { opened: false, code: "pending_other" };
      if (rel === "same") return await note(null, "decisao_ja_aberta"), { opened: false, code: "pending_exists", ...card };
      // M7.5.90: mudou ⇒ o antigo sai e o novo abre abaixo. Se a equipe tocou neste instante, a resposta vale para o pedido
      // antigo e o novo abre do mesmo jeito; o banco nunca deixa dois pendentes.
      await db.rpc("guest_ai_decision_expire", { p_decision_id: before.id });
    }

    const facts = cardKind === "fact_confirmation" ? `${FACT_QUESTION_PREFIX}${asked!.question}` : buildDecisionQuestion({
      kind: cardKind,
      both,
      guestName: conv.guest_name ?? null,
      time,
      officialCheckout: official.officialCheckout,
      officialCheckin: official.officialCheckin,
      sameDayArrival,
      sameDayDeparture,
      internalQuestion: both ? null : (asked?.question ?? input.internalQuestion),
      guestMessage,
      lateArrival: lateArrivalCard,
      officialCheckinMax: official.officialCheckinMax,
    });
    const question = [facts, situation && SITUATION_TEXT[situation], stay && !both ? asked?.question : null].filter(Boolean).join(" ").slice(0, 400);
    const relabel = (label: string) => buildDecisionOptions("operational_concession", null).map((o) => (o.id === "approve" ? { ...o, label } : o));
    const fixed = () => (lateArrivalCard ? relabel("Receber Mais Tarde") : both ? relabel("Aprovar os Dois como Cortesia") : buildDecisionOptions(kind, time, { conflict }));
    const options = own ?? withMeta(fixed(), meta);
    const { data, error } = await openCardRow(db, {
      tenantId: prop.owner_id,
      propertyId: conv.property_id,
      conversationId: input.conversationId,
      messageId: input.triggerMessageId,
      kind: cardKind,
      question,
      options,
    });
    if (error) return { opened: false, code: "error" };
    const r = (data ?? {}) as { result?: string; id?: string };
    if (r.result === "opened" && r.id) {
      await note(cardKind, null);
      return { opened: true, id: r.id, ...card };
    }
    if (r.result === "pending_exists" || r.result === "exists") {
      await note(null, "decisao_ja_aberta");
      // corrida: outro turno abriu um cartão entre a leitura e a gravação
      if (r.result === "exists") return { opened: false, code: "exists", ...card };
      // M7.5.90: a equipe pode ter decidido esse cartão nesse meio-tempo. Só o mesmo pedido vale o que já está lá; mudado, de
      // outro assunto ou sem achar qual era, a pergunta vai para a equipe pela conversa
      const now = (await pendingRow()) ?? (await lastRow());
      if (!now) return { opened: false, code: "error" };
      return relation(now) === "same" ? { opened: false, code: "pending_exists", ...card } : { opened: false, code: "pending_other" };
    }
    return { opened: false, code: "invalid" };
  } catch {
    return { opened: false, code: "error" };
  }
}

/** Avisa a equipe de que há uma decisão à espera, sem tirar a conversa da IA. Melhor esforço: os lembretes cobrem a falha. */
export async function notifyDecision(db: DecisionDb, p: { conversationId: string; reason: string; guestMessage?: string | null }): Promise<boolean> {
  try {
    const { data: conv } = await db.from("property_chat_conversations").select("property_id, guest_name, properties:property_id(name)").eq("id", p.conversationId).maybeSingle();
    if (!conv?.property_id) return false;
    const { getPropertyNotifiableUsers, sendHandoffPush } = await import("@/lib/handoff.server");
    await sendHandoffPush(db as never, {
      userIds: await getPropertyNotifiableUsers(db as never, conv.property_id),
      conversationId: p.conversationId,
      propertyName: conv.properties?.name ?? null,
      guestName: conv.guest_name ?? null,
      guestMessage: p.guestMessage ?? null,
      checkinDate: null,
      reason: p.reason,
      urgency: "high",
    });
    return true;
  } catch (e) {
    console.error("[decisao] aviso à equipe falhou", e instanceof Error ? e.name : "erro");
    return false;
  }
}

/** O mesmo aviso no turno do hóspede: em segundo plano, para a resposta não esperar por ele. */
export async function notifyDecisionOpened(p: { conversationId: string; triggerMessageId: string; reason: string }): Promise<void> {
  const db = await adminDb();
  const { runInBackground } = await import("@/lib/background.server");
  await runInBackground(async () => {
    const { data } = await db.from("property_chat_messages").select("content").eq("id", p.triggerMessageId).maybeSingle();
    await notifyDecision(db, { ...p, guestMessage: typeof data?.content === "string" ? data.content : null });
  });
}

// ─────────────────────────── O clique ───────────────────────────

export type DecideResult =
  | { ok: true; outcome: "replied" | "silent"; replySource?: "model" | "fallback" }
  | { ok: true; outcome: "already_answered" }
  | { ok: true; outcome: "reply_failed"; code: string }
  | { ok: false; code: "already_decided"; decidedBy: string | null; decidedAt: string | null; decidedOptionId: string | null }
  | { ok: false; code: "not_found" | "forbidden" | "invalid" | "action_failed" | "late_checkout_rejected" | "not_authorized" | "no_longer_valid" | "time_no_longer_valid" | "error" };

export const DECISION_REPLY_EVENT = "guest_ai.decision_reply";

/** M7.5.15: registra se a resposta entregue saiu da IA ou do texto padrão, e por quê. Sem texto; nunca lança. */
async function recordDecisionReply(
  db: DecisionDb,
  p: { decision: HumanDecisionRow; tenantId: string | null; intent: string; reply: import("@/lib/guest-ai-decision-reply.server").DecisionReply },
): Promise<void> {
  try {
    const { eventIdOf, logSystemEvent } = await import("@/lib/audit/events.server");
    await logSystemEvent(db as never, {
      id: eventIdOf(DECISION_REPLY_EVENT, p.decision.id),
      tenantId: p.tenantId,
      actorType: "AI_AGENT",
      eventType: DECISION_REPLY_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "guest_ai_human_decision",
      entityId: p.decision.id,
      source: "guest_ai",
      severity: p.reply.source === "fallback" ? "notice" : "info",
      conversationId: p.decision.conversation_id,
      propertyId: p.decision.property_id,
      metadata: { reply_source: p.reply.source, cause: p.reply.cause ?? null, kind: p.decision.kind, intent: p.intent },
    });
  } catch {
    // sem registro: a resposta já foi entregue
  }
}

export interface DecideDeps {
  /** Teste: substitui a leitura "a equipe já respondeu este pedido?". */
  topic?: (i: import("@/lib/guest-ai-decision-topic.server").TopicInput) => Promise<import("@/lib/guest-ai-decision-topic.server").TopicVerdict>;
  db?: DecisionDb;
  reply?: (input: DecisionReplyInput) => Promise<import("@/lib/guest-ai-decision-reply.server").DecisionReply>;
  /** Teste: substitui a gravação do aprendizado da confirmação de fato. */
  learnFact?: (i: { decisionId: string; propertyId: string; userId: string; question: string; answer: string }) => Promise<unknown>;
  /** Entrega pelo canal de origem; devolve o id da mensagem gravada ou null quando não entregou. */
  deliver?: (p: { conversationId: string; session: string; propertyId: string; text: string }) => Promise<string | null>;
  now?: () => Date;
  /** Teste: substitui o aviso à equipe. */
  alert?: DecisionAlert;
}

export async function setLateCheckout(
  db: DecisionDb,
  p: { propertyId: string; reservationId: string; actor: string; /** `null` desfaz o registro. */ time: string | null },
): Promise<"ok" | "late_checkout_rejected" | "not_authorized" | "action_failed"> {
  const found = await db
    .from("guest_arrival_status")
    .select("id")
    .eq("reservation_id", p.reservationId)
    .eq("kind", "checkout")
    .limit(1);
  if (found.error) return "action_failed";
  let cardId = (found.data as Array<{ id?: unknown }> | null)?.[0]?.id;
  if (typeof cardId !== "string") {
    const ins = await db
      .from("guest_arrival_status")
      .insert({ property_id: p.propertyId, reservation_id: p.reservationId, kind: "checkout" })
      .select("id");
    cardId = (ins.data as Array<{ id?: unknown }> | null)?.[0]?.id;
    if (ins.error || typeof cardId !== "string") return "action_failed";
  }
  const r = await db.rpc("internal_set_late_checkout", { _arrival_status_id: cardId, _actor: p.actor, _time: p.time });
  if (!r.error) return "ok";
  const e = r.error.message ?? "";
  if (/late_checkout_(forbidden|requires_identity)|internal_actor_required/.test(e)) return "not_authorized";
  if (/late_checkout_(must_be_after_official|requires_official_checkout|invalid_time|checkout_only)/.test(e))
    return "late_checkout_rejected";
  return "action_failed";
}

/** Entrega padrão: Airbnb pela Channex (como a IA), WhatsApp em standby (não entrega), guia grava no chat. */
/** Entrega UMA mensagem da IA pelo canal da conversa (Airbnb, guia; WhatsApp em standby ⇒ null). */
export async function deliverAiMessage(p: { conversationId: string; session: string; propertyId: string; text: string }): Promise<string | null> {
  const db = await adminDb();
  if (p.session.startsWith("airbnb:")) {
    const { deliverToAirbnbThread } = await import("@/lib/channex-messages.server");
    const threadId = p.session.slice("airbnb:".length);
    const r = await deliverToAirbnbThread(db, {
      conversationId: p.conversationId,
      threadId,
      propertyId: p.propertyId,
      text: p.text,
      senderType: "ai",
    });
    return r.ok ? (r.messageId ?? null) : null;
  }
  if (p.session.startsWith("wa:") || p.session.startsWith("whatsapp:")) return null; // canal em standby
  const { data, error } = await db
    .from("property_chat_messages")
    .insert({ conversation_id: p.conversationId, role: "assistant", content: p.text, sender_type: "ai" })
    .select("id")
    .single();
  if (error || !data?.id) return null;
  const { runInBackground } = await import("@/lib/background.server");
  await runInBackground(async () => {
    try {
      const { data: c } = await db
        .from("property_chat_conversations")
        .select("properties:property_id(name, slug, city)")
        .eq("id", p.conversationId)
        .maybeSingle();
      const pr = (c?.properties ?? null) as { name?: string; slug?: string; city?: string | null } | null;
      const { sendPushToGuest } = await import("@/lib/guest-push.server");
      const { guestPushBody } = await import("@/lib/push-format");
      const city = (pr?.city ?? "").split(",")[0]?.trim() ?? "";
      await sendPushToGuest(p.conversationId, {
        title: pr?.name?.trim() || "Anfitrião",
        body: guestPushBody(city, p.text),
        data: { url: pr?.slug ? `/g/${pr.slug}?chat=1` : "/", conversationId: p.conversationId, tag: `guest-reply-${p.conversationId}` },
      });
    } catch {
      /* push é melhor esforço */
    }
  });
  return String(data.id);
}

/** Frase do aprendizado da confirmação de fato: a pergunta e a resposta da equipe, sem dado da reserva. */
export function factLearningStatement(question: string, answer: string): string {
  const q = question.replace(/\s+/g, " ").trim().replace(/[.?!]+$/, "");
  return `${q}? ${answer.replace(/\s+/g, " ").trim().replace(/[.]+$/, "")}.`.slice(0, 400);
}

/** Grava a resposta da equipe como aprendizado do imóvel (proposta oficial + aprovação em nome do dono). Nunca lança. */
async function learnConfirmedFact(i: { decisionId: string; propertyId: string; userId: string; question: string; answer: string }): Promise<void> {
  try {
    const { proposeLearningCandidate } = await import("@/lib/guest-ai-learning.server");
    const res = await proposeLearningCandidate({
      propertyId: i.propertyId,
      category: "duvidas_frequentes",
      statement: factLearningStatement(i.question, i.answer),
      evidence: { source: "team_instruction", propertyId: i.propertyId, refs: [`decision:${i.decisionId}`, `by:${i.userId}`, "lasting"], closed: true },
    });
    if (!res.ok || !("id" in res) || !res.id) return;
    const { autoApproveForOwner } = await import("@/lib/guest-ai-learning/silent.server");
    await autoApproveForOwner(String(res.id), i.propertyId);
  } catch {
    /* aprendizado é melhor esforço: a resposta ao hóspede já foi entregue */
  }
}

/** Confere o cartão antes do toque valer. Cartão sem registro do servidor (anterior a esta etapa) segue como antes. */
async function checkBeforeClaim(
  db: DecisionDb,
  input: { decisionId: string; optionId: string },
  nowMs: number,
): Promise<{ code?: "no_longer_valid" | "time_no_longer_valid"; moment?: StayMoment | null }> {
  const { data } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("id", input.decisionId).maybeSingle();
  const d = data as HumanDecisionRow | null;
  const meta = metaOf(d?.options);
  const option = d?.options.find((o) => o.id === input.optionId);
  // quem já decidiu, a opção que não existe e "Eu assumo" são tratados pela trava do banco
  if (!d || !meta || d.status !== "pending" || !option || option.ai_intent === "assume") return {};
  const { data: conv, error: e1 } = await db.from("property_chat_conversations").select("reservation_id").eq("id", d.conversation_id).maybeSingle();
  const { data: prop, error: e2 } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", d.property_id).maybeSingle();
  if (e1 || e2 || !conv || !prop) throw new Error("card_read_failed");
  const v = await cardValidity(db, { meta, createdAt: d.created_at, conversationReservationId: conv.reservation_id ?? null, property: prop, nowMs });
  if (!v.valid || nowMs >= v.timing.validUntilMs) {
    await db.rpc("guest_ai_decision_expire", { p_decision_id: d.id });
    return { code: "no_longer_valid" };
  }
  // sem horário oficial ou fuso no cadastro não há o que conferir aqui: o toque segue, e nada vira autorização de horário
  const moment = v.moment && officialInstant(v.moment) ? v.moment : null;
  if (moment && (option.time || option.inMinutes) && !grantedTime(option, moment, new Date(nowMs).toISOString())) return { code: "time_no_longer_valid" };
  return { moment };
}

/** Depois da trava: a conversa segue na reserva que o servidor gravou no cartão, e ela segue ativa? Nunca lança. */
async function stillSameStay(db: DecisionDb, d: HumanDecisionRow, conversationReservationId: string | null): Promise<boolean> {
  const meta = metaOf(d.options);
  if (!meta) return true; // cartão anterior a esta etapa: segue como antes
  if (meta.reservation_id !== conversationReservationId) return false;
  if (!meta.reservation_id) return true;
  const stay = await readStay(db, meta.reservation_id).catch(() => null);
  return normalizeReservationStatus(stay?.status) === "valid";
}

export type DecisionAlert = (p: { conversationId: string; property: { id: string; name: string | null }; guestName: string | null; reason: string }) => Promise<void>;
/** Avisa a equipe de que uma decisão precisa de alguém, sem mudar quem conduz a conversa. */
export const alertDecisionTeam =
  (db: DecisionDb): DecisionAlert =>
  async (p) => {
    const { alertTeam } = await import("@/lib/guest-turn-handoff.server");
    await alertTeam(db, {
      conversationId: p.conversationId,
      property: p.property,
      reason: p.reason,
      urgency: "high",
      guestMessage: null,
      guest: async () => ({ name: p.guestName, checkinDate: null }),
      notifiedUserIds: undefined,
      keepAssigned: true,
      pushFailureLog: "[decisao] aviso à equipe falhou",
    });
  };

/** O clique da equipe. `userId` vem SEMPRE da sessão autenticada. Nunca lança. */
export async function decideHumanDecision(
  input: { decisionId: string; optionId: string; userId: string },
  deps: DecideDeps = {},
): Promise<DecideResult> {
  try {
    const db = deps.db ?? (await adminDb());
    // M7.5.67: registrar um horário que a equipe já combinou no chat não é pedido do hóspede; nada vai a ele
    const registered = await (await import("@/lib/staff-agreement-card.server")).decideAgreementCard(input, { db, nowMs: (deps.now ?? (() => new Date()))().getTime() });
    if (registered) return registered;
    // 0) CONFERE ANTES DE ENVIAR (25/11/2026): se a equipe já respondeu ao hóspede sobre este pedido depois que ele
    //    foi feito (painel ou direto no Airbnb), a decisão vira "respondida pela equipe" e NADA vai ao hóspede.
    const answered = await teamAlreadyAnswered(db, input.decisionId, deps.topic);
    if (answered.verdict === "answered" && answered.assumeId) {
      const claimed = await db.rpc("guest_ai_decision_claim", {
        p_decision_id: input.decisionId,
        p_actor: input.userId,
        p_option_id: answered.assumeId,
      });
      const cc = (claimed.data ?? {}) as Record<string, any>;
      if (!claimed.error && cc.result === "claimed") {
        await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: input.decisionId, p_status: "silent", p_message_id: null });
        return { ok: true, outcome: "already_answered" };
      }
    }
    // 0b) M7.5.54: o cartão ainda vale, e o horário tocado ainda libera alguma coisa? Senão, nada é decidido nem dito.
    const pre = await checkBeforeClaim(db, input, (deps.now ?? (() => new Date()))().getTime());
    if (pre.code) return { ok: false, code: pre.code };
    // 1) trava atômica contra duplo clique (o banco também confere o acesso de quem clicou ao imóvel)
    const claim = await db.rpc("guest_ai_decision_claim", {
      p_decision_id: input.decisionId,
      p_actor: input.userId,
      p_option_id: input.optionId,
    });
    if (claim.error) return { ok: false, code: "error" };
    const c = (claim.data ?? {}) as Record<string, any>;
    if (c.result === "already_decided")
      return {
        ok: false,
        code: "already_decided",
        decidedBy: c.decided_by ?? null,
        decidedAt: null,
        decidedOptionId: c.decided_option_id ?? null,
      };
    if (c.result === "not_found") return { ok: false, code: "not_found" };
    if (c.result === "forbidden") return { ok: false, code: "forbidden" };
    if (c.result !== "claimed") return { ok: false, code: "invalid" };
    const option = c.option as DecisionOption;

    const { data: row } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("id", input.decisionId).maybeSingle();
    const d = row as HumanDecisionRow | null;
    if (!d) return { ok: false, code: "not_found" };
    const { data: conv } = await db
      .from("property_chat_conversations")
      .select("id, property_id, guest_name, guest_session_id, reservation_id, status")
      .eq("id", d.conversation_id)
      .maybeSingle();
    if (!conv) return { ok: false, code: "not_found" };

    // 2) "Eu assumo a conversa": a conversa passa a ser de quem clicou; IA em silêncio, nada vai ao hóspede
    if (option.ai_intent === "assume") {
      await db
        .from("property_chat_conversations")
        .update({ status: "assigned", assigned_to: input.userId, claim_requested_by: null, claim_requested_at: null })
        .eq("id", d.conversation_id);
      await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "silent", p_message_id: null });
      return { ok: true, outcome: "silent" };
    }

    // 2b) a reserva pode ter mudado entre a conferência e a trava: relida ANTES de qualquer efeito ou resposta. Mudou, ou
    //     não deu para ler: nada é liberado nem dito, e a equipe fica sabendo.
    if (!(await stillSameStay(db, d, conv.reservation_id ?? null))) {
      await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
      const { data: p } = await db.from("properties").select("name").eq("id", d.property_id).maybeSingle();
      await (deps.alert ?? alertDecisionTeam(db))({
        conversationId: d.conversation_id,
        property: { id: d.property_id, name: p?.name ?? null },
        guestName: conv.guest_name ?? null,
        reason: `${decisionHandoffReason(d.kind, metaOf(d.options)?.asked_time ?? null)}. A reserva mudou no momento da decisão: nada foi enviado ao hóspede.`,
      }).catch(() => undefined);
      return { ok: false, code: "no_longer_valid" };
    }

    // 3) ação oficial (late check-out aprovado com horário). Os minutos contam do toque gravado no banco.
    const granted = pre.moment && (option.time || option.inMinutes) ? grantedTime(option, pre.moment, String(d.decided_at)) : null;
    if (pre.moment && option.effect === "grant" && (option.time || option.inMinutes) && !granted) {
      await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
      return { ok: false, code: "time_no_longer_valid" };
    }
    const time = granted?.time ?? option.time ?? null;
    if (d.kind === "late_checkout" && option.ai_intent === "approve" && time) {
      if (!conv.reservation_id) {
        await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
        return { ok: false, code: "action_failed" };
      }
      const r = await setLateCheckout(db, {
        propertyId: conv.property_id,
        reservationId: conv.reservation_id,
        actor: input.userId,
        time,
      });
      if (r !== "ok") {
        // nada é dito ao hóspede: a equipe responde manualmente
        await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
        return { ok: false, code: r };
      }
    }

    // 4) UMA resposta da IA pelo canal de origem
    const { data: prop } = await db.from("properties").select(PROPERTY_COLUMNS).eq("id", conv.property_id).maybeSingle();
    const { data: msg } = await db
      .from("property_chat_messages")
      .select("content")
      .eq("id", d.trigger_message_id)
      .maybeSingle();
    // a resposta considera TODA a rajada do hóspede (ex.: saída tardia + entrada antecipada), não só o gatilho
    const burstTexts = await loadGuestBurst(db, d.conversation_id, d.trigger_message_id).catch(() => [] as string[]);
    const guestText = burstTexts.length > 0 ? burstTexts.join("\n") : typeof msg?.content === "string" ? msg.content : "";
    // conversa em andamento não ganha novo cumprimento (titular, 31/12)
    const { data: recent } = await db
      .from("property_chat_messages")
      .select("sender_type, created_at, is_internal_note, delivery_status")
      .eq("conversation_id", d.conversation_id)
      .order("created_at", { ascending: false })
      .limit(10);
    const ongoing = spokeToGuestRecently(Array.isArray(recent) ? recent : [], (deps.now ?? (() => new Date()))());
    const replyInput: DecisionReplyInput = {
      ...(ongoing ? { ongoing } : {}),
      conversationId: d.conversation_id,
      triggerMessageId: d.trigger_message_id ?? null,
      kind: d.kind,
      intent: option.ai_intent,
      optionId: option.id,
      time,
      // só o que a IA perguntou e o que a equipe escolheu; os fatos que o código juntou à pergunta são da equipe
      ...(option.effect && d.kind !== "fact_confirmation" ? { decided: { effect: option.effect, label: option.label, ask: option.meta?.ask ?? null, own: /^opt\d$/.test(option.id) } } : {}),
      officialCheckout: prop?.checkout_time ?? null,
      officialCheckin: prop?.checkin_time ?? null,
      guestName: conv.guest_name ?? null,
      guestMessage: guestText,
      propertyName: prop?.name ?? "",
      voice: channelVoiceOf(conv.guest_session_id, prop?.country),
      forbiddenValues: [prop?.wifi_password, prop?.gate_code, prop?.lock_code, prop?.pin_code].filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0,
      ),
      ...(d.kind === "fact_confirmation" ? { factQuestion: factQuestionOf(d.question_text), factAnswer: option.label } : {}),
    };
    const written = deps.reply
      ? await deps.reply(replyInput)
      : await (await import("@/lib/guest-ai-decision-reply.server")).generateDecisionReply(replyInput);
    const reply = ongoing ? { ...written, text: stripOpeningGreeting(written.text) } : written;
    const deliver = deps.deliver ?? deliverAiMessage;
    const messageId = await deliver({
      conversationId: d.conversation_id,
      session: String(conv.guest_session_id ?? ""),
      propertyId: conv.property_id,
      text: reply.text,
    }).catch(() => null);
    if (!messageId) {
      await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
      return { ok: true, outcome: "reply_failed", code: "delivery_failed" };
    }
    await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "sent", p_message_id: messageId });
    await recordDecisionReply(db, { decision: d, tenantId: prop?.owner_id ?? null, intent: option.ai_intent, reply });
    // confirmação de fato: o detalhe vira aprendizado do imóvel (dúvidas frequentes, público), aprovado em nome do dono
    // M7.5.124: só o que foi declarado duradouro; estado do momento ("sem energia") nunca vira dado do imóvel
    if (d.kind === "fact_confirmation" && metaOf(d.options)?.lasting === true) {
      await (deps.learnFact ?? learnConfirmedFact)({
        decisionId: d.id,
        propertyId: conv.property_id,
        userId: input.userId,
        question: factQuestionOf(d.question_text),
        answer: option.label,
      }).catch(() => undefined);
    }
    // a exceção foi resolvida: o chamado sai da fila humana, salvo se outro ponto ainda espera a equipe (M7.5.87)
    if (conv.status === "needs_human")
      await settleDecisionItem(db, d.conversation_id, { last_message_at: (deps.now ?? (() => new Date()))().toISOString() });
    return { ok: true, outcome: "replied", replySource: reply.source };
  } catch {
    return { ok: false, code: "error" };
  }
}

/** Expira a decisão pendente da conversa (ex.: conversa encerrada pela equipe). Nunca lança. */
export async function expirePendingDecisions(conversationId: string, deps: { db?: DecisionDb } = {}): Promise<void> {
  try {
    const db = deps.db ?? (await adminDb());
    const { data } = await db
      .from("guest_ai_human_decisions")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("status", "pending");
    for (const r of (data ?? []) as Array<{ id: string }>) await db.rpc("guest_ai_decision_expire", { p_decision_id: r.id });
  } catch {
    /* melhor esforço */
  }
}


export const DECISION_WITHDRAWN_EVENT = "guest_ai.decision_withdrawn";

/** `team_first` = a equipe tocou ou assumiu antes: vale a equipe, e a IA não fala por cima. */
export type WithdrawResult = "withdrawn" | "team_first" | "failed";

/**
 * M7.5.87: o hóspede desistiu do pedido ou aceitou a regra. Só sai o cartão pendente DESTA conversa. A equipe é avisada com
 * a pergunta que saiu: se havia nela outro ponto que a IA não separou, ele não some calado. O registro não leva texto.
 * Nunca lança: na falha, o cartão fica e a equipe decide.
 */
export async function withdrawPendingDecision(
  p: { conversationId: string; messageId: string; decisionId: string },
  deps: { db?: DecisionDb; notify?: typeof notifyDecision; settle?: typeof settleDecisionItem } = {},
): Promise<WithdrawResult> {
  try {
    const db = deps.db ?? (await adminDb());
    const { data: conv, error: convError } = await db.from("property_chat_conversations").select("id, status").eq("id", p.conversationId).maybeSingle();
    if (convError || !conv) return "failed";
    if (conv.status === "assigned") return "team_first";
    const { data, error } = await db.from("guest_ai_human_decisions").select("id, tenant_id, property_id, kind, question_text, status").eq("id", p.decisionId).eq("conversation_id", p.conversationId).maybeSingle();
    const row = data as { id: string; tenant_id: string; property_id: string; kind: string; question_text: string | null; status: string } | null;
    if (error || !row) return "failed";
    if (row.status !== "pending") return "team_first";
    const { data: r, error: rpcError } = await db.rpc("guest_ai_decision_expire", { p_decision_id: row.id });
    if (rpcError) return "failed";
    if ((r as { result?: string } | null)?.result !== "expired") return "team_first";
    const queue = await (deps.settle ?? settleDecisionItem)(db, p.conversationId);
    // alguém pode ter assumido entre a primeira leitura e a retirada do cartão: aí a conversa é dessa pessoa
    let result: WithdrawResult = "withdrawn";
    if (queue === "not_queued" || queue === "failed") {
      const { data: now } = await db.from("property_chat_conversations").select("status").eq("id", p.conversationId).maybeSingle();
      // só a situação conta: o responsável de um atendimento antigo pode continuar gravado
      if (now?.status === "assigned") result = "team_first";
    }
    await (deps.notify ?? notifyDecision)(db, { conversationId: p.conversationId, reason: `O hóspede encerrou este pedido, e os botões saíram. Se a pergunta trazia outro ponto, ele ainda precisa de resposta: ${(row.question_text ?? "").replace(/\*\*/g, "").trim()}` }).catch(() => false);
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    await logSystemEvent(db as never, {
      tenantId: row.tenant_id,
      actorType: "AI_AGENT",
      eventType: DECISION_WITHDRAWN_EVENT,
      eventCategory: "CONVERSATION",
      entityType: "guest_ai_human_decision",
      entityId: row.id,
      source: "guest_ai",
      severity: "info",
      conversationId: p.conversationId,
      propertyId: row.property_id,
      metadata: { kind: row.kind, message_id: p.messageId, contract_version: 1 },
    }).catch(() => undefined);
    return result;
  } catch {
    return "failed";
  }
}

/**
 * Falas da equipe (não notas) depois do pedido e o veredito "já respondeu este assunto?". Sem fala da equipe ⇒
 * `not_answered` sem modelo. Nunca lança (erro ⇒ `unknown`).
 */
export async function teamAlreadyAnswered(
  db: DecisionDb,
  decisionId: string,
  topic?: DecideDeps["topic"],
  extraTeamText?: string | null,
): Promise<{ verdict: "answered" | "not_answered" | "unknown"; assumeId: string | null }> {
  try {
    const { data: row } = await db
      .from("guest_ai_human_decisions")
      .select("id, conversation_id, trigger_message_id, question_text, options, status")
      .eq("id", decisionId)
      .maybeSingle();
    const r = row as (Pick<HumanDecisionRow, "conversation_id" | "trigger_message_id" | "question_text" | "options" | "status"> & { id: string }) | null;
    if (!r) return { verdict: "unknown", assumeId: null };
    const assumeId = (r.options ?? []).find((o) => o.ai_intent === "assume")?.id ?? null;
    const { data: trig } = await db
      .from("property_chat_messages")
      .select("content, created_at")
      .eq("id", r.trigger_message_id)
      .maybeSingle();
    const since = (trig as { created_at?: string } | null)?.created_at ?? null;
    let team: string[] = [];
    if (since) {
      const { data: rows } = await db
        .from("property_chat_messages")
        .select("content, created_at")
        .eq("conversation_id", r.conversation_id)
        .eq("sender_type", "human")
        .eq("is_internal_note", false)
        .gt("created_at", since)
        .order("created_at", { ascending: true })
        .limit(12);
      team = ((rows ?? []) as Array<{ content?: string | null }>).map((m) => String(m.content ?? "")).filter(Boolean);
    }
    if (extraTeamText && !team.includes(extraTeamText)) team.push(extraTeamText);
    // Ninguém da equipe falou com o hóspede depois do pedido: não há o que conferir (e nenhuma chamada ao modelo).
    if (team.length === 0) return { verdict: "not_answered", assumeId };
    const input = {
      conversationId: r.conversation_id,
      decisionText: r.question_text,
      guestMessage: String((trig as { content?: string | null } | null)?.content ?? ""),
      teamMessages: team,
    };
    const verdict = topic
      ? await topic(input)
      : await (await import("@/lib/guest-ai-decision-topic.server")).teamAnsweredTopic(input);
    return { verdict, assumeId };
  } catch {
    return { verdict: "unknown", assumeId: null };
  }
}

/**
 * A equipe respondeu o hóspede por conta própria (painel ou direto no Airbnb). A faixa da decisão sai (vira a
 * linha de registro "Respondido direto pela equipe", sem resposta da IA) quando a fala é SOBRE O MESMO PEDIDO
 * (25/11/2026); fala sobre outro assunto não mexe na faixa. Leitura incerta ⇒ encerra (o lado seguro: a IA nunca
 * fala por cima da equipe). `actorUserId` é quem respondeu; sem ele (mensagem do Airbnb) vale o titular da
 * decisão. Usa só as RPCs da decisão (a tabela é somente leitura). Melhor esforço: nunca lança.
 */
export async function resolvePendingDecisionsOnHumanMessage(
  conversationId: string,
  opts: { actorUserId?: string | null; text?: string | null } = {},
  deps: { db?: DecisionDb; topic?: DecideDeps["topic"] } = {},
): Promise<number> {
  let resolved = 0;
  try {
    const db = deps.db ?? (await adminDb());
    const { data } = await db
      .from("guest_ai_human_decisions")
      .select("id, tenant_id, options")
      .eq("conversation_id", conversationId)
      .eq("status", "pending");
    for (const r of (data ?? []) as Array<{ id: string; tenant_id: string; options: DecisionOption[] | null }>) {
      const assume = (r.options ?? []).find((o) => o.ai_intent === "assume");
      if (!assume) continue;
      if (opts.text != null) {
        const { verdict } = await teamAlreadyAnswered(db, r.id, deps.topic, opts.text);
        if (verdict === "not_answered") continue; // outro assunto: a faixa continua
      }
      const claim = await db.rpc("guest_ai_decision_claim", {
        p_decision_id: r.id,
        p_actor: opts.actorUserId || r.tenant_id,
        p_option_id: assume.id,
      });
      const c = (claim.data ?? {}) as { result?: string };
      if (claim.error || c.result !== "claimed") continue;
      await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: r.id, p_status: "silent", p_message_id: null });
      resolved += 1;
    }
  } catch {
    /* melhor esforço */
  }
  return resolved;
}
