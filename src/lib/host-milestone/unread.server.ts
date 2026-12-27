/**
 * Registro e releitura da fala da equipe que a IA não conseguiu ler (M7.5.58). Regras em `unread.ts`. Chamado pelo cron
 * `pos-pausa`. A releitura passa pela rotina inteira de novo: reserva, dia e card são lidos na hora, então card já
 * baixado não baixa outra vez. Cada tentativa é reservada no banco ANTES de ler. Eventos sem texto. Nunca lança.
 */
import {
  HOST_READ_CLOSED_EVENT,
  HOST_REREAD_EVENT,
  HOST_UNREAD_EVENT,
  HOST_UNREAD_LOOKBACK_MS,
  planExpired,
  planRereads,
  type MilestoneEvent,
} from "./unread";

/** Leituras por rodada; as demais esperam a rodada seguinte. */
const PER_RUN = 3;
const PAGE = 500;
/** Resultados em que a fala continua sem leitura. */
export const isUnread = (code: string) => code === "reading_unavailable" || code === "failed" || code === "agreement_unread";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function base(
  eventType: string,
  key: string,
  i: {
    conversationId: string;
    messageId: string;
    propertyId: string | null;
    tenantId: string | null;
  },
) {
  const { eventIdOf } = await import("@/lib/audit/events.server");
  return {
    id: eventIdOf(eventType, key),
    tenantId: i.tenantId,
    actorType: "AI_AGENT" as const,
    eventType,
    eventCategory: "CONVERSATION" as const,
    entityType: "property_chat_message",
    entityId: i.messageId,
    source: "guest_ai",
    conversationId: i.conversationId,
    propertyId: i.propertyId,
  };
}

/** Quem é o dono da conversa, para o evento aparecer na conta certa. */
async function ownerOf(
  db: Db,
  conversationId: string,
): Promise<{ propertyId: string | null; tenantId: string | null }> {
  const { data: c } = await db
    .from("property_chat_conversations")
    .select("property_id")
    .eq("id", conversationId)
    .maybeSingle();
  const propertyId = (c?.property_id as string | null) ?? null;
  if (!propertyId) return { propertyId: null, tenantId: null };
  const { data: p } = await db
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();
  return { propertyId, tenantId: (p?.owner_id as string | null) ?? null };
}

/** Guarda a mensagem para releitura. `false` ⇒ não ficou registrada (e isso vai ao log). */
export async function recordUnread(
  db: Db,
  i: { conversationId: string; hostText: string; reason: string },
): Promise<boolean> {
  try {
    const { data } = await db
      .from("property_chat_messages")
      .select("id, content")
      .eq("conversation_id", i.conversationId)
      .eq("role", "assistant")
      .in("sender_type", ["human", "system"])
      .order("created_at", { ascending: false })
      .limit(10);
    const row = ((data ?? []) as Array<{ id: string; content: string | null }>).find(
      (m) => m.content === i.hostText,
    );
    if (!row) throw new Error("mensagem_nao_encontrada");
    const { recordSystemEvent } = await import("@/lib/audit/events.server");
    const own = await ownerOf(db, i.conversationId);
    return await recordSystemEvent(db, {
      ...(await base(HOST_UNREAD_EVENT, row.id, { ...i, ...own, messageId: row.id })),
      severity: "warning",
      result: "pending",
      reason: i.reason,
    });
  } catch (e) {
    console.error(
      "[host-milestone] fala da equipe sem leitura e sem registro",
      i.conversationId,
      e instanceof Error ? e.message : "erro",
    );
    return false;
  }
}

/** Todos os eventos da janela, página por página. Da mais antiga para a mais nova: evento novo não desloca a página. */
async function readEvents(db: Db, sinceIso: string): Promise<MilestoneEvent[]> {
  const all: MilestoneEvent[] = [];
  for (;;) {
    const { data, error } = await db
      .from("ai_system_events")
      .select("event_type, entity_id, conversation_id, created_at")
      .in("event_type", [HOST_UNREAD_EVENT, HOST_REREAD_EVENT, HOST_READ_CLOSED_EVENT])
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(all.length, all.length + PAGE - 1);
    if (error) throw new Error("events_read_failed");
    const page = (data ?? []) as MilestoneEvent[];
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

export interface RereadResult {
  due: number;
  read: number;
  exhausted: number;
}

export async function runHostMilestoneRereads(
  deps: {
    db?: Db;
    now?: () => number;
    process?: (p: {
      conversationId: string;
      hostText: string;
      automated: boolean;
      reread: true;
      messageId?: string;
    }) => Promise<string>;
  } = {},
): Promise<RereadResult> {
  const out: RereadResult = { due: 0, read: 0, exhausted: 0 };
  try {
    const { opsMode } = await import("@/lib/guest-ai/ops/executor.server");
    if (opsMode() === "off") return out;
    const db: Db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const now = (deps.now ?? Date.now)();
    const events = await readEvents(db, new Date(now - HOST_UNREAD_LOOKBACK_MS).toISOString());
    const due = planRereads(events, now);
    out.due = due.length;
    const { claimSystemEvent, recordSystemEvent } = await import("@/lib/audit/events.server");
    const run = deps.process ?? (await import("./host-milestone.server")).processHostMilestone;
    for (const p of planExpired(events, now)) {
      const own = await ownerOf(db, p.conversationId);
      const ids = { conversationId: p.conversationId, messageId: p.messageId, ...own };
      out.exhausted += 1;
      await recordSystemEvent(db, {
        ...(await base(HOST_READ_CLOSED_EVENT, p.messageId, ids)),
        result: "failure",
        severity: "error",
        reason: "prazo_vencido_card_pendente",
        metadata: { attempts: p.attempts },
      });
    }
    for (const p of due.slice(0, PER_RUN)) {
      const own = await ownerOf(db, p.conversationId);
      const ids = { conversationId: p.conversationId, messageId: p.messageId, ...own };
      // a vez é reservada antes: duas execuções ao mesmo tempo nunca leem a mesma tentativa
      if (
        !(await claimSystemEvent(db, {
          ...(await base(HOST_REREAD_EVENT, `${p.messageId}:${p.attempt}`, ids)),
          metadata: { attempt: p.attempt },
        }))
      )
        continue;
      const { data: m, error: readError } = await db
        .from("property_chat_messages")
        .select("content, sender_type")
        .eq("id", p.messageId)
        .maybeSingle();
      const code = readError
        ? "failed"
        : !m?.content
          ? "message_gone"
          : await run({
              conversationId: p.conversationId,
              hostText: String(m.content),
              automated: m.sender_type === "system",
              reread: true,
              messageId: p.messageId,
            });
      if (!isUnread(code)) await (await import("./host-milestone.server")).settleAgreementsOf(p.conversationId);
      if (isUnread(code) && !p.last) continue;
      const exhausted = isUnread(code);
      if (exhausted) out.exhausted += 1;
      else out.read += 1;
      await recordSystemEvent(db, {
        ...(await base(HOST_READ_CLOSED_EVENT, p.messageId, ids)),
        result: exhausted ? "failure" : "success",
        severity: exhausted ? "error" : "info",
        reason: exhausted ? "leitura_esgotada_card_pendente" : code,
        metadata: { attempts: p.attempt },
      });
    }
  } catch (e) {
    console.error("[host-milestone] releitura falhou", e instanceof Error ? e.message : "erro");
  }
  return out;
}
