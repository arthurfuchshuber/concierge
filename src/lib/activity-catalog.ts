/**
 * CATÁLOGO DE ATIVIDADES DAS TELAS (Fase 51, 18/12/2026).
 *
 * Cada linha diz como uma rotina de tela (nome do `createServerFn`) vira UMA linha de `account_user_activities`:
 * área, tipo de evento, slug da ação, a frase em português simples e, quando houver, o registro de onde vem o
 * imóvel (consulta só leitura por id). O registro acontece DEPOIS que a rotina deu certo, fora do caminho da
 * resposta (`activity-log.server.ts`): falha aqui nunca quebra limpeza, check-in, atendimento ou qualquer fluxo.
 *
 * Regra D9: as frases dizem o FATO ("Atualizou o código da fechadura"), nunca o valor. Campos de acesso e
 * dados bancários não entram no `diff` (o sanitizador ainda troca qualquer chave sensível por `[RESTRITO]`).
 * Edição do imóvel, do Dossiê e das credenciais (M7.5.75): o `diff` leva só os NOMES do que mudou, comparando o antes
 * com o depois (`property-edit-scope.ts`); nenhum valor entra.
 *
 * Puro: o servidor faz as leituras declaradas em `lookup`/`before` e chama `describe`.
 */
import { PLAYBOOK_FIELDS } from "./playbook-catalog";
import type { ActivityArea, ActivityDiff, ActivityEventType } from "./activity-log";
import { buildDiff, isSensitiveKey } from "./activity-log";

type Obj = Record<string, unknown>;

export type ActivityLookup = {
  table: string;
  /** Chave do pedido que traz o id do registro. */
  idFrom: string;
  /** Colunas lidas (além de `property_id` quando `hasProperty`). */
  columns: string[];
  /** A tabela tem `property_id`. */
  hasProperty?: boolean;
};

export type ActivityDescribeInput = {
  payload: Obj;
  result: Obj;
  /** Registro lido por `lookup` (depois da ação). */
  record: Obj | null;
  /** Registro lido por `before` (antes da ação). */
  before: Obj | null;
};

export type ActivityDescription = {
  eventType: ActivityEventType;
  area: ActivityArea;
  action: string;
  summary: string;
  entityType?: string | null;
  entityId?: string | null;
  diff?: ActivityDiff | null;
  /** Imóvel quando não vem do pedido nem do `lookup`. */
  propertyId?: string | null;
  /** Edição do cadastro: a frase termina com os nomes dos campos alterados (quando ela já não diz qual foi). */
  listFields?: boolean;
};

export type ActivityCatalogEntry = {
  /** Chave do pedido com o imóvel. */
  propertyFrom?: string;
  /** Registro lido depois da ação (imóvel e contexto da frase); com lista, vale o primeiro cujo id veio no pedido. */
  lookup?: ActivityLookup | readonly ActivityLookup[];
  /** Registro lido ANTES da ação, para o antes/depois. */
  before?: ActivityLookup;
  /** `null` = nada a registrar (ex.: etapa que já estava concluída). */
  describe: (input: ActivityDescribeInput) => ActivityDescription | null;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const brl = (cents: unknown): string | null =>
  typeof cents === "number" && Number.isFinite(cents)
    ? (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : null;
const brlReais = (v: unknown): string | null =>
  typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : null;
const dayLabel = (iso: unknown): string | null => {
  const s = str(iso);
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
};
const quote = (v: unknown, max = 80): string => {
  const s = str(v);
  if (!s) return "";
  return ` “${s.length > max ? `${s.slice(0, max - 1)}…` : s}”`;
};
const CLEANING_TYPE: Record<string, string> = { normal: "normal", completa: "completa" };
const ROLE: Record<string, string> = { owner: "Titular", agent: "Operador", viewer: "Leitura" };
const TASK_STATUS: Record<string, string> = { done: "Concluiu", pending: "Reabriu", canceled: "Cancelou" };

/** Rótulo do campo do Dossiê e se ele é dado de acesso (D9). */
export function playbookFieldInfo(rowId: string): { label: string; secret: boolean } {
  const [kind, ...rest] = String(rowId ?? "").split(":");
  const key = rest.join(":");
  if (kind === "f") {
    const meta = PLAYBOOK_FIELDS.find((f) => f.key === key);
    if (meta) return { label: meta.label, secret: meta.secret || isSensitiveKey(key) };
    return { label: key.replace(/_/g, " "), secret: isSensitiveKey(key) };
  }
  if (kind === "custom") {
    const secret = key.startsWith("cred") || isSensitiveKey(key);
    return { label: secret ? "linha de acesso" : "linha personalizada", secret };
  }
  if (kind === "faq") return { label: "pergunta frequente", secret: false };
  return { label: "campo", secret: isSensitiveKey(rowId) };
}

const STAKEHOLDER_DIFF_KEYS = [
  "name",
  "trade_name",
  "category",
  "email",
  "phone",
  "cep",
  "address",
  "district",
  "city",
  "state",
  "notes",
  "status",
  "contract_start",
  "contract_end",
  "doc",
];

const RESERVATION_LOOKUP: ActivityLookup = { table: "property_reservations", idFrom: "reservationId", columns: ["id"], hasProperty: true };
const ARRIVAL_STATUS_LOOKUP: ActivityLookup = {
  table: "guest_arrival_status",
  idFrom: "statusId",
  columns: ["id", "cleaning_price_cents", "cleaning_type"],
  hasProperty: true,
};
const LOG_LOOKUP: ActivityLookup = { table: "guide_access_logs", idFrom: "logId", columns: ["id", "guest_name"], hasProperty: true };
const STAY_LOOKUPS: readonly ActivityLookup[] = [RESERVATION_LOOKUP, LOG_LOOKUP];
const CLEANING_LOOKUPS: readonly ActivityLookup[] = [ARRIVAL_STATUS_LOOKUP, RESERVATION_LOOKUP, LOG_LOOKUP];
const CONVERSATION_LOOKUP: ActivityLookup = {
  table: "property_chat_conversations",
  idFrom: "conversationId",
  columns: ["id", "guest_name"],
  hasProperty: true,
};
const TASK_LOOKUP: ActivityLookup = { table: "tasks", idFrom: "taskId", columns: ["id", "title", "status"], hasProperty: true };
const LEDGER_LOOKUP: ActivityLookup = {
  table: "owner_ledger_entries",
  idFrom: "id",
  columns: ["id", "description", "amount", "due_date", "direction", "paid_at"],
  hasProperty: true,
};

function guestOf(record: Obj | null): string {
  const g = str(record?.["guest_name"]);
  return g ? ` de ${g.split(/\s+/)[0]}` : "";
}

function advanceDescription(p: Obj, r: Obj): ActivityDescription | null {
  if (r["alreadyDone"]) return null;
  const from = String(p["from"] ?? "");
  const entityId = str(p["reservationId"]) ?? str(p["logId"]);
  const entityType = p["reservationId"] ? "reservation" : "guide_log";
  if (from === "checkin")
    return { eventType: "conclude", area: "checkin_checkout", action: "confirmou_checkin", summary: "Confirmou o check-in", entityType, entityId };
  if (from === "stay" || from === "checkout")
    return { eventType: "conclude", area: "checkin_checkout", action: "confirmou_checkout", summary: "Confirmou o check-out", entityType, entityId };
  if (from === "cleaning") {
    if (p["skipCleaning"])
      return { eventType: "conclude", area: "limpezas", action: "limpeza_nao_realizada", summary: "Marcou que a limpeza não será realizada", entityType, entityId };
    const t = CLEANING_TYPE[String(p["cleaningType"] ?? "normal")] ?? "normal";
    return { eventType: "conclude", area: "limpezas", action: "concluiu_limpeza", summary: `Concluiu a limpeza (${t})`, entityType, entityId };
  }
  return null;
}

export const ACTIVITY_CATALOG: Readonly<Record<string, ActivityCatalogEntry>> = {
  // ── Check-in, check-out e limpezas do funil ──────────────────────────────
  advanceArrival: {
    lookup: STAY_LOOKUPS,
    describe: ({ payload, result }) => advanceDescription(payload, result),
  },
  revertArrival: {
    lookup: STAY_LOOKUPS,
    describe: ({ payload }) => ({
      eventType: "reopen",
      area: "checkin_checkout",
      action: "desfez_etapa",
      summary: "Desfez uma etapa da estadia (voltou o card para a etapa anterior)",
      entityType: payload["reservationId"] ? "reservation" : "guide_log",
      entityId: str(payload["reservationId"]) ?? str(payload["logId"]),
    }),
  },
  markNoShow: {
    lookup: STAY_LOOKUPS,
    describe: ({ payload }) => ({
      eventType: "update",
      area: "reservas",
      action: "marcou_nao_comparecimento",
      summary: "Marcou que o hóspede não compareceu",
      entityType: "reservation",
      entityId: str(payload["reservationId"]) ?? str(payload["logId"]),
    }),
  },
  updateGuestStayDates: {
    lookup: { table: "guide_access_logs", idFrom: "logId", columns: ["id", "checkin_date", "checkout_date"], hasProperty: true },
    before: { table: "guide_access_logs", idFrom: "logId", columns: ["checkin_date", "checkout_date"] },
    describe: ({ payload, before, record }) => ({
      eventType: "update",
      area: "reservas",
      action: "alterou_datas_estadia",
      summary: "Alterou as datas da estadia",
      entityType: "guide_log",
      entityId: str(payload["logId"]),
      diff: buildDiff(before, record, ["checkin_date", "checkout_date"]),
    }),
  },
  createManualCleaning: {
    propertyFrom: "propertyId",
    describe: ({ payload, result }) => {
      if (result["conflict"] || result["needsConfirmation"]) return null;
      const day = dayLabel(payload["date"]);
      const value = brl(payload["cents"]);
      return {
        eventType: "create",
        area: "limpezas",
        action: "criou_limpeza",
        summary: `Criou uma limpeza ${CLEANING_TYPE[String(payload["cleaningType"])] ?? ""}${day ? ` para ${day}` : ""}${value ? ` (${value})` : ""}`.replace(/\s+/g, " "),
        entityType: "cleaning",
        entityId: str(result["statusId"]) ?? str(result["id"]),
      };
    },
  },
  concludeManualCleaning: {
    lookup: ARRIVAL_STATUS_LOOKUP,
    describe: ({ payload }) => ({
      eventType: "conclude",
      area: "limpezas",
      action: payload["skip"] ? "limpeza_nao_realizada" : "concluiu_limpeza",
      summary: payload["skip"] ? "Marcou que a limpeza não será realizada" : "Concluiu a limpeza",
      entityType: "cleaning",
      entityId: str(payload["statusId"]),
    }),
  },
  reopenManualCleaning: {
    lookup: ARRIVAL_STATUS_LOOKUP,
    describe: ({ payload }) => ({
      eventType: "reopen",
      area: "limpezas",
      action: "reabriu_limpeza",
      summary: "Reabriu a limpeza",
      entityType: "cleaning",
      entityId: str(payload["statusId"]),
    }),
  },
  setCleaningAssignment: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({
      eventType: "update",
      area: "limpezas",
      action: payload["providerId"] ? "atribuiu_prestador" : "retirou_prestador",
      summary: payload["providerId"] ? "Definiu o prestador da limpeza" : "Retirou o prestador da limpeza",
      entityType: "cleaning",
      entityId: str(payload["statusId"]) ?? str(payload["reservationId"]) ?? str(payload["logId"]),
      diff: { provider_id: { before: null, after: payload["providerId"] ?? null } },
    }),
  },
  setCleaningPriceOverride: {
    describe: ({ payload }) => ({
      eventType: "update",
      area: "limpezas",
      action: "alterou_valor_limpeza",
      summary: `Alterou o valor da limpeza para ${brl(payload["cents"]) ?? "outro valor"}${quote(payload["reason"])}`,
      entityType: "cleaning",
      entityId: str(payload["statusId"]) ?? str(payload["reservationId"]) ?? str(payload["logId"]),
    }),
    lookup: CLEANING_LOOKUPS,
  },
  setCleaningType: {
    lookup: ARRIVAL_STATUS_LOOKUP,
    before: { table: "guest_arrival_status", idFrom: "statusId", columns: ["cleaning_type"] },
    describe: ({ payload, before, record }) => ({
      eventType: "update",
      area: "limpezas",
      action: "alterou_tipo_limpeza",
      summary: `Alterou o tipo da limpeza para ${CLEANING_TYPE[String(record?.["cleaning_type"] ?? "")] ?? "outro tipo"}`,
      entityType: "cleaning",
      entityId: str(payload["statusId"]),
      diff: buildDiff(before, record, ["cleaning_type"]),
    }),
  },

  // ── Pendências ───────────────────────────────────────────────────────────
  createTask: {
    propertyFrom: "propertyId",
    describe: ({ payload, result }) => ({
      eventType: "create",
      area: "pendencias",
      action: "criou_pendencia",
      summary: `Criou a pendência${quote(payload["title"])}`,
      entityType: "task",
      entityId: str(result["id"]) ?? str((result["task"] as Obj | undefined)?.["id"]),
    }),
  },
  setTaskStatus: {
    lookup: TASK_LOOKUP,
    before: { table: "tasks", idFrom: "taskId", columns: ["status"] },
    describe: ({ payload, before, record }) => {
      const status = String(payload["status"] ?? "");
      const verb = TASK_STATUS[status] ?? "Atualizou";
      return {
        eventType: status === "done" ? "conclude" : status === "pending" ? "reopen" : "update",
        area: "pendencias",
        action: status === "done" ? "concluiu_pendencia" : status === "pending" ? "reabriu_pendencia" : "cancelou_pendencia",
        summary: `${verb} a pendência${quote(record?.["title"])}`,
        entityType: "task",
        entityId: str(payload["taskId"]),
        diff: buildDiff(before, { status }, ["status"]),
      };
    },
  },
  deleteTasks: {
    describe: ({ payload }) => {
      const n = Array.isArray(payload["taskIds"]) ? payload["taskIds"].length : 0;
      return { eventType: "delete", area: "pendencias", action: "excluiu_pendencias", summary: n > 1 ? `Excluiu ${n} pendências` : "Excluiu uma pendência", entityType: "task" };
    },
  },
  setTasksStatusBulk: {
    describe: ({ payload }) => {
      const n = Array.isArray(payload["taskIds"]) ? payload["taskIds"].length : 0;
      const verb = TASK_STATUS[String(payload["status"] ?? "")] ?? "Atualizou";
      return { eventType: "update", area: "pendencias", action: "alterou_pendencias_em_lote", summary: `${verb} ${n || "várias"} pendências de uma vez`, entityType: "task" };
    },
  },

  // ── Atendimento ──────────────────────────────────────────────────────────
  claimHandoffConversation: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "update",
      area: "atendimento",
      action: "assumiu_atendimento",
      summary: `Assumiu a conversa${guestOf(record)}`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },
  transferHandoffConversation: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "update",
      area: "atendimento",
      action: "transferiu_atendimento",
      summary: `Transferiu a conversa${guestOf(record)} para outra pessoa da equipe`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },
  releaseHandoffConversation: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "update",
      area: "atendimento",
      action: "devolveu_para_ia",
      summary: `Devolveu a conversa${guestOf(record)} para a IA`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },
  resolveHandoffConversation: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "conclude",
      area: "atendimento",
      action: "encerrou_atendimento",
      summary: `Encerrou o atendimento${guestOf(record)}`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },
  reopenHandoffConversation: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "reopen",
      area: "atendimento",
      action: "reabriu_atendimento",
      summary: `Reabriu o atendimento${guestOf(record)}`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },
  sendHandoffMessage: {
    lookup: CONVERSATION_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: "create",
      area: "atendimento",
      action: payload["internalNote"] ? "nota_interna" : "enviou_mensagem",
      summary: payload["internalNote"] ? `Escreveu uma nota interna na conversa${guestOf(record)}` : `Enviou mensagem ao hóspede${guestOf(record)}`,
      entityType: "conversation",
      entityId: str(payload["conversationId"]),
    }),
  },

  // ── Dossiê e acessos ─────────────────────────────────────────────────────
  savePlaybookRow: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => {
      const info = playbookFieldInfo(String(payload["rowId"] ?? ""));
      if (info.secret)
        return {
          eventType: "update",
          area: "acessos",
          action: "alterou_dado_acesso",
          summary: `Atualizou o dado de acesso “${info.label}”`,
          entityType: "playbook_field",
          entityId: str(payload["rowId"]),
        };
      return {
        eventType: "update",
        area: "dossie",
        action: "editou_campo_dossie",
        summary: `Editou “${info.label}” no Dossiê`,
        entityType: "playbook_field",
        entityId: str(payload["rowId"]),
      };
    },
  },
  savePlaybookParts: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => {
      const info = playbookFieldInfo(String(payload["rowId"] ?? ""));
      return {
        eventType: "update",
        area: info.secret ? "acessos" : "dossie",
        action: info.secret ? "alterou_dado_acesso" : "editou_campo_dossie",
        summary: info.secret ? `Atualizou o dado de acesso “${info.label}”` : `Editou “${info.label}” no Dossiê`,
        entityType: "playbook_field",
        entityId: str(payload["rowId"]),
      };
    },
  },
  savePlaybookAudience: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({
      eventType: "update",
      area: "dossie",
      action: "alterou_audiencia_dossie",
      summary: `Mudou quem vê “${playbookFieldInfo(String(payload["rowId"] ?? "")).label}” no Dossiê`,
      entityType: "playbook_field",
      entityId: str(payload["rowId"]),
    }),
  },
  addPlaybookRow: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => {
      const secret = isSensitiveKey(String(payload["label"] ?? ""));
      return {
        eventType: "create",
        area: secret ? "acessos" : "dossie",
        action: secret ? "criou_linha_acesso" : "criou_linha_dossie",
        summary: secret ? "Criou uma linha de acesso no Dossiê" : `Criou a linha${quote(payload["label"])} no Dossiê`,
        entityType: "playbook_field",
      };
    },
  },
  deletePlaybookRow: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => {
      const info = playbookFieldInfo(String(payload["rowId"] ?? ""));
      return {
        eventType: "delete",
        area: info.secret ? "acessos" : "dossie",
        action: "excluiu_linha_dossie",
        summary: `Excluiu “${info.label}” do Dossiê`,
        entityType: "playbook_field",
        entityId: str(payload["rowId"]),
      };
    },
  },
  savePropertyAccess: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({
      eventType: "update",
      area: "acessos",
      action: "alterou_acessos",
      summary: "Atualizou os dados de acesso do imóvel",
      entityType: "property_access",
      entityId: str(payload["propertyId"]),
      listFields: true,
    }),
  },
  savePlaybookNote: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => {
      const info = playbookFieldInfo(String(payload["rowId"] ?? ""));
      return {
        eventType: "update",
        area: info.secret ? "acessos" : "dossie",
        action: "editou_nota_dossie",
        summary: `Editou a nota de “${info.label}” no Dossiê`,
        entityType: "playbook_field",
        entityId: str(payload["rowId"]),
      };
    },
  },
  bulkUpdatePlaybookEntries: {
    describe: () => ({
      eventType: "update",
      area: "dossie",
      action: "replicou_linha_dossie",
      summary: "Replicou uma linha do Dossiê de outro imóvel",
      entityType: "playbook_field",
      listFields: true,
    }),
  },
  pushListingSettingsFn: {
    propertyFrom: "propertyId",
    describe: ({ payload }) =>
      payload["dryRun"] === true
        ? null
        : { eventType: "update", area: "dossie", action: "editou_campo_anuncio", summary: "Editou o anúncio pelo Dossiê", entityType: "listing", entityId: str(payload["propertyId"]), listFields: true },
  },

  // ── Cadastro do imóvel ───────────────────────────────────────────────────
  upsertProperty: {
    propertyFrom: "id",
    describe: ({ payload }) => ({ eventType: "update", area: "imoveis", action: "editou_imovel", summary: "Editou o cadastro do imóvel", entityType: "property", entityId: str(payload["id"]), listFields: true }),
  },
  bulkUpdateProperties: {
    describe: () => ({ eventType: "update", area: "imoveis", action: "editou_imoveis_em_massa", summary: "Editou o cadastro em uma edição em massa", entityType: "property", listFields: true }),
  },
  transferPropertyOwner: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({ eventType: "update", area: "imoveis", action: "trocou_proprietario", summary: "Trocou o proprietário do imóvel", entityType: "property", entityId: str(payload["propertyId"]) }),
  },

  // ── Proprietários e prestadores ──────────────────────────────────────────
  saveStakeholder: {
    describe: ({ payload, result, before }) => {
      const owner = payload["kind"] === "owner";
      const isNew = !payload["id"];
      const name = quote(payload["name"]);
      const after: Obj = { ...payload };
      return {
        eventType: isNew ? "create" : "update",
        area: owner ? "proprietarios" : "prestadores",
        action: `${isNew ? "cadastrou" : "editou"}_${owner ? "proprietario" : "prestador"}`,
        summary: `${isNew ? "Cadastrou" : "Editou o cadastro d"}${isNew ? (owner ? " o proprietário" : " o prestador") : owner ? "o proprietário" : "o prestador"}${name}`,
        entityType: owner ? "owner" : "provider",
        entityId: str(payload["id"]) ?? str(result["id"]),
        diff: isNew ? null : buildDiff(before, after, STAKEHOLDER_DIFF_KEYS),
      };
    },
  },
  deleteStakeholder: {
    describe: ({ payload }) => {
      const owner = payload["kind"] === "owner";
      return {
        eventType: "delete",
        area: owner ? "proprietarios" : "prestadores",
        action: owner ? "excluiu_proprietario" : "excluiu_prestador",
        summary: owner ? "Excluiu um proprietário" : "Excluiu um prestador de serviço",
        entityType: owner ? "owner" : "provider",
        entityId: str(payload["id"]),
      };
    },
  },
  setStakeholderStatus: {
    describe: ({ payload }) => {
      const owner = payload["kind"] === "owner";
      return {
        eventType: "update",
        area: owner ? "proprietarios" : "prestadores",
        action: "alterou_situacao_cadastro",
        summary: owner ? "Alterou a situação de um proprietário" : "Alterou a situação de um prestador de serviço",
        entityType: owner ? "owner" : "provider",
        entityId: str(payload["id"]),
        diff: { status: { before: null, after: payload["status"] ?? null } },
      };
    },
  },
  linkPropertyToOwner: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({
      eventType: "update",
      area: "proprietarios",
      action: payload["link"] ? "vinculou_imovel_proprietario" : "desvinculou_imovel_proprietario",
      summary: payload["link"] ? "Vinculou o imóvel a um proprietário" : "Desvinculou o imóvel de um proprietário",
      entityType: "property",
    }),
  },
  linkPropertyToProvider: {
    propertyFrom: "propertyId",
    describe: ({ payload }) => ({
      eventType: "update",
      area: "prestadores",
      action: payload["link"] === false ? "desvinculou_imovel_prestador" : "vinculou_imovel_prestador",
      summary: payload["link"] === false ? "Desvinculou o imóvel de um prestador de serviço" : "Vinculou o imóvel a um prestador de serviço",
      entityType: "property",
    }),
  },

  // ── Financeiro dos proprietários ─────────────────────────────────────────
  saveOwnerLedgerEntry: {
    propertyFrom: "propertyId",
    before: LEDGER_LOOKUP,
    describe: ({ payload, result, before }) => {
      const isNew = !payload["id"];
      const kind = payload["direction"] === "payable" ? "a pagar" : "a receber";
      const after: Obj = {
        description: payload["description"],
        amount: payload["amount"],
        due_date: payload["dueDate"],
        direction: payload["direction"],
      };
      return {
        eventType: isNew ? "create" : "update",
        area: "financeiro",
        action: isNew ? "criou_lancamento" : "editou_lancamento",
        summary: `${isNew ? "Criou" : "Editou"} o lançamento ${kind}${quote(payload["description"])}${brlReais(payload["amount"]) ? ` (${brlReais(payload["amount"])})` : ""}${payload["paid"] ? ", pago" : ""}`,
        entityType: "ledger_entry",
        entityId: str(payload["id"]) ?? str(result["id"]),
        diff: isNew ? null : buildDiff(before, after, ["description", "amount", "due_date", "direction"]),
      };
    },
  },
  setOwnerLedgerPaid: {
    lookup: LEDGER_LOOKUP,
    describe: ({ payload, record }) => ({
      eventType: payload["paid"] ? "conclude" : "reopen",
      area: "financeiro",
      action: payload["paid"] ? "liquidou_lancamento" : "desfez_liquidacao",
      summary: `${payload["paid"] ? "Marcou como pago" : "Marcou como não pago"} o lançamento${quote(record?.["description"])}`,
      entityType: "ledger_entry",
      entityId: str(payload["id"]),
    }),
  },
  deleteOwnerLedgerEntry: {
    before: LEDGER_LOOKUP,
    describe: ({ payload, before }) => ({
      eventType: "delete",
      area: "financeiro",
      action: "excluiu_lancamento",
      summary: `Excluiu o lançamento${quote(before?.["description"])}`,
      entityType: "ledger_entry",
      entityId: str(payload["id"]),
      propertyId: str(before?.["property_id"]),
    }),
  },
  uploadOwnerLooseDoc: {
    describe: ({ payload }) => ({
      eventType: "create",
      area: "documentos",
      action: "enviou_documento",
      summary: `Enviou o documento${quote(payload["name"])} para a ficha do proprietário`,
      entityType: "owner_document",
    }),
  },
  deleteOwnerLooseDoc: {
    describe: ({ payload }) => ({
      eventType: "delete",
      area: "documentos",
      action: "excluiu_documento",
      summary: "Excluiu um documento da ficha do proprietário",
      entityType: "owner_document",
      entityId: str(payload["id"]),
    }),
  },

  // ── Equipe e permissões ──────────────────────────────────────────────────
  inviteTeamMember: {
    describe: ({ payload }) => ({
      eventType: "create",
      area: "equipe",
      action: "convidou_membro",
      summary: `Convidou ${str(payload["email"]) ?? "uma pessoa"} para a equipe (${ROLE[String(payload["role"] ?? "agent")] ?? "Operador"})`,
      entityType: "team_invite",
    }),
  },
  revokeTeamInvite: {
    describe: ({ payload }) => ({ eventType: "delete", area: "equipe", action: "cancelou_convite", summary: "Cancelou um convite da equipe", entityType: "team_invite", entityId: str(payload["inviteId"]) }),
  },
  resendTeamInvite: {
    describe: ({ payload }) => ({ eventType: "update", area: "equipe", action: "reenviou_convite", summary: "Reenviou um convite da equipe", entityType: "team_invite", entityId: str(payload["inviteId"]) }),
  },
  removeTeamMember: {
    describe: ({ payload }) => ({ eventType: "delete", area: "equipe", action: "removeu_membro", summary: "Removeu uma pessoa da equipe", entityType: "team_member", entityId: str(payload["memberId"]) }),
  },
  updateTeamMemberRole: {
    describe: ({ payload }) => ({
      eventType: "update",
      area: "equipe",
      action: "alterou_papel",
      summary: `Mudou o papel de uma pessoa da equipe para ${ROLE[String(payload["role"] ?? "")] ?? "outro papel"}`,
      entityType: "team_member",
      entityId: str(payload["memberId"]),
      diff: { papel: { before: null, after: ROLE[String(payload["role"] ?? "")] ?? payload["role"] ?? null } },
    }),
  },
  updateMemberPermission: {
    describe: ({ payload }) => ({
      eventType: "update",
      area: "equipe",
      action: payload["granted"] ? "concedeu_permissao" : "retirou_permissao",
      summary: `${payload["granted"] ? "Concedeu" : "Retirou"} a permissão “${String(payload["permission"] ?? "")}” de uma pessoa da equipe`,
      entityType: "team_member",
      entityId: str(payload["memberUserId"]),
      diff: { [String(payload["permission"] ?? "permissao")]: { before: !payload["granted"], after: !!payload["granted"] } },
    }),
  },

  // ── Chaves de API ────────────────────────────────────────────────────────
  createApiKey: {
    describe: ({ payload, result }) => ({
      eventType: "create",
      area: "api_keys",
      action: "criou_chave_api",
      summary: `Criou a chave de API${quote(payload["name"])}`,
      entityType: "api_key",
      entityId: str(result["id"]) ?? str((result["key"] as Obj | undefined)?.["id"]),
    }),
  },
  revokeApiKey: {
    describe: ({ payload }) => ({ eventType: "delete", area: "api_keys", action: "revogou_chave_api", summary: "Revogou uma chave de API", entityType: "api_key", entityId: str(payload["id"]) }),
  },
};

/** Tabela do cadastro por tipo, para o "antes" de `saveStakeholder`. */
export function stakeholderBeforeLookup(payload: Obj): ActivityLookup | null {
  if (!payload["id"]) return null;
  return {
    table: payload["kind"] === "owner" ? "property_owners" : "service_providers",
    idFrom: "id",
    columns: STAKEHOLDER_DIFF_KEYS,
  };
}

export function activityEntryFor(name: string): ActivityCatalogEntry | null {
  return Object.prototype.hasOwnProperty.call(ACTIVITY_CATALOG, name) ? ACTIVITY_CATALOG[name]! : null;
}
