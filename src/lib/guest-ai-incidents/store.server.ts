/**
 * CHAMADO DE OCORRÊNCIA — acesso ao banco (15/11/2026). Tudo pelo cliente `GuestAiDb` (service_role no servidor).
 * Leituras falham em silêncio (lista vazia): a ausência da tabela nunca derruba a IA.
 */
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { TEAM_TOPIC_ACK_CODE } from "@/lib/guest-ai/policy/team-topic";
import {
  INCIDENT_RECENT_RESOLVED_HOURS,
  type CentralMessage,
  type IncidentSeverity,
  type IncidentView,
} from "./contracts";

export interface ConversationScope {
  id: string;
  propertyId: string;
  reservationId: string | null;
  guestName: string | null;
}

const COLS = "id, summary, severity, category, status, opened_at";
const view = (r: Record<string, unknown>): IncidentView => ({
  id: String(r["id"]),
  summary: String(r["summary"] ?? ""),
  severity: r["severity"] === "grave" ? "grave" : "normal",
  category: typeof r["category"] === "string" ? (r["category"] as string) : null,
  status: r["status"] === "resolved" ? "resolved" : "open",
  ...(typeof r["opened_at"] === "string" ? { openedAt: r["opened_at"] } : {}),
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
  try {
    const q = db.from("guest_ai_incidents").select(COLS).eq("status", "open").eq("property_id", scope.propertyId);
    const { data, error } = await (scope.reservationId
      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)
      : q.eq("conversation_id", scope.id)
    ).order("opened_at", { ascending: true }).limit(20);
    return error || !Array.isArray(data) ? [] : data.map(view);
  } catch {
    return [];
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

/** Últimas mensagens do chat central (sem notas internas), da mais antiga para a mais nova. */
export async function loadCentralMessages(db: GuestAiDb, conversationIds: readonly string[], limit = 30): Promise<CentralMessage[]> {
  try {
    const { data, error } = await db
      .from("property_chat_messages")
      .select("role, sender_type, channel, content, created_at, attachment_transcript")
      .in("conversation_id", [...conversationIds])
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    const out: CentralMessage[] = [];
    for (const r of [...data].reverse()) {
      const speaker = r.role === "user" && r.sender_type === "guest" ? "guest" : r.role === "assistant" && r.sender_type === "human" ? "team" : r.role === "assistant" && r.sender_type === "ai" ? "ai" : null;
      const text = String(r.content ?? "").trim() || String(r.attachment_transcript ?? "").trim();
      if (!speaker || !text || !r.created_at) continue;
      out.push({ speaker, channel: String(r.channel ?? "guide_chat"), at: String(r.created_at), text });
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
};
/**
 * Decisões que continuam com a pessoa depois de ela assumir a conversa. Horários de entrada e saída ficam de fora (a IA
 * os conduz sozinha, Pilar 4.1) e a confirmação de detalhe também (a dúvida já foi respondida).
 */
const ASSUMED_TOPIC: Record<string, string> = {
  operational_concession: "pedido de exceção que a equipe está conduzindo com o hóspede",
  general_decision: "pedido que a equipe está conduzindo com o hóspede",
  guest_substitution: "pedido de troca de hóspede que a equipe está conduzindo",
  cancellation_exception: "pedido de exceção no cancelamento que a equipe está conduzindo",
  commercial_exception: "pedido de exceção de valor que a equipe está conduzindo",
};

export interface DecisionCase {
  id: string;
  topic: string;
  kind: string;
  status: "pending" | "assumed";
}

/**
 * M7.5.24 — decisões cujo assunto está com a equipe: as pendentes e as que uma pessoa ASSUMIU e ainda não terminou.
 * A assumida termina quando a equipe decide outra do mesmo tipo depois dela, ou encerra a conversa depois dela. Nunca
 * por prazo, saída do hóspede ou devolução da conversa à IA.
 */
export async function loadDecisionCases(db: GuestAiDb, conversationIds: readonly string[]): Promise<DecisionCase[]> {
  try {
    const { data, error } = await db
      .from("guest_ai_human_decisions")
      .select("id, kind, status, decided_option_id, decided_at, conversation_id")
      .in("conversation_id", [...conversationIds])
      .in("status", ["pending", "decided"])
      .order("created_at", { ascending: false })
      .limit(40);
    if (error || !Array.isArray(data)) return [];
    const rows = data as Array<Record<string, unknown>>;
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
    const out: DecisionCase[] = pending.map((r) => ({
      id: String(r["id"]),
      kind: String(r["kind"]),
      topic: DECISION_TOPIC[String(r["kind"])] ?? DECISION_TOPIC["general_decision"]!,
      status: "pending" as const,
    }));
    // um caso por tipo: o mesmo assunto assumido duas vezes (ou de novo pendente) não conta como dois chamados
    for (const r of assumed) {
      const kind = String(r["kind"]);
      if (!out.some((c) => c.kind === kind)) out.push({ id: String(r["id"]), kind, topic: ASSUMED_TOPIC[kind]!, status: "assumed" });
    }
    return out.slice(0, 10);
  } catch {
    return [];
  }
}

/** Instante do encerramento pela equipe, por conversa. Falha de leitura ⇒ vazio (o assunto segue com a equipe). */
async function closedSince(db: GuestAiDb, conversationIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const { data } = await db.from("property_chat_conversations").select("id, resolved_at").in("id", [...conversationIds]);
    for (const r of Array.isArray(data) ? data : []) {
      const t = Date.parse(String(r?.resolved_at ?? ""));
      if (Number.isFinite(t)) out.set(String(r.id), t);
    }
  } catch {
    /* sem prova de encerramento */
  }
  return out;
}

/** A IA encaminha no turno em que o detector ainda está abrindo o chamado: o turno começa um pouco antes dele. */
const INCIDENT_TURN_LEAD_MS = 3 * 60_000;

export interface TeamPresence {
  /** Ocorrências que uma pessoa está cuidando (falou depois da abertura, ou a IA transferiu o problema). */
  ownedIncidentIds: ReadonlySet<string>;
  /** A frase curta "a equipe dá o retorno" já foi usada depois da última fala da equipe. */
  ackUsed: boolean;
}

/**
 * M7.5.24 — provas de que há uma pessoa no assunto. Só é chamada quando existe caso aberto. O chamado aberto apenas pelo
 * detector NÃO prova nada: sem fala da equipe nem transferência, a IA segue conduzindo.
 */
export async function loadTeamPresence(
  db: GuestAiDb,
  conversationIds: readonly string[],
  incidents: readonly IncidentView[],
): Promise<TeamPresence> {
  const ids = [...conversationIds];
  let lastTeamMs = -Infinity;
  try {
    const { data } = await db
      .from("property_chat_messages")
      .select("created_at")
      .in("conversation_id", ids)
      .eq("role", "assistant")
      .eq("sender_type", "human")
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(1);
    const t = Date.parse(String((Array.isArray(data) ? data[0] : null)?.created_at ?? ""));
    if (Number.isFinite(t)) lastTeamMs = t;
  } catch {
    /* sem prova de fala */
  }
  let turns: Array<{ at: number; code: string | null; handoffProblem: boolean }> = [];
  try {
    const { data } = await db
      .from("guest_ai_turns")
      .select("created_at, outcome_code, handoff_needed, intents")
      .in("conversation_id", ids)
      .eq("handoff_needed", true)
      .order("created_at", { ascending: false })
      .limit(100);
    turns = (Array.isArray(data) ? data : []).map((r: Record<string, unknown>) => ({
      at: Date.parse(String(r["created_at"] ?? "")),
      code: typeof r["outcome_code"] === "string" ? r["outcome_code"] : null,
      handoffProblem: Array.isArray(r["intents"]) && (r["intents"] as unknown[]).includes("problem_report"),
    }));
  } catch {
    turns = [];
  }
  const owned = new Set<string>();
  for (const x of incidents) {
    const opened = Date.parse(x.openedAt ?? "");
    if (!Number.isFinite(opened)) continue;
    if (lastTeamMs > opened || turns.some((t) => t.handoffProblem && t.at >= opened - INCIDENT_TURN_LEAD_MS)) owned.add(x.id);
  }
  return { ownedIncidentIds: owned, ackUsed: turns.some((t) => t.code === TEAM_TOPIC_ACK_CODE && t.at > lastTeamMs) };
}
