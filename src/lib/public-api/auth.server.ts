/**
 * AUTENTICAÇÃO DA API v1 (17/12/2026).
 *
 * Ordem, fechada na primeira falha: limite por IP → chave bem formada (`Authorization: Bearer`, `Authorization` puro ou `X-API-Key`) → resumo
 * SHA-256 encontrado em `account_api_keys` → não revogada → não vencida → limite por chave → escopo pedido.
 * Toda falha de identidade responde o MESMO 401 (chave inexistente, revogada, vencida ou mal formada), para
 * que uma varredura não descubra quais chaves existem. Falta de escopo responde 403.
 *
 * A conta e os imóveis vêm SEMPRE da chave; nada do pedido escolhe a conta.
 *
 * CHAVE DE MEMBRO DA EQUIPE (28/12/2026): chave criada por alguém que não é o titular (`created_by`) vale, a cada
 * chamada, só pelo que essa pessoa pode AGORA na conta (`member-ceiling.ts`): escopos e imóveis são cortados pelo
 * teto dela; sem vínculo ativo (ou virou prestador) a chave responde o mesmo 401. Teto ilegível = 503 (fecha).
 */
import { allowPublicRate, clientIpFrom } from "@/lib/public-rate-limit.server";
import { bearerApiKey, hashApiKey } from "./key-format";
import { effectiveScopes, isWriteScope, type ApiScope } from "./scopes";
import { propertiesWithinReach, type MemberCeiling } from "./member-ceiling";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiDb = { from: (table: string) => any; rpc?: (fn: string, args: Record<string, unknown>) => any };

export type ApiCaller = {
  keyId: string;
  ownerId: string;
  scopes: ApiScope[];
  /** `null` = todos os imóveis da conta; lista = só esses (lista vazia = nenhum). */
  propertyIds: string[] | null;
  /** Pessoa da equipe que criou a chave; ausente = chave do titular. */
  memberUserId?: string;
  /**
   * Escopos que a chave de um membro tem SÓ para o que é da própria pessoa (hoje: as Contas Bancárias PF dela),
   * quando o teto da equipe tirou o escopo da conta. Nunca abre dado da empresa: não entra em `scopes`.
   */
  personalScopes?: ApiScope[];
};

/** Escopos com uma parte individual (da pessoa, não da empresa). Ver `personalScopes`. */
export const PERSONAL_API_SCOPES: readonly ApiScope[] = ["banks:read", "banks:write"];

/** A pessoa por trás da chave: quem a criou. É dela o que é individual (Contas Bancárias PF). */
export const apiPersonId = (caller: Pick<ApiCaller, "ownerId" | "memberUserId">): string => caller.memberUserId ?? caller.ownerId;

/** A chave alcança este escopo ao menos para o que é da própria pessoa? */
export const hasPersonalScope = (caller: Pick<ApiCaller, "scopes" | "personalScopes">, scope: ApiScope): boolean =>
  caller.scopes.includes(scope) || (caller.personalScopes ?? []).includes(scope);

/** Leitura do teto de um membro (trocável nos testes). */
export type CeilingLoader = (ownerId: string, memberUserId: string) => Promise<MemberCeiling | null>;
const defaultCeilingLoader: CeilingLoader = async (ownerId, memberUserId) =>
  (await import("./member-ceiling.server")).loadMemberCeiling(ownerId, memberUserId);

export const API_RATE_PER_KEY = 120;
export const API_RATE_PER_IP = 300;
export const API_FAILED_AUTH_PER_IP = 20;
const WINDOW_MS = 60_000;
const LAST_USED_REFRESH_MS = 60_000;
const AUDIT_EVERY_MS = 15 * 60_000;

export function apiError(status: number, code: string, message: string, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...(extra ?? {}) },
  });
}

export const unauthorized = () =>
  apiError(401, "unauthorized", "Chave de API ausente ou inválida.", { "WWW-Authenticate": "Bearer" });
export const forbiddenScope = (scope: ApiScope) =>
  apiError(403, "scope_denied", `Esta chave não tem a permissão "${scope}".`);
export const tooMany = () =>
  apiError(429, "rate_limited", "Muitas requisições. Tente novamente em instantes.", { "Retry-After": "60" });

type KeyRow = {
  id: string;
  owner_id: string;
  scopes: unknown;
  property_ids: unknown;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_by?: string | null;
};

const KEY_COLUMNS = "id, owner_id, scopes, property_ids, expires_at, revoked_at, last_used_at";

export type AuthResult = { ok: true; caller: ApiCaller } | { ok: false; response: Response };

export async function authenticateApiRequest(
  request: Request,
  /** `null` = qualquer chave válida (só a rota que descreve a API). */
  scope: ApiScope | null,
  db: ApiDb,
  nowMs: number = Date.now(),
  loadCeiling: CeilingLoader = defaultCeilingLoader,
  /** `personal`: rota que também entrega o que é da própria pessoa; aceita o escopo só individual (`personalScopes`). */
  opts: { personal?: boolean } = {},
): Promise<AuthResult> {
  const ip = clientIpFrom(request);
  if (!allowPublicRate(`api-v1:ip:${ip}`, API_RATE_PER_IP, WINDOW_MS)) return { ok: false, response: tooMany() };

  const deny = (): AuthResult => {
    // Tentativas erradas contam à parte: força bruta de chave é barrada muito antes do teto normal.
    if (!allowPublicRate(`api-v1:fail:${ip}`, API_FAILED_AUTH_PER_IP, WINDOW_MS)) return { ok: false, response: tooMany() };
    return { ok: false, response: unauthorized() };
  };

  const key = bearerApiKey(request.headers.get("authorization"), request.headers.get("x-api-key"));
  if (!key) return deny();

  const keyHash = await hashApiKey(key);
  let { data, error } = await db.from("account_api_keys").select(`${KEY_COLUMNS}, created_by`).eq("key_hash", keyHash).maybeSingle();
  // Banco ainda sem a coluna do autor: só existem chaves do titular, lidas como antes.
  if (error && /created_by|42703|PGRST204/.test(`${String(error.code ?? "")} ${String(error.message ?? "")}`)) {
    ({ data, error } = await db.from("account_api_keys").select(KEY_COLUMNS).eq("key_hash", keyHash).maybeSingle());
  }
  if (error) {
    console.warn("[public-api] falha ao ler a chave", { error: String(error.message ?? "erro") });
    return { ok: false, response: apiError(503, "unavailable", "Serviço indisponível no momento. Tente novamente.") };
  }
  const row = data as KeyRow | null;
  if (!row || row.revoked_at) return deny();
  if (row.expires_at && Date.parse(row.expires_at) <= nowMs) return deny();

  if (!allowPublicRate(`api-v1:key:${row.id}`, API_RATE_PER_KEY, WINDOW_MS)) return { ok: false, response: tooMany() };

  // Fase 53: chave criada com permissão total reconhece sozinha os escopos novos (scopes.ts › effectiveScopes).
  let scopes = effectiveScopes(row.scopes);
  let propertyIds = Array.isArray(row.property_ids) ? row.property_ids.filter((v): v is string => typeof v === "string") : null;
  let personalScopes: ApiScope[] = [];
  const memberUserId = row.created_by && row.created_by !== row.owner_id ? row.created_by : null;
  if (memberUserId) {
    let ceiling: MemberCeiling | null;
    try {
      ceiling = await loadCeiling(row.owner_id, memberUserId);
    } catch (e) {
      console.warn("[public-api] teto do membro ilegível", { keyId: row.id, error: e instanceof Error ? e.message.slice(0, 120) : "erro" });
      return { ok: false, response: apiError(503, "unavailable", "Serviço indisponível no momento. Tente novamente.") };
    }
    if (!ceiling) return deny();
    const allowed = new Set(ceiling.scopes);
    // Individual (29/12/2026): a tela mostra as Contas Bancárias PF a qualquer pessoa que abre Integrações. A chave
    // dela mantém esse alcance SÓ para as contas pessoais, mesmo sem a permissão de ver os bancos da empresa.
    if (allowed.has("integrations:read")) personalScopes = scopes.filter((s) => PERSONAL_API_SCOPES.includes(s) && !allowed.has(s));
    scopes = scopes.filter((s) => allowed.has(s));
    propertyIds = propertiesWithinReach(propertyIds, ceiling.propertyIds);
  }
  const caller: ApiCaller = { keyId: row.id, ownerId: row.owner_id, scopes, propertyIds, ...(memberUserId ? { memberUserId } : {}), ...(personalScopes.length ? { personalScopes } : {}) };

  const path = new URL(request.url).pathname;
  if (scope && !scopes.includes(scope) && !(opts.personal === true && personalScopes.includes(scope))) {
    await auditApi(caller, isWriteScope(scope) ? "api.write.denied" : "api.read.denied", path, scope);
    return { ok: false, response: forbiddenScope(scope) };
  }

  if (!row.last_used_at || nowMs - Date.parse(row.last_used_at) > LAST_USED_REFRESH_MS) {
    try {
      const res = await db.from("account_api_keys").update({ last_used_at: new Date(nowMs).toISOString() }).eq("id", row.id);
      if (res?.error) console.warn("[public-api] último uso não gravado", { keyId: row.id });
    } catch {
      /* silent — last-used timestamp is informational and must not fail the read */
    }
  }
  // Trilha: um registro por chave e rota a cada 15 min (não por chamada, para não inflar a trilha).
  if (allowPublicRate(`api-v1:audit:${row.id}:${path}`, 1, AUDIT_EVERY_MS)) await auditApi(caller, scope && isWriteScope(scope) ? "api.write" : "api.read", path, scope);

  return { ok: true, caller };
}

async function auditApi(caller: ApiCaller, action: string, path: string, scope: ApiScope | null) {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("public-api", {
    action,
    user_id: caller.ownerId,
    table_name: "account_api_keys",
    record_id: caller.keyId,
    metadata: { via: "api_key", path, scope, ...(caller.memberUserId ? { created_by: caller.memberUserId } : {}) },
  });
}
