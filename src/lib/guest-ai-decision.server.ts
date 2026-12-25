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
import {
  buildDecisionOptions,
  buildFactOptions,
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

const PROPERTY_COLUMNS = "id, name, owner_id, checkout_time, checkin_time, checkin_time_max, wifi_password, gate_code, lock_code, pin_code";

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
  /**
   * M7.5.19 (P0a): `fallback_lexical` = o pedido veio do plano B por palavras (sem o modelo). Esse caminho só abre
   * cartão se a leitura COM os horários oficiais do imóvel também achar o pedido.
   */
  origin?: "fallback_lexical";
}

export type OpenDecisionResult =
  | { opened: true; id: string; kind: DecisionKind; reason: string }
  | { opened: false; code: "not_an_exception" | "already_authorized" | "pending_exists" | "exists" | "invalid" | "error"; reason?: string }
  /** Saída tardia com OUTRO check-in no dia da saída: não há o que decidir; a saída é pontual (aviso à equipe). */
  | { opened: false; code: "same_day_turnover"; reason: string }
  /**
   * Chegada depois do limite da janela em imóvel com acesso AUTÔNOMO (decisão do titular, 01/12/2026, GOVERNANCE.md
   * Pilar 4.4): a IA orienta a chegada; não há cartão nem encaminhamento.
   */
  | { opened: false; code: "autonomous_late_arrival" };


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

/** Fato que impediu o cartão (M7.5.30). O código confere fatos; não muda o tipo que a IA declarou. */
export type DecisionBlockFact =
  | "sem_reserva"
  | "dentro_do_horario_oficial"
  | "ja_concedido"
  | "virada_mesmo_dia"
  | "acesso_autonomo"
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
    /** Registro do julgamento; com banco de teste injetado e sem este, nada é gravado. */
    record?: (j: DecisionJudgment) => Promise<void>;
  } = {},
): Promise<OpenDecisionResult> {
  const declaredKind = decisionKindFromRequests(input.formalChangeRequests);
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
    const fact = stay && !both ? stayTimeFact(kind, guestTexts, official) : { time: null, withinOfficial: false };
    if (fact.withinOfficial) {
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
        await note(null, "ja_concedido");
        return { opened: false, code: "already_authorized" };
      }
    }
    // Viradas no mesmo dia (saída: outra entrada; entrada: outra saída), consideradas as listagens gêmeas.
    const { sameDayArrival, sameDayDeparture } = await loadTurnoverFlags(db, conv.property_id, conv.reservation_id ?? null);
    // Só saída tardia, com outro check-in no dia da saída: a saída é pontual; não se abre cartão de aprovação.
    if (kind === "late_checkout" && !both && sameDayArrival === true) {
      await note(null, "virada_mesmo_dia");
      return { opened: false, code: "same_day_turnover", reason: "Pediu saída tardia, mas há outro check-in no mesmo dia: a saída é pontual no horário oficial." };
    }

    // os dois pedidos juntos seguem num cartão só, como concessão
    const cardKind: DecisionKind = both ? "operational_concession" : kind;
    const question = buildDecisionQuestion({
      kind: cardKind,
      both,
      guestName: conv.guest_name ?? null,
      time,
      officialCheckout: official.officialCheckout,
      officialCheckin: official.officialCheckin,
      sameDayArrival,
      sameDayDeparture,
      internalQuestion: both ? null : input.internalQuestion,
      guestMessage,
      lateArrival: lateArrivalCard,
      officialCheckinMax: official.officialCheckinMax,
    });
    const options = lateArrivalCard
      ? buildDecisionOptions("operational_concession", null).map((o) =>
          o.id === "approve" ? { ...o, label: "Receber Mais Tarde" } : o,
        )
      : both
      ? buildDecisionOptions("operational_concession", null).map((o) =>
          o.id === "approve" ? { ...o, label: "Aprovar os Dois como Cortesia" } : o,
        )
      : buildDecisionOptions(kind, time, {
          conflict: kind === "early_checkin" ? sameDayDeparture === true : kind === "late_checkout" ? sameDayArrival === true : false,
        });
    const { data, error } = await db.rpc("guest_ai_decision_open", {
      p_tenant_id: prop.owner_id,
      p_property_id: conv.property_id,
      p_conversation_id: input.conversationId,
      p_trigger_message_id: input.triggerMessageId,
      p_kind: cardKind,
      p_question_text: question,
      p_options: options,
    });
    if (error) return { opened: false, code: "error" };
    const reason = decisionHandoffReason(cardKind, time);
    const r = (data ?? {}) as { result?: string; id?: string };
    if (r.result === "opened" && r.id) {
      await note(cardKind, null);
      return { opened: true, id: r.id, kind: cardKind, reason };
    }
    if (r.result === "pending_exists" || r.result === "exists") {
      await note(null, "decisao_ja_aberta");
      return { opened: false, code: r.result, reason };
    }
    return { opened: false, code: "invalid" };
  } catch {
    return { opened: false, code: "error" };
  }
}

/**
 * CONFIRMAÇÃO DE FATO COM BOTÕES (03/12/2026): a IA não resolve uma dúvida física do imóvel (voltagem de um ponto,
 * medida da garagem, se a piscina é só da unidade) nem pelo contexto nem por inferência segura. Abre UMA decisão
 * `fact_confirmation` com as respostas possíveis como botões; o clique volta ao hóspede pela resposta única e vira
 * aprendizado do imóvel. Pergunta e respostas passam pela varredura de segredos (nada de código vai à tela). Nunca lança.
 */
export async function openFactConfirmation(
  input: { conversationId: string; triggerMessageId: string; question: string; options: readonly string[] },
  deps: { db?: DecisionDb } = {},
): Promise<OpenDecisionResult> {
  try {
    const question = input.question.replace(/\s+/g, " ").trim();
    const answers = [...new Set(input.options.map((o) => o.replace(/\s+/g, " ").trim()).filter(Boolean))];
    if (question.length < 8 || answers.length < 2) return { opened: false, code: "invalid" };
    const { SECRET_SCRUBBER } = await import("@/lib/guest-ai/secret-scrub");
    if ([question, ...answers].some((t) => SECRET_SCRUBBER.scan(t).status !== "safe")) return { opened: false, code: "invalid" };
    const db = deps.db ?? (await adminDb());
    const { data: conv } = await db
      .from("property_chat_conversations")
      .select("id, property_id")
      .eq("id", input.conversationId)
      .maybeSingle();
    if (!conv?.property_id) return { opened: false, code: "invalid" };
    const { data: prop } = await db.from("properties").select("id, owner_id").eq("id", conv.property_id).maybeSingle();
    if (!prop?.owner_id) return { opened: false, code: "invalid" };
    const { data, error } = await db.rpc("guest_ai_decision_open", {
      p_tenant_id: prop.owner_id,
      p_property_id: conv.property_id,
      p_conversation_id: input.conversationId,
      p_trigger_message_id: input.triggerMessageId,
      p_kind: "fact_confirmation",
      p_question_text: `${FACT_QUESTION_PREFIX}${question}`.slice(0, 400),
      p_options: buildFactOptions(answers),
    });
    if (error) return { opened: false, code: "error" };
    const reason = decisionHandoffReason("fact_confirmation", null);
    const r = (data ?? {}) as { result?: string; id?: string };
    if (r.result === "opened" && r.id) return { opened: true, id: r.id, kind: "fact_confirmation", reason };
    if (r.result === "pending_exists" || r.result === "exists") return { opened: false, code: r.result, reason };
    return { opened: false, code: "invalid" };
  } catch {
    return { opened: false, code: "error" };
  }
}

// ─────────────────────────── O clique ───────────────────────────

export type DecideResult =
  | { ok: true; outcome: "replied" | "silent"; replySource?: "model" | "fallback" }
  | { ok: true; outcome: "already_answered" }
  | { ok: true; outcome: "reply_failed"; code: string }
  | { ok: false; code: "already_decided"; decidedBy: string | null; decidedAt: string | null; decidedOptionId: string | null }
  | { ok: false; code: "not_found" | "forbidden" | "invalid" | "action_failed" | "late_checkout_rejected" | "not_authorized" | "error" };

export interface DecideDeps {
  /** Teste: substitui a leitura "a equipe já respondeu este pedido?". */
  topic?: (i: import("@/lib/guest-ai-decision-topic.server").TopicInput) => Promise<import("@/lib/guest-ai-decision-topic.server").TopicVerdict>;
  db?: DecisionDb;
  reply?: (input: DecisionReplyInput) => Promise<{ text: string; source: "model" | "fallback" }>;
  /** Teste: substitui a gravação do aprendizado da confirmação de fato. */
  learnFact?: (i: { decisionId: string; propertyId: string; userId: string; question: string; answer: string }) => Promise<unknown>;
  /** Entrega pelo canal de origem; devolve o id da mensagem gravada ou null quando não entregou. */
  deliver?: (p: { conversationId: string; session: string; propertyId: string; text: string }) => Promise<string | null>;
  now?: () => Date;
}

async function setLateCheckout(
  db: DecisionDb,
  p: { propertyId: string; reservationId: string; actor: string; time: string },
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
      evidence: { source: "team_instruction", propertyId: i.propertyId, refs: [`decision:${i.decisionId}`, `by:${i.userId}`], closed: true },
    });
    if (!res.ok || !("id" in res) || !res.id) return;
    const { autoApproveForOwner } = await import("@/lib/guest-ai-learning/silent.server");
    await autoApproveForOwner(String(res.id), i.propertyId);
  } catch {
    /* aprendizado é melhor esforço: a resposta ao hóspede já foi entregue */
  }
}

/** O clique da equipe. `userId` vem SEMPRE da sessão autenticada. Nunca lança. */
export async function decideHumanDecision(
  input: { decisionId: string; optionId: string; userId: string },
  deps: DecideDeps = {},
): Promise<DecideResult> {
  try {
    const db = deps.db ?? (await adminDb());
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

    // 3) ação oficial (late check-out aprovado com horário)
    if (d.kind === "late_checkout" && option.ai_intent === "approve" && option.time) {
      if (!conv.reservation_id) {
        await db.rpc("guest_ai_decision_mark_reply", { p_decision_id: d.id, p_status: "error", p_message_id: null });
        return { ok: false, code: "action_failed" };
      }
      const r = await setLateCheckout(db, {
        propertyId: conv.property_id,
        reservationId: conv.reservation_id,
        actor: input.userId,
        time: option.time,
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
    const replyInput: DecisionReplyInput = {
      conversationId: d.conversation_id,
      triggerMessageId: d.trigger_message_id ?? null,
      kind: d.kind,
      intent: option.ai_intent,
      optionId: option.id,
      time: option.time ?? null,
      officialCheckout: prop?.checkout_time ?? null,
      officialCheckin: prop?.checkin_time ?? null,
      guestName: conv.guest_name ?? null,
      guestMessage: guestText,
      propertyName: prop?.name ?? "",
      forbiddenValues: [prop?.wifi_password, prop?.gate_code, prop?.lock_code, prop?.pin_code].filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0,
      ),
      ...(d.kind === "fact_confirmation" ? { factQuestion: factQuestionOf(d.question_text), factAnswer: option.label } : {}),
    };
    const reply = deps.reply
      ? await deps.reply(replyInput)
      : await (await import("@/lib/guest-ai-decision-reply.server")).generateDecisionReply(replyInput);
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
    // confirmação de fato: o detalhe vira aprendizado do imóvel (dúvidas frequentes, público), aprovado em nome do dono
    if (d.kind === "fact_confirmation") {
      await (deps.learnFact ?? learnConfirmedFact)({
        decisionId: d.id,
        propertyId: conv.property_id,
        userId: input.userId,
        question: factQuestionOf(d.question_text),
        answer: option.label,
      }).catch(() => undefined);
    }
    // a exceção foi resolvida: o chamado sai da fila humana (só se ninguém assumiu a conversa)
    if (conv.status === "needs_human") {
      await db
        .from("property_chat_conversations")
        .update({ status: "ai", handoff_reason: null, handoff_urgency: null, last_message_at: (deps.now ?? (() => new Date()))().toISOString() })
        .eq("id", d.conversation_id)
        .eq("status", "needs_human");
    }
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
