/**
 * FECHAR A ESTADIA DEPOIS DA LIMPEZA (28/12/2026).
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
 *
 * O servidor não passa pelas regras de acesso da pessoa: tudo aqui fica preso ao IMÓVEL da limpeza autorizada. Leitura
 * e gravação filtram por `property_id`, e reserva ou ficha de outro imóvel nunca é vinculada a uma linha nova.
 */
type Row = { id: string; status: string | null };
type DbError = { message: string; code?: string };
type Many = Promise<{ data: Row[] | null; error: DbError | null }>;
type Filter = {
  eq: (col: string, v: string) => Filter;
  or: (f: string) => Filter;
  limit: (n: number) => Many;
  maybeSingle: () => Promise<{ data: { property_id: string } | null; error: DbError | null }>;
};
type Written = Promise<{ error: DbError | null }>;
type Update = Written & { eq: (col: string, v: string) => Update };
type Db = {
  from: (table: "guest_arrival_status" | "property_reservations" | "guide_access_logs") => {
    select: (cols: string) => Filter;
    update: (patch: Record<string, unknown>) => { eq: (col: string, v: string) => Update };
    insert: (row: Record<string, unknown>) => Written;
  };
};

const UNIQUE_VIOLATION = "23505";

export async function closeCheckinAfterCleaning(
  client: unknown,
  stay: { propertyId: string; logId?: string | null; reservationId?: string | null; nowIso: string },
): Promise<void> {
  const db = client as Db;
  const { propertyId, logId, reservationId, nowIso } = stay;
  if (!logId && !reservationId) return;

  /** Fecha a linha de check-in da estadia neste imóvel; `false` = não existe. */
  const closeExisting = async (): Promise<boolean> => {
    const base = db.from("guest_arrival_status").select("id, status").eq("property_id", propertyId).eq("kind", "checkin");
    const found =
      logId && reservationId
        ? await base.or(`log_id.eq.${logId},reservation_id.eq.${reservationId}`).limit(1)
        : reservationId
          ? await base.eq("reservation_id", reservationId).limit(1)
          : await base.eq("log_id", logId!).limit(1);
    if (found.error) throw new Error(found.error.message);
    const row = found.data?.[0];
    if (!row) return false;
    const patch: Record<string, unknown> = { concluded_at: nowIso };
    if (row.status === "pending" || row.status == null) patch["status"] = "done";
    const upd = await db.from("guest_arrival_status").update(patch).eq("id", row.id).eq("property_id", propertyId);
    if (upd.error) throw new Error(upd.error.message);
    return true;
  };

  const belongs = async (table: "property_reservations" | "guide_access_logs", id: string): Promise<boolean> => {
    const { data, error } = await db.from(table).select("property_id").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return data?.property_id === propertyId;
  };

  if (await closeExisting()) return;
  const body: Record<string, unknown> = { property_id: propertyId, kind: "checkin", status: "done", concluded_at: nowIso };
  if (logId && (await belongs("guide_access_logs", logId))) body["log_id"] = logId;
  if (reservationId && (await belongs("property_reservations", reservationId))) body["reservation_id"] = reservationId;
  if (!body["log_id"] && !body["reservation_id"]) return;
  const ins = await db.from("guest_arrival_status").insert(body);
  if (!ins.error) return;
  // Outra pessoa criou a linha no mesmo instante: fecha a que ficou.
  if (ins.error.code === UNIQUE_VIOLATION && (await closeExisting())) return;
  throw new Error(ins.error.message);
}
