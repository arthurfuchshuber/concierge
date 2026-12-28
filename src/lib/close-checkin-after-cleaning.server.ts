/**
 * FECHAR A ESTADIA DEPOIS DA LIMPEZA (28/12/2026, caso Esther Villar).
 *
 * "Finalizar Limpeza" grava a limpeza (linha de check-out) com a sessão de quem clicou e, em seguida, fecha a linha
 * de check-in da mesma estadia. Esse segundo passo era um `upsert` com `status: "done"`: no Postgres o gatilho
 * BEFORE INSERT dispara ANTES de o banco descobrir que a linha já existe, então a trava
 * `guard_checkin_direct_write` (só quem tem `operation_edit` conclui check-in) recusava o prestador com
 * "Acesso negado" DEPOIS de a limpeza já estar gravada, em todo card sem ficha do hóspede (só reserva).
 *
 * Fechar o check-in aqui é consequência de uma ação já autorizada e gravada com a sessão da pessoa, não uma
 * conclusão de check-in feita por ela: por isso é a rotina do servidor que grava. A linha existente é ATUALIZADA
 * (nunca `upsert`) e o estado só muda quando ainda estava pendente; "não compareceu" nunca é reescrito.
 */
type Row = { id: string; status: string | null };
type Result = { error: { message: string } | null };
type Db = {
  from: (table: "guest_arrival_status") => {
    select: (cols: string) => {
      eq: (col: string, v: string) => {
        or: (f: string) => { limit: (n: number) => Promise<{ data: Row[] | null; error: { message: string } | null }> };
        eq: (col: string, v: string) => { limit: (n: number) => Promise<{ data: Row[] | null; error: { message: string } | null }> };
      };
    };
    update: (patch: Record<string, unknown>) => { eq: (col: string, v: string) => Promise<Result> };
    insert: (row: Record<string, unknown>) => Promise<Result>;
  };
};

export async function closeCheckinAfterCleaning(
  db: unknown,
  stay: { propertyId: string; logId?: string | null; reservationId?: string | null; nowIso: string },
): Promise<void> {
  const { propertyId, logId, reservationId, nowIso } = stay;
  if (!logId && !reservationId) return;
  const table = () => (db as Db).from("guest_arrival_status");
  const base = table().select("id, status").eq("kind", "checkin");
  const found =
    logId && reservationId
      ? await base.or(`log_id.eq.${logId},reservation_id.eq.${reservationId}`).limit(1)
      : reservationId
        ? await base.eq("reservation_id", reservationId).limit(1)
        : await base.eq("log_id", logId!).limit(1);
  if (found.error) throw new Error(found.error.message);
  const row = found.data?.[0];
  if (row) {
    const patch: Record<string, unknown> = { concluded_at: nowIso };
    if (row.status === "pending" || row.status == null) patch["status"] = "done";
    const upd = await table().update(patch).eq("id", row.id);
    if (upd.error) throw new Error(upd.error.message);
    return;
  }
  const body: Record<string, unknown> = { property_id: propertyId, kind: "checkin", status: "done", concluded_at: nowIso };
  if (logId) body["log_id"] = logId;
  if (reservationId) body["reservation_id"] = reservationId;
  const ins = await table().insert(body);
  if (ins.error) throw new Error(ins.error.message);
}
