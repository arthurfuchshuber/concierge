/**
 * ESCRITAS DA API v1 (17/12/2026, decisão do titular: a chave age dentro da conta de quem a criou).
 *
 * Nenhuma regra nova mora aqui: cada escrita chama a MESMA função que a tela chama, com as mesmas travas
 * (bloqueio nunca por cima de reserva, só no Modo Full, disponibilidade reenviada aos anúncios e gêmeos).
 * O imóvel vem sempre do que a chave pode ver; registro fora desse corte responde o mesmo 404.
 * Toda escrita vai para a trilha de auditoria com a chave que a fez.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { ApiInputError, ApiNotFoundError, ApiRuleError } from "./handler.server";

type Row = Record<string, unknown>;

const BLOCK_COLUMNS = "id, property_id, checkin_date, checkout_date, raw_summary, updated_at";
const LIGHT_MODE = "Bloqueio de datas só está disponível no Modo Full. No Modo Leve, bloqueie direto na plataforma de hospedagem.";
const NOT_FOUND = "Bloqueio não encontrado.";
const MAX_NOTE = 200;

export function projectBlock(row: Row) {
  return {
    id: String(row["id"]),
    property_id: String(row["property_id"]),
    start: typeof row["checkin_date"] === "string" ? row["checkin_date"] : null,
    end: typeof row["checkout_date"] === "string" ? row["checkout_date"] : null,
    note: typeof row["raw_summary"] === "string" ? row["raw_summary"] : null,
  };
}

export function noteField(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > MAX_NOTE) throw new ApiInputError(`O campo "note" deve ser um texto de até ${MAX_NOTE} caracteres.`);
  return value.trim() || null;
}

/** Bloqueios manuais em vigor nos imóveis da chave que tocam o período. */
export async function readBlocks(db: ApiDb, propertyIds: string[], range: { start: string; end: string }) {
  if (propertyIds.length === 0) return [];
  const { data, error } = await db
    .from("property_reservations")
    .select(BLOCK_COLUMNS)
    .in("property_id", propertyIds)
    .eq("source", "manual")
    .eq("status", "blocked")
    .lt("checkin_date", range.end)
    .gt("checkout_date", range.start)
    .order("checkin_date")
    .order("id")
    .range(0, 999);
  if (error) throw new Error("public-api read failed");
  return ((data ?? []) as Row[]).map(projectBlock);
}

async function blockById(db: ApiDb, id: string, propertyIds: string[]) {
  if (propertyIds.length === 0) throw new ApiNotFoundError(NOT_FOUND);
  const { data, error } = await db
    .from("property_reservations")
    .select(BLOCK_COLUMNS)
    .eq("id", id)
    .in("property_id", propertyIds)
    .eq("source", "manual")
    .eq("status", "blocked")
    .maybeSingle();
  if (error) throw new Error("public-api read failed");
  if (!data) throw new ApiNotFoundError(NOT_FOUND);
  return projectBlock(data as Row);
}

async function requireFullMode(ownerId: string) {
  const { getAccountMode } = await import("@/lib/channex-mode.server");
  if ((await getAccountMode(ownerId)).mode !== "full") throw new ApiRuleError(LIGHT_MODE);
}

/**
 * As funções de bloqueio recusam com uma frase pronta para a pessoa (em português). Só essas viram resposta;
 * qualquer outra falha (banco, rede) segue como erro genérico, sem detalhe interno.
 */
async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    const sentence = /[ãõçáéíóúâêôà]/i.test(msg) || /^[A-ZÀ-Ú].*\.$/.test(msg);
    if (sentence && !/[{}<>_]/.test(msg) && msg.length < 240) throw new ApiRuleError(msg);
    throw e;
  }
}

async function audit(caller: ApiCaller, action: string, recordId: string, extra: Record<string, unknown>) {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("public-api", {
    action,
    user_id: caller.ownerId,
    table_name: "property_reservations",
    record_id: recordId,
    ...extra,
    metadata: { via: "api_key", key_id: caller.keyId, ...((extra["metadata"] as Record<string, unknown> | undefined) ?? {}) },
  });
}

export async function createBlock(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: { propertyId: string; start: string; end: string; note: string | null },
) {
  if (!visible.includes(input.propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  await requireFullMode(caller.ownerId);
  const { createManualBlock } = await import("@/lib/manual-blocks.server");
  const res = await guarded(() =>
    createManualBlock({ propertyId: input.propertyId, from: input.start, to: input.end, note: input.note, userId: caller.ownerId, push: false }),
  );
  await audit(caller, "manual_block_create", res.id, {
    new_data: { propertyId: input.propertyId, from: input.start, to: input.end, note: input.note },
    metadata: { propertyId: input.propertyId, merged: res.merged },
  });
  return { ...(await blockById(db, res.id, [input.propertyId])), merged: res.merged };
}

export async function updateBlock(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  id: string,
  patch: { start?: string; end?: string; note?: string | null },
) {
  const before = await blockById(db, id, visible);
  await requireFullMode(caller.ownerId);
  const start = patch.start ?? before.start;
  const end = patch.end ?? before.end;
  if (!start || !end) throw new ApiInputError('Informe "start" e "end".');
  const note = patch.note === undefined ? before.note : patch.note;
  const { updateManualBlock } = await import("@/lib/manual-blocks.server");
  const res = await guarded(() =>
    updateManualBlock({ id, propertyId: before.property_id, from: start, to: end, note, userId: caller.ownerId, push: false }),
  );
  await audit(caller, "manual_block_update", id, {
    old_data: { from: before.start, to: before.end, note: before.note },
    new_data: { from: start, to: end, note },
    metadata: { propertyId: before.property_id, resultId: res.id, merged: res.merged },
  });
  return { ...(await blockById(db, res.id, [before.property_id])), merged: res.merged };
}

export async function removeBlock(db: ApiDb, caller: ApiCaller, visible: string[], id: string) {
  const before = await blockById(db, id, visible);
  await requireFullMode(caller.ownerId);
  const { removeManualBlock } = await import("@/lib/manual-blocks.server");
  await guarded(() => removeManualBlock({ id, propertyId: before.property_id, userId: caller.ownerId, push: false }));
  await audit(caller, "manual_block_delete", id, {
    old_data: { from: before.start, to: before.end, note: before.note },
    metadata: { propertyId: before.property_id },
  });
  return { id, released: true };
}
