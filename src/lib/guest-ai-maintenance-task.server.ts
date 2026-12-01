/**
 * MANUTENÇÃO ADIÁVEL · ESCRITA (01/12/2026, pedido do titular). Só servidor; nunca lança.
 *
 * Fica FORA de `src/lib/guest-ai/` de propósito: aquele módulo é somente leitura. A decisão é da política pura
 * `guest-ai/ops/deferred-maintenance.ts`; aqui só se grava, na MESMA tabela das pendências do painel (`tasks`):
 * categoria manutenção, prioridade BAIXA, presa ao checkout desta reserva (`reservation_id` + `due_date` = data da
 * saída) e visível no checklist da limpeza (`show_in_cleaning`). Nada de prestador, push ou texto ao hóspede.
 * Idempotente: mesma reserva + mesmo título pendente ⇒ `exists`; no máximo
 * `DEFERRED_MAINTENANCE_MAX_PER_RESERVATION` pendências da IA por reserva ⇒ `limit_reached`.
 */
import {
  DEFERRED_MAINTENANCE_MAX_PER_RESERVATION,
  DEFERRED_MAINTENANCE_TITLE_PREFIX,
} from "@/lib/guest-ai/ops/deferred-maintenance";
import type {
  DeferredMaintenanceWriteRequest,
  DeferredMaintenanceWriteResult,
} from "@/lib/guest-ai/ops/executor.server";

interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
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
      .like("title", `${DEFERRED_MAINTENANCE_TITLE_PREFIX}%`);
    if (existing.error) return { ok: false, code: "read_failed" };
    const rows = (existing.data ?? []) as Array<{ title: string }>;
    const same = (t: string) => t.trim().toLowerCase() === task.title.trim().toLowerCase();
    if (rows.some((r) => same(r.title))) return { ok: true, status: "exists" };
    if (rows.length >= DEFERRED_MAINTENANCE_MAX_PER_RESERVATION) return { ok: true, status: "limit_reached" };
    const ins = await db.from("tasks").insert({
      account_owner_id: req.accountOwnerId,
      property_id: req.propertyId,
      reservation_id: task.reservationId,
      auto_link_checkout: false,
      title: task.title,
      description: task.description,
      category: "maintenance",
      situation: "maintenance",
      priority: "low",
      due_date: task.dueDate,
      show_in_cleaning: true,
      created_by: null,
    });
    if (ins.error) return { ok: false, code: "insert_failed" };
    return { ok: true, status: "created" };
  } catch {
    return { ok: false, code: "write_failed" };
  }
}
