/**
 * AUTENTICAÇÃO DA API v1 (17/12/2026).
 *
 * Ordem, fechada na primeira falha: limite por IP → chave bem formada (`Authorization: Bearer`, `Authorization` puro ou `X-API-Key`) → resumo
 * SHA-256 encontrado em `account_api_keys` → não revogada → não vencida → limite por chave → escopo pedido.
 * Toda falha de identidade responde o MESMO 401 (chave inexistente, revogada, vencida ou mal formada), para
 * que uma varredura não descubra quais chaves existem. Falta de escopo responde 403.
 *
 * A conta e os imóveis vêm SEMPRE da chave; nada do pedido escolhe a conta.
 */
import { allowPublicRate, clientIpFrom } from "@/lib/public-rate-limit.server";
import { bearerApiKey, hashApiKey } from "./key-format";
import { effectiveScopes, isWriteScope, type ApiScope } from "./scopes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiDb = { from: (table: string) => any; rpc?: (fn: string, args: Record<string, unknown>) => any };

export type ApiCaller = {
  keyId: string;
  ownerId: string;
  scopes: ApiScope[];
  /** `null` = todos os imóveis da conta; lista = só esses (lista vazia = nenhum). */
  propertyIds: string[] | null;
};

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
};

export type AuthResult = { ok: true; caller: ApiCaller } | { ok: false; response: Response };

export async function authenticateApiRequest(
  request: Request,
  /** `null` = qualquer chave válida (só a rota que descreve a API). */
  scope: ApiScope | null,
  db: ApiDb,
  nowMs: number = Date.now(),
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

  const { data, error } = await db
    .from("account_api_keys")
    .select("id, owner_id, scopes, property_ids, expires_at, revoked_at, last_used_at")
    .eq("key_hash", await hashApiKey(key))
    .maybeSingle();
  if (error) {
    console.warn("[public-api] falha ao ler a chave", { error: String(error.message ?? "erro") });
    return { ok: false, response: apiError(503, "unavailable", "Serviço indisponível no momento. Tente novamente.") };
  }
  const row = data as KeyRow | null;
  if (!row || row.revoked_at) return deny();
  if (row.expires_at && Date.parse(row.expires_at) <= nowMs) return deny();

  if (!allowPublicRate(`api-v1:key:${row.id}`, API_RATE_PER_KEY, WINDOW_MS)) return { ok: false, response: tooMany() };

  // Fase 53: chave criada com permissão total reconhece sozinha os escopos novos (scopes.ts › effectiveScopes).
  const scopes = effectiveScopes(row.scopes);
  const caller: ApiCaller = {
    keyId: row.id,
    ownerId: row.owner_id,
    scopes,
    propertyIds: Array.isArray(row.property_ids) ? row.property_ids.filter((v): v is string => typeof v === "string") : null,
  };

  const path = new URL(request.url).pathname;
  if (scope && !scopes.includes(scope)) {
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
    metadata: { via: "api_key", path, scope },
  });
}
