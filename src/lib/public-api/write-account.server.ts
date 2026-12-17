/**
 * ESCRITAS DA CONTA NA API v1 (17/12/2026, titular: tudo que a conta permite, ler e escrever). Como em
 * `write.server.ts`, nenhuma regra nova mora aqui e este arquivo não grava em tabela: cada escrita chama a MESMA
 * rotina da tela (documentos por `runUploadOwnerLooseDoc`/`runDeleteOwnerLooseDoc`; contratos por
 * `runSyncClicksignDocuments`; cadastros por `runSaveStakeholder`; mensagem por `runSendHandoffMessage`, o envio
 * humano do Atendimento; dados de acesso por `runSavePlaybookRow`, a rotina do Dossiê). Aqui só se confere que o
 * registro é da conta e do alcance da chave. Toda escrita vai para a trilha de auditoria, sem conteúdo.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { isSecretLabel } from "./listing-fields";
import { ApiInputError, ApiNotFoundError, ApiRuleError } from "./handler.server";
import { apiAccessFieldDef } from "./property-fields";
import {
  conversationById,
  documentById,
  ownerIdsInReach,
  readAccessFields,
  stakeholderById,
  stakeholderRow,
  type StakeholderKind,
} from "./read-account.server";
import { audit, guarded } from "./write.server";

type Row = Record<string, unknown>;
const ACCOUNT_WIDE = "Esta chave é restrita a alguns imóveis e esta ação vale para a conta inteira.";

// ---------------------------------- Documentos em PDF ----------------------------------

export const MAX_DOCUMENT_BODY_BYTES = 21 * 1024 * 1024;

export async function uploadDocument(db: ApiDb, caller: ApiCaller, visible: string[], input: { ownerId: string; name: string; base64: string }) {
  const reach = await ownerIdsInReach(db, caller, visible);
  const { data, error } = await db.from("property_owners").select("id").eq("id", input.ownerId).eq("account_owner_id", caller.ownerId).maybeSingle();
  if (error) throw new Error("public-api read failed");
  if (!data || (reach && !reach.includes(input.ownerId))) throw new ApiNotFoundError("Proprietário não encontrado.");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64)) throw new ApiInputError('O campo "content_base64" deve ser o PDF em base64.');
  const { runUploadOwnerLooseDoc } = await import("@/lib/owner-finance.functions");
  const res = await guarded(() =>
    runUploadOwnerLooseDoc({ ownerId: input.ownerId, accountOwnerId: caller.ownerId, name: input.name, base64: input.base64 }, { supabase: db as never, userId: caller.ownerId }),
  );
  await audit(caller, "owner_loose_doc_upload", res.id, { metadata: { stakeholder_id: input.ownerId, name: input.name } }, "owner_loose_documents");
  return documentById(db, caller, visible, res.id);
}

export async function removeDocument(db: ApiDb, caller: ApiCaller, visible: string[], id: string) {
  const before = await documentById(db, caller, visible, id);
  const { runDeleteOwnerLooseDoc } = await import("@/lib/owner-finance.functions");
  await guarded(() => runDeleteOwnerLooseDoc({ id }, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, "owner_loose_doc_delete", id, { metadata: { stakeholder_id: before.owner_id, name: before.name } }, "owner_loose_documents");
  return { id, removed: true };
}

// ---------------------------------- Contratos (ClickSign) ----------------------------------

/** Busca no ClickSign os contratos da conta, pela rotina do botão "Sincronizar". Nunca sobrescreve data definida à mão. */
export async function syncContracts(db: ApiDb, caller: ApiCaller) {
  if (caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);
  const { runSyncClicksignDocuments } = await import("@/lib/clicksign.functions");
  const res = (await guarded(() => runSyncClicksignDocuments({ overwriteContractStart: false }, { supabase: db, userId: caller.ownerId }))) as Row;
  const count = (k: string) => (typeof res[k] === "number" ? (res[k] as number) : 0);
  const out = { synced: true, total: count("total"), new: count("inserted"), updated: count("updated") };
  await audit(caller, "clicksign_sync", caller.ownerId, { metadata: out }, "clicksign_documents");
  return out;
}

// ---------------------------------- Proprietários e prestadores ----------------------------------

export const STAKEHOLDER_TEXT_FIELDS = {
  name: 160,
  trade_name: 160,
  doc: 40,
  birth_date: 20,
  email: 200,
  phone: 40,
  phone_country: 4,
  cep: 12,
  address: 300,
  district: 120,
  city: 120,
  state: 60,
  notes: 4000,
  contract_start: 20,
  contract_end: 20,
} as const;
export type StakeholderPatch = Partial<Record<keyof typeof STAKEHOLDER_TEXT_FIELDS, string | null>> & {
  person_type?: "pf" | "pj";
  doc_type?: "cpf" | "cnpj";
  categories?: string[];
};

const s = (v: unknown) => (typeof v === "string" ? v : null);

/**
 * Cria ou altera o cadastro pela rotina da Ficha (valida CPF/CNPJ, completa cidade e coordenadas, registra a linha do
 * tempo). Na alteração, o que não foi enviado fica como está. A situação (ativo, pausado, cancelado) não muda por
 * aqui: tem fluxo próprio na tela, com prazos e confirmações.
 */
export async function saveStakeholderViaKey(db: ApiDb, caller: ApiCaller, visible: string[], kind: StakeholderKind, id: string | null, patch: StakeholderPatch) {
  if (caller.propertyIds !== null) throw new ApiRuleError(ACCOUNT_WIDE);
  const cur: Row = id ? await stakeholderRow(db, caller, visible, kind, id) : {};
  const pick = (k: keyof typeof STAKEHOLDER_TEXT_FIELDS) => (patch[k] !== undefined ? patch[k] : s(cur[k]));
  const name = pick("name");
  if (!name) throw new ApiInputError('Informe o nome em "name".');
  const categories = patch.categories ?? (Array.isArray(cur["categories"]) ? (cur["categories"] as string[]) : []);
  const data = {
    kind,
    accountOwnerId: caller.ownerId,
    id,
    name,
    trade_name: pick("trade_name"),
    category: s(cur["category"]),
    ...(kind === "provider" ? { categories } : {}),
    person_type: patch.person_type ?? (cur["person_type"] === "pj" ? ("pj" as const) : ("pf" as const)),
    doc_type: patch.doc_type ?? (cur["doc_type"] === "cnpj" ? ("cnpj" as const) : ("cpf" as const)),
    doc: pick("doc"),
    birth_date: pick("birth_date"),
    email: pick("email"),
    phone: pick("phone"),
    phone_country: pick("phone_country"),
    cep: pick("cep"),
    address: pick("address"),
    district: pick("district"),
    city: pick("city"),
    state: pick("state"),
    notes: pick("notes"),
    status: (["active", "inactive", "paused", "canceled"] as const).find((v) => v === cur["status"]) ?? ("active" as const),
    contract_start: pick("contract_start"),
    contract_end: pick("contract_end"),
    is_company: cur["is_company"] === true,
    company: (cur["company"] as never) ?? null,
  };
  const { runSaveStakeholder } = await import("@/lib/stakeholders.functions");
  const res = await guarded(() => runSaveStakeholder(data, { supabase: db, userId: caller.ownerId }));
  await audit(caller, id ? "stakeholder_update" : "stakeholder_create", res.id, { metadata: { kind, changed: Object.keys(patch) } }, kind === "owner" ? "property_owners" : "service_providers");
  return stakeholderById(db, caller, visible, kind, res.id);
}

// ---------------------------------- Atendimento ----------------------------------

/**
 * Envia a mensagem pela rotina de envio humano do Atendimento, em nome do titular da chave: mesmo canal da conversa,
 * mesma trava de responsável e a mesma pausa da IA que uma resposta da equipe provoca. Nota interna não vai ao hóspede.
 */
export async function sendConversationMessage(db: ApiDb, caller: ApiCaller, visible: string[], conversationId: string, input: { content: string; internalNote: boolean }) {
  const conversation = await conversationById(db, visible, conversationId);
  const { runSendHandoffMessage } = await import("@/lib/handoff.functions");
  const res = await guarded(() => runSendHandoffMessage({ conversationId, content: input.content, internalNote: input.internalNote }, { supabase: db as never, userId: caller.ownerId }));
  await audit(caller, input.internalNote ? "chat_internal_note" : "chat_message_send", conversationId, { metadata: { propertyId: conversation.property_id, channel: conversation.channel } }, "property_chat_conversations");
  return { sent: true, conversation_id: conversationId, message_id: res.messageId, channel: res.channel ?? conversation.channel, internal_note: input.internalNote };
}

// ---------------------------------- Dados de acesso do imóvel ----------------------------------

const MANUAL_ACCESS_ONLY = "Por aqui só entram linhas de acesso (senha, código, fechadura, PIN, Wi-Fi, cofre ou alarme). Para as demais, use /properties/{id}/fields.";

function accessText(value: unknown): string {
  if (value != null && (typeof value !== "string" || value.length > 4000)) throw new ApiInputError('O campo "value" deve ser um texto de até 4000 caracteres.');
  return (value as string | null) ?? "";
}

/** A linha de acesso criada à mão existe neste imóvel? (o mesmo 404 para o que não existe e o que não é de acesso) */
async function manualAccessRow(db: ApiDb, propertyId: string, field: string) {
  const [row] = (await readAccessFields(db, propertyId, field)).filter((f) => f.field === field && "custom" in f);
  if (!row) throw new ApiNotFoundError("Dado de acesso não encontrado.");
  return row;
}

/** Altera UM dado de acesso pela rotina do Dossiê. A trilha guarda só o nome do campo, nunca a senha ou o código. */
export async function updateAccessField(db: ApiDb, caller: ApiCaller, visible: string[], propertyId: string, input: { field: unknown; value: unknown }) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (typeof input.field !== "string" || !input.field) throw new ApiInputError('Informe o campo em "field".');
  const { runSavePlaybookRow } = await import("@/lib/playbook.functions");
  if (input.field.startsWith("custom:")) {
    const field = input.field;
    await manualAccessRow(db, propertyId, field);
    const value = accessText(input.value);
    await guarded(() => runSavePlaybookRow({ propertyId, rowId: field, value }, { supabase: db, userId: caller.ownerId }));
    await audit(caller, "property_access_update", propertyId, { metadata: { propertyId, field } }, "properties");
    return manualAccessRow(db, propertyId, field);
  }
  const def = apiAccessFieldDef(input.field);
  if (!def) throw new ApiInputError(`O campo "${input.field}" não é um dado de acesso editável.`);
  let value: string;
  if (def.valueType === "bool") {
    if (typeof input.value !== "boolean") throw new ApiInputError('O campo "value" deve ser true ou false.');
    value = input.value ? "true" : "false";
  } else {
    value = accessText(input.value);
  }
  await guarded(() => runSavePlaybookRow({ propertyId, rowId: `f:${def.key}`, value }, { supabase: db, userId: caller.ownerId }));
  await audit(caller, "property_access_update", propertyId, { metadata: { propertyId, field: def.key } }, "properties");
  const [field] = await readAccessFields(db, propertyId, def.key);
  return field;
}

/** Cria uma linha de acesso à mão no Dossiê ("Adicionar campo" da tela), sempre restrita a quem tem reserva ativa. */
export async function addAccessField(db: ApiDb, caller: ApiCaller, visible: string[], propertyId: string, input: { label: string; value: unknown; section: number }) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (!isSecretLabel(input.label)) throw new ApiRuleError(MANUAL_ACCESS_ONLY);
  const { runAddPlaybookRow } = await import("@/lib/playbook.functions");
  const res = await guarded(() => runAddPlaybookRow({ propertyId, section: input.section, label: input.label, value: accessText(input.value), audience: "G" }, { supabase: db, userId: caller.ownerId }));
  await audit(caller, "property_access_create", propertyId, { metadata: { propertyId, field: res.rowId } }, "properties");
  return manualAccessRow(db, propertyId, res.rowId);
}

/** Exclui uma linha de acesso criada à mão. Os campos de acesso do catálogo não se excluem: limpe o valor. */
export async function removeAccessField(db: ApiDb, caller: ApiCaller, visible: string[], propertyId: string, field: unknown) {
  if (!visible.includes(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
  if (typeof field !== "string" || !field) throw new ApiInputError('Informe o campo em "field".');
  if (!field.startsWith("custom:")) throw new ApiRuleError("Este campo de acesso não é excluído: envie o valor vazio para limpar.");
  await manualAccessRow(db, propertyId, field);
  const { runDeletePlaybookRow } = await import("@/lib/playbook.functions");
  await guarded(() => runDeletePlaybookRow({ propertyId, rowId: field }, { supabase: db, userId: caller.ownerId }));
  await audit(caller, "property_access_delete", propertyId, { metadata: { propertyId, field } }, "properties");
  return { field, removed: true };
}

/** Lê do corpo do pedido só os campos de cadastro conhecidos; `null` limpa o campo, ausente mantém. */
export function stakeholderPatchOf(body: Record<string, unknown>): StakeholderPatch {
  const patch: StakeholderPatch = {};
  for (const [key, max] of Object.entries(STAKEHOLDER_TEXT_FIELDS) as Array<[keyof typeof STAKEHOLDER_TEXT_FIELDS, number]>) {
    const v = body[key];
    if (v === undefined) continue;
    if (v !== null && (typeof v !== "string" || v.length > max)) throw new ApiInputError(`O campo "${key}" deve ser um texto de até ${max} caracteres.`);
    patch[key] = v === null ? null : (v as string).trim() || null;
  }
  if (body["person_type"] !== undefined) {
    if (body["person_type"] !== "pf" && body["person_type"] !== "pj") throw new ApiInputError('O campo "person_type" aceita: pf, pj.');
    patch.person_type = body["person_type"];
  }
  if (body["doc_type"] !== undefined) {
    if (body["doc_type"] !== "cpf" && body["doc_type"] !== "cnpj") throw new ApiInputError('O campo "doc_type" aceita: cpf, cnpj.');
    patch.doc_type = body["doc_type"];
  }
  if (body["categories"] !== undefined) {
    const list = body["categories"];
    if (!Array.isArray(list) || list.length > 20 || list.some((c) => typeof c !== "string" || c.length > 60)) throw new ApiInputError('O campo "categories" deve ser uma lista de até 20 textos.');
    patch.categories = (list as string[]).map((c) => c.trim()).filter(Boolean);
  }
  return patch;
}
