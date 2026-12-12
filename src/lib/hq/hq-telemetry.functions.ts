import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  HQ_RELEASE_WINDOW_MS,
  HQ_WINDOW_MS,
  credentialsReleasedAt,
  decisionTopic,
  redactSecrets,
  spDayKey,
  type HqNextRelease,
  type HqPendingDecision,
  type HqSnapshot,
} from "@/lib/hq/hq-telemetry";

/**
 * WORLD HQ · FASE HQ-1 — fotografia da operação de TODAS as contas para a Central de Comando (`/admin/hq`).
 *
 * SOMENTE LEITURA, só administradores do SaaS (`has_role(admin)` ANTES de qualquer leitura); a leitura cruza
 * contas, então usa o cliente administrativo depois da verificação. Lê apenas as tabelas que já existem e já
 * estão no tempo real (`property_chat_messages`, `guest_arrival_status`, `guest_ai_human_decisions`) e o nome do
 * imóvel. Nenhuma escrita, nenhuma migration.
 *
 * Segredos: nenhuma coluna de credencial é selecionada (senha da porta, portão, Wi-Fi); do Cofre saem só ids,
 * horários e o nome do imóvel. O texto da última mensagem do hóspede sai daqui já mascarado (`redactSecrets`).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** Teto de linhas por leitura (contadores do dia inteiro em todas as contas). */
const ROW_CAP = 5000;

async function assertSaasAdmin(supabase: Db, userId: string): Promise<void> {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error)
    throw new Error(
      "Não foi possível conferir seu acesso agora. Tente de novo em alguns segundos.",
    );
  if (!data) throw new Error("Esta área é exclusiva da diretoria da ConciergeIA.");
}

/** Meia-noite de hoje em Brasília (UTC−3, sem horário de verão desde 2019), em ISO UTC. */
function spMidnightIso(nowMs: number): string {
  return `${spDayKey(nowMs)}T03:00:00.000Z`;
}

async function propertyTitles(admin: Db, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return out;
  const { data } = await admin.from("properties").select("id, name").in("id", unique);
  for (const p of (data ?? []) as Array<{ id: string; name: string | null }>)
    if (p.name) out.set(p.id, p.name);
  return out;
}

export const getHqTelemetrySnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<HqSnapshot> => {
    await assertSaasAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as Db;
    const nowMs = Date.now();
    const today = spDayKey(nowMs);
    const fail = (what: string) => new Error(`Não foi possível carregar ${what} agora.`);

    const [msgRes, openRes, doneRes, relRes, nextRes, decRes] = await Promise.all([
      // Concierge: última mensagem de hóspede dos últimos 15 minutos (nunca notas internas).
      admin
        .from("property_chat_messages")
        .select("id, conversation_id, channel, content, created_at")
        .eq("sender_type", "guest")
        .eq("is_internal_note", false)
        .gte("created_at", new Date(nowMs - HQ_WINDOW_MS).toISOString())
        .order("created_at", { ascending: false })
        .limit(1),
      // Despacho: saída confirmada e limpeza ainda não finalizada.
      admin
        .from("guest_arrival_status")
        .select("id")
        .eq("kind", "checkout")
        .eq("status", "done")
        .is("concluded_at", null)
        .limit(ROW_CAP),
      // Despacho: limpezas finalizadas hoje.
      admin
        .from("guest_arrival_status")
        .select("id")
        .eq("kind", "checkout")
        .gte("concluded_at", spMidnightIso(nowMs))
        .limit(ROW_CAP),
      // Cofre: senhas liberadas nas últimas 24 h (só id, tipo e horário).
      admin
        .from("guest_arrival_status")
        .select("id, kind, credentials_released_at")
        .eq("kind", "checkin")
        .gte("credentials_released_at", new Date(nowMs - HQ_RELEASE_WINDOW_MS).toISOString())
        .limit(ROW_CAP),
      // Cofre: próximos check-ins com as senhas ainda guardadas.
      admin
        .from("guest_arrival_status")
        .select("property_id, arrival_date_override, arrival_date_base, arrival_time_override")
        .eq("kind", "checkin")
        .eq("status", "pending")
        .is("credentials_released_at", null)
        .is("concluded_at", null)
        .or(
          `arrival_date_override.gte.${today},and(arrival_date_override.is.null,arrival_date_base.gte.${today})`,
        )
        .limit(500),
      // Governança: decisões de 1 clique ainda abertas.
      admin
        .from("guest_ai_human_decisions")
        .select("id, kind, conversation_id, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(ROW_CAP),
    ]);
    if (msgRes.error) throw fail("as conversas");
    if (openRes.error || doneRes.error) throw fail("as limpezas");
    if (relRes.error || nextRes.error) throw fail("as liberações de senha");
    if (decRes.error) throw fail("as decisões pendentes");

    // Última mensagem: imóvel da conversa e se já houve resposta (IA ou equipe) depois dela.
    let lastGuestMessage: HqSnapshot["lastGuestMessage"] = null;
    const msg = ((msgRes.data ?? []) as Array<Record<string, string | null>>)[0];
    let conversationPropertyId: string | null = null;
    let repliedAt: string | null = null;
    if (msg?.conversation_id && msg.created_at) {
      const [convRes, replyRes] = await Promise.all([
        admin
          .from("property_chat_conversations")
          .select("property_id")
          .eq("id", msg.conversation_id)
          .maybeSingle(),
        admin
          .from("property_chat_messages")
          .select("created_at")
          .eq("conversation_id", msg.conversation_id)
          .in("sender_type", ["ai", "human"])
          .eq("is_internal_note", false)
          .gte("created_at", msg.created_at)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      conversationPropertyId =
        (convRes.data as { property_id?: string } | null)?.property_id ?? null;
      repliedAt = ((replyRes.data ?? []) as Array<{ created_at: string }>)[0]?.created_at ?? null;
    }

    const upcoming = ((nextRes.data ?? []) as Array<Record<string, string | null>>)
      .map((r) => ({
        propertyId: r.property_id ?? "",
        date: r.arrival_date_override ?? r.arrival_date_base ?? "",
        time: r.arrival_time_override ? r.arrival_time_override.slice(0, 5) : null,
      }))
      .filter((r) => r.date >= today)
      .sort((a, b) =>
        a.date === b.date
          ? (a.time ?? "99:99").localeCompare(b.time ?? "99:99")
          : a.date.localeCompare(b.date),
      );
    const next = upcoming[0] ?? null;

    const titles = await propertyTitles(admin, [
      conversationPropertyId ?? "",
      next?.propertyId ?? "",
    ]);

    if (msg?.conversation_id && msg.created_at) {
      lastGuestMessage = {
        conversationId: msg.conversation_id,
        channel: msg.channel ?? null,
        content: redactSecrets(msg.content ?? ""),
        createdAt: msg.created_at,
        propertyTitle: conversationPropertyId ? (titles.get(conversationPropertyId) ?? null) : null,
        repliedAt,
      };
    }

    const nextScheduledRelease: HqNextRelease | null = next
      ? { date: next.date, time: next.time, propertyTitle: titles.get(next.propertyId) ?? null }
      : null;

    const released: HqSnapshot["released"] = [];
    for (const r of (relRes.data ?? []) as Array<Record<string, unknown>>) {
      const at = credentialsReleasedAt(r, nowMs);
      if (at) released.push({ id: String(r.id), releasedAt: at });
    }

    const pendingDecisions: HqPendingDecision[] = (
      (decRes.data ?? []) as Array<Record<string, string | null>>
    ).map((d) => ({
      id: String(d.id),
      topic: decisionTopic(d.kind),
      conversationId: d.conversation_id ?? null,
      createdAt: d.created_at ?? new Date(nowMs).toISOString(),
    }));

    return {
      generatedAt: new Date(nowMs).toISOString(),
      lastGuestMessage,
      openCleaningIds: ((openRes.data ?? []) as Array<{ id: string }>).map((r) => String(r.id)),
      completedTodayIds: ((doneRes.data ?? []) as Array<{ id: string }>).map((r) => String(r.id)),
      released,
      nextScheduledRelease,
      pendingDecisions,
    };
  });
