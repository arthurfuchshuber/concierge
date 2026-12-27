/**
 * CHAMADO DE OCORRÊNCIA — acesso ao banco (15/11/2026). Tudo pelo cliente `GuestAiDb` (service_role no servidor).
 * Leituras falham em silêncio (lista vazia): a ausência da tabela nunca derruba a IA.
 */
import type { DecisionOption } from "@/lib/guest-ai-decision";
import { metaOf } from "@/lib/team-decision";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { TEAM_RELAY_SAID_CODE, TEAM_TOPIC_ACK_CODE, teamTopicAckCode, type ClosedBy } from "@/lib/guest-ai/policy/team-topic";
import {
  INCIDENT_RECENT_RESOLVED_HOURS,
  entryStateFromCard,
  incidentHandoffReason,
  type CentralMessage,
  type EntryState,
  type IncidentSeverity,
  type IncidentView,
} from "./contracts";

export interface ConversationScope {
  id: string;
  propertyId: string;
  reservationId: string | null;
  guestName: string | null;
}

const COLS = "id, summary, severity, category, status, opened_at, opened_message_id, conversation_id";
const view = (r: Record<string, unknown>): IncidentView => ({
  id: String(r["id"]),
  summary: String(r["summary"] ?? ""),
  severity: r["severity"] === "grave" ? "grave" : "normal",
  category: typeof r["category"] === "string" ? (r["category"] as string) : null,
  status: r["status"] === "resolved" ? "resolved" : "open",
  ...(typeof r["opened_at"] === "string" ? { openedAt: r["opened_at"] } : {}),
  ...(typeof r["opened_message_id"] === "string" ? { openedMessageId: r["opened_message_id"] } : {}),
  ...(typeof r["conversation_id"] === "string" ? { conversationId: r["conversation_id"] } : {}),
});

export async function loadScope(db: GuestAiDb, conversationId: string): Promise<(ConversationScope & { tenantId: string | null }) | null> {
  try {
    const { data } = await db
      .from("property_chat_conversations")
      .select("id, property_id, reservation_id, guest_name, properties:property_id(owner_id)")
      .eq("id", conversationId)
      .maybeSingle();
    if (!data) return null;
    const p = data.properties;
    const owner = (Array.isArray(p) ? p[0] : p)?.owner_id ?? null;
    return { id: data.id, propertyId: data.property_id, reservationId: data.reservation_id ?? null, guestName: data.guest_name ?? null, tenantId: owner };
  } catch {
    return null;
  }
}

/** Conversas da MESMA reserva e do MESMO imóvel (WhatsApp, plataforma, guia): o chat central do hóspede. */
export async function siblingConversationIds(db: GuestAiDb, scope: ConversationScope): Promise<string[]> {
  const ids = new Set<string>([scope.id]);
  if (!scope.reservationId) return [...ids];
  try {
    const { data } = await db
      .from("property_chat_conversations")
      .select("id")
      .eq("reservation_id", scope.reservationId)
      .eq("property_id", scope.propertyId)
      .limit(12);
    for (const r of Array.isArray(data) ? data : []) if (r?.id) ids.add(String(r.id));
  } catch {
    /* só a própria conversa */
  }
  return [...ids];
}

export async function loadOpenIncidents(db: GuestAiDb, scope: ConversationScope): Promise<IncidentView[]> {
  return (await readOpenIncidents(db, scope)) ?? [];
}

/** O mesmo, mas `null` quando a leitura falhou (quem vai concluir precisa saber a diferença). */
export async function readOpenIncidents(db: GuestAiDb, scope: ConversationScope): Promise<IncidentView[] | null> {
  try {
    const q = db.from("guest_ai_incidents").select(COLS).eq("status", "open").eq("property_id", scope.propertyId);
    const { data, error } = await (scope.reservationId
      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)
      : q.eq("conversation_id", scope.id)
    ).order("opened_at", { ascending: true }).limit(20);
    return error || !Array.isArray(data) ? null : data.map(view);
  } catch {
    return null;
  }
}

/** UMA ocorrência aberta, pelo id e no escopo da conversa ou reserva. `undefined` = não está aberta aqui; `null` = falha. */
export async function readOpenIncident(db: GuestAiDb, scope: ConversationScope, id: string): Promise<IncidentView | null | undefined> {
  try {
    const q = db.from("guest_ai_incidents").select(COLS).eq("id", id).eq("status", "open").eq("property_id", scope.propertyId);
    const { data, error } = await (scope.reservationId
      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)
      : q.eq("conversation_id", scope.id)
    ).maybeSingle();
    return error ? null : data ? view(data) : undefined;
  } catch {
    return null;
  }
}

/** M7.5.34: quantas ocorrências a conversa/reserva já teve, em qualquer estado. `null` = leitura falhou (dúvida = não pede avaliação). */
export async function countStayIncidents(db: GuestAiDb, scope: ConversationScope): Promise<number | null> {
  try {
    const q = db.from("guest_ai_incidents").select("id").eq("property_id", scope.propertyId);
    const { data, error } = await (scope.reservationId
      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)
      : q.eq("conversation_id", scope.id)
    ).limit(20);
    return error || !Array.isArray(data) ? null : data.length;
  } catch {
    return null;
  }
}

export async function loadRecentlyResolved(db: GuestAiDb, scope: ConversationScope, nowMs: number): Promise<IncidentView[]> {
  try {
    const since = new Date(nowMs - INCIDENT_RECENT_RESOLVED_HOURS * 3_600_000).toISOString();
    const q = db.from("guest_ai_incidents").select(COLS).eq("status", "resolved").eq("property_id", scope.propertyId).gte("resolved_at", since);
    const { data, error } = await (scope.reservationId
      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)
      : q.eq("conversation_id", scope.id)
    ).limit(10);
    return error || !Array.isArray(data) ? [] : data.map(view);
  } catch {
    return [];
  }
}

/** Entrada no imóvel pelo card de check-in da reserva. Qualquer dúvida ou falha ⇒ `unknown` (nunca derruba o leitor). */
export async function loadEntryState(db: GuestAiDb, scope: ConversationScope): Promise<EntryState> {
  if (!scope.reservationId) return "unknown";
  try {
    const { data, error } = await db
      .from("guest_arrival_status")
      .select("status, done_at")
      .eq("reservation_id", scope.reservationId)
      .eq("property_id", scope.propertyId)
      .eq("kind", "checkin")
      .maybeSingle();
    return error || !data ? "unknown" : entryStateFromCard({ status: data.status, doneAt: data.done_at });
  } catch {
    return "unknown";
  }
}

/** Últimas mensagens do chat central (sem notas internas), da mais antiga para a mais nova. */
export async function loadCentralMessages(db: GuestAiDb, conversationIds: readonly string[], limit = 30): Promise<CentralMessage[]> {
  try {
    const { data, error } = await db
      .from("property_chat_messages")
      .select("id, role, sender_type, channel, content, created_at, attachment_transcript")
      .in("conversation_id", [...conversationIds])
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    const out: CentralMessage[] = [];
    for (const r of [...data].reverse()) {
      const speaker = r.role === "user" && r.sender_type === "guest" ? "guest" : r.role === "assistant" && r.sender_type === "human" ? "team" : r.role === "assistant" && r.sender_type === "ai" ? "ai" : r.role === "assistant" && r.sender_type === "system" ? "system" : null;
      const text = String(r.content ?? "").trim() || String(r.attachment_transcript ?? "").trim();
      if (!speaker || !text || !r.created_at) continue;
      out.push({ ...(typeof r.id === "string" ? { id: r.id } : {}), speaker, channel: String(r.channel ?? "guide_chat"), at: String(r.created_at), text });
    }
    return out;
  } catch {
    return [];
  }
}

export async function insertIncident(
  db: GuestAiDb,
  i: { tenantId: string; scope: ConversationScope; summary: string; severity: IncidentSeverity; category: string | null; messageId: string | null },
): Promise<string | null> {
  try {
    const { data, error } = await db
      .from("guest_ai_incidents")
      .insert({
        tenant_id: i.tenantId, property_id: i.scope.propertyId, conversation_id: i.scope.id, reservation_id: i.scope.reservationId,
        summary: i.summary, severity: i.severity, category: i.category, opened_message_id: i.messageId,
      })
      .select("id")
      .maybeSingle();
    return error || !data ? null : String(data.id);
  } catch {
    return null;
  }
}

export async function markResolved(db: GuestAiDb, id: string, by: "ai" | "human", reason: string, nowIso: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("guest_ai_incidents")
      .update({ status: "resolved", resolved_at: nowIso, resolved_by: by, resolution_reason: reason.slice(0, 300) || null, updated_at: nowIso })
      .eq("id", id)
      .eq("status", "open")
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/**
 * Desfaz só a própria baixa (M7.5.50): `resolved_at` é a marca dela. `kept` = outra mão já mexeu no chamado, e vale o que
 * ela fez. Não é reabertura: o hóspede não voltou a reclamar, então a contagem não muda.
 */
export async function undoResolved(db: GuestAiDb, id: string, resolvedAt: string): Promise<"undone" | "kept" | "failed"> {
  try {
    const { data, error } = await db
      .from("guest_ai_incidents")
      .update({ status: "open", resolved_at: null, resolved_by: null, resolution_reason: null, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "resolved")
      .eq("resolved_by", "ai")
      .eq("resolved_at", resolvedAt)
      .select("id");
    if (error || !Array.isArray(data)) return "failed";
    return data.length ? "undone" : "kept";
  } catch {
    return "failed";
  }
}

const CLOSED_READ_MAX_MS = 1_500;

/**
 * M7.5.92: quais destas ocorrências, lidas ABERTAS neste turno, já estão encerradas, e por quem. Reaberta volta a constar
 * como aberta e não sai aqui. A hora da baixa não serve de prova: o leitor grava a do início da leitura dele. `null` = não
 * deu para ler, e o assunto segue com a equipe.
 */
export async function closedIncidents(db: GuestAiDb, ids: readonly string[]): Promise<Map<string, ClosedBy> | null> {
  if (!ids.length) return new Map();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = Promise.resolve(db.from("guest_ai_incidents").select("id, status, resolved_by").in("id", [...ids]));
    // a resposta já está pronta: leitura lenta não a segura
    const late = new Promise<{ data: null; error: true }>((ok) => (timer = setTimeout(() => ok({ data: null, error: true }), CLOSED_READ_MAX_MS)));
    const { data, error } = await Promise.race([read, late]);
    if (error || !Array.isArray(data)) return null;
    return new Map(data.filter((r) => r?.status === "resolved").map((r) => [String(r.id), r.resolved_by === "ai" ? "ia" : "equipe"]));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function markReopened(db: GuestAiDb, id: string, nowIso: string): Promise<boolean> {
  try {
    const { data: cur } = await db.from("guest_ai_incidents").select("reopened_count").eq("id", id).eq("status", "resolved").maybeSingle();
    if (!cur) return false;
    const { data, error } = await db
      .from("guest_ai_incidents")
      .update({ status: "open", resolved_at: null, resolved_by: null, resolution_reason: null, reopened_count: Number(cur.reopened_count ?? 0) + 1, updated_at: nowIso })
      .eq("id", id)
      .eq("status", "resolved")
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/** Decisões humanas como assunto aberto (a IA segue com os demais assuntos; 15/11/2026). */
const DECISION_TOPIC: Record<string, string> = {
  late_checkout: "pedido de saída tardia aguardando decisão da equipe",
  early_checkin: "pedido de entrada antecipada aguardando decisão da equipe",
  operational_concession: "pedido de exceção aguardando decisão da equipe",
  general_decision: "pedido aguardando decisão da equipe",
  // M7.5.24: sem o nome do assunto a IA não tem como reconhecer que o hóspede voltou a ele
  guest_substitution: "pedido de troca de hóspede aguardando decisão da equipe",
  cancellation_exception: "pedido de exceção no cancelamento aguardando decisão da equipe",
  commercial_exception: "pedido de exceção de valor aguardando decisão da equipe",
  fact_confirmation: "detalhe do imóvel aguardando confirmação da equipe",
};
/** Decisões que continuam com a pessoa depois de ela assumir: o pedido específico é dela até terminar. */
const ASSUMED_TOPIC: Record<string, string> = {
  late_checkout: "pedido de saída tardia que a equipe está conduzindo com o hóspede",
  early_checkin: "pedido de entrada antecipada que a equipe está conduzindo com o hóspede",
  operational_concession: "pedido de exceção que a equipe está conduzindo com o hóspede",
  general_decision: "pedido que a equipe está conduzindo com o hóspede",
  guest_substitution: "pedido de troca de hóspede que a equipe está conduzindo",
  cancellation_exception: "pedido de exceção no cancelamento que a equipe está conduzindo",
  commercial_exception: "pedido de exceção de valor que a equipe está conduzindo",
  fact_confirmation: "detalhe do imóvel que a equipe está confirmando",
};

/** Falha de leitura ≠ ausência de caso: sem isto, a trava deixaria de valer sem ninguém saber. Só código, sem dados. */
function ownershipUnavailable(step: "decisoes" | "encerramento" | "conclusao" | "mensagens" | "turnos" | "conversas"): void {
  console.error("[ia-turno] posse_equipe_indisponivel", `etapa=${step}`);
}

export interface DecisionCase {
  id: string;
  topic: string;
  kind: string;
  status: "pending" | "assumed";
  /** Mensagens que abriram as decisões reunidas neste caso. */
  originMessageIds?: string[];
}

/**
 * M7.5.24 — decisões cujo assunto está com a equipe: as pendentes e as que uma pessoa ASSUMIU e ainda não terminou.
 * A assumida termina quando a equipe decide outra do mesmo tipo depois dela, encerra a conversa depois dela ou toca em
 * "Concluir Chamado" (M7.5.17). Nunca por prazo, saída do hóspede ou devolução da conversa à IA.
 */
export async function loadDecisionCases(
  db: GuestAiDb,
  conversationIds: readonly string[],
): Promise<{ cases: DecisionCase[]; available: boolean; closuresUnread?: true }> {
  try {
    const { data, error } = await db
      .from("guest_ai_human_decisions")
      .select("id, kind, status, decided_option_id, decided_at, conversation_id, trigger_message_id, options")
      .in("conversation_id", [...conversationIds])
      .in("status", ["pending", "decided"])
      .order("created_at", { ascending: false })
      .limit(40);
    if (error || !Array.isArray(data)) throw new Error("read_failed");
    // registrar o que a equipe já combinou (M7.5.67) não é assunto em aberto com o hóspede
    const rows = (data as Array<Record<string, unknown>>).filter((r) => !metaOf(r["options"] as DecisionOption[] | null)?.registers);
    const pending = rows.filter((r) => r["status"] === "pending");
    const at = (r: Record<string, unknown>) => Date.parse(String(r["decided_at"] ?? ""));
    const decided = rows.filter((r) => r["status"] === "decided" && Number.isFinite(at(r)));
    let assumed = decided.filter(
      (r) =>
        r["decided_option_id"] === "assume" &&
        ASSUMED_TOPIC[String(r["kind"])] !== undefined &&
        !decided.some((o) => o["kind"] === r["kind"] && o["decided_option_id"] !== "assume" && at(o) > at(r)),
    );
    if (assumed.length) {
      const closed = await closedSince(db, [...new Set(assumed.map((r) => String(r["conversation_id"])))]);
      assumed = assumed.filter((r) => !((closed.get(String(r["conversation_id"])) ?? -Infinity) >= at(r)));
    }
    let closuresUnread: true | null = null;
    if (assumed.length) {
      // concluir vale para o assunto: leva junto as assumidas do mesmo tipo até aquela
      const done = await concludedDecisionIds(db, assumed.map((r) => String(r["id"])));
      if (done === null) closuresUnread = true;
      const until = new Map<string, number>();
      for (const r of assumed)
        if (done?.has(String(r["id"]))) until.set(String(r["kind"]), Math.max(until.get(String(r["kind"])) ?? -Infinity, at(r)));
      assumed = assumed.filter((r) => !((until.get(String(r["kind"])) ?? -Infinity) >= at(r)));
    }
    const origin = (from: ReadonlyArray<Record<string, unknown>>) => {
      const ids = [...new Set(from.map((r) => r["trigger_message_id"]).filter((id): id is string => typeof id === "string"))];
      return ids.length ? { originMessageIds: ids } : {};
    };
    const out: DecisionCase[] = pending.map((r) => ({
      id: String(r["id"]),
      kind: String(r["kind"]),
      topic: DECISION_TOPIC[String(r["kind"])] ?? DECISION_TOPIC["general_decision"]!,
      status: "pending" as const,
      ...origin([r, ...assumed.filter((o) => o["kind"] === r["kind"])]),
    }));
    // um caso por tipo: o mesmo assunto assumido duas vezes (ou de novo pendente) não conta como dois chamados
    for (const r of assumed) {
      const kind = String(r["kind"]);
      if (!out.some((c) => c.kind === kind)) {
        const same = assumed.filter((o) => o["kind"] === kind);
        out.push({ id: String(r["id"]), kind, topic: ASSUMED_TOPIC[kind]!, status: "assumed", ...origin(same) });
      }
    }
    return { cases: out.slice(0, 10), available: true, ...(closuresUnread ? { closuresUnread } : {}) };
  } catch {
    ownershipUnavailable("decisoes");
    return { cases: [], available: false };
  }
}

/** Tipo e categoria do evento de conclusão. A limpeza diária da trilha só apaga leituras `SERVER_CALL`. */
export const CASE_CONCLUDED_EVENT = "guest_ai.case_concluded";
export const CASE_ENTITY = { incident: "guest_ai_incident", decision: "guest_ai_human_decision", problem: "guest_ai_problem" } as const;

/**
 * Decisões assumidas que a equipe concluiu (M7.5.17). `null` = não foi possível ler: no turno, o assunto segue com a
 * equipe; na lista e em "Concluir Chamado" (`closuresUnread`), nada é mostrado nem gravado.
 */
async function concludedDecisionIds(db: GuestAiDb, ids: readonly string[]): Promise<Set<string> | null> {
  try {
    const { data, error } = await db
      .from("ai_system_events")
      .select("entity_id")
      .eq("event_type", CASE_CONCLUDED_EVENT)
      .eq("entity_type", CASE_ENTITY.decision)
      .in("entity_id", [...ids]);
    if (error || !Array.isArray(data)) throw new Error("read_failed");
    return new Set(data.map((r: { entity_id?: unknown }) => String(r.entity_id)));
  } catch {
    ownershipUnavailable("conclusao");
    return null;
  }
}

/** Instante do encerramento pela equipe, por conversa. Falha de leitura ⇒ vazio (o assunto segue com a equipe). */
export async function closedSince(db: GuestAiDb, conversationIds: readonly string[], onFail?: () => void): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const { data, error } = await db.from("property_chat_conversations").select("id, resolved_at").in("id", [...conversationIds]);
    if (error || !Array.isArray(data)) throw new Error("read_failed");
    for (const r of data) {
      const t = Date.parse(String(r?.resolved_at ?? ""));
      if (Number.isFinite(t)) out.set(String(r.id), t);
    }
  } catch {
    ownershipUnavailable("encerramento");
    onFail?.();
  }
  return out;
}

export interface TeamPresence {
  /** Ocorrências que uma pessoa está cuidando, com prova ligada a ESTA ocorrência. */
  ownedIncidentIds: ReadonlySet<string>;
  /**
   * O hóspede já ouviu, depois da última fala da equipe, que ela volta a ele neste caso? Vale a frase curta e também a
   * resposta que levou o assunto à equipe (`originMessageIds`: as mensagens que abriram o caso).
   */
  ackUsed: (caseId: string, originMessageIds?: readonly string[]) => boolean;
  /**
   * M7.5.70: ocorrências abertas por mensagem que chegou logo depois de a IA levar um problema à equipe e o hóspede receber
   * esse aviso, sem outra fala nossa no meio ("não resolveu" enviado enquanto o aviso saía).
   */
  relayedBeforeIds: ReadonlySet<string>;
  /** Alguma leitura falhou: a ausência de prova não é confiável. */
  available: boolean;
}

/** Folga para achar a mensagem que originou o chamado (o detector grava segundos depois dela). */
const OPENING_LOOKBACK_MS = 60 * 60_000;

const TEAM_SPEECH_LIMIT = 200;

/**
 * M7.5.24 — provas de que há uma pessoa NESTE assunto. Só é chamada quando existe caso aberto. Falar depois da abertura
 * não basta (a fala pode ser sobre outra coisa); vale apenas prova ligada à própria ocorrência:
 *  1. a IA transferiu o problema no turno da mensagem que originou o chamado;
 *  2. a primeira resposta a essa mensagem foi de uma pessoa;
 *  3. a conversa em que ela nasceu está em atendimento humano com o motivo desta ocorrência e uma pessoa falou depois dela.
 * O chamado aberto apenas pelo detector não prova nada: a IA segue conduzindo.
 */
export async function loadTeamPresence(
  db: GuestAiDb,
  conversationIds: readonly string[],
  incidents: readonly IncidentView[],
): Promise<TeamPresence> {
  const ids = [...conversationIds];
  let available = true;
  const read = async (step: "mensagens" | "turnos" | "conversas", run: () => PromiseLike<{ data: unknown; error?: unknown }>) => {
    try {
      const { data, error } = await run();
      if (error || !Array.isArray(data)) throw new Error("read_failed");
      return data as Array<Record<string, unknown>>;
    } catch {
      available = false;
      ownershipUnavailable(step);
      return [];
    }
  };
  const ms = (v: unknown) => Date.parse(String(v ?? ""));

  const teamSpeech = await read("mensagens", () =>
    db
      .from("property_chat_messages")
      .select("created_at, conversation_id")
      .in("conversation_id", ids)
      .eq("role", "assistant")
      .eq("sender_type", "human")
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(TEAM_SPEECH_LIMIT),
  );
  // por conversa: a fala da equipe em outro canal da reserva não apaga o aviso já entregue neste
  const lastTeamMs = (conversationId: unknown) => {
    const last = teamSpeech.find((m) => m["conversation_id"] === conversationId);
    if (last) return ms(last["created_at"]);
    // leitura cheia: a fala desta conversa pode ter ficado de fora; vale a mais antiga lida
    return teamSpeech.length >= TEAM_SPEECH_LIMIT ? ms(teamSpeech[teamSpeech.length - 1]!["created_at"]) : -Infinity;
  };
  const turns = await read("turnos", () =>
    db
      .from("guest_ai_turns")
      .select("created_at, conversation_id, outcome_code, intents, trigger_message_id")
      .in("conversation_id", ids)
      .eq("handoff_needed", true)
      .order("created_at", { ascending: false })
      .limit(200),
  );

  const owned = new Set<string>();
  const dated = incidents.filter((x) => Number.isFinite(ms(x.openedAt)));
  if (dated.length) {
    const since = new Date(Math.min(...dated.map((x) => ms(x.openedAt))) - OPENING_LOOKBACK_MS).toISOString();
    const messages = await read("mensagens", () =>
      db
        .from("property_chat_messages")
        .select("id, conversation_id, role, sender_type, created_at")
        .in("conversation_id", ids)
        .eq("is_internal_note", false)
        .gte("created_at", since)
        .order("created_at", { ascending: true })
        .limit(500),
    );
    const conversations = await read("conversas", () => db.from("property_chat_conversations").select("id, status, handoff_reason").in("id", ids));
    for (const x of dated) {
      const transferred = turns.some(
        (t) => !!x.openedMessageId && t["trigger_message_id"] === x.openedMessageId && Array.isArray(t["intents"]) && t["intents"].includes("problem_report"),
      );
      const opening = messages.findIndex((m) => m["id"] === x.openedMessageId);
      const firstReply =
        opening < 0
          ? undefined
          : messages
              .slice(opening + 1)
              .find((m) => m["conversation_id"] === messages[opening]!["conversation_id"] && m["role"] === "assistant" && (m["sender_type"] === "human" || m["sender_type"] === "ai"));
      const attending = conversations.some(
        (c) =>
          c["id"] === x.conversationId &&
          (c["status"] === "needs_human" || c["status"] === "assigned") && String(c["handoff_reason"] ?? "").includes(incidentHandoffReason(x.summary)) &&
          // motivo e fala na conversa em que ESTA ocorrência nasceu: falar em outro canal da reserva não prova que assumiu esta ocorrência
          teamSpeech.some((m) => m["conversation_id"] === c["id"] && ms(m["created_at"]) > ms(x.openedAt)),
      );
      if (transferred || firstReply?.["sender_type"] === "human" || attending) owned.add(x.id);
    }
  }
  const said = turns.filter((t) => ms(t["created_at"]) > lastTeamMs(t["conversation_id"]));
  // A geração grava o aviso antes do envio, e a resposta pode ser descartada (mensagem nova na espera). Só conta o que
  // chegou: fala da IA depois da mensagem que abriu o turno e antes da próxima do hóspede. Sem essa prova, não conta.
  const ackTurns = said.filter((t) => String(t["outcome_code"] ?? "").startsWith(TEAM_TOPIC_ACK_CODE) || t["outcome_code"] === TEAM_RELAY_SAID_CODE);
  const talk = ackTurns.length
    ? await read("mensagens", () =>
        db
          .from("property_chat_messages")
          .select("id, conversation_id, role, sender_type, created_at")
          .in("conversation_id", ids)
          .eq("is_internal_note", false)
          .gte("created_at", new Date(Math.min(...ackTurns.map((t) => ms(t["created_at"]))) - OPENING_LOOKBACK_MS).toISOString())
          .order("created_at", { ascending: true })
          .limit(500),
      )
    : [];
  const delivered = ackTurns.filter((t) => {
    const at = talk.findIndex((m) => m["id"] === t["trigger_message_id"]);
    if (at < 0) return false;
    const after = talk.slice(at + 1).filter((m) => m["conversation_id"] === talk[at]!["conversation_id"]);
    const nextGuest = after.findIndex((m) => m["role"] === "user");
    return (nextGuest < 0 ? after : after.slice(0, nextGuest)).some((m) => m["role"] === "assistant" && m["sender_type"] === "ai");
  });
  const acks = delivered.map((t) => t["outcome_code"]);
  const relayedBefore = incidents.filter((x) => {
    const opening = talk.findIndex((m) => m["id"] === x.openedMessageId && m["role"] === "user");
    if (opening < 0) return false;
    const before = talk.slice(0, opening).filter((m) => m["conversation_id"] === talk[opening]!["conversation_id"]);
    return delivered.some((t) => {
      if (t["outcome_code"] !== TEAM_RELAY_SAID_CODE || !Array.isArray(t["intents"]) || !t["intents"].includes("problem_report")) return false;
      const at = before.findIndex((m) => m["id"] === t["trigger_message_id"]);
      if (at < 0) return false;
      // o aviso pode sair em mais de uma mensagem; depois dele, só o hóspede falou até abrir a ocorrência
      const after = before.slice(at + 1);
      const guestAgain = after.findIndex((m) => m["role"] === "user");
      return after.some((m) => m["role"] === "assistant") && (guestAgain < 0 || after.slice(guestAgain).every((m) => m["role"] === "user"));
    });
  });
  return {
    ownedIncidentIds: owned,
    relayedBeforeIds: new Set(relayedBefore.map((x) => x.id)),
    ackUsed: (caseId, originMessageIds = []) =>
      acks.includes(TEAM_TOPIC_ACK_CODE) ||
      acks.includes(teamTopicAckCode([caseId])) ||
      delivered.some((t) => t["outcome_code"] === TEAM_RELAY_SAID_CODE && originMessageIds.includes(String(t["trigger_message_id"]))),
    available,
  };
}
