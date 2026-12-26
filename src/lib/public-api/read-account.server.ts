/**
 * LEITURAS DA CONTA NA API v1 (17/12/2026, titular: tudo que a conta permite entra na API): documentos em PDF,
 * contratos do ClickSign, cadastros de proprietários e prestadores, atendimento, integrações e dados de acesso.
 * Tudo parte da conta da chave (`caller.ownerId`) e, quando o dado é de imóvel, dos imóveis que a chave vê.
 * Só leitura: este arquivo não tem `insert`, `update`, `upsert` nem `delete`. O ARQUIVO de um documento ou
 * contrato é baixado pela mesma rotina da tela, depois de conferida a posse aqui.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { CREDENTIAL_ENTRY_KEY_PREFIX } from "@/lib/playbook-build";
import { isSecretLabel } from "./listing-fields";
import { ApiNotFoundError, ApiRuleError } from "./handler.server";
import {
  CONTRACT_COLUMNS,
  CONVERSATION_COLUMNS,
  DOCUMENT_COLUMNS,
  MESSAGE_COLUMNS,
  PROVIDER_EXTRA_COLUMNS,
  STAKEHOLDER_COLUMNS,
  projectContract,
  projectConversation,
  projectDocument,
  projectMessage,
  projectStakeholder,
} from "./projections";
import { apiAccessFields, type ApiFieldDef } from "./property-fields";
import { readBanks } from "./read.server";

type Row = Record<string, unknown>;
export type StakeholderKind = "owner" | "provider";
export const STAKEHOLDER_TABLE: Record<StakeholderKind, string> = { owner: "property_owners", provider: "service_providers" };
const stakeholderColumns = (kind: StakeholderKind) => (kind === "provider" ? `${STAKEHOLDER_COLUMNS}, ${PROVIDER_EXTRA_COLUMNS}` : STAKEHOLDER_COLUMNS);

async function rows(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw new Error("public-api read failed");
  return (data ?? []) as Row[];
}

/** Chave restrita a imóveis: só os proprietários desses imóveis. `null` = a conta inteira. */
export async function ownerIdsInReach(db: ApiDb, caller: ApiCaller, propertyIds: string[]): Promise<string[] | null> {
  if (caller.propertyIds === null) return null;
  if (propertyIds.length === 0) return [];
  const props = await rows(db.from("properties").select("id, owner_contact_id").in("id", propertyIds).order("id").range(0, 999));
  return [...new Set(props.map((p) => p["owner_contact_id"]).filter((v): v is string => typeof v === "string"))];
}

/** Chave restrita a imóveis: só os prestadores vinculados a esses imóveis. `null` = a conta inteira. */
export async function providerIdsInReach(db: ApiDb, caller: ApiCaller, propertyIds: string[]): Promise<string[] | null> {
  if (caller.propertyIds === null) return null;
  if (propertyIds.length === 0) return [];
  const links = await rows(
    db.from("property_providers").select("id, provider_id").eq("account_owner_id", caller.ownerId).in("property_id", propertyIds).order("id").range(0, 999),
  );
  return [...new Set(links.map((l) => l["provider_id"]).filter((v): v is string => typeof v === "string"))];
}

const stakeholderIdsInReach = (db: ApiDb, caller: ApiCaller, propertyIds: string[], kind: StakeholderKind) =>
  kind === "owner" ? ownerIdsInReach(db, caller, propertyIds) : providerIdsInReach(db, caller, propertyIds);

// ---------------------------------- Documentos em PDF ----------------------------------

export async function readDocuments(db: ApiDb, caller: ApiCaller, propertyIds: string[], q: { ownerId: string | null; limit: number; offset: number }) {
  const reach = await ownerIdsInReach(db, caller, propertyIds);
  if (reach && reach.length === 0) return { data: [], hasMore: false };
  let query = db.from("owner_loose_documents").select(DOCUMENT_COLUMNS).eq("account_owner_id", caller.ownerId);
  if (reach) query = query.in("stakeholder_id", reach);
  if (q.ownerId) query = query.eq("stakeholder_id", q.ownerId);
  const list = await rows(query.order("created_at", { ascending: false }).order("id").range(q.offset, q.offset + q.limit));
  return { data: list.slice(0, q.limit).map(projectDocument), hasMore: list.length > q.limit };
}

export async function documentById(db: ApiDb, caller: ApiCaller, propertyIds: string[], id: string) {
  const { data, error } = await db.from("owner_loose_documents").select(DOCUMENT_COLUMNS).eq("id", id).eq("account_owner_id", caller.ownerId).maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  const reach = row ? await ownerIdsInReach(db, caller, propertyIds) : null;
  if (!row || (reach && !reach.includes(String(row["stakeholder_id"])))) throw new ApiNotFoundError("Documento não encontrado.");
  return projectDocument(row);
}

/** O PDF em base64, pela rotina da Ficha do Proprietário (confere a pasta da conta antes de baixar). */
export async function readDocumentFile(db: ApiDb, caller: ApiCaller, propertyIds: string[], id: string) {
  const doc = await documentById(db, caller, propertyIds, id);
  const { runGetOwnerLooseDocFile } = await import("@/lib/owner-finance.functions");
  try {
    const file = await runGetOwnerLooseDocFile({ id }, { supabase: db as never, userId: caller.ownerId });
    return { ...doc, content_type: "application/pdf", content_base64: file.base64 };
  } catch (e) {
    // The screen routine refused (missing file, path outside the account folder): the API answers the same rule.
    console.warn("[public-api] document file", id, e instanceof Error ? e.message : "");
    throw new ApiRuleError("Arquivo indisponível.");
  }
}

// ---------------------------------- Contratos (ClickSign) ----------------------------------

export type ContractQuery = { status: "signed" | "pending" | "canceled" | null; limit: number; offset: number };
const CONTRACT_STATUS = { signed: "closed", canceled: "canceled" } as const;

export async function readContracts(db: ApiDb, caller: ApiCaller, propertyIds: string[], restricted: boolean, q: ContractQuery) {
  if (restricted && propertyIds.length === 0) return { data: [], hasMore: false };
  let query = db.from("clicksign_documents").select(CONTRACT_COLUMNS).eq("account_owner_id", caller.ownerId);
  if (restricted) query = query.in("property_id", propertyIds);
  if (q.status === "signed" || q.status === "canceled") query = query.eq("status", CONTRACT_STATUS[q.status]);
  if (q.status === "pending") query = query.not("status", "in", "(closed,canceled)");
  const list = await rows(query.order("created_at", { ascending: false }).order("id").range(q.offset, q.offset + q.limit));
  return { data: list.slice(0, q.limit).map(projectContract), hasMore: list.length > q.limit };
}

export async function contractById(db: ApiDb, caller: ApiCaller, propertyIds: string[], id: string) {
  const { data, error } = await db.from("clicksign_documents").select(CONTRACT_COLUMNS).eq("id", id).eq("account_owner_id", caller.ownerId).maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  const outOfReach = caller.propertyIds !== null && !(typeof row?.["property_id"] === "string" && propertyIds.includes(row["property_id"]));
  if (!row || outOfReach) throw new ApiNotFoundError("Contrato não encontrado.");
  return projectContract(row);
}

/** O contrato com o arquivo, baixado do ClickSign pela rotina da tela (link renovado, só dos servidores dele). */
export async function readContractFile(db: ApiDb, caller: ApiCaller, propertyIds: string[], id: string) {
  const contract = await contractById(db, caller, propertyIds, id);
  const { runGetClicksignDocumentFile } = await import("@/lib/clicksign.functions");
  try {
    const file = await runGetClicksignDocumentFile({ id }, { supabase: db, userId: caller.ownerId });
    return { ...contract, content_type: file.contentType, content_base64: file.base64 };
  } catch (e) {
    // ClickSign refused or the file is gone: the API answers the rule without provider detail.
    console.warn("[public-api] contract file", id, e instanceof Error ? e.message : "");
    throw new ApiRuleError("Não foi possível baixar o arquivo deste contrato agora.");
  }
}

// ---------------------------------- Proprietários e prestadores ----------------------------------

export async function readStakeholders(db: ApiDb, caller: ApiCaller, propertyIds: string[], kind: StakeholderKind) {
  let query = db.from(STAKEHOLDER_TABLE[kind]).select(stakeholderColumns(kind)).eq("account_owner_id", caller.ownerId);
  const reach = await stakeholderIdsInReach(db, caller, propertyIds, kind);
  if (reach && reach.length === 0) return [];
  if (reach) query = query.in("id", reach);
  return (await rows(query.order("name").order("id").range(0, 999))).map((r) => projectStakeholder(r, kind));
}

/** Linha inteira do cadastro (para mesclar numa alteração) e a projeção. Outra conta ou fora do alcance = 404. */
export async function stakeholderRow(db: ApiDb, caller: ApiCaller, propertyIds: string[], kind: StakeholderKind, id: string): Promise<Row> {
  const { data, error } = await db.from(STAKEHOLDER_TABLE[kind]).select(stakeholderColumns(kind)).eq("id", id).eq("account_owner_id", caller.ownerId).maybeSingle();
  if (error) throw new Error("public-api read failed");
  const row = data as Row | null;
  const reach = row ? await stakeholderIdsInReach(db, caller, propertyIds, kind) : null;
  if (!row || (reach && !reach.includes(id))) throw new ApiNotFoundError("Cadastro não encontrado.");
  return row;
}

export async function stakeholderById(db: ApiDb, caller: ApiCaller, propertyIds: string[], kind: StakeholderKind, id: string) {
  return projectStakeholder(await stakeholderRow(db, caller, propertyIds, kind, id), kind);
}

// ---------------------------------- Atendimento ----------------------------------

export const CONVERSATION_STATUSES = ["ai", "needs_human", "assigned", "resolved"] as const;
export type ConversationQuery = { status: (typeof CONVERSATION_STATUSES)[number] | null; limit: number; offset: number };

export async function readConversations(db: ApiDb, propertyIds: string[], q: ConversationQuery) {
  if (propertyIds.length === 0) return { data: [], hasMore: false };
  let query = db.from("property_chat_conversations").select(CONVERSATION_COLUMNS).in("property_id", propertyIds);
  if (q.status) query = query.eq("status", q.status);
  const list = await rows(query.order("last_message_at", { ascending: false }).order("id").range(q.offset, q.offset + q.limit));
  return { data: list.slice(0, q.limit).map(projectConversation), hasMore: list.length > q.limit };
}

export async function conversationById(db: ApiDb, propertyIds: string[], id: string) {
  if (propertyIds.length === 0) throw new ApiNotFoundError("Conversa não encontrada.");
  const { data, error } = await db.from("property_chat_conversations").select(CONVERSATION_COLUMNS).eq("id", id).in("property_id", propertyIds).maybeSingle();
  if (error) throw new Error("public-api read failed");
  if (!data) throw new ApiNotFoundError("Conversa não encontrada.");
  return projectConversation(data as Row);
}

export async function readMessages(db: ApiDb, propertyIds: string[], conversationId: string, q: { limit: number; offset: number }) {
  const conversation = await conversationById(db, propertyIds, conversationId);
  const list = await rows(
    db.from("property_chat_messages").select(MESSAGE_COLUMNS).eq("conversation_id", conversationId).order("created_at", { ascending: false }).order("id").range(q.offset, q.offset + q.limit),
  );
  return { conversation, data: list.slice(0, q.limit).map(projectMessage), hasMore: list.length > q.limit };
}

// ---------------------------------- Integrações ----------------------------------

/**
 * O que está conectado na conta. As integrações com credencial própria são lidas da própria tabela (uma nova aparece
 * sozinha); chave, token e segredo de webhook nunca são selecionados.
 */
export async function readIntegrations(db: ApiDb, caller: ApiCaller) {
  const creds = await rows(
    db.from("host_integration_credentials").select("provider, status, environment, last_verified_at, last_sync_at, webhook_last_event_at, updated_at").eq("owner_id", caller.ownerId).order("provider").range(0, 99),
  );
  const airbnb = await rows(db.from("airbnb_accounts").select("id, title, status, connected_at, disconnected_at").eq("owner_id", caller.ownerId).order("connected_at").range(0, 99));
  const banks = await readBanks(db, caller);
  const { getAccountMode } = await import("@/lib/channex-mode.server");
  const mode = (await getAccountMode(caller.ownerId)).mode;
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return [
    ...creds.map((c) => ({
      integration: String(c["provider"]),
      connected: c["status"] === "active",
      status: text(c["status"]),
      last_verified_at: text(c["last_verified_at"]),
      last_sync_at: text(c["last_sync_at"]),
      last_event_at: text(c["webhook_last_event_at"]),
    })),
    {
      integration: "airbnb",
      connected: airbnb.some((a) => a["status"] === "active" && !a["disconnected_at"]),
      mode,
      accounts: airbnb.map((a) => ({ id: String(a["id"]), name: text(a["title"]), status: text(a["status"]), connected_at: text(a["connected_at"]), disconnected_at: text(a["disconnected_at"]) })),
    },
    {
      integration: "banks",
      connected: banks.length > 0,
      connections: banks.map((b) => ({ id: b.id, name: b.name, source: b.source, status: b.status, last_synced_at: b.last_synced_at })),
    },
  ];
}

// ---------------------------------- Dados de acesso do imóvel ----------------------------------

function accessValue(def: ApiFieldDef, property: Row, entries: Map<string, string | null>) {
  const base = { field: def.key, label: def.label, section: def.section };
  if (!def.column) return { ...base, value: entries.get(`f:${def.key}`) ?? null };
  const v = property[def.column];
  if (def.valueType === "bool") return { ...base, value: v === true };
  if (def.valueType === "int") return { ...base, value: typeof v === "number" ? v : null };
  return { ...base, value: typeof v === "string" && v.trim() ? v : null };
}

/** Linha criada à mão no Dossiê que guarda dado de acesso: credencial personalizada ou nome que fala de senha, código, Wi-Fi… */
export function isManualAccessRow(key: string, label: string): boolean {
  return key.startsWith("custom:") && !!label && (key.startsWith(CREDENTIAL_ENTRY_KEY_PREFIX) || isSecretLabel(label));
}

/**
 * Senhas, códigos, Wi-Fi e instruções de entrada do imóvel: os campos de acesso que o Dossiê edita, mais as linhas
 * de acesso criadas à mão (`custom: true`), que ficam fora de `/properties/{id}/fields`.
 */
export async function readAccessFields(db: ApiDb, propertyId: string, only?: string) {
  const defs = apiAccessFields().filter((d) => !only || d.key === only);
  const columns = [...new Set(defs.map((d) => d.column).filter((c): c is string => !!c))].sort();
  const prop = await db.from("properties").select(["id", ...columns].join(", ")).eq("id", propertyId).maybeSingle();
  if (prop.error || !prop.data) throw new Error("public-api read failed");
  const entryRows = await rows(db.from("property_playbook_entries").select("field_key, value, custom_label, section_num").eq("property_id", propertyId).order("field_key").range(0, 999));
  const entries = new Map(entryRows.map((r) => [String(r["field_key"]), typeof r["value"] === "string" && r["value"].trim() ? r["value"] : null]));
  const manual = entryRows
    .map((r) => ({ key: String(r["field_key"] ?? ""), label: typeof r["custom_label"] === "string" ? r["custom_label"].trim() : "", row: r }))
    .filter((m) => isManualAccessRow(m.key, m.label) && (!only || m.key === only))
    .map((m) => ({ field: m.key, label: m.label, section: typeof m.row["section_num"] === "number" ? m.row["section_num"] : null, custom: true, value: entries.get(m.key) ?? null }));
  return [...defs.map((d) => accessValue(d, prop.data as Row, entries)), ...manual];
}
