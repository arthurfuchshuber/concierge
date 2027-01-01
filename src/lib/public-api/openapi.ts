/**
 * Especificação OpenAPI 3.0 da API v1, montada do registro de rotas, do catálogo de ações e da lista de permissões:
 * nada escrito à mão por rota, então recurso novo aparece sozinho e o que sai, sai também. Puro.
 */
import { SITE_ORIGIN } from "@/lib/site-url";
import { API_ACTIONS, type ApiActionDef } from "./actions";
import { API_RESOURCES, type ApiResource } from "./registry";
import { API_SCOPES, API_SCOPE_LABELS } from "./scopes";

type Json = Record<string, unknown>;

const ref = (name: string): Json => ({ $ref: `#/components/responses/${name}` });

const ERRORS: Record<string, { status: string; description: string }> = {
  InvalidRequest: { status: "400", description: "Pedido inválido" },
  Unauthorized: { status: "401", description: "Chave ausente ou inválida" },
  Denied: { status: "403", description: "A chave não tem a permissão ou o imóvel" },
  NotFound: { status: "404", description: "Registro ou rota não encontrada" },
  RuleDenied: { status: "422", description: "Recusa de uma regra do sistema" },
  RateLimited: { status: "429", description: "Muitas requisições" },
  Unavailable: { status: "503", description: "Serviço indisponível no momento" },
};

function responses(success: string): Json {
  return { [success]: { description: "Sucesso", content: { "application/json": { schema: {} } } }, ...Object.fromEntries(Object.entries(ERRORS).map(([name, e]) => [e.status, ref(name)])) };
}

/** Nomes dos campos da frase `params` do registro ("property_id, start, end", "value ou parts", "nenhum"). */
export function paramNames(params: string): string[] {
  if (params === "nenhum") return [];
  return params.replace(/\([^)]*\)/g, "").split(/,| ou /).map((p) => p.trim()).filter((p) => /^[a-z][a-z0-9_]*$/i.test(p));
}

/** Campos com formato fechado que a especificação declara por completo. */
const BODY_SCHEMAS: Record<string, Json> = {};
for (const step of ["checkin", "checkout"]) {
  BODY_SCHEMAS[`/reservations/{id}/${step}`] = {
    type: "object",
    description: "Todos opcionais. São declarações de quem chama: o sistema registra, não verifica. Sem valor padrão; etapa já concluída não recebe evidência.",
    properties: {
      method: { type: "string", enum: ["manual", "operator", "facial", "document", "pin", "sensor", "api"] },
      confidence: { type: "string", enum: ["confirmed", "estimated", "unverified"] },
      evidence_note: { type: "string", maxLength: 500 },
      evidence_url: { type: "string", maxLength: 1000, description: "Endereço https sem usuário e senha, ou caminho devolvido por POST /files (purpose record) para o mesmo imóvel." },
    },
  };
}

function operation(resource: ApiResource): Json {
  const pathNames = [...resource.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
  const names = paramNames(resource.params);
  const inQuery = resource.method === "GET" || resource.method === "DELETE";
  const parameters = [
    ...pathNames.map((name) => ({ name, in: "path", required: true, schema: { type: "string" } })),
    ...(inQuery ? names.map((name) => ({ name, in: "query", required: false, schema: { type: "string" } })) : []),
  ];
  const schema = BODY_SCHEMAS[resource.path] ?? (!inQuery && names.length ? { type: "object", properties: Object.fromEntries(names.map((n) => [n, {}])) } : null);
  return {
    operationId: `${resource.method.toLowerCase()}${resource.path.replace(/[^a-z0-9]+(\w)?/gi, (_, c: string | undefined) => (c ?? "").toUpperCase())}`,
    summary: resource.what,
    ...(resource.scope ? { "x-permission": resource.scope } : {}),
    ...(resource.needs ? { "x-values-permission": resource.needs } : {}),
    "x-fields": resource.params,
    ...(parameters.length ? { parameters } : {}),
    ...(schema ? { requestBody: { required: false, content: { "application/json": { schema } } } } : {}),
    responses: responses(resource.method === "POST" && resource.path === "/files" ? "201" : "200"),
  };
}

function actionOperation(action: ApiActionDef): Json {
  const ids = Object.entries(action.ids ?? {}).filter(([name, kind]) => kind !== "account" && !name.includes("."));
  return {
    operationId: `action_${action.name}`,
    summary: action.what,
    tags: [action.area],
    description: "Roda a mesma rotina da tela, com os mesmos campos; a lista de campos abaixo traz só os identificadores.",
    "x-permissions": [action.scope, ...(action.also ?? [])],
    "x-type": action.kind,
    requestBody: {
      required: false,
      content: { "application/json": { schema: { type: "object", additionalProperties: true, properties: Object.fromEntries(ids.map(([name]) => [name, {}])) } } },
    },
    responses: responses("200"),
  };
}

export function openApiDocument(discovered: readonly ApiActionDef[] = []): Json {
  const paths: Record<string, Json> = {};
  for (const resource of API_RESOURCES) {
    if (resource.path === "/actions/{name}") continue;
    (paths[resource.path] ??= {})[resource.method.toLowerCase()] = operation(resource);
  }
  for (const action of [...API_ACTIONS, ...discovered]) paths[`/actions/${action.name}`] = { post: actionOperation(action) };
  return {
    openapi: "3.0.3",
    info: {
      title: "API pública do ConciergeIA",
      version: "v1",
      description: "Autenticação por chave da conta. O que uma chave pode fazer agora está em GET /capabilities.",
    },
    servers: [{ url: `${SITE_ORIGIN}/api/public/v1` }],
    security: [{ apiKey: [] }],
    "x-permissions": Object.fromEntries(API_SCOPES.map((s) => [s, API_SCOPE_LABELS[s].title])),
    paths,
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer" } },
      schemas: {
        Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
      responses: Object.fromEntries(Object.entries(ERRORS).map(([name, e]) => [name, { description: e.description, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }])),
    },
  };
}
