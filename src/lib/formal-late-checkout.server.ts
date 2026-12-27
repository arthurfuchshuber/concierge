// Leitura da autorização formal de late checkout (R6), à parte da rotina que dá a baixa: a IA do painel só lê e não pode
// alcançar o cliente administrativo daquela rotina. Quem chama passa o cliente.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Db = SupabaseClient<Database>;

/**
 * Resolve `logId`/`reservationId` pro formato que `runAdvanceArrival` espera
 * a partir de um `ArrivalRow`. Mesmo critério de `statusTarget` (em
 * `OperationWorkspace.tsx`): `logId` só é aceito quando é um UUID real de
 * `guide_access_logs` — uma reserva sem formulário do hóspede usa a chave
 * sintética "ical:<reservation_id>" (nome histórico) no lugar de um log de
 * verdade, e nesse caso é o `reservation_id` embutido que deve ser usado.
 */
export function resolveTarget(row: { logId: string; reservationId: string | null }): {
  logId?: string;
  reservationId?: string;
} {
  const logId = /^[0-9a-f-]{36}$/i.test(row.logId) ? row.logId : undefined;
  const reservationId =
    row.reservationId ?? (row.logId.startsWith("ical:") ? row.logId.slice(5) : undefined);
  return { logId, reservationId: reservationId ?? undefined };
}

/** Late checkout formal do card de saída (os três campos da autorização R6). */
export interface FormalLateCheckout {
  time: string | null;
  approvedAt: string | null;
  by: string | null;
}

/**
 * Lê de uma vez as autorizações formais de late checkout (R6) dos imóveis e devolve a busca por card;
 * `null` = a leitura falhou (quem chama não deve agir às cegas). Usado pela baixa automática e pelo aviso
 * de "Check-Out Atrasado", para os dois enxergarem o MESMO corte.
 */
export async function loadFormalLateCheckouts(
  admin: Db,
  propIds: string[],
): Promise<((row: { logId: string; reservationId: string | null }) => FormalLateCheckout | null) | null> {
  const byKey = new Map<string, FormalLateCheckout>();
  if (propIds.length === 0) return () => null;
  const { data, error } = await admin
    .from("guest_arrival_status")
    .select("reservation_id, log_id, late_checkout_time, late_checkout_approved_at, late_checkout_by")
    .eq("kind", "checkout")
    .not("late_checkout_time", "is", null)
    .in("property_id", propIds);
  if (error) return null;
  for (const l of (data ?? []) as Array<{
    reservation_id: string | null;
    log_id: string | null;
    late_checkout_time: string | null;
    late_checkout_approved_at: string | null;
    late_checkout_by: string | null;
  }>) {
    const v = { time: l.late_checkout_time, approvedAt: l.late_checkout_approved_at, by: l.late_checkout_by };
    if (l.reservation_id) byKey.set(`r:${l.reservation_id}`, v);
    if (l.log_id) byKey.set(`l:${l.log_id}`, v);
  }
  return (row) => {
    const t = resolveTarget(row);
    return (
      (t.reservationId ? byKey.get(`r:${t.reservationId}`) : undefined) ??
      (t.logId ? byKey.get(`l:${t.logId}`) : undefined) ??
      null
    );
  };
}
