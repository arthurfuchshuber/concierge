/**
 * GRAVADOR CANÔNICO DO REGISTRO DE ATIVIDADE (Fase 51, 18/12/2026).
 *
 * `recordUserActivity` grava UMA linha em `account_user_activities` com o cliente de serviço (a tabela só aceita
 * escrita do `service_role`; é imutável por gatilho). É BEST-EFFORT: nunca lança e nunca interrompe a operação
 * principal; uma falha vira `console.warn("[activity-log] ...")` só com nomes, nunca com valores.
 *
 * Três portas de entrada, sem duplicar:
 *  - telas: `recordScreenActivity`, chamado pelo middleware global de auditoria depois que a rotina deu certo
 *    (catálogo `activity-catalog.ts`), agendado em segundo plano (`runInBackground`);
 *  - API v1: `recordApiActivity`, chamado pela casca das rotas (`apiHandlers`) com `origin: "api"` e a chave;
 *  - IA e automações: `recordAutomationActivity` (ex.: check-in/out feito pela IA ou pelo relógio), sem pessoa.
 * Entrada e saída do sistema: `recordSessionActivity` (`activity.functions.ts`).
 */
import type { ActivityDescription, ActivityLookup } from "./activity-catalog";
import type { EditCapture } from "./property-edit-activity.server";
import {
  changedFieldsDiff,
  sanitizeActivityDiff,
  sanitizeActivitySummary,
  isActivityArea,
  isActivityOrigin,
  summaryWithFields,
  ACTIVITY_EVENT_TYPES,
  type UserActivityInput,
} from "./activity-log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any; auth?: any; rpc?: any };

async function adminDb(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// ─── Quem é a pessoa (nome e e-mail), com cache curto por instância ─────────
const actorCache = new Map<string, { name: string | null; email: string | null; until: number }>();
const ACTOR_TTL_MS = 10 * 60_000;

export async function actorIdentity(
  db: Db,
  userId: string,
  known?: { name?: string | null; email?: string | null },
): Promise<{ name: string | null; email: string | null }> {
  const hit = actorCache.get(userId);
  if (hit && hit.until > Date.now()) return { name: known?.name ?? hit.name, email: known?.email ?? hit.email };
  let name: string | null = known?.name ?? null;
  let email: string | null = known?.email ?? null;
  try {
    if (!name) {
      const { data } = await db.from("profiles").select("full_name").eq("id", userId).maybeSingle();
      name = String((data as { full_name?: string | null } | null)?.full_name ?? "").trim() || null;
    }
    if (!email && db.auth?.admin?.getUserById) {
      const { data } = await db.auth.admin.getUserById(userId);
      email = (data?.user?.email as string | undefined) ?? null;
    }
  } catch (e) {
    /* silent — identity is a label; the row is still written with what is known */
    console.warn("[activity-log] identidade indisponível", e instanceof Error ? e.message.slice(0, 120) : "erro");
  }
  if (actorCache.size > 2000) actorCache.clear();
  actorCache.set(userId, { name, email, until: Date.now() + ACTOR_TTL_MS });
  return { name, email };
}

/** Linha pronta para a tabela; `null` quando o evento não é válido. */
async function activityRow(event: UserActivityInput, db: Db): Promise<Record<string, unknown> | null> {
  if (!isUuid(event.accountOwnerId)) return null;
  if (!isActivityArea(event.area) || !isActivityOrigin(event.origin)) return null;
  if (!(ACTIVITY_EVENT_TYPES as readonly string[]).includes(event.eventType)) return null;
  const phrase = sanitizeActivitySummary(event.summary);
  if (!phrase) return null;
  const fields = event.changedFields ?? [];
  let userName = event.userName ?? null;
  let userEmail = event.userEmail ?? null;
  if (event.userId && (!userName || !userEmail)) {
    const who = await actorIdentity(db, event.userId, { name: userName, email: userEmail });
    userName = who.name;
    userEmail = who.email;
  }
  return {
    account_owner_id: event.accountOwnerId,
    user_id: isUuid(event.userId) ? event.userId : null,
    user_name: userName ? userName.slice(0, 160) : null,
    user_email: userEmail ? userEmail.slice(0, 200) : null,
    event_type: event.eventType,
    area: event.area,
    action: String(event.action || "acao").slice(0, 80),
    property_id: isUuid(event.propertyId) ? event.propertyId : null,
    entity_type: event.entityType ? String(event.entityType).slice(0, 60) : null,
    entity_id: event.entityId ? String(event.entityId).slice(0, 120) : null,
    summary: event.fieldsInSummary ? summaryWithFields(phrase, fields) : phrase,
    diff: sanitizeActivityDiff(fields.length ? changedFieldsDiff(fields) : (event.diff ?? {})),
    origin: event.origin,
    api_key_id: isUuid(event.apiKeyId) ? event.apiKeyId : null,
    ip: event.ip ? String(event.ip).slice(0, 64) : null,
    user_agent: event.userAgent ? String(event.userAgent).slice(0, 300) : null,
  };
}

/** Grava as linhas de uma vez (todas ou nenhuma). Nunca lança. Devolve `true` se gravou. */
export async function recordUserActivities(events: readonly UserActivityInput[], dbIn?: Db): Promise<boolean> {
  const first = events[0];
  try {
    const db = dbIn ?? (await adminDb());
    const rows: Array<Record<string, unknown>> = [];
    for (const event of events) {
      const row = await activityRow(event, db);
      if (!row) return false;
      rows.push(row);
    }
    if (rows.length === 0) return false;
    const { error } = await db.from("account_user_activities").insert(rows.length === 1 ? rows[0] : rows);
    if (error) {
      console.warn("[activity-log] falha ao gravar", first?.area, first?.action, String(error.message ?? "").slice(0, 160));
      return false;
    }
    return true;
  } catch (e) {
    /* silent — activity log is best effort and never breaks the main operation */
    console.warn("[activity-log] falha ao gravar", first?.area, first?.action, e instanceof Error ? e.message.slice(0, 160) : "erro");
    return false;
  }
}

/** Grava uma linha. Nunca lança. Devolve `true` se gravou. */
export async function recordUserActivity(event: UserActivityInput, dbIn?: Db): Promise<boolean> {
  return recordUserActivities([event], dbIn);
}

// ─── Conta e imóvel ───────────────────────────────────────────────────────────

/** Titular do imóvel (a conta da linha). */
export async function propertyAccountOwner(db: Db, propertyId: string): Promise<string | null> {
  const { data } = await db.from("properties").select("owner_id").eq("id", propertyId).maybeSingle();
  const owner = (data as { owner_id?: string } | null)?.owner_id;
  return isUuid(owner) ? owner : null;
}

/**
 * Conta da ação. Ordem: titular do imóvel → conta pedida pela tela (só se a pessoa for titular, membro ativo ou
 * administrador, mesma regra de `resolveAuthorizedAccountOwnerId`) → conta própria ou a única da equipe.
 */
export async function resolveActivityAccount(
  db: Db,
  userId: string,
  propertyId: string | null,
  requestedOwnerId: string | null,
): Promise<string | null> {
  if (propertyId) {
    const owner = await propertyAccountOwner(db, propertyId);
    if (owner) return owner;
  }
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  try {
    return await resolveAuthorizedAccountOwnerId(db as never, userId, isUuid(requestedOwnerId) ? requestedOwnerId : null);
  } catch {
    /* silent — unauthorized requested account: fall back to the caller's own account */
    return resolveAuthorizedAccountOwnerId(db as never, userId, null).catch(() => null);
  }
}

async function readLookup(db: Db, lookup: ActivityLookup, payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const id = payload[lookup.idFrom];
  if (!isUuid(id)) return null;
  const cols = Array.from(new Set([...lookup.columns, ...(lookup.hasProperty ? ["property_id"] : [])])).join(", ");
  const { data } = await db.from(lookup.table).select(cols).eq("id", id).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

async function readFirstLookup(
  db: Db,
  lookup: ActivityLookup | readonly ActivityLookup[] | undefined,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  if (!lookup) return null;
  const list = (Array.isArray(lookup) ? lookup : [lookup]) as ActivityLookup[];
  for (const l of list) {
    if (!isUuid(payload[l.idFrom])) continue;
    return readLookup(db, l, payload);
  }
  return null;
}

const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Prazo curto para a leitura do "antes": o fluxo principal nunca espera mais que isso por causa do registro. */
export const BEFORE_LOOKUP_DEADLINE_MS = 800;

/** O "antes" de uma ação: o registro simples do catálogo ou, na edição do cadastro, a fotografia do imóvel. */
export type ActivityBefore = { record: Record<string, unknown> | null; edit: EditCapture | null };

/**
 * Lê o "antes" de uma ação do catálogo (quando declarado). Roda ANTES da rotina, por isso tem prazo curto e
 * nunca lança: sem resposta a tempo, a linha sai sem o antes/depois.
 */
export async function captureScreenBefore(name: string, payload: unknown): Promise<ActivityBefore | null> {
  try {
    const { activityEntryFor, stakeholderBeforeLookup } = await import("./activity-catalog");
    const entry = activityEntryFor(name);
    if (!entry) return null;
    const p = asObj(payload);
    const edit = await (await import("./property-edit-activity.server")).captureEditBefore(await adminDb(), name, p);
    if (edit) return { record: null, edit };
    const lookup = name === "saveStakeholder" ? stakeholderBeforeLookup(p) : (entry.before ?? null);
    if (!lookup) return null;
    const db = await adminDb();
    const record = await Promise.race([
      readLookup(db, lookup, p),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), BEFORE_LOOKUP_DEADLINE_MS)),
    ]);
    return { record, edit: null };
  } catch (e) {
    /* silent — the before-state is optional context for the activity row */
    console.warn("[activity-log] antes indisponível", name, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return null;
  }
}

/** Edição do cadastro: a fotografia de depois, tirada assim que a rotina termina. Nunca lança. */
export async function captureScreenAfter(name: string, captured: ActivityBefore | null, result: unknown): Promise<ActivityBefore | null> {
  if (!captured?.edit) return captured;
  try {
    const { captureEditAfter } = await import("./property-edit-activity.server");
    return { ...captured, edit: await captureEditAfter(await adminDb(), captured.edit, name, result) };
  } catch (e) {
    console.warn("[activity-log] depois indisponível", name, e instanceof Error ? e.name : "erro");
    return captured;
  }
}

export type ScreenActor = {
  userId: string;
  email?: string | null;
  name?: string | null;
  origin: "web" | "pwa";
  ip?: string | null;
  userAgent?: string | null;
};

/** Monta e grava a linha de uma rotina de tela do catálogo. Nunca lança. */
export async function recordScreenActivity(
  name: string,
  payload: unknown,
  result: unknown,
  captured: ActivityBefore | null,
  actor: ScreenActor,
  /** A rotina falhou: só interessa à edição do cadastro, que pode ter salvado uma parte. */
  failed = false,
): Promise<boolean> {
  try {
    const { activityEntryFor } = await import("./activity-catalog");
    const entry = activityEntryFor(name);
    if (!entry || !isUuid(actor.userId)) return false;
    const db = await adminDb();
    const p = asObj(payload);
    const before = captured?.record ?? null;
    if (captured?.edit) {
      const { recordEditActivity } = await import("./property-edit-activity.server");
      return await recordEditActivity(
        db,
        captured.edit,
        entry.describe({ payload: p, result: asObj(result), record: null, before: null }),
        { userId: actor.userId, userName: actor.name ?? null, userEmail: actor.email ?? null, origin: actor.origin, ip: actor.ip ?? null, userAgent: actor.userAgent ?? null },
        failed,
      );
    }
    if (failed) return false;
    const record = await readFirstLookup(db, entry.lookup, p);
    const description: ActivityDescription | null = entry.describe({ payload: p, result: asObj(result), record, before });
    if (!description) return false;
    const fromPayload = entry.propertyFrom ? p[entry.propertyFrom] : null;
    const propertyId =
      (isUuid(fromPayload) ? fromPayload : null) ??
      (isUuid(record?.["property_id"]) ? (record!["property_id"] as string) : null) ??
      (isUuid(description.propertyId) ? description.propertyId : null) ??
      (isUuid(before?.["property_id"]) ? (before!["property_id"] as string) : null);
    const requested = isUuid(p["accountOwnerId"]) ? (p["accountOwnerId"] as string) : null;
    const accountOwnerId = await resolveActivityAccount(db, actor.userId, propertyId, requested);
    if (!accountOwnerId) return false;
    return await recordUserActivity(
      {
        accountOwnerId,
        userId: actor.userId,
        userName: actor.name ?? null,
        userEmail: actor.email ?? null,
        eventType: description.eventType,
        area: description.area,
        action: description.action,
        propertyId,
        entityType: description.entityType ?? null,
        entityId: description.entityId ?? null,
        summary: description.summary,
        diff: description.diff ?? null,
        origin: actor.origin,
        ip: actor.ip ?? null,
        userAgent: actor.userAgent ?? null,
      },
      db,
    );
  } catch (e) {
    /* silent — activity log is best effort and never breaks the main operation */
    console.warn("[activity-log] falha ao registrar a tela", name, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return false;
  }
}

// ─── API v1 ────────────────────────────────────────────────────────────────

const SCOPE_AREA: Record<string, UserActivityInput["area"]> = {
  calendar: "reservas",
  reservations: "checkin_checkout",
  cleanings: "limpezas",
  tasks: "pendencias",
  properties: "dossie",
  finance: "financeiro",
  documents: "documentos",
  contracts: "documentos",
  stakeholders: "proprietarios",
  chat: "atendimento",
  access: "acessos",
  records: "reservas",
  guests: "reservas",
  team: "equipe",
  account: "equipe",
  fiscal: "fiscal",
  banks: "financeiro",
  integrations: "integracoes",
  ai: "integracoes",
};

const METHOD_EVENT: Record<string, UserActivityInput["eventType"]> = { POST: "create", PATCH: "update", DELETE: "delete" };
const METHOD_VERB: Record<string, string> = { POST: "Executou", PATCH: "Alterou", DELETE: "Excluiu" };

/** Rótulo em português do recurso da API para o resumo. */
function apiResourceLabel(path: string): string {
  const what: Array<[RegExp, string]> = [
    [/^\/blocks/, "um bloqueio do calendário"],
    [/^\/reservations\/\{id\}\/checkin/, "o check-in pela API"],
    [/^\/reservations\/\{id\}\/checkout/, "o check-out pela API"],
    [/^\/cleanings\/complete/, "a conclusão de uma limpeza pela API"],
    [/^\/cleanings\/assign/, "o prestador de uma limpeza pela API"],
    [/^\/cleanings\/price/, "o valor de uma limpeza pela API"],
    [/^\/cleanings/, "uma limpeza pela API"],
    [/^\/tasks/, "uma pendência pela API"],
    [/^\/properties\/\{id\}\/access/, "um dado de acesso do imóvel pela API"],
    [/^\/properties\/\{id\}\/fields/, "um campo do Dossiê pela API"],
    [/^\/finance\/entries/, "um lançamento do financeiro pela API"],
    [/^\/documents/, "um documento pela API"],
    [/^\/contracts\/sync/, "a sincronização dos contratos pela API"],
    [/^\/stakeholders/, "um cadastro pela API"],
    [/^\/conversations\/\{id\}\/messages/, "uma mensagem no atendimento pela API"],
    [/^\/files/, "o envio de um arquivo pela API"],
  ];
  for (const [re, label] of what) if (re.test(path)) return label;
  return "uma ação pela API";
}

/** Linha de uma chamada de escrita da API v1 que deu certo. Nunca lança. */
export async function recordApiActivity(input: {
  db: Db;
  caller: { keyId: string; ownerId: string };
  method: string;
  path: string;
  scope: string | null;
  body: Record<string, unknown>;
  pathParams: Record<string, string>;
  ip?: string | null;
  userAgent?: string | null;
  /** Edição do cadastro: as fotografias de antes e de depois da rotina. */
  edit?: EditCapture | null;
  failed?: boolean;
}): Promise<boolean> {
  try {
    const { method, path, body, pathParams } = input;
    if (method === "GET") return false;
    let area: UserActivityInput["area"] = SCOPE_AREA[String(input.scope ?? "").split(":")[0]] ?? "integracoes";
    let eventType: UserActivityInput["eventType"] = METHOD_EVENT[method] ?? "update";
    let action = `api_${method.toLowerCase()}_${path.replace(/[^a-z]+/gi, "_").replace(/^_+|_+$/g, "")}`.slice(0, 80);
    let summary = `${METHOD_VERB[method] ?? "Executou"} ${apiResourceLabel(path)}`;
    let entityId: string | null = pathParams["id"] ?? null;
    let diff = null as UserActivityInput["diff"];
    let listFields = true;
    // Ações do catálogo (POST /actions/{name}) usam a mesma frase da tela quando ela existe.
    if (path === "/actions/{name}" && pathParams["name"]) {
      const { API_ACTIONS } = await import("./public-api/actions");
      const def = API_ACTIONS.find((a) => a.name === pathParams["name"]);
      // Leituras do catálogo também chegam por POST: consulta não é ação de alguém e não entra no registro.
      if (!def || def.kind === "read") return false;
      area = SCOPE_AREA[def.scope.split(":")[0]] ?? area;
      const { activityEntryFor } = await import("./activity-catalog");
      const entry = activityEntryFor(pathParams["name"]);
      const described = entry?.describe({ payload: body, result: {}, record: null, before: null }) ?? null;
      if (described) {
        area = described.area;
        eventType = described.eventType;
        action = described.action;
        summary = `${described.summary} (pela API)`;
        entityId = described.entityId ?? null;
        diff = described.diff ?? null;
        listFields = described.listFields === true;
      } else {
        summary = `${def.what} (pela API)`;
        action = `api_acao_${pathParams["name"]}`.slice(0, 80);
      }
    }
    if (path === "/reservations/{id}/checkin" || path === "/reservations/{id}/checkout") eventType = "conclude";
    if (path === "/cleanings/complete") eventType = "conclude";
    const bodyProperty = body["property_id"] ?? body["propertyId"];
    let propertyId = isUuid(bodyProperty) ? bodyProperty : path.startsWith("/properties/{id}") ? (pathParams["id"] ?? null) : null;
    if (propertyId && !isUuid(propertyId)) propertyId = null;
    const who = await actorIdentity(input.db, input.caller.ownerId);
    if (input.edit) {
      const { recordEditActivity } = await import("./property-edit-activity.server");
      return await recordEditActivity(
        input.db,
        input.edit,
        { eventType, area, action, summary, entityType: "api", entityId, listFields },
        { userId: input.caller.ownerId, userName: who.name, userEmail: who.email, origin: "api", apiKeyId: input.caller.keyId, ip: input.ip ?? null, userAgent: input.userAgent ?? null },
        input.failed === true,
      );
    }
    if (input.failed) return false;
    return await recordUserActivity(
      {
        accountOwnerId: input.caller.ownerId,
        userId: input.caller.ownerId,
        userName: who.name,
        userEmail: who.email,
        eventType,
        area,
        action,
        propertyId,
        entityType: "api",
        entityId,
        summary,
        diff,
        origin: "api",
        apiKeyId: input.caller.keyId,
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
      },
      input.db,
    );
  } catch (e) {
    /* silent — activity log is best effort and never breaks the API call */
    console.warn("[activity-log] falha ao registrar a API", input?.path, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return false;
  }
}

// ─── IA e automações ─────────────────────────────────────────────────────────

/** Linha de algo feito pela IA ou por uma rotina automática (sem pessoa). Nunca lança. */
export async function recordAutomationActivity(input: {
  origin: "ai" | "automation";
  propertyId: string;
  eventType: UserActivityInput["eventType"];
  area: UserActivityInput["area"];
  action: string;
  summary: string;
  entityType?: string | null;
  entityId?: string | null;
}): Promise<boolean> {
  try {
    const db = await adminDb();
    const owner = await propertyAccountOwner(db, input.propertyId);
    if (!owner) return false;
    return await recordUserActivity(
      {
        accountOwnerId: owner,
        userId: null,
        userName: input.origin === "ai" ? "IA ConciergeIA" : "Automação",
        eventType: input.eventType,
        area: input.area,
        action: input.action,
        propertyId: input.propertyId,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        summary: input.summary,
        origin: input.origin,
      },
      db,
    );
  } catch (e) {
    /* silent — activity log is best effort */
    console.warn("[activity-log] falha ao registrar automação", input?.action, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return false;
  }
}
