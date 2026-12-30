/**
 * MANUTENÇÃO ADIÁVEL · ESCRITA (01/12/2026, pedido do titular). Só servidor; nunca lança.
 *
 * Fica FORA de `src/lib/guest-ai/` de propósito: aquele módulo é somente leitura. A decisão é da política pura
 * `guest-ai/ops/deferred-maintenance.ts`; aqui só se grava, na MESMA tabela das pendências do painel (`tasks`):
 * categoria manutenção, prioridade BAIXA, presa ao checkout desta reserva (`reservation_id` + `due_date` = data da
 * saída) e visível no checklist da limpeza (`show_in_cleaning`). Nada de prestador, push ou texto ao hóspede.
 * Idempotente: mesma reserva + mesmo título pendente ⇒ `exists`; no máximo
 * `DEFERRED_MAINTENANCE_MAX_PER_RESERVATION` pendências da IA por reserva ⇒ `limit_reached`.
 * M7.5.107: quem conta ao sair pode chegar depois da limpeza. Aí a pendência é a de hoje (`afterCleaning`), fora do
 * checklist. Sem conseguir ler a limpeza, também: numa limpeza encerrada ninguém a veria.
 */
import {
  DEFERRED_MAINTENANCE_MAX_PER_RESERVATION,
  DEFERRED_MAINTENANCE_NOW_PREFIX,
  DEFERRED_MAINTENANCE_TITLE_PREFIX,
} from "@/lib/guest-ai/ops/deferred-maintenance";
import type {
  DeferredMaintenanceTrace,
  DeferredMaintenanceWriteRequest,
  DeferredMaintenanceWriteResult,
} from "@/lib/guest-ai/ops/executor.server";

interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

const PREFIXES = [DEFERRED_MAINTENANCE_TITLE_PREFIX, DEFERRED_MAINTENANCE_NOW_PREFIX];

/** A limpeza daquela saída já acabou? Sem conseguir ler, responde que sim. */
async function cleaningOver(db: Db, propertyId: string, reservationId: string): Promise<boolean> {
  const { data, error } = await db
    .from("guest_arrival_status")
    .select("concluded_at")
    .eq("property_id", propertyId)
    .eq("reservation_id", reservationId)
    .eq("kind", "checkout");
  if (error || !Array.isArray(data)) return true;
  return (data as Array<{ concluded_at: string | null }>).some((c) => !!c.concluded_at);
}

export async function writeDeferredMaintenanceTask(
  req: DeferredMaintenanceWriteRequest,
  deps: { db?: Db } = {},
): Promise<DeferredMaintenanceWriteResult> {
  try {
    const db =
      deps.db ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db);
    const { task } = req;
    const existing = await db
      .from("tasks")
      .select("id, title")
      .eq("account_owner_id", req.accountOwnerId)
      .eq("property_id", req.propertyId)
      .eq("reservation_id", task.reservationId)
      .eq("status", "pending")
      .like("title", "Verificar no %");
    if (existing.error) return { ok: false, code: "read_failed" };
    const rows = ((existing.data ?? []) as Array<{ title: string }>).filter((r) => PREFIXES.some((p) => r.title.startsWith(p)));
    const titles = [task.title, ...(task.afterCleaning ? [task.afterCleaning.title] : [])].map((t) => t.trim().toLowerCase());
    const same = (t: string) => titles.includes(t.trim().toLowerCase());
    if (rows.some((r) => same(r.title))) return { ok: true, status: "exists" };
    if (rows.length >= DEFERRED_MAINTENANCE_MAX_PER_RESERVATION) return { ok: true, status: "limit_reached" };
    const now = task.afterCleaning && (await cleaningOver(db, req.propertyId, task.reservationId)) ? task.afterCleaning : null;
    const final = now ?? task;
    const ins = await db.from("tasks").insert({
      account_owner_id: req.accountOwnerId,
      property_id: req.propertyId,
      reservation_id: task.reservationId,
      auto_link_checkout: false,
      title: final.title,
      description: final.description,
      category: "maintenance",
      situation: "maintenance",
      priority: "low",
      due_date: final.dueDate,
      show_in_cleaning: !now,
      created_by: null,
    });
    if (ins.error) return { ok: false, code: "insert_failed" };
    return { ok: true, status: "created" };
  } catch {
    return { ok: false, code: "write_failed" };
  }
}

export const DEFERRED_MAINTENANCE_EVENT = "guest_ai.deferred_maintenance";

/** Rastro do que aconteceu com a declaração da IA (M7.5.107). Só códigos: nem o item, nem fala do hóspede. Nunca lança. */
export async function recordDeferredMaintenance(i: DeferredMaintenanceTrace): Promise<void> {
  try {
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await logSystemEvent(supabaseAdmin as never, {
      tenantId: i.tenantId,
      actorType: "AI_AGENT",
      eventType: DEFERRED_MAINTENANCE_EVENT,
      eventCategory: "AI_DECISION",
      entityType: "property_chat_message",
      entityId: i.messageId,
      source: "guest_ai",
      severity: i.outcome === "error" ? "warning" : "info",
      conversationId: i.conversationId,
      propertyId: i.propertyId,
      metadata: { outcome: i.outcome, stay_phase: i.phase, contract_version: 1 },
    });
  } catch {
    /* melhor esforço */
  }
}
