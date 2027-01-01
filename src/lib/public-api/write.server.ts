/**
 * ESCRITAS DA API v1 (17/12/2026, decisão do titular: a chave age dentro da conta de quem a criou).
 *
 * Nenhuma regra nova mora aqui: cada escrita chama a MESMA função que a tela chama, com as mesmas travas
 * (bloqueio nunca por cima de reserva, só no Modo Full, disponibilidade reenviada aos anúncios e gêmeos;
 * etapas da estadia e limpeza por `runAdvanceArrival`; prestador por `runSetCleaningAssignment`; pendências por
 * `runCreateTask`/`runSetTaskStatus`; Dossiê por `runSavePlaybookRow`/`runSavePlaybookParts`; taxas e regras do
 * anúncio por `runPushListingSettings`; limpeza manual por `runCreateManualCleaning`/`runConcludeManualCleaning`;
 * valor da limpeza por `runSetCleaningPriceOverride`; financeiro do proprietário por
 * `runSaveOwnerLedgerEntry`/`runDeleteOwnerLedgerEntry`). Este arquivo só
 * confere que o registro é da conta e dos imóveis da chave, e o estado mínimo para a ação fazer sentido.
 * O imóvel vem sempre do que a chave pode ver; registro fora desse corte responde o mesmo 404.
 * Toda escrita vai para a trilha de auditoria com a chave que a fez.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { ApiInputError, ApiNotFoundError, ApiRuleError, moneyFieldCents, requireScope, todayIso, enumField, optionalTextField } from "./handler.server";
import { isSecretLabel, listingDraft } from "./listing-fields";
import { cleaningStatusOf, LEDGER_COLUMNS, projectLedgerEntry, projectTask, TASK_COLUMNS, TASK_FINANCE_COLUMNS } from "./projections";
import { apiFieldDef, isProtectedField } from "./property-fields";
import { readListingFields, readPropertyFields } from "./read.server";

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
export async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    const sentence = /[ãõçáéíóúâêôà]/i.test(msg) || /^[A-ZÀ-Ú].*\.$/.test(msg);
    if (sentence && !/[{}<>_]/.test(msg) && msg.length < 240) throw new ApiRuleError(msg);
    throw e;
  }
}

export async function audit(caller: ApiCaller, action: string, recordId: string, extra: Record<string, unknown>, table = "property_reservations"): Promise<boolean> {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  return writeAuditLog("public-api", {
    action,
    user_id: caller.ownerId,
    table_name: table,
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

// ============================== Estadia: check-in, check-out e limpeza ==============================

const CARD_COLUMNS = "id, property_id, reservation_id, log_id, kind, status, done_at, concluded_at, cleaning_type, manual_cleaning_type, manual, assigned_provider_id";
const STAY_NOT_FOUND = "Reserva não encontrada.";
const CLEANING_NOT_FOUND = "Limpeza não encontrada.";
const NO_SHOW = "Esta reserva está marcada como Não Compareceu.";

type Stay = {
  propertyId: string;
  reservationId: string | null;
  checkinDate: string | null;
  checkin: Row | null;
  checkout: Row | null;
  /** Limpeza criada à mão (sem reserva): a chave é o próprio cartão. */
  manual: boolean;
};

async function cardsOf(db: ApiDb, reservationId: string): Promise<Row[]> {
  const { data, error } = await db.from("guest_arrival_status").select(CARD_COLUMNS).eq("reservation_id", reservationId).order("id").range(0, 49);
  if (error) throw new Error("public-api read failed");
  return (data ?? []) as Row[];
}

/** Estadia de uma reserva de hóspede dos imóveis da chave. Bloqueio manual e reserva cancelada não são estadia. */
async function stayOfReservation(db: ApiDb, visible: string[], reservationId: string, notFound = STAY_NOT_FOUND): Promise<Stay> {
  if (visible.length === 0) throw new ApiNotFoundError(notFound);
  const { data, error } = await db
    .from("property_reservations")
    .select("id, property_id, status, source, checkin_date, checkout_date")
    .eq("id", reservationId)
    .in("property_id", visible)
    .in("source", ["airbnb", "channex"])
    .maybeSingle();
  if (error) throw new Error("public-api read failed");
  const res = data as Row | null;
  if (!res) throw new ApiNotFoundError(notFound);
  if (res["status"] !== "confirmed") throw new ApiRuleError("Esta reserva está cancelada.");
  const cards = await cardsOf(db, reservationId);
  return {
    propertyId: String(res["property_id"]),
    reservationId,
    checkinDate: typeof res["checkin_date"] === "string" ? res["checkin_date"] : null,
    checkin: cards.find((c) => c["kind"] === "checkin") ?? null,
    checkout: cards.find((c) => c["kind"] === "checkout" && c["manual"] !== true) ?? null,
    manual: false,
  };
}

/** A limpeza pode ser apontada pela reserva (`reservation_id`) ou pelo cartão (`cleaning_id`, o `id` de `/cleanings`). */
async function stayOfCleaning(db: ApiDb, visible: string[], ref: { reservationId: string | null; cleaningId: string | null }): Promise<Stay> {
  if (ref.reservationId) return stayOfReservation(db, visible, ref.reservationId, CLEANING_NOT_FOUND);
  if (!ref.cleaningId) throw new ApiInputError('Informe "reservation_id" ou "cleaning_id".');
  if (visible.length === 0) throw new ApiNotFoundError(CLEANING_NOT_FOUND);
  const { data, error } = await db.from("guest_arrival_status").select(CARD_COLUMNS).eq("id", ref.cleaningId).eq("kind", "checkout").in("property_id", visible).maybeSingle();
  if (error) throw new Error("public-api read failed");
  const card = data as Row | null;
  if (!card) throw new ApiNotFoundError(CLEANING_NOT_FOUND);
  if (card["manual"] !== true && typeof card["reservation_id"] === "string") return stayOfReservation(db, visible, card["reservation_id"], CLEANING_NOT_FOUND);
  if (card["manual"] !== true) throw new ApiNotFoundError(CLEANING_NOT_FOUND);
  return { propertyId: String(card["property_id"]), reservationId: null, checkinDate: null, checkin: null, checkout: card, manual: true };
}

const stageDone = (card: Row | null) => !!card && (card["status"] === "done" || card["done_at"] != null);

function stayKeys(stay: Stay, card: Row | null) {
  const logId = typeof card?.["log_id"] === "string" ? card["log_id"] : null;
  return { reservationId: stay.reservationId as string, ...(logId ? { logId } : {}) };
}

async function advance(db: ApiDb, input: Record<string, unknown>) {
  const { runAdvanceArrival } = await import("@/lib/dashboard.functions");
  return guarded(() => runAdvanceArrival(db as never, input as never, { byUserId: null, origin: "api" }));
}

export const STAY_METHODS = ["manual", "operator", "facial", "document", "pin", "sensor", "api"] as const;
export const STAY_CONFIDENCES = ["confirmed", "estimated", "unverified"] as const;
export const EVIDENCE_NOTE_MAX = 500;
export const EVIDENCE_URL_MAX = 1000;
/** Quem afirma é o integrador dono da chave: o sistema registra a declaração, não a verifica. */
export const EVIDENCE_SOURCE = "declared_by_api_key";

export type StayEvidence = {
  method: (typeof STAY_METHODS)[number] | null;
  confidence: (typeof STAY_CONFIDENCES)[number] | null;
  evidence_note: string | null;
  evidence_url: string | null;
};

/** Só o destino de arquivo de REGISTRO do `POST /files`: `<imóvel>/api/<id>.<ext>`. Anexo de conversa não é evidência. */
const STORAGE_PATH = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/api\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|mp4|mov|webm|m4a|mp3|ogg|pdf)$/i;

/**
 * Campos opcionais do check-in e do check-out. Sem padrão: o que não veio fica `null` ("não informado"), nunca
 * "confirmado". Nenhum campo informado = `null`. O endereço não é acessado pelo sistema.
 */
export function stayEvidenceFields(body: Record<string, unknown>): StayEvidence | null {
  const optional = <T>(name: string, read: (value: unknown) => T): T | null => (body[name] == null || body[name] === "" ? null : read(body[name]));
  const evidence: StayEvidence = {
    method: optional("method", (v) => enumField(v, "method", STAY_METHODS)),
    confidence: optional("confidence", (v) => enumField(v, "confidence", STAY_CONFIDENCES)),
    evidence_note: optionalTextField(body["evidence_note"], "evidence_note", EVIDENCE_NOTE_MAX),
    evidence_url: optionalTextField(body["evidence_url"], "evidence_url", EVIDENCE_URL_MAX),
  };
  const url = evidence.evidence_url;
  if (url !== null && !isHttpsUrl(url) && !STORAGE_PATH.test(url)) throw new ApiInputError(EVIDENCE_URL_ERROR);
  return Object.values(evidence).some((v) => v !== null) ? evidence : null;
}

const EVIDENCE_URL_ERROR = 'O campo "evidence_url" aceita um endereço https sem usuário e senha, ou o caminho que o POST /files (purpose "record") devolveu para o mesmo imóvel.';

function isHttpsUrl(value: string): boolean {
  if (!/^https:\/\/[^\s]+$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    /* silent — not a URL, the caller tries it as a storage path */
    return false;
  }
}

export type FileExists = (bucket: string, folder: string, name: string) => Promise<boolean>;

const storageFileExists: FileExists = async (bucket, folder, name) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(bucket).list(folder, { search: name, limit: 10 });
  if (error) throw new Error("public-api read failed");
  return (data ?? []).some((file) => file.name === name);
};

/** Caminho de arquivo: do imóvel da própria reserva e realmente enviado; conferido antes de confirmar a etapa. */
async function assertEvidenceFile(evidence: StayEvidence | null, propertyId: string, exists: FileExists): Promise<void> {
  const url = evidence?.evidence_url;
  if (!url || isHttpsUrl(url)) return;
  const name = url.slice(url.lastIndexOf("/") + 1);
  if (!url.startsWith(`${propertyId}/api/`) || !(await exists("reservation-records", `${propertyId}/api`, name))) throw new ApiInputError(EVIDENCE_URL_ERROR);
}

/** Confirma o check-in ou o check-out do hóspede pela MESMA rotina da tela (travas, avisos e idempotência dela). */
export async function confirmStayStep(db: ApiDb, caller: ApiCaller, visible: string[], reservationId: string, step: "checkin" | "checkout", evidence: StayEvidence | null = null, fileExists: FileExists = storageFileExists) {
  const stay = await stayOfReservation(db, visible, reservationId);
  if (stay.checkin?.["status"] === "no_show") throw new ApiRuleError(NO_SHOW);
  if (!stay.checkinDate || todayIso() < stay.checkinDate) {
    throw new ApiRuleError(step === "checkin" ? "O check-in só pode ser confirmado a partir da data de entrada." : "O check-out só pode ser confirmado depois que a estadia começa.");
  }
  const card = step === "checkin" ? stay.checkin : stay.checkout;
  let alreadyDone = stageDone(card);
  // Só a confirmação nova grava a declaração: etapa já concluída nunca recebe nem troca evidência.
  let recorded = false;
  const declared = evidence ? { ...evidence, evidence_source: EVIDENCE_SOURCE } : {};
  if (!alreadyDone) await assertEvidenceFile(evidence, stay.propertyId, fileExists);
  if (!alreadyDone) {
    const res = (await advance(db, { ...stayKeys(stay, card ?? stay.checkin), from: step === "checkin" ? "checkin" : "stay" })) as { alreadyDone?: boolean };
    alreadyDone = res.alreadyDone === true;
    if (!alreadyDone) {
      await audit(caller, step === "checkin" ? "stay_checkin_confirm" : "stay_checkout_confirm", reservationId, { metadata: { propertyId: stay.propertyId, ...declared } }, "guest_arrival_status").then(
        (written) => (recorded = written && evidence !== null),
      );
    }
  }
  const after = await stayOfReservation(db, visible, reservationId);
  return {
    reservation_id: reservationId,
    property_id: stay.propertyId,
    checkin_confirmed: stageDone(after.checkin),
    checkout_confirmed: stageDone(after.checkout),
    already_done: alreadyDone,
    evidence_recorded: recorded,
    evidence: recorded ? { ...evidence!, source: EVIDENCE_SOURCE } : null,
  };
}

function cleaningSummary(stay: Stay, alreadyDone: boolean) {
  const card = stay.checkout;
  const status = cleaningStatusOf(card);
  return {
    id: card ? String(card["id"]) : null,
    reservation_id: stay.reservationId,
    property_id: stay.propertyId,
    status,
    cleaning_type: card ? ((card["cleaning_type"] as string | null) ?? (card["manual_cleaning_type"] as string | null) ?? null) : null,
    completed_at: status === "done" || status === "not_performed" ? ((card?.["concluded_at"] as string | null) ?? null) : null,
    assigned_provider_id: (card?.["assigned_provider_id"] as string | null) ?? null,
    already_done: alreadyDone,
  };
}

/**
 * "Finalizar Limpeza" (`performed: true`, com o tipo) ou "Limpeza não será realizada" (`performed: false`), pela
 * rotina da tela: o valor da limpeza é o do imóvel naquele momento e vai para o prestador vinculado, como no painel.
 * Só vale para limpeza que já está na fila (saída confirmada).
 */
export async function completeCleaning(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: { reservationId: string | null; cleaningId: string | null; cleaningType: "normal" | "completa"; performed: boolean },
) {
  const stay = await stayOfCleaning(db, visible, input);
  if (stay.manual) {
    // Limpeza criada à mão: tipo e valor foram combinados na criação; conclui pela rotina própria da tela.
    if (stay.checkout?.["concluded_at"] != null) return cleaningSummary(stay, true);
    const { runConcludeManualCleaning } = await import("@/lib/manual-cleaning.functions");
    await guarded(() => runConcludeManualCleaning({ statusId: String(stay.checkout?.["id"]), ...(input.performed ? {} : { skip: true }) }, { supabase: db, userId: caller.ownerId, doneBy: null }));
    await audit(caller, input.performed ? "cleaning_complete" : "cleaning_skip", String(stay.checkout?.["id"]), { new_data: { performed: input.performed, manual: true }, metadata: { propertyId: stay.propertyId } }, "guest_arrival_status");
    return cleaningSummary(await stayOfCleaning(db, visible, input), false);
  }
  if (stay.checkin?.["status"] === "no_show") throw new ApiRuleError(NO_SHOW);
  if (stay.checkout?.["concluded_at"] != null) return cleaningSummary(stay, true);
  if (!stageDone(stay.checkout)) {
    throw new ApiRuleError("A saída desta reserva ainda não foi confirmada. A limpeza só pode ser concluída depois do check-out.");
  }
  const res = (await advance(db, {
    ...stayKeys(stay, stay.checkout),
    from: "cleaning",
    ...(input.performed ? { cleaningType: input.cleaningType } : { skipCleaning: true }),
  })) as { alreadyDone?: boolean };
  if (res.alreadyDone !== true) {
    await audit(
      caller,
      input.performed ? "cleaning_complete" : "cleaning_skip",
      String(stay.checkout?.["id"]),
      { new_data: input.performed ? { cleaningType: input.cleaningType } : { performed: false }, metadata: { propertyId: stay.propertyId, reservationId: stay.reservationId } },
      "guest_arrival_status",
    );
  }
  return cleaningSummary(await stayOfCleaning(db, visible, input), res.alreadyDone === true);
}

/** Direciona a limpeza a um prestador da conta, ou retira o direcionamento (`providerId: null`), pela rotina da tela. */
export async function assignCleaning(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: { reservationId: string | null; cleaningId: string | null; providerId: string | null },
) {
  const stay = await stayOfCleaning(db, visible, input);
  if (stay.checkin?.["status"] === "no_show") throw new ApiRuleError(NO_SHOW);
  const { runSetCleaningAssignment } = await import("@/lib/cleaning-assign.functions");
  const target = stay.manual
    ? { statusId: String(stay.checkout?.["id"]) }
    : { reservationId: stay.reservationId, logId: typeof stay.checkout?.["log_id"] === "string" ? stay.checkout["log_id"] : null };
  await guarded(() =>
    runSetCleaningAssignment({ propertyId: stay.propertyId, providerId: input.providerId, ...target }, { supabase: db as never, userId: caller.ownerId }),
  );
  await audit(
    caller,
    "cleaning_assign_provider",
    String(stay.checkout?.["id"] ?? stay.reservationId),
    { new_data: { providerId: input.providerId }, metadata: { propertyId: stay.propertyId, reservationId: stay.reservationId } },
    "guest_arrival_status",
  );
  return cleaningSummary(await stayOfCleaning(db, visible, input), false);
}

// ============================== Pendências ==============================

const TASK_NOT_FOUND = "Pendência não encontrada.";
export const TASK_CATEGORIES = ["maintenance", "financial", "guest_request", "purchase", "inspection", "cleaning", "other"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;

/** Pendência da conta da chave, ligada a um imóvel que a chave vê. Qualquer outra responde o mesmo 404. */
async function taskById(db: ApiDb, caller: ApiCaller, visible: string[], id: string, finance: boolean) {
  if (visible.length === 0) throw new ApiNotFoundError(TASK_NOT_FOUND);
  const columns = finance ? `${TASK_COLUMNS}, ${TASK_FINANCE_COLUMNS}` : TASK_COLUMNS;
  const { data, error } = await db.from("tasks").select(columns).eq("id", id).eq("account_owner_id", caller.ownerId).in("property_id", visible).maybeSingle();
  if (error) throw new Error("public-api read failed");
  if (!data) throw new ApiNotFoundError(TASK_NOT_FOUND);
  return projectTask(data as Row, { finance });
}

export async function createTaskViaKey(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: {
    propertyId: string;
    title: string;
    description: string | null;
    category: (typeof TASK_CATEGORIES)[number];
    priority: (typeof TASK_PRIORITIES)[number];
    dueDate: string | null;
    showInCleaning?: boolean;
  },
) {
  if (!visible.includes(input.propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  const { runCreateTask } = await import("@/lib/tasks.functions");
  const res = await guarded(() => runCreateTask({ ownerId: caller.ownerId, ...input }, { supabase: db, userId: caller.ownerId }));
  await audit(
    caller,
    "task_create",
    res.id,
    { new_data: { title: input.title, category: input.category, priority: input.priority, dueDate: input.dueDate }, metadata: { propertyId: input.propertyId } },
    "tasks",
  );
  return taskById(db, caller, visible, res.id, caller.scopes.includes("finance:read"));
}

/** Conclui, reabre ou cancela. O gasto (`amount_spent`, em reais) só é aceito com `finance:write`. */
export async function updateTaskViaKey(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  id: string,
  patch: { status: "pending" | "done" | "canceled"; resolutionNote?: string | null; amountSpent?: unknown },
) {
  const finance = caller.scopes.includes("finance:read");
  const before = await taskById(db, caller, visible, id, false);
  let amountSpentCents: number | undefined;
  if (patch.amountSpent !== undefined) {
    requireScope(caller, "finance:write");
    amountSpentCents = moneyFieldCents(patch.amountSpent, "amount_spent");
  }
  const { runSetTaskStatus } = await import("@/lib/tasks.functions");
  await guarded(() =>
    runSetTaskStatus(
      {
        taskId: id,
        status: patch.status,
        ...(patch.resolutionNote !== undefined ? { resolutionNote: patch.resolutionNote } : {}),
        ...(amountSpentCents !== undefined ? { amountSpentCents } : {}),
      },
      { supabase: db, userId: caller.ownerId },
    ),
  );
  await audit(
    caller,
    "task_status",
    id,
    { old_data: { status: before.status }, new_data: { status: patch.status, amountChanged: amountSpentCents !== undefined }, metadata: { propertyId: before.property_id } },
    "tasks",
  );
  return taskById(db, caller, visible, id, finance);
}

// ============================== Dados do imóvel (Dossiê) ==============================

const PROTECTED_FIELD = "Senhas, códigos e dados de acesso do imóvel não são alterados pela API por aqui: use /properties/{id}/access, com a permissão Alterar Acessos.";
const SECRET_ROW = "Senhas, códigos e dados de acesso do imóvel não são alterados pela API em linhas criadas à mão.";
const MAX_FIELD_TEXT = 8000;

function textValue(value: unknown, valueType: "text" | "bool" | "int" | undefined): string {
  if (valueType === "bool") {
    if (typeof value !== "boolean") throw new ApiInputError('O campo "value" deve ser true ou false.');
    return value ? "true" : "false";
  }
  if (valueType === "int") {
    if (value == null || value === "") return "";
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 999) throw new ApiInputError('O campo "value" deve ser um número inteiro de 0 a 999.');
    return String(value);
  }
  if (value == null) return "";
  if (typeof value !== "string" || value.length > MAX_FIELD_TEXT) throw new ApiInputError(`O campo "value" deve ser um texto de até ${MAX_FIELD_TEXT} caracteres.`);
  return value;
}

/**
 * Altera UM campo do Dossiê pela rotina do próprio Dossiê (que também envia ao Airbnb o que é dos dois lados,
 * como os horários de check-in e check-out). Campo de acesso é recusado; valor em dinheiro exige `finance:write`.
 */
export async function updatePropertyField(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  propertyId: string,
  input: { field: unknown; value?: unknown; parts?: unknown; dryRun?: boolean },
) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (typeof input.field !== "string" || !input.field) throw new ApiInputError('Informe o campo em "field".');
  const ctx = { supabase: db, userId: caller.ownerId };
  const finance = caller.scopes.includes("finance:read");
  // Campo do anúncio (taxa, regra, campo que o Airbnb passou a expor): vale o que o anúncio tem AGORA.
  const listing = (await readListingFields(db, propertyId)).find((l) => l.field === input.field);
  if (listing) {
    if (!listing.editable) throw new ApiRuleError("Este anúncio não está conectado para receber alterações agora.");
    if (input.value === undefined) throw new ApiInputError('Informe o novo valor em "value".');
    if (listing.money) requireScope(caller, "finance:write");
    let draft: string;
    try {
      draft = listingDraft(listing, input.value);
    } catch (e) {
      throw new ApiInputError(e instanceof Error ? e.message : 'O campo "value" é inválido.');
    }
    const rowId = `f:${listing.field}`;
    if (listing.kind === "list") {
      if (input.dryRun) throw new ApiRuleError("A simulação não está disponível para as tarefas de check-out.");
      const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
      await guarded(() => runSavePlaybookRow({ propertyId, rowId, value: draft }, ctx));
    } else {
      const { listingFieldPatch } = await import("@/lib/playbook-listing-fields");
      const patch = await guarded(async () => listingFieldPatch(rowId, draft));
      const { runPushListingSettings } = await import("@/lib/listing-writeback.functions");
      const res = await guarded(() => runPushListingSettings({ propertyId, patch, ...(input.dryRun ? { dryRun: true } : {}) }, ctx, "api"));
      if (!res.ok) throw new ApiRuleError(res.errors[0] ?? "O Airbnb não aceitou a alteração.");
      if (input.dryRun) return { ...listing, dry_run: true, would_send: res.errors.length === 0 };
    }
    await audit(caller, "listing_field_update", propertyId, { metadata: { propertyId, field: listing.field } }, "property_listing_raw_data");
    const [after] = await readPropertyFields(db, propertyId, finance, listing.field);
    return { ...(after ?? listing), airbnb: { sent: true, errors: [] as string[] } };
  }
  if (input.dryRun) throw new ApiRuleError("A simulação só existe para campos do anúncio.");
  // Linha criada à mão ou pergunta frequente: só as que a leitura oferece (as de acesso ficam de fora).
  if (/^(custom|faq):/.test(input.field)) {
    const [manual] = (await readPropertyFields(db, propertyId, finance, input.field)).filter((f) => f.field === input.field);
    if (!manual) throw new ApiInputError(`O campo "${input.field}" não existe ou não pode ser alterado pela API.`);
    if (input.value === undefined) throw new ApiInputError('Informe o novo valor em "value".');
    const value = textValue(input.value, "text");
    const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
    await guarded(() => runSavePlaybookRow({ propertyId, rowId: input.field as string, value }, ctx));
    await audit(caller, "property_field_update", propertyId, { metadata: { propertyId, field: input.field, changed: [input.field] } }, "properties");
    const [after] = await readPropertyFields(db, propertyId, finance, input.field);
    return after;
  }
  const def = apiFieldDef(input.field);
  if (!def) {
    if (isProtectedField(input.field)) throw new ApiRuleError(PROTECTED_FIELD);
    throw new ApiInputError(`O campo "${input.field}" não existe ou não pode ser alterado pela API.`);
  }
  const rowId = `f:${def.key}`;
  let airbnb: { ok: boolean; errors: string[] } | undefined;
  let changed: string[] = [def.key];

  if (def.kind === "parts") {
    const sent = input.parts;
    if (!sent || typeof sent !== "object" || Array.isArray(sent) || Object.keys(sent).length === 0) throw new ApiInputError('Informe as partes do campo em "parts".');
    const parts = def.parts ?? [];
    const { data: prop, error } = await db.from("properties").select(["id", ...parts.map((p) => p.column)].join(", ")).eq("id", propertyId).maybeSingle();
    if (error || !prop) throw new Error("public-api read failed");
    const { partsFromProperty } = await import("@/lib/playbook-parts");
    // As partes não enviadas ficam como estão: a rotina do Dossiê grava todas de uma vez.
    const values = partsFromProperty(def.key, prop as Row);
    changed = [];
    for (const [id, raw] of Object.entries(sent as Record<string, unknown>)) {
      const part = parts.find((p) => p.id === id);
      if (!part) throw new ApiInputError(`A parte "${id}" não existe neste campo.`);
      if (part.kind === "money") {
        requireScope(caller, "finance:write");
        values[id] = raw == null ? "" : String(moneyFieldCents(raw, id));
      } else if (part.kind === "bool") {
        if (typeof raw !== "boolean") throw new ApiInputError(`A parte "${id}" deve ser true ou false.`);
        values[id] = raw ? "true" : "false";
      } else if (part.kind === "duration") {
        if (raw != null && (typeof raw !== "number" || !Number.isInteger(raw))) throw new ApiInputError(`A parte "${id}" deve ser a duração em minutos.`);
        values[id] = raw == null ? "" : String(raw);
      } else {
        if (raw != null && (typeof raw !== "string" || raw.length > 60)) throw new ApiInputError(`A parte "${id}" deve ser um texto de até 60 caracteres.`);
        values[id] = raw == null ? "" : (raw as string);
      }
      changed.push(id);
    }
    const { runSavePlaybookParts } = await import("@/lib/playbook.functions");
    airbnb = (await guarded(() => runSavePlaybookParts({ propertyId, rowId, parts: values }, ctx))).airbnb;
  } else {
    if (input.value === undefined) throw new ApiInputError('Informe o novo valor em "value".');
    const value = textValue(input.value, def.kind === "list" ? "text" : def.valueType);
    const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
    await guarded(() => runSavePlaybookRow({ propertyId, rowId, value }, ctx));
  }
  // Trilha só com o NOME do que mudou, nunca o conteúdo.
  await audit(caller, "property_field_update", propertyId, { metadata: { propertyId, field: def.key, changed } }, "properties");
  const [field] = await readPropertyFields(db, propertyId, caller.scopes.includes("finance:read"), def.key);
  return { ...field, ...(airbnb ? { airbnb: { sent: airbnb.ok, errors: airbnb.errors } } : {}) };
}

/** Cria uma linha nova no Dossiê do imóvel (rotina "Adicionar campo" da tela). Nome de dado de acesso é recusado. */
export async function addPropertyField(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  propertyId: string,
  input: { label: string; value: string; section: number; audience: "G" | "P" | "I" },
) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (isSecretLabel(input.label)) throw new ApiRuleError(SECRET_ROW);
  const { runAddPlaybookRow } = await import("@/lib/playbook.functions");
  const res = await guarded(() => runAddPlaybookRow({ propertyId, ...input }, { supabase: db, userId: caller.ownerId }));
  await audit(caller, "property_field_create", propertyId, { metadata: { propertyId, field: res.rowId } }, "properties");
  const [field] = await readPropertyFields(db, propertyId, caller.scopes.includes("finance:read"), res.rowId);
  return field ?? { field: res.rowId, label: input.label, section: input.section, type: "custom", value: input.value.trim() || null };
}

/** Exclui uma linha criada à mão ou limpa um campo manual do Dossiê (rotina "Excluir" da tela). Nunca o que vem do anúncio. */
export async function removePropertyField(db: ApiDb, caller: ApiCaller, visible: string[], propertyId: string, field: unknown) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (typeof field !== "string" || !field) throw new ApiInputError('Informe o campo em "field".');
  const offered = (await readPropertyFields(db, propertyId, false, field)).find((f) => f.field === field);
  if (!offered) {
    if (isProtectedField(field)) throw new ApiRuleError(PROTECTED_FIELD);
    throw new ApiInputError(`O campo "${field}" não existe ou não pode ser alterado pela API.`);
  }
  if (offered.type === "listing") throw new ApiRuleError("Campo do anúncio não é excluído: altere o valor.");
  const rowId = /^(custom|faq):/.test(field) ? field : `f:${field}`;
  const { runDeletePlaybookRow } = await import("@/lib/playbook.functions");
  await guarded(() => runDeletePlaybookRow({ propertyId, rowId }, { supabase: db, userId: caller.ownerId }));
  await audit(caller, "property_field_delete", propertyId, { metadata: { propertyId, field } }, "properties");
  return { field, removed: true };
}

// ============================== Limpeza manual e valor da limpeza ==============================

/**
 * Cria uma limpeza manual pela rotina da tela ("Nova limpeza"). Sem `price`, vale o valor cadastrado no imóvel
 * para o tipo; informar `price` (ou substituir uma limpeza existente) é mexer em valor: exige `finance:write`.
 */
export async function createManualCleaningViaKey(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: {
    propertyId: string;
    providerId: string;
    date: string;
    cleaningType: "normal" | "completa";
    price?: unknown;
    note: string | null;
    reservationId: string | null;
    onConflict: "ask" | "add" | "replace";
  },
) {
  if (!visible.includes(input.propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  let cents: number;
  if (input.price !== undefined) {
    requireScope(caller, "finance:write");
    cents = moneyFieldCents(input.price, "price");
  } else {
    const { data, error } = await db.from("properties").select("id, cleaning_price_normal_cents, cleaning_price_full_cents").eq("id", input.propertyId).maybeSingle();
    if (error || !data) throw new Error("public-api read failed");
    const standard = (data as Row)[input.cleaningType === "completa" ? "cleaning_price_full_cents" : "cleaning_price_normal_cents"];
    if (typeof standard !== "number") throw new ApiRuleError('Este imóvel não tem valor de limpeza cadastrado para este tipo. Informe "price".');
    cents = standard;
  }
  if (input.onConflict === "replace") requireScope(caller, "finance:write");
  const { runCreateManualCleaning } = await import("@/lib/manual-cleaning.functions");
  const res = await guarded(() =>
    runCreateManualCleaning(
      { ownerId: caller.ownerId, propertyId: input.propertyId, reservationId: input.reservationId, providerId: input.providerId, date: input.date, cleaningType: input.cleaningType, cents, note: input.note, onConflict: input.onConflict },
      { supabase: db, userId: caller.ownerId },
    ),
  );
  if (!res.ok) throw new ApiRuleError('Esta reserva já tem limpeza. Envie "on_conflict": "add" para somar outra ou "replace" para substituir.');
  if (!res.id) throw new Error("public-api write failed");
  await audit(caller, res.mode === "replaced" ? "manual_cleaning_replace" : "manual_cleaning_create", res.id, { new_data: { date: input.date, cleaningType: input.cleaningType, providerId: input.providerId, priceInformed: input.price !== undefined }, metadata: { propertyId: input.propertyId, reservationId: input.reservationId } }, "guest_arrival_status");
  return { ...cleaningSummary(await stayOfCleaning(db, visible, { reservationId: null, cleaningId: res.id }), false), mode: res.mode, scheduled_for: res.scheduledFor };
}

/** "Ajustar valor desta limpeza", pela rotina da tela: vale só para aquela limpeza, nunca muda o valor do imóvel. */
export async function setCleaningPrice(
  db: ApiDb,
  caller: ApiCaller,
  visible: string[],
  input: { reservationId: string | null; cleaningId: string | null; price: unknown; reason: string | null },
) {
  const cents = moneyFieldCents(input.price, "price");
  const stay = await stayOfCleaning(db, visible, input);
  if (stay.checkin?.["status"] === "no_show") throw new ApiRuleError(NO_SHOW);
  const statusId = stay.checkout ? String(stay.checkout["id"]) : null;
  if (!statusId) throw new ApiRuleError("Esta limpeza ainda não está na fila.");
  const { runSetCleaningPriceOverride } = await import("@/lib/cleaning-price.functions");
  await guarded(() => runSetCleaningPriceOverride({ statusId, cents, reason: input.reason }, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, "cleaning_price_override", statusId, { new_data: { cents }, metadata: { propertyId: stay.propertyId, reservationId: stay.reservationId } }, "guest_arrival_status");
  return { ...cleaningSummary(await stayOfCleaning(db, visible, input), false), provider_price: cents / 100 };
}

// ============================== Financeiro do proprietário ==============================

const ENTRY_NOT_FOUND = "Lançamento não encontrado.";
export const LEDGER_DIRECTIONS = ["receivable", "payable"] as const;

/** Lançamento da conta da chave; chave restrita a imóveis só alcança os lançamentos desses imóveis. */
async function ledgerEntryById(db: ApiDb, caller: ApiCaller, visible: string[], id: string) {
  const { data, error } = await db.from("owner_ledger_entries").select(LEDGER_COLUMNS).eq("id", id).eq("account_owner_id", caller.ownerId).maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  if (!row) throw new ApiNotFoundError(ENTRY_NOT_FOUND);
  if (caller.propertyIds !== null && !(typeof row["property_id"] === "string" && visible.includes(row["property_id"]))) throw new ApiNotFoundError(ENTRY_NOT_FOUND);
  return projectLedgerEntry(row);
}

function requireLedgerProperty(caller: ApiCaller, visible: string[], propertyId: string | null) {
  if (propertyId && !visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (!propertyId && caller.propertyIds !== null) throw new ApiRuleError('Esta chave é restrita a imóveis: informe "property_id".');
}

export type LedgerInput = { ownerId: string; direction: (typeof LEDGER_DIRECTIONS)[number]; description: string; amount: number; dueDate: string; propertyId: string | null; paid: boolean };

/** Cria um lançamento a receber ou a pagar pela rotina da Ficha do Proprietário. */
export async function createLedgerEntry(db: ApiDb, caller: ApiCaller, visible: string[], input: LedgerInput) {
  requireLedgerProperty(caller, visible, input.propertyId);
  const { runSaveOwnerLedgerEntry } = await import("@/lib/owner-finance.functions");
  const res = await guarded(() => runSaveOwnerLedgerEntry({ ...input, accountOwnerId: caller.ownerId }, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, "owner_ledger_entry_create", res.id, { new_data: { direction: input.direction, amount: input.amount, dueDate: input.dueDate, paid: input.paid }, metadata: { stakeholder_id: input.ownerId, propertyId: input.propertyId } }, "owner_ledger_entries");
  return ledgerEntryById(db, caller, visible, res.id);
}

/** Altera o lançamento (o que não for enviado fica como está) ou marca como pago, pela rotina da tela. */
export async function updateLedgerEntry(db: ApiDb, caller: ApiCaller, visible: string[], id: string, patch: Partial<Omit<LedgerInput, "ownerId">>) {
  const before = await ledgerEntryById(db, caller, visible, id);
  if (!before.owner_id || !before.due_date || before.amount == null) throw new ApiNotFoundError(ENTRY_NOT_FOUND);
  const propertyId = patch.propertyId === undefined ? before.property_id : patch.propertyId;
  requireLedgerProperty(caller, visible, propertyId);
  const next = {
    id,
    ownerId: before.owner_id,
    accountOwnerId: caller.ownerId,
    direction: patch.direction ?? before.direction,
    description: patch.description ?? before.description ?? "",
    amount: patch.amount ?? before.amount,
    dueDate: patch.dueDate ?? before.due_date,
    propertyId,
    paid: patch.paid ?? before.paid,
  };
  const { runSaveOwnerLedgerEntry } = await import("@/lib/owner-finance.functions");
  await guarded(() => runSaveOwnerLedgerEntry(next, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, "owner_ledger_entry_update", id, { old_data: { amount: before.amount, paid: before.paid }, new_data: { amount: next.amount, paid: next.paid }, metadata: { stakeholder_id: before.owner_id, propertyId } }, "owner_ledger_entries");
  return ledgerEntryById(db, caller, visible, id);
}

export async function removeLedgerEntry(db: ApiDb, caller: ApiCaller, visible: string[], id: string) {
  const before = await ledgerEntryById(db, caller, visible, id);
  if (!before.owner_id) throw new ApiNotFoundError(ENTRY_NOT_FOUND);
  const { runDeleteOwnerLedgerEntry } = await import("@/lib/owner-finance.functions");
  await guarded(() => runDeleteOwnerLedgerEntry({ id, ownerId: before.owner_id as string, accountOwnerId: caller.ownerId }, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, "owner_ledger_entry_delete", id, { old_data: { amount: before.amount, direction: before.direction }, metadata: { stakeholder_id: before.owner_id, propertyId: before.property_id } }, "owner_ledger_entries");
  return { id, removed: true };
}
