/**
 * CASCA DAS ROTAS DA API DE LEITURA v1 (17/12/2026). Cada rota declara UM escopo e uma leitura; a casca cuida
 * de cabeçalhos defensivos (`securePublicHandler`: sem cache, sem "adivinhar" tipo, erro genérico), identidade
 * da chave, limite de uso, escopo e do corte por imóvel. Só existe `GET`: os demais métodos respondem 405.
 */
import { securePublicHandler } from "@/lib/public-response-security.server";
import { apiError, authenticateApiRequest, type ApiCaller, type ApiDb } from "./auth.server";
import { narrowToProperty, visiblePropertyIds } from "./read.server";
import type { ApiScope } from "./scopes";
import type { EditCapture } from "@/lib/property-edit-activity.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ApiInputError extends Error {}

export function isoDateParam(params: URLSearchParams, name: string): string | null {
  const raw = params.get(name);
  if (raw == null || raw === "") return null;
  if (!ISO_DATE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw) {
    throw new ApiInputError(`O parâmetro "${name}" deve ser uma data no formato AAAA-MM-DD.`);
  }
  return raw;
}

export function intParam(params: URLSearchParams, name: string, fallback: number, min: number, max: number): number {
  const raw = params.get(name);
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ApiInputError(`O parâmetro "${name}" deve ser um número inteiro entre ${min} e ${max}.`);
  }
  return n;
}

export function enumParam<T extends string>(params: URLSearchParams, name: string, allowed: readonly T[]): T | null {
  const raw = params.get(name);
  if (raw == null || raw === "") return null;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new ApiInputError(`O parâmetro "${name}" aceita: ${allowed.join(", ")}.`);
  }
  return raw as T;
}

export function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Data de hoje no fuso da operação (Brasília), para os padrões de período. */
export function todayIso(nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(nowMs));
}

/** Período máximo do resumo de repasses, em dias. */
export const PAYOUT_SUMMARY_MAX_DAYS = 366;

/** Período do resumo de repasses: padrão últimos 30 dias até hoje; `to` inclusivo; no máximo 366 dias. */
export function payoutSummaryRange(params: URLSearchParams, nowMs: number = Date.now()): { from: string; to: string } {
  const to = isoDateParam(params, "to") ?? todayIso(nowMs);
  const from = isoDateParam(params, "from") ?? addDays(to, -30);
  if (from > to) throw new ApiInputError('"to" deve ser igual ou posterior a "from".');
  if (daysBetween(from, to) > PAYOUT_SUMMARY_MAX_DAYS) throw new ApiInputError(`O período máximo é de ${PAYOUT_SUMMARY_MAX_DAYS} dias.`);
  return { from, to };
}

/** Período do extrato dos canais: padrão últimos 12 meses; no máximo 10 anos, para o histórico inteiro sair de uma vez. */
export function statementRange(params: URLSearchParams, nowMs: number = Date.now()): { from: string; to: string } {
  const to = isoDateParam(params, "to") ?? todayIso(nowMs);
  const from = isoDateParam(params, "from") ?? addDays(to, -365);
  if (from > to) throw new ApiInputError('"to" deve ser igual ou posterior a "from".');
  if (daysBetween(from, to) > 3660) throw new ApiInputError("O período máximo é de 10 anos.");
  return { from, to };
}

export function channelParam(params: URLSearchParams): string | null {
  const raw = params.get("channel");
  if (!raw) return null;
  if (!/^[a-z0-9_]{2,40}$/.test(raw)) throw new ApiInputError('O parâmetro "channel" é inválido.');
  return raw;
}

/** Número do anúncio no canal: filtra um anúncio só, sem o gêmeo. */
export function listingIdParam(params: URLSearchParams): string | null {
  const raw = params.get("listing_id");
  if (!raw) return null;
  if (!/^\d{1,30}$/.test(raw)) throw new ApiInputError('O parâmetro "listing_id" é inválido.');
  return raw;
}

export type ApiReadContext = {
  caller: ApiCaller;
  db: ApiDb;
  params: URLSearchParams;
  /** Imóveis que esta chamada pode ler (já cortados pelo `property_id` do pedido). */
  propertyIds: string[];
  /** A chave tem `finance:read`? Sem ele nenhum valor sai. */
  finance: boolean;
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } });

const methodNotAllowed = securePublicHandler("public-api", () =>
  apiError(405, "method_not_allowed", "Esta API é somente leitura: use GET.", { Allow: "GET" }),
);

async function adminDb(): Promise<ApiDb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as ApiDb;
}

/** Recusa de regra de negócio (data com reserva, conta no Modo Leve…): responde 422 com a mensagem. */
export class ApiRuleError extends Error {}
/** Registro que a chave não alcança (de outra conta, de outro imóvel ou inexistente): o mesmo 404. */
export class ApiNotFoundError extends Error {}
/** A ação pede uma permissão a mais que a chave não tem (ex.: alterar valores sem `finance:write`): 403. */
export class ApiScopeError extends Error {
  constructor(readonly scope: ApiScope) {
    super(`Esta chave não tem a permissão "${scope}".`);
  }
}

/** Exige uma permissão adicional dentro de uma rota (a principal já foi conferida na entrada). */
export function requireScope(caller: ApiCaller, scope: ApiScope): void {
  if (!caller.scopes.includes(scope)) throw new ApiScopeError(scope);
}

export type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type ApiCallContext = ApiReadContext & {
  /** Corpo JSON do pedido (objeto); vazio nos pedidos sem corpo. */
  body: Record<string, unknown>;
  /** Parâmetros do caminho (ex.: `id`). */
  pathParams: Record<string, string>;
};
export type ApiOperation = {
  scope: ApiScope | null;
  run: (ctx: ApiCallContext) => Promise<unknown>;
  status?: number;
  /** Tamanho máximo do corpo; só o envio de arquivo pede mais que o padrão (pode depender do caminho, como nas ações). */
  maxBodyBytes?: number | ((pathParams: Record<string, string>) => number);
};

const MAX_BODY_BYTES = 16_384;

async function readJsonBody(request: Request, max = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) throw new ApiInputError("O corpo do pedido é grande demais.");
  const text = await request.text();
  if (!text.trim()) return {};
  if (text.length > max) throw new ApiInputError("O corpo do pedido é grande demais.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* silent — malformed JSON is answered as an invalid request below */
    throw new ApiInputError("O corpo do pedido deve ser um JSON válido.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ApiInputError("O corpo do pedido deve ser um objeto JSON.");
  return parsed as Record<string, unknown>;
}

export function uuidField(value: unknown, name: string): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new ApiInputError(`O campo "${name}" é inválido.`);
  return value;
}

/** Texto obrigatório (aparado), com tamanho máximo. */
export function textField(value: unknown, name: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new ApiInputError(`O campo "${name}" deve ser um texto de até ${max} caracteres.`);
  }
  return value.trim();
}

/** Texto opcional: ausente, nulo ou vazio viram `null`. */
export function optionalTextField(value: unknown, name: string, max: number): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > max) throw new ApiInputError(`O campo "${name}" deve ser um texto de até ${max} caracteres.`);
  return value.trim() || null;
}

export function enumField<T extends string>(value: unknown, name: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new ApiInputError(`O campo "${name}" aceita: ${allowed.join(", ")}.`);
  }
  return value as T;
}

/** Valor em reais (ex.: 150 ou 150.5) convertido para centavos; negativo, texto ou acima de R$ 100 mil é recusado. */
export function moneyFieldCents(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100_000) {
    throw new ApiInputError(`O campo "${name}" deve ser um valor em reais entre 0 e 100000.`);
  }
  return Math.round(value * 100);
}

/** Valor em reais com centavos (lançamentos do financeiro), devolvido em reais. */
export function amountField(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 999_999_999) {
    throw new ApiInputError(`O campo "${name}" deve ser um valor em reais, de 0 a 999999999.`);
  }
  return Math.round(value * 100) / 100;
}

export function boolField(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new ApiInputError(`O campo "${name}" deve ser true ou false.`);
  return value;
}

export function isoDateField(value: unknown, name: string): string {
  if (typeof value !== "string" || !ISO_DATE.test(value) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw new ApiInputError(`O campo "${name}" deve ser uma data no formato AAAA-MM-DD.`);
  }
  return value;
}

/**
 * Fase 51: escrita da API que deu certo vira uma linha do registro de atividade (`origin: "api"`, com a chave),
 * em segundo plano. Best-effort: nunca muda a resposta da API.
 */
async function scheduleApiActivity(
  request: Request,
  method: ApiMethod,
  scope: ApiScope | null,
  db: ApiDb,
  caller: ApiCaller,
  body: Record<string, unknown>,
  pathParams: Record<string, string>,
  edit: EditCapture | null,
  failed = false,
): Promise<void> {
  try {
    const { registryPathOf } = await import("./registry");
    const path = registryPathOf(new URL(request.url).pathname, method);
    if (!path) return;
    const { recordApiActivity } = await import("@/lib/activity-log.server");
    const { runInBackground } = await import("@/lib/background.server");
    const { clientIpFrom } = await import("@/lib/public-rate-limit.server");
    let ip: string | null = null;
    try {
      ip = clientIpFrom(request) ?? null;
    } catch {
      ip = null;
    }
    const userAgent = request.headers.get("user-agent");
    await runInBackground(() => recordApiActivity({ db, caller, method, path, scope, body, pathParams, ip, userAgent, edit, failed }));
  } catch (e) {
    /* silent — activity log must never change the API response */
    console.warn("[activity-log] falha ao agendar o registro da API", e instanceof Error ? e.message.slice(0, 120) : "erro");
  }
}

/** M7.5.75: fotografia do imóvel antes de uma edição do cadastro pela API; `null` nas demais chamadas. Nunca lança. */
async function editBefore(request: Request, method: ApiMethod, db: ApiDb, propertyIds: string[], body: Record<string, unknown>, pathParams: Record<string, string>): Promise<EditCapture | null> {
  try {
    const { registryPathOf } = await import("./registry");
    const { apiEditTarget } = await import("@/lib/property-edit-scope");
    const target = apiEditTarget(method, registryPathOf(new URL(request.url).pathname, method) ?? "", pathParams, body);
    if (!target) return null;
    const { captureEditBefore } = await import("@/lib/property-edit-activity.server");
    const edit = await captureEditBefore(db, target.name, target.payload);
    // Imóvel fora do alcance da chave: a rotina recusa e não há edição a registrar.
    return edit && edit.scope.propertyIds.every((id) => propertyIds.includes(id)) ? edit : null;
  } catch (e) {
    console.warn("[activity-log] antes da API indisponível", e instanceof Error ? e.name : "erro");
    return null;
  }
}

/** A fotografia de depois sai assim que a rotina termina; só a gravação fica em segundo plano. Nunca lança. */
async function editAfter(edit: EditCapture | null, db: ApiDb, result: unknown): Promise<EditCapture | null> {
  if (!edit || edit.after !== undefined) return edit;
  try {
    return await (await import("@/lib/property-edit-activity.server")).captureEditAfter(db, edit, "api", result);
  } catch (e) {
    console.warn("[activity-log] depois da API indisponível", e instanceof Error ? e.name : "erro");
    return edit;
  }
}

/**
 * Casca única de TODA rota v1: cada método declara o próprio escopo. Método não declarado responde 405.
 * A identidade, o limite de uso, o escopo e o corte por imóvel acontecem antes de qualquer leitura ou escrita.
 */
export function apiHandlers(ops: Partial<Record<ApiMethod, ApiOperation>>, getDb: () => Promise<ApiDb> = adminDb) {
  const allow = (Object.keys(ops) as ApiMethod[]).join(", ");
  const notAllowed = securePublicHandler("public-api", () =>
    apiError(405, "method_not_allowed", `Método não permitido nesta rota. Use: ${allow}.`, { Allow: allow }),
  );
  const build = (method: ApiMethod, op: ApiOperation) =>
    securePublicHandler("public-api", async ({ request, params: routeParams }: { request: Request; params?: Record<string, string> }) => {
      const db = await getDb();
      const auth = await authenticateApiRequest(request, op.scope, db);
      if (!auth.ok) return auth.response;
      const { caller } = auth;
      const params = new URL(request.url).searchParams;
      const requested = params.get("property_id");
      if (requested && !UUID.test(requested)) return apiError(400, "invalid_request", 'O parâmetro "property_id" é inválido.');
      const propertyIds = narrowToProperty(await visiblePropertyIds(db, caller), requested || null);
      if (!propertyIds) return apiError(403, "property_denied", "Esta chave não tem acesso a este imóvel.");
      let edit: EditCapture | null = null;
      let body: Record<string, unknown> = {};
      try {
        const maxBody = typeof op.maxBodyBytes === "function" ? op.maxBodyBytes(routeParams ?? {}) : op.maxBodyBytes;
        body = method === "GET" ? {} : await readJsonBody(request, maxBody);
        if (method !== "GET") edit = await editBefore(request, method, db, propertyIds, body, routeParams ?? {});
        const result = await op.run({ caller, db, params, propertyIds, finance: caller.scopes.includes("finance:read"), body, pathParams: routeParams ?? {} });
        edit = await editAfter(edit, db, result);
        if (method !== "GET") await scheduleApiActivity(request, method, op.scope, db, caller, body, routeParams ?? {}, edit);
        return new Response(JSON.stringify(result), { status: op.status ?? 200, headers: { "Content-Type": "application/json; charset=utf-8" } });
      } catch (e) {
        if (edit) edit = await editAfter(edit, db, null);
        if (edit) await scheduleApiActivity(request, method, op.scope, db, caller, body, routeParams ?? {}, edit, true);
        if (e instanceof ApiInputError) return apiError(400, "invalid_request", e.message);
        if (e instanceof ApiNotFoundError) return apiError(404, "not_found", e.message);
        if (e instanceof ApiRuleError) return apiError(422, "rule_denied", e.message);
        if (e instanceof ApiScopeError) return apiError(403, "scope_denied", e.message);
        throw e;
      }
    });
  const out = {} as Record<ApiMethod | "PUT", ReturnType<typeof build>>;
  for (const m of ["GET", "POST", "PATCH", "DELETE"] as const) {
    const op = ops[m];
    out[m] = op ? build(m, op) : (notAllowed as ReturnType<typeof build>);
  }
  out.PUT = notAllowed as ReturnType<typeof build>;
  return out;
}

export function apiReadHandlers(
  scope: ApiScope,
  read: (ctx: ApiReadContext) => Promise<unknown>,
  getDb: () => Promise<ApiDb> = adminDb,
  /** `personal`: a rota também entrega o que é da própria pessoa (Contas Bancárias PF); ver `personalScopes`. */
  opts: { personal?: boolean } = {},
) {
  const GET = securePublicHandler("public-api", async ({ request }: { request: Request }) => {
    const db = await getDb();
    const auth = await authenticateApiRequest(request, scope, db, Date.now(), undefined, opts);
    if (!auth.ok) return auth.response;
    const { caller } = auth;
    const params = new URL(request.url).searchParams;
    const requested = params.get("property_id");
    if (requested && !UUID.test(requested)) return apiError(400, "invalid_request", 'O parâmetro "property_id" é inválido.');
    const propertyIds = narrowToProperty(await visiblePropertyIds(db, caller), requested || null);
    if (!propertyIds) return apiError(403, "property_denied", "Esta chave não tem acesso a este imóvel.");
    try {
      return json(await read({ caller, db, params, propertyIds, finance: caller.scopes.includes("finance:read") }));
    } catch (e) {
      if (e instanceof ApiInputError) return apiError(400, "invalid_request", e.message);
      throw e;
    }
  });
  return { GET, POST: methodNotAllowed, PUT: methodNotAllowed, PATCH: methodNotAllowed, DELETE: methodNotAllowed };
}

/** Endereço inexistente sob `/api/public/v1/`: 404 em JSON, sem ler chave nem banco (rotas existentes não passam aqui). */
export const unknownApiRoute = securePublicHandler("public-api", () =>
  apiError(404, "not_found", "Rota não encontrada na API pública v1. Consulte GET /api/public/v1/capabilities para recursos disponíveis."),
);
