/**
 * MOTOR DAS AÇÕES DA API v1 (17/12/2026). Roda a MESMA rotina da tela, com o MESMO validador, depois de provar
 * que cada identificador do pedido é da conta e dos imóveis da chave. Este arquivo nunca grava em tabela: só lê
 * para provar a quem o registro pertence e chama `run<Nome>` do módulo da tela.
 *
 * Ordem, fechada na primeira falha: ação existe → permissões da chave → chave restrita × ação da conta inteira →
 * conta do titular fixada → corte por imóvel → validador da tela → prova de cada identificador (identificador
 * não declarado é recusado) → rotina da tela → trilha de auditoria (`api.action.<nome>`, com o id da chave).
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { ApiInputError, ApiNotFoundError, ApiRuleError, requireScope } from "./handler.server";
import { actionByName, type ApiActionDef, type ProofKind } from "./actions";
import { audit, guarded } from "./write.server";

type Row = Record<string, unknown>;
type ScreenModule = Record<string, unknown>;

/** Módulos das telas, carregados só quando a ação é chamada. Módulo novo no catálogo sem linha aqui quebra o teste. */
export const ACTION_MODULES: Record<string, () => Promise<ScreenModule>> = {
  handoff: () => import("@/lib/handoff.functions"),
  stakeholders: () => import("@/lib/stakeholders.functions"),
  "stakeholder-links": () => import("@/lib/stakeholder-links.functions"),
  "provider-categories": () => import("@/lib/provider-categories.functions"),
  clicksign: () => import("@/lib/clicksign.functions"),
  team: () => import("@/lib/team.functions"),
  "member-permissions": () => import("@/lib/member-permissions.functions"),
  "guide-access-admin": () => import("@/lib/guide-access-admin.functions"),
  dashboard: () => import("@/lib/dashboard.functions"),
  "reservation-journey": () => import("@/lib/reservation-journey.functions"),
  "cleaning-approval": () => import("@/lib/cleaning-approval.functions"),
  "cleaning-price": () => import("@/lib/cleaning-price.functions"),
  "finance-edit": () => import("@/lib/finance-edit.functions"),
  "finance-entry": () => import("@/lib/finance-entry.functions"),
  "manual-cleaning": () => import("@/lib/manual-cleaning.functions"),
  tasks: () => import("@/lib/tasks.functions"),
  recurrences: () => import("@/lib/recurrences.functions"),
  "service-situations": () => import("@/lib/service-situations.functions"),
  "reservation-records": () => import("@/lib/reservation-records.functions"),
  playbook: () => import("@/lib/playbook.functions"),
  properties: () => import("@/lib/properties.functions"),
  "city-references": () => import("@/lib/city-references.functions"),
  "airbnb-account": () => import("@/lib/airbnb-account.functions"),
  malvo: () => import("@/lib/malvo.functions"),
  "company-profile": () => import("@/lib/company-profile.functions"),
  "billing/billing": () => import("@/lib/billing/billing.functions"),
  "fiscal/fiscal": () => import("@/lib/fiscal/fiscal.functions"),
  "stakeholder-trail": () => import("@/lib/stakeholder-trail.functions"),
  "city-reference-groups": () => import("@/lib/city-reference-groups.functions"),
  "sigma-recommendations": () => import("@/lib/sigma-recommendations.functions"),
  "manual-blocks": () => import("@/lib/manual-blocks.functions"),
  "permission-center": () => import("@/lib/permission-center.functions"),
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Registro não encontrado.";
const ACCOUNT_WIDE = "Esta chave é restrita a alguns imóveis e esta ação vale para a conta inteira.";
const pascal = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** Onde mora cada tipo de registro e por qual coluna ele pertence a um imóvel ou à conta. */
const BY_PROPERTY: Partial<Record<ProofKind, string>> = {
  conversation: "property_chat_conversations",
  reservation: "property_reservations",
  arrival: "guest_arrival_status",
  guest_form: "guide_access_logs",
  record: "reservation_records",
  recurrence: "task_recurrences",
};
const BY_ACCOUNT: Partial<Record<ProofKind, { table: string; col: string; idCol?: string }>> = {
  owner: { table: "property_owners", col: "account_owner_id" },
  provider: { table: "service_providers", col: "account_owner_id" },
  activity: { table: "stakeholder_activities", col: "account_owner_id" },
  situation: { table: "service_situations", col: "account_owner_id" },
  category: { table: "provider_categories", col: "account_owner_id" },
  member: { table: "account_members", col: "owner_id" },
  member_user: { table: "account_members", col: "owner_id", idCol: "member_user_id" },
  invite: { table: "account_member_invites", col: "owner_id" },
};

type ProofCtx = { db: ApiDb; caller: ApiCaller; visible: Set<string>; data: Row };

async function select(db: ApiDb, table: string, columns: string, col: string, ids: string[]): Promise<Row[]> {
  const { data, error } = await db.from(table).select(columns).in(col, ids);
  if (error) throw new Error("public-api: proof read failed");
  return (data ?? []) as Row[];
}

const deny = (): never => {
  throw new ApiNotFoundError(NOT_FOUND);
};

async function proveByProperty(ctx: ProofCtx, table: string, ids: string[]) {
  const rows = await select(ctx.db, table, "id, property_id", "id", ids);
  if (rows.length !== ids.length) deny();
  for (const r of rows) if (!ctx.visible.has(String(r["property_id"] ?? ""))) deny();
}

async function proveByAccount(ctx: ProofCtx, where: { table: string; col: string; idCol?: string }, ids: string[]) {
  if (ctx.caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);
  const idCol = where.idCol ?? "id";
  const rows = await select(ctx.db, where.table, `${idCol}, ${where.col}`, idCol, ids);
  const mine = new Set(rows.filter((r) => r[where.col] === ctx.caller.ownerId).map((r) => String(r[idCol])));
  for (const id of ids) if (!mine.has(id)) deny();
}

async function proveTasks(ctx: ProofCtx, ids: string[]) {
  const rows = await select(ctx.db, "tasks", "id, account_owner_id, property_id", "id", ids);
  if (rows.length !== ids.length) deny();
  for (const r of rows) {
    if (r["account_owner_id"] !== ctx.caller.ownerId) deny();
    const pid = r["property_id"] as string | null;
    if (pid ? !ctx.visible.has(pid) : ctx.caller.propertyIds !== null) deny();
  }
}

async function prove(ctx: ProofCtx, kind: ProofKind, ids: string[]): Promise<void> {
  if (ids.length === 0 || kind === "routine") return;
  if (kind === "account") {
    for (const id of ids) if (id !== ctx.caller.ownerId) deny();
    return;
  }
  if (kind === "property") {
    for (const id of ids) if (!ctx.visible.has(id)) deny();
    return;
  }
  const byProperty = BY_PROPERTY[kind];
  if (byProperty) return proveByProperty(ctx, byProperty, ids);
  const byAccount = BY_ACCOUNT[kind];
  if (byAccount) return proveByAccount(ctx, byAccount, ids);
  if (kind === "task") return proveTasks(ctx, ids);
  if (kind === "stakeholder") {
    const which = ctx.data["kind"] ?? ctx.data["stakeholderType"] ?? ctx.data["type"];
    if (which !== "owner" && which !== "provider") throw new ApiInputError('Informe "kind": owner ou provider.');
    return proveByAccount(ctx, BY_ACCOUNT[which] as { table: string; col: string }, ids);
  }
  if (kind === "message") {
    const rows = await select(ctx.db, "property_chat_messages", "id, conversation_id", "id", ids);
    if (rows.length !== ids.length) deny();
    return proveByProperty(ctx, "property_chat_conversations", [...new Set(rows.map((r) => String(r["conversation_id"])))]);
  }
  if (kind === "extra") {
    // Serviço extra: é uma pendência ou a conclusão de uma pendência recorrente.
    const tasks = await select(ctx.db, "tasks", "id", "id", ids);
    const found = new Set(tasks.map((r) => String(r["id"])));
    const rest = ids.filter((id) => !found.has(id));
    const completions = rest.length ? await select(ctx.db, "task_completions", "id, task_id", "id", rest) : [];
    if (completions.length !== rest.length) deny();
    return proveTasks(ctx, [...new Set([...found, ...completions.map((r) => String(r["task_id"]))])]);
  }
  if (kind === "situation_ref") return proveByAccount(ctx, BY_ACCOUNT["situation"] as { table: string; col: string }, ids);
  if (kind === "record_group") {
    // Id gerado por quem chama (idempotência): se já existir registro com ele, tem de ser de imóvel da chave.
    for (const col of ["id", "group_id"]) {
      const rows = await select(ctx.db, "reservation_records", "id, property_id", col, ids);
      for (const r of rows) if (!ctx.visible.has(String(r["property_id"] ?? ""))) deny();
    }
    return;
  }
  if (kind === "series_key") {
    const rows = await select(ctx.db, "task_recurrences", "id, property_id", "series_key", ids);
    for (const r of rows) if (!ctx.visible.has(String(r["property_id"] ?? ""))) deny();
    return;
  }
  deny();
}

/** Todos os identificadores (UUID) do pedido, com o caminho de cada um (índices de lista não contam). */
export function collectIds(value: unknown, path = "", out: Array<{ path: string; id: string }> = []) {
  if (typeof value === "string") {
    if (UUID.test(value)) out.push({ path, id: value });
  } else if (Array.isArray(value)) {
    for (const v of value) collectIds(v, path, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Row)) collectIds(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}

/** Tipo declarado para um caminho: o caminho exato ou, para conteúdo livre, o trecho que o contém. */
export function kindOfPath(def: ApiActionDef, path: string): ProofKind | null {
  const ids = def.ids ?? {};
  const exact = ids[path];
  if (exact) return exact;
  for (const [key, kind] of Object.entries(ids)) if (kind === "free" && path.startsWith(`${key}.`)) return "free";
  return null;
}

function validationMessage(e: unknown): string {
  const issues = (e as { issues?: Array<{ path?: unknown[]; message?: string }> } | null)?.issues;
  const first = Array.isArray(issues) ? issues[0] : undefined;
  if (first) {
    const where = (first.path ?? []).join(".");
    return where ? `Campo "${where}": ${first.message ?? "inválido"}.` : `${first.message ?? "Pedido inválido"}.`;
  }
  const msg = e instanceof Error ? e.message : "";
  return msg && msg.length < 200 && !/[{}<>]/.test(msg) ? msg : "Pedido inválido para esta ação.";
}

export async function runAction(input: { db: ApiDb; caller: ApiCaller; propertyIds: string[]; name: string; body: Row }) {
  const { db, caller, name } = input;
  const def = actionByName(name);
  if (!def) throw new ApiNotFoundError("Ação não encontrada. Veja GET /actions.");
  requireScope(caller, def.scope);
  for (const s of def.also ?? []) requireScope(caller, s);
  if (def.wide && caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);

  // A conta é sempre a do titular da chave: nunca a de alguém de quem ele seja só membro.
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  if ((await resolveAuthorizedAccountOwnerId(db as never, caller.ownerId, null)) !== caller.ownerId) {
    throw new ApiRuleError("Esta conta ainda não tem imóveis próprios.");
  }

  const body: Row = { ...input.body };
  for (const [key, kind] of Object.entries(def.ids ?? {})) {
    if (kind !== "account") continue;
    if (body[key] != null && body[key] !== caller.ownerId) throw new ApiNotFoundError(NOT_FOUND);
    body[key] = caller.ownerId;
  }
  const visible = new Set(input.propertyIds);
  if (def.propertyScope) {
    const asked = body[def.propertyScope];
    if (asked != null && (!Array.isArray(asked) || asked.some((v) => typeof v !== "string"))) {
      throw new ApiInputError(`O campo "${def.propertyScope}" deve ser uma lista de imóveis.`);
    }
    const list = Array.isArray(asked) && asked.length > 0 ? (asked as string[]) : input.propertyIds;
    for (const id of list) if (!visible.has(id)) throw new ApiNotFoundError(NOT_FOUND);
    if (list.length === 0) throw new ApiRuleError("Esta chave não alcança nenhum imóvel.");
    body[def.propertyScope] = list;
  }

  const mod = await (ACTION_MODULES[def.module] as () => Promise<ScreenModule>)();
  const parse = mod[`parse${pascal(def.name)}`] as ((d: unknown) => unknown) | undefined;
  const run = mod[`run${pascal(def.name)}`] as ((data: unknown, context: { supabase: unknown; userId: string }) => Promise<unknown>) | undefined;
  if (typeof run !== "function") throw new Error(`public-api: routine missing for ${def.name}`);

  let data: unknown;
  try {
    data = parse ? parse(body) : undefined;
  } catch (e) {
    /* silent — the screen validator refused the request; answered as an invalid request */
    throw new ApiInputError(validationMessage(e));
  }

  const groups = new Map<ProofKind, Set<string>>();
  for (const { path, id } of collectIds(data)) {
    const kind = kindOfPath(def, path);
    if (!kind) throw new ApiInputError(`O campo "${path}" não é aceito nesta ação pela API.`);
    if (kind === "free") continue;
    if (!groups.has(kind)) groups.set(kind, new Set());
    (groups.get(kind) as Set<string>).add(id);
  }
  const ctx: ProofCtx = { db, caller, visible, data: (data ?? {}) as Row };
  for (const [kind, ids] of groups) await prove(ctx, kind, [...ids]);

  const result = await guarded(() => run(data, { supabase: db, userId: caller.ownerId }));
  if (def.kind === "write") {
    const firstId = [...groups.entries()].find(([k]) => k !== "account")?.[1].values().next().value ?? caller.ownerId;
    await audit(caller, `api.action.${def.name}`, String(firstId), { metadata: { area: def.area } }, "api_actions");
  }
  return { action: def.name, data: result ?? { ok: true } };
}
