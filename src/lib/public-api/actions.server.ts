/**
 * MOTOR DAS AÇÕES DA API v1 (17/12/2026). Roda a MESMA rotina da tela, com o MESMO validador, depois de provar
 * que cada identificador do pedido é da conta e dos imóveis da chave. Este arquivo nunca grava em tabela: só lê
 * para provar a quem o registro pertence e chama `run<Nome>` do módulo da tela.
 *
 * Ordem, fechada na primeira falha: ação existe → permissões da chave → chave restrita × ação da conta inteira →
 * conta do titular fixada → corte por imóvel → validador da tela → prova de cada identificador (identificador
 * não declarado é recusado) → rotina da tela → trilha de auditoria (`api.action.<nome>`, com o id da chave).
 */
import { apiPersonId, hasPersonalScope, type ApiCaller, type ApiDb } from "./auth.server";
import { ApiInputError, ApiNotFoundError, ApiRuleError, ApiScopeError, requireScope } from "./handler.server";
import { actionByName, COMPANY_MANAGEMENT_ACTIONS, type ApiActionDef, type ProofKind, type StringProof } from "./actions";
import { discoverAction, discoverActions, inspectAutoRequest } from "./action-auto-discovery.server";
import { audit, guarded } from "./write.server";

type Row = Record<string, unknown>;
type ScreenModule = Record<string, unknown>;

/** Módulos das telas, carregados só quando a ação é chamada. Módulo novo no catálogo sem linha aqui quebra o teste. */
export const ACTION_MODULES: Record<string, () => Promise<ScreenModule>> = {
  checklist: () => import("@/lib/checklist.functions"),
  handoff: () => import("@/lib/handoff.functions"),
  stakeholders: () => import("@/lib/stakeholders.functions"),
  "stakeholder-links": () => import("@/lib/stakeholder-links.functions"),
  "provider-categories": () => import("@/lib/provider-categories.functions"),
  clicksign: () => import("@/lib/clicksign.functions"),
  "clicksign-contracts": () => import("@/lib/clicksign-contracts.functions"),
  asaas: () => import("@/lib/asaas.functions"),
  btg: () => import("@/lib/btg.functions"),
  "google-calendar": () => import("@/lib/google-calendar.functions"),
  "reservation-alteration": () => import("@/lib/reservation-alteration.functions"),
  "integrations/integrations": () => import("@/lib/integrations/integrations.functions"),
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
  "setup-pricing": () => import("@/lib/setup-pricing.functions"),
  "guide-slug": () => import("@/lib/guide-slug.functions"),
  "setup-providers": () => import("@/lib/setup-providers.functions"),
  "stakeholder-trail": () => import("@/lib/stakeholder-trail.functions"),
  "city-reference-groups": () => import("@/lib/city-reference-groups.functions"),
  "sigma-recommendations": () => import("@/lib/sigma-recommendations.functions"),
  "manual-blocks": () => import("@/lib/manual-blocks.functions"),
  "permission-center": () => import("@/lib/permission-center.functions"),
  "channex-mode": () => import("@/lib/channex-mode.functions"),
  "channex-full-connect": () => import("@/lib/channex-full-connect.functions"),
  "channex-twins": () => import("@/lib/channex-twins.functions"),
  channex: () => import("@/lib/channex.functions"),
  airbnb: () => import("@/lib/airbnb.functions"),
  "listing-writeback": () => import("@/lib/listing-writeback.functions"),
  "chat-attachments": () => import("@/lib/chat-attachments.functions"),
  "clicksign-import": () => import("@/lib/clicksign-import.functions"),
  "poi-engagement": () => import("@/lib/poi-engagement.functions"),
  maps: () => import("@/lib/maps.functions"),
  whatsapp: () => import("@/lib/whatsapp.functions"),
  permissions: () => import("@/lib/permissions.functions"),
  atendimento: () => import("@/lib/atendimento.functions"),
  "guest-ai-decision": () => import("@/lib/guest-ai-decision.functions"),
  "guest-ai-incidents": () => import("@/lib/guest-ai-incidents.functions"),
  "guest-ai-decision-rule": () => import("@/lib/guest-ai-decision-rule.functions"),
  "guest-ai-learning": () => import("@/lib/guest-ai-learning.functions"),
  "guide-analytics": () => import("@/lib/guide-analytics.functions"),
  "property-covers": () => import("@/lib/property-covers.functions"),
  "guide-tag-items": () => import("@/lib/guide-tag-items.functions"),
  "property-credentials": () => import("@/lib/property-credentials.functions"),
  "listing-divergence": () => import("@/lib/listing-divergence.functions"),
  onboarding: () => import("@/lib/onboarding.functions"),
  "stakeholder-feed": () => import("@/lib/stakeholder-feed.functions"),
  "stakeholder-access": () => import("@/lib/stakeholder-access.functions"),
  "owner-finance": () => import("@/lib/owner-finance.functions"),
  "property-access": () => import("@/lib/property-access.functions"),
  "cleaning-assign": () => import("@/lib/cleaning-assign.functions"),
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
  learning: { table: "guest_ai_learning_entries", col: "owner_id" },
  regional: { table: "guest_ai_regional_situations", col: "owner_id" },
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
  if (kind === "task_new") {
    // Desfazer uma exclusão: a pendência pode não existir mais; se existir, tem de ser da conta e dos imóveis da chave.
    const rows = await select(ctx.db, "tasks", "id", "id", ids);
    return rows.length ? proveTasks(ctx, rows.map((r) => String(r["id"]))) : undefined;
  }
  if (kind === "party") {
    if (ctx.caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);
    const mine = new Set<string>();
    for (const table of ["property_owners", "service_providers"]) {
      const rows = await select(ctx.db, table, "id, account_owner_id", "id", ids);
      for (const r of rows) if (r["account_owner_id"] === ctx.caller.ownerId) mine.add(String(r["id"]));
    }
    for (const id of ids) if (!mine.has(id)) deny();
    return;
  }
  if (kind === "decision") {
    const rows = await select(ctx.db, "guest_ai_human_decisions", "id, conversation_id", "id", ids);
    if (rows.length !== ids.length || rows.some((r) => !r["conversation_id"])) deny();
    return proveByProperty(ctx, "property_chat_conversations", [...new Set(rows.map((r) => String(r["conversation_id"])))]);
  }
  if (kind === "channel") {
    if (ctx.caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);
    const { accountChannelScope } = await import("@/lib/airbnb-accounts.server");
    const mine = await accountChannelScope(ctx.caller.ownerId);
    if (mine) for (const id of ids) if (!mine.has(id)) deny();
    return;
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

/** Valores (texto) de um caminho declarado, atravessando listas: "items.listingId" lê o campo de cada item. */
export function valuesAt(value: unknown, path: string): string[] {
  let level: unknown[] = [value];
  for (const key of path.split(".")) {
    level = level.flatMap((v) => (Array.isArray(v) ? v : [v])).map((v) => (v && typeof v === "object" ? (v as Row)[key] : undefined));
  }
  return level.flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v): v is string => typeof v === "string" && v.length > 0);
}

/** Identificadores que não são UUID: anúncio do Airbnb e arquivo guardado na pasta de um imóvel. */
async function proveString(ctx: ProofCtx, kind: StringProof, values: string[]): Promise<void> {
  if (values.length === 0) return;
  if (kind === "storage_path") {
    for (const path of values) {
      const parts = path.split("/");
      if (parts.length < 2 || parts.some((seg) => seg === "" || seg === "." || seg === "..")) deny();
      if (!UUID.test(parts[0] ?? "") || !ctx.visible.has(parts[0] ?? "")) deny();
    }
    return;
  }
  if (kind === "property") {
    for (const id of values) if (!ctx.visible.has(id)) deny();
    return;
  }
  // Anúncio: importado em imóvel da chave, ou gêmeo ativo da conta (gêmeo não tem imóvel próprio).
  const ids = [...new Set(values)];
  const raw = await select(ctx.db, "property_listing_raw_data", "airbnb_listing_id, property_id", "airbnb_listing_id", ids);
  const mine = new Set(raw.filter((r) => ctx.visible.has(String(r["property_id"] ?? ""))).map((r) => String(r["airbnb_listing_id"])));
  const rest = ids.filter((id) => !mine.has(id));
  if (rest.length && ctx.caller.propertyIds === null) {
    const twins = await select(ctx.db, "channex_twin_links", "twin_listing_id, owner_id, status", "twin_listing_id", rest);
    for (const t of twins) if (t["owner_id"] === ctx.caller.ownerId && t["status"] === "active") mine.add(String(t["twin_listing_id"]));
  }
  for (const id of ids) if (!mine.has(id)) deny();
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

/** Ações incluídas pela auto-descoberta, para `GET /actions` e `GET /capabilities`. */
export const discoveredActions = () => discoverActions(ACTION_MODULES);

export async function runAction(input: { db: ApiDb; caller: ApiCaller; propertyIds: string[]; name: string; body: Row }) {
  const { db, caller, name } = input;
  let def = actionByName(name) ?? (await discoverAction(name, ACTION_MODULES));
  if (!def) throw new ApiNotFoundError("Ação não encontrada. Veja GET /actions.");
  // Individual (Contas Bancárias PF, 29/12/2026): o pedido com `scope: "pf"` é da pessoa que criou a chave, não da
  // empresa. Vale o escopo individual, não valem as travas da conta, e a rotina roda em nome DESSA pessoa.
  const personal = def.personal === true && input.body["scope"] === "pf";
  if (personal) {
    if (!hasPersonalScope(caller, def.scope)) throw new ApiScopeError(def.scope);
  } else requireScope(caller, def.scope);
  for (const s of def.also ?? []) requireScope(caller, s);
  if (def.wide && !personal && caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);

  // Da empresa: chave criada por alguém da equipe só altera integração da conta se a pessoa for sócia.
  const companyOnly = COMPANY_MANAGEMENT_ACTIONS.has(name) || (def.auto === true && def.scope === "integrations:write");
  if (!personal && caller.memberUserId && companyOnly) {
    const { isAccountPartner, COMPANY_MANAGER_ONLY_MESSAGE } = await import("@/lib/account-management.server");
    if (!(await isAccountPartner(caller.memberUserId, caller.ownerId))) throw new ApiRuleError(COMPANY_MANAGER_ONLY_MESSAGE);
  }

  // A conta é sempre a do titular da chave: nunca a de alguém de quem ele seja só membro.
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  if ((await resolveAuthorizedAccountOwnerId(db as never, caller.ownerId, null)) !== caller.ownerId) {
    throw new ApiRuleError("Esta conta ainda não tem imóveis próprios.");
  }

  if (def.soleAccount) {
    // A rotina descobre a conta pela pessoa: titular que também é membro de outra conta poderia cair na conta alheia.
    const memberships = await select(db, "account_members", "owner_id, status", "member_user_id", [caller.ownerId]);
    if (memberships.some((m) => m["status"] === "active" && m["owner_id"] !== caller.ownerId)) {
      throw new ApiRuleError("Esta ação pela API vale só para quem não é membro de outra conta.");
    }
  }

  const body: Row = { ...input.body };
  for (const [key, value] of Object.entries(def.fixed ?? {})) {
    if (body[key] != null && body[key] !== value) throw new ApiInputError(`O campo "${key}" só aceita "${value}" pela API.`);
    body[key] = value;
  }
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
  // O alcance pessoal só existe nas ações declaradas `personal`: fora delas, a rotina nunca roda como "pf".
  if (!personal && (data as Row | undefined)?.["scope"] === "pf") throw new ApiInputError('O campo "scope" não aceita "pf" nesta ação.');

  if (def.auto) {
    const seen = inspectAutoRequest(data);
    if (seen.unknown) throw new ApiInputError(`O campo "${seen.unknown}" não é aceito nesta ação pela API.`);
    if (!seen.anchored) {
      throw new ApiRuleError("Esta ação ainda não está disponível pela API sem indicar o registro (imóvel, reserva, pendência…) em que ela age.");
    }
    if (def.kind === "write" && seen.money) requireScope(caller, "finance:write");
    def = { ...def, ids: seen.ids };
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
  for (const [path, kind] of Object.entries(def.strings ?? {})) await proveString(ctx, kind, valuesAt(data, path));

  const result = await guarded(() => run(data, { supabase: db, userId: personal ? apiPersonId(caller) : caller.ownerId }));
  if (def.kind === "write") {
    const firstId = [...groups.entries()].find(([k]) => k !== "account")?.[1].values().next().value ?? caller.ownerId;
    await audit(caller, `api.action.${def.name}`, String(firstId), { metadata: { area: def.area } }, "api_actions");
  }
  return { action: def.name, data: result ?? { ok: true } };
}
