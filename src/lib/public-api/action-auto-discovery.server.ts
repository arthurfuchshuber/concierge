/**
 * AUTO-DESCOBERTA DE AÇÕES (01/01/2027, diretriz do titular: recurso, ação ou edição nova das telas não pode
 * depender de cadastro manual para entrar na API).
 *
 * Uma rotina NOVA entra sozinha quando o módulo dela está em `MODULE_CONVENTIONS` e ela segue o formato das telas
 * (`<nome>`, `parse<Nome>` e `run<Nome>`), sem linha em `API_ACTIONS` nem em `SCREEN_COVERAGE`. A permissão vem do
 * módulo; o tipo (leitura/escrita) vem do nome.
 *
 * A rotina roda com o cliente de serviço, SEM a proteção de linha do banco, e ninguém leu o código dela para a API.
 * Por isso a ação automática é fechada em tudo o que não dá para provar na própria chamada:
 *  - o pedido precisa trazer ao menos um registro que a API prove ser da conta (imóvel, reserva, pendência…): uma
 *    lista sem identificador poderia devolver dados de todas as contas;
 *  - identificador de nome desconhecido (`id`, `code`, `token`, `path`, `slug`…) é recusado;
 *  - chave restrita a alguns imóveis não alcança ação automática;
 *  - mexeu em valor, exige `finance:write`; leitura de área com valores exige `finance:read`.
 * O que ficar de fora por essas travas ganha uma linha em `API_ACTIONS` (o motor diz o motivo na resposta).
 */
import type { ApiActionDef, ProofKind } from "./actions";
import { API_ACTIONS } from "./actions";
import { SCREEN_COVERAGE } from "./coverage";
import type { ApiScope } from "./scopes";

type Convention = {
  resource: "tasks" | "cleanings" | "reservations" | "chat" | "properties" | "stakeholders" | "finance" | "integrations" | "ai";
  area: string;
  /** Permissões a mais na leitura e na escrita. */
  readAlso?: readonly ApiScope[];
  writeAlso?: readonly ApiScope[];
};

const tasks: Convention = { resource: "tasks", area: "Pendências", readAlso: ["finance:read"] };
const cleanings: Convention = { resource: "cleanings", area: "Limpezas", readAlso: ["finance:read"] };
const chat: Convention = { resource: "chat", area: "Atendimento" };
const properties: Convention = { resource: "properties", area: "Imóvel", readAlso: ["access:read"], writeAlso: ["access:write"] };
const stakeholders: Convention = { resource: "stakeholders", area: "Cadastros", readAlso: ["finance:read"] };
const finance: Convention = { resource: "finance", area: "Financeiro" };
const integrations: Convention = { resource: "integrations", area: "Integrações" };
const ai: Convention = { resource: "ai", area: "Inteligência Artificial" };

/** Módulo (`src/lib/<módulo>.functions.ts`) → área. Módulo fora daqui (equipe, assinatura, fiscal, bancos…) nunca entra sozinho. */
export const MODULE_CONVENTIONS: Readonly<Record<string, Convention>> = {
  tasks,
  recurrences: tasks,
  "service-situations": tasks,
  dashboard: { resource: "reservations", area: "Operação", readAlso: ["finance:read"] },
  "manual-cleaning": cleanings,
  "cleaning-price": cleanings,
  "cleaning-assign": cleanings,
  handoff: chat,
  "chat-attachments": chat,
  playbook: properties,
  properties,
  "property-credentials": properties,
  "city-references": properties,
  stakeholders,
  "provider-categories": stakeholders,
  "owner-finance": finance,
  "finance-edit": finance,
  "finance-entry": finance,
  "airbnb-account": integrations,
  "channex-mode": integrations,
  "channex-twins": integrations,
  clicksign: integrations,
  "guest-ai-decision": ai,
  atendimento: ai,
  "guest-ai-learning": ai,
};

/** Nome do campo → o que a API prova. Só nomes sem duas leituras: `id` e `ownerId` de proprietário ficam de fora. */
const PROOF_BY_FIELD: Readonly<Record<string, ProofKind>> = {
  propertyId: "property", propertyIds: "property", property_id: "property",
  conversationId: "conversation", conversationIds: "conversation",
  messageId: "message",
  taskId: "task", taskIds: "task",
  reservationId: "reservation",
  logId: "guest_form",
  recordId: "record",
  recurrenceId: "recurrence",
  providerId: "provider",
  activityId: "activity",
  situationId: "situation",
  categoryId: "category",
  memberId: "member",
  inviteId: "invite",
  decisionId: "decision",
  learningId: "learning",
  ownerId: "account",
  accountOwnerId: "account",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Texto que aponta para um registro ou recurso: sem prova, não passa. */
const REFERENCE_FIELD = /(^ids?$|Ids?$|_ids?$|(code|token|slug|path|url|email|key|ref)s?$)/i;
const MONEY_FIELD = /(amount|cents|price|cost|fee|payout|paid|payer|valor)/i;
const READ_NAME = /^(list|get|find|search|preview)[A-Z]/;
const pascal = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export const isReadName = (name: string) => READ_NAME.test(name);

/** Definição que o módulo e o nome dão a uma rotina ainda sem linha no catálogo. */
export function conventionDef(name: string, module: string): ApiActionDef | null {
  const c = Object.hasOwn(MODULE_CONVENTIONS, module) ? MODULE_CONVENTIONS[module] : undefined;
  if (!c) return null;
  const kind = isReadName(name) ? "read" : "write";
  const also = kind === "read" ? c.readAlso : c.writeAlso;
  return {
    name,
    module,
    kind,
    scope: `${c.resource}:${kind}` as ApiScope,
    ...(also ? { also } : {}),
    area: c.area,
    what: `Ação incluída automaticamente a partir da tela (${name})`,
    wide: true,
    auto: true,
  };
}

const classified = (name: string) => Object.hasOwn(SCREEN_COVERAGE, name) || API_ACTIONS.some((a) => a.name === name);

type Loaders = Readonly<Record<string, () => Promise<Record<string, unknown>>>>;

/** A rotina tem o formato das telas neste módulo: função de tela, validador e corpo. */
const isScreenRoutine = (mod: Record<string, unknown>, name: string) =>
  [name, `parse${pascal(name)}`, `run${pascal(name)}`].every((k) => k in mod && typeof mod[k] === "function");

async function load(loaders: Loaders, module: string): Promise<Record<string, unknown> | null> {
  try {
    return (await loaders[module]?.()) ?? null;
  } catch (e) {
    console.warn("[public-api] módulo não carregou na auto-descoberta", module, e instanceof Error ? e.message.slice(0, 120) : "erro");
    return null;
  }
}

/** Todas as ações automáticas que existem agora. */
export async function discoverActions(loaders: Loaders): Promise<ApiActionDef[]> {
  const found = await Promise.all(
    Object.keys(MODULE_CONVENTIONS).map(async (module) => {
      const mod = await load(loaders, module);
      if (!mod) return [];
      return Object.keys(mod)
        .filter((name) => !classified(name) && isScreenRoutine(mod, name))
        .flatMap((name) => conventionDef(name, module) ?? []);
    }),
  );
  return found.flat().sort((a, b) => a.name.localeCompare(b.name));
}

export async function discoverAction(name: string, loaders: Loaders): Promise<ApiActionDef | undefined> {
  if (!/^[a-z][A-Za-z0-9]*$/.test(name) || classified(name)) return undefined;
  return (await discoverActions(loaders)).find((a) => a.name === name);
}

/**
 * Confere o pedido já validado de uma ação automática. Devolve o que precisa ser provado (`ids`), se há um
 * registro que ancore o pedido na conta, se mexe em valor, e o primeiro campo que não dá para provar.
 */
export function inspectAutoRequest(data: unknown) {
  const ids: Record<string, ProofKind> = {};
  let anchored = false;
  let money = false;
  let unknown: string | null = null;
  const walk = (value: unknown, path: string, field: string) => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v, path, field);
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k, k);
    } else if (value !== undefined && value !== null) {
      if (MONEY_FIELD.test(path)) money = true;
      if (typeof value !== "string" || value === "") return;
      const kind = Object.hasOwn(PROOF_BY_FIELD, field) ? PROOF_BY_FIELD[field] : undefined;
      if (UUID.test(value) && kind) {
        ids[path] = kind;
        if (kind !== "account") anchored = true;
      } else if (UUID.test(value) || REFERENCE_FIELD.test(field)) unknown ??= path;
    }
  };
  walk(data, "", "");
  return { ids, anchored, money, unknown: unknown as string | null };
}
