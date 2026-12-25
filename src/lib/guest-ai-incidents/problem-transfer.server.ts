/**
 * PROBLEMA TRANSFERIDO À EQUIPE (M7.5.24, etapa 4, 25/12/2026) — devolver a conversa à IA não devolve o problema aberto.
 *
 * O motivo do chamado mora na conversa e a devolução o apaga. Por isso, no ATO da transferência, quando a própria IA
 * declarou que é um problema (`problem_report`), grava-se um evento por mensagem de origem em `ai_system_events`. Ele
 * guarda só ids; o texto é lido na origem. Sem migration, e nada muda nas devoluções nem no motivo da conversa.
 *
 * Termina quando a equipe conclui o chamado, encerra a conversa depois dele, ou conclui a ocorrência do mesmo relato.
 * Nunca por prazo, saída do hóspede ou devolução. Transferências anteriores não são reconstruídas.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import { CASE_CONCLUDED_EVENT, CASE_ENTITY, closedSince } from "./store.server";

/**
 * A IA e a lista de chamados só passam a LER estes problemas quando existir a tela "Concluir Chamado": antes disso a
 * equipe não teria como ver nem encerrar o assunto que a IA deixou de conduzir. O registro já acontece.
 */
export const PROBLEM_CASES_READ: boolean = false;

export const PROBLEM_TRANSFERRED_EVENT = "guest_ai.problem_transferred";

/** O que o turno entrega ao canal: a IA transferiu um problema que ela mesma declarou. */
export interface ProblemTransfer {
  turnId: string | null;
  /** O único chamado já aberto a que a IA ligou o relato. */
  relatedCaseId: string | null;
}

/** Identidade do problema: a mesma mensagem de origem dá sempre o mesmo id, e a chave da tabela recusa a repetição. */
export function problemIdOf(messageId: string): string {
  const h = createHash("sha256").update(`${PROBLEM_TRANSFERRED_EVENT}:${messageId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Grava o problema. `false` = não ficou registrado e tudo segue como antes desta etapa. Nunca lança. */
export async function recordProblemTransfer(
  db: unknown,
  p: {
    transfer: ProblemTransfer | null | undefined;
    channel: "airbnb" | "guide_chat";
    tenantId: string | null | undefined;
    propertyId: string;
    conversationId: string;
    messageId: string | null | undefined;
    /** O que a gravação do chamado fez: sem transferência comprovada não há problema com a equipe. */
    persistence: string | null | undefined;
  },
  record: (e: SystemEventInput) => Promise<boolean> = (e) =>
    recordSystemEvent(db as SupabaseClient, e),
): Promise<boolean> {
  if (!p.transfer || !p.tenantId || !p.messageId) return false;
  if (p.persistence !== "gravado" && p.persistence !== "assumido_sem_gravar") return false;
  const id = problemIdOf(p.messageId);
  try {
    return await record({
      id,
      tenantId: p.tenantId,
      actorType: "AI_AGENT",
      eventType: PROBLEM_TRANSFERRED_EVENT,
      eventCategory: "CONVERSATION",
      entityType: CASE_ENTITY.problem,
      entityId: id,
      source: "guest_ai",
      channel: p.channel,
      severity: "notice",
      conversationId: p.conversationId,
      propertyId: p.propertyId,
      correlationId: p.transfer.turnId,
      metadata: {
        origin_message_id: p.messageId,
        related_case_id: p.transfer.relatedCaseId,
        contract_version: 1,
      },
    });
  } catch {
    return false;
  }
}

type Row = Record<string, unknown>;

export interface ProblemCase {
  id: string;
  topic: string;
  openedAt: string;
  originMessageIds: string[];
}

export interface ProblemCases {
  cases: ProblemCase[];
  /** Ocorrências abertas que nasceram do mesmo relato: a transferência prova que estão com a equipe. */
  provenIncidentIds: ReadonlySet<string>;
  /** Alguma leitura falhou: a lista pode estar incompleta ou trazer o que já terminou. */
  available: boolean;
}

/** Decisões de horário e de quem se hospeda nunca são o mesmo assunto de um problema contado na mesma mensagem. */
const OTHER_TOPIC_DECISIONS: ReadonlySet<string> = new Set([
  "late_checkout",
  "early_checkin",
  "guest_substitution",
]);
const TOPIC_MAX = 200;
const EVENTS_MAX = 200;
const FALLBACK_TOPIC = "problema relatado pelo hóspede que está com a equipe";

/**
 * Problemas transferidos que continuam com a equipe. Na dúvida o assunto segue com ela: conclusão, encerramento ou
 * ocorrência que não puderam ser lidos não tiram o problema da lista, e `available` avisa.
 */
export async function loadProblemCases(
  db: GuestAiDb,
  conversationIds: readonly string[],
  opts: { id?: string } = {},
): Promise<ProblemCases> {
  const failed = new Set<string>();
  const read = async (step: string, run: () => PromiseLike<{ data: unknown; error?: unknown }>) => {
    try {
      const { data, error } = await run();
      if (error || !Array.isArray(data)) throw new Error("read_failed");
      return data as Row[];
    } catch {
      failed.add(step);
      console.error("[ia-turno] posse_equipe_indisponivel", `etapa=${step}`);
      return [];
    }
  };
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const ms = (v: unknown) => Date.parse(String(v ?? ""));
  const proven = new Set<string>();

  const events = await read("problemas", () => {
    let q = db
      .from("ai_system_events")
      .select("id, conversation_id, correlation_id, created_at, metadata")
      .eq("event_type", PROBLEM_TRANSFERRED_EVENT)
      .in("conversation_id", [...conversationIds]);
    if (opts.id) q = q.eq("id", opts.id);
    return q.order("created_at", { ascending: false }).limit(EVENTS_MAX);
  });
  // no limite pode haver mais: a lista não se diz completa
  if (events.length >= EVENTS_MAX) failed.add("problemas");
  let open = events.flatMap((e) => {
    const meta = (e["metadata"] ?? {}) as Record<string, unknown>;
    const origin = str(meta["origin_message_id"]);
    return origin
      ? [
          {
            id: String(e["id"]),
            conversationId: String(e["conversation_id"]),
            turnId: str(e["correlation_id"]),
            openedAt: String(e["created_at"]),
            origin,
            related: str(meta["related_case_id"]),
          },
        ]
      : [];
  });
  if (!open.length) return { cases: [], provenIncidentIds: proven, available: failed.size === 0 };

  const relatedIds = [...new Set(open.flatMap((p) => (p.related ? [p.related] : [])))];
  const [concluded, closed] = await Promise.all([
    read("conclusao", () =>
      db
        .from("ai_system_events")
        .select("entity_id, created_at")
        .eq("event_type", CASE_CONCLUDED_EVENT)
        .in("entity_id", [...open.map((p) => p.id), ...relatedIds]),
    ),
    closedSince(db, conversationIds, () => failed.add("encerramento")),
  ]);
  const done = new Map(concluded.map((r) => [String(r["entity_id"]), ms(r["created_at"])]));
  open = open.filter(
    (p) => !done.has(p.id) && !((closed.get(p.conversationId) ?? -Infinity) >= ms(p.openedAt)),
  );
  if (!open.length) return { cases: [], provenIncidentIds: proven, available: failed.size === 0 };

  // o relato é a rajada inteira: a IA responde à última mensagem e o problema pode ter sido contado antes dela. Serve só
  // para proteger essas mensagens do corte do contexto (além de 20, vale o limite do próprio histórico)
  const origins = await read("mensagens", () =>
    db
      .from("property_chat_messages")
      .select("id, content, created_at")
      .in(
        "id",
        open.map((p) => p.origin),
      ),
  );
  const originRow = new Map(origins.map((m) => [String(m["id"]), m]));
  const bursts = new Map<string, Set<string>>();
  await Promise.all(
    open.map(async (p) => {
      const ids = new Set([p.origin]);
      bursts.set(p.id, ids);
      const at = str(originRow.get(p.origin)?.["created_at"]);
      if (!at) return;
      const before = await read("mensagens", () =>
        db
          .from("property_chat_messages")
          .select("id, role, created_at")
          .eq("conversation_id", p.conversationId)
          .eq("is_internal_note", false)
          .lte("created_at", at)
          .order("created_at", { ascending: false })
          .limit(20),
      );
      for (const m of before) {
        if (m["id"] === p.origin) continue;
        if (m["role"] !== "user") break;
        ids.add(String(m["id"]));
      }
    }),
  );
  const originIds = open.map((p) => p.origin);
  const turnIds = [...new Set(open.flatMap((p) => (p.turnId ? [p.turnId] : [])))];
  const none = Promise.resolve([] as Row[]);
  const incidentCols = "id, status, opened_message_id, resolved_at";
  const decisionCols =
    "id, trigger_message_id, kind, status, decided_option_id, decided_at, conversation_id";
  const active = ["pending", "decided"];
  const [incidents, linkedIncidents, decisions, linkedDecisions, linkedProblems, turns] =
    await Promise.all([
      read("ocorrencias", () =>
        db.from("guest_ai_incidents").select(incidentCols).in("opened_message_id", originIds),
      ),
      relatedIds.length
        ? read("ocorrencias", () =>
            db.from("guest_ai_incidents").select(incidentCols).in("id", relatedIds),
          )
        : none,
      read("decisoes", () =>
        db
          .from("guest_ai_human_decisions")
          .select(decisionCols)
          .in("trigger_message_id", originIds)
          .in("status", active),
      ),
      relatedIds.length
        ? read("decisoes", () =>
            db
              .from("guest_ai_human_decisions")
              .select(decisionCols)
              .in("id", relatedIds)
              .in("status", active),
          )
        : none,
      relatedIds.length
        ? read("problemas", () =>
            db
              .from("ai_system_events")
              .select("id, conversation_id, created_at")
              .eq("event_type", PROBLEM_TRANSFERRED_EVENT)
              .in("id", relatedIds),
          )
        : none,
      // o resumo da equipe some com o turno (14 dias); depois disso vale o que o hóspede escreveu
      turnIds.length
        ? read("turnos", () =>
            db.from("guest_ai_turns").select("id, internal_question").in("id", turnIds),
          )
        : none,
    ]);
  const summary = new Map(turns.map((t) => [String(t["id"]), str(t["internal_question"])]));

  // o item ligado terminou ANTES do relato novo ⇒ o relato é outro problema. Terminou depois ⇒ os dois terminam juntos: a
  // equipe concluiu o assunto já com o relato novo
  const closing = (o: Row, since: unknown) => {
    const at = closed.get(String(o["conversation_id"])) ?? NaN;
    return Math.min(done.get(String(o["id"])) ?? Infinity, at >= ms(since) ? at : Infinity);
  };
  const decisionEnd = (d: Row) =>
    d["status"] !== "decided"
      ? Infinity
      : d["decided_option_id"] === "assume"
        ? closing(d, d["decided_at"])
        : ms(d["decided_at"]);
  const linkedEnd = new Map<unknown, number>([
    ...linkedIncidents.map(
      (i) => [i["id"], i["status"] === "open" ? Infinity : ms(i["resolved_at"])] as const,
    ),
    ...linkedDecisions.map((d) => [d["id"], decisionEnd(d)] as const),
    ...linkedProblems.map((e) => [e["id"], closing(e, e["created_at"])] as const),
  ]);

  const cases: ProblemCase[] = [];
  for (const p of open) {
    const linked = (linkedEnd.get(p.related) ?? -Infinity) >= ms(p.openedAt);
    // só a MESMA mensagem ou o item que a própria IA ligou provam que é o mesmo assunto. Outra mensagem da rajada pode
    // ter contado outro problema: um item a mais para a equipe concluir é melhor do que um problema perdido
    const same = [
      ...incidents.filter((i) => i["opened_message_id"] === p.origin),
      ...linkedIncidents.filter((i) => linked && i["id"] === p.related),
    ];
    // a ocorrência representa o problema: aberta, fica provada como da equipe; concluída, ele termina com ela
    if (same.length) {
      for (const i of same) if (i["status"] === "open") proven.add(String(i["id"]));
      continue;
    }
    // ligado a uma decisão ou a um problema anterior que ainda não tinha terminado: é ele que diz se o assunto continua
    if (linked) continue;
    if (
      decisions.some(
        (d) =>
          d["trigger_message_id"] === p.origin && !OTHER_TOPIC_DECISIONS.has(String(d["kind"])),
      )
    )
      continue;
    const text =
      (p.turnId ? summary.get(p.turnId) : null) ??
      str(originRow.get(p.origin)?.["content"]) ??
      FALLBACK_TOPIC;
    const flat = text.replace(/\s+/gu, " ").trim();
    cases.push({
      id: p.id,
      topic:
        flat.length > TOPIC_MAX
          ? `${flat.slice(0, TOPIC_MAX - 1).trimEnd()}…`
          : flat || FALLBACK_TOPIC,
      openedAt: p.openedAt,
      originMessageIds: [...bursts.get(p.id)!],
    });
  }
  return { cases, provenIncidentIds: proven, available: failed.size === 0 };
}
