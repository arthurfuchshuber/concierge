import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { API_SCOPES, normalizeScopes, type ApiScope } from "@/lib/public-api/scopes";
import { generateApiKey, hashApiKey, visiblePrefix } from "@/lib/public-api/key-format";

/**
 * CHAVES DA API DO CONCIERGEIA (17/12/2026). Só o TITULAR da conta cria, vê e revoga as próprias chaves: toda
 * consulta usa a sessão de quem está logado e a regra do banco (`owner_id = auth.uid()`), sem acesso
 * administrativo. A chave inteira é devolvida UMA vez, na criação; o banco guarda apenas o resumo.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

export const MAX_ACTIVE_API_KEYS = 20;

export type ApiKeyListItem = {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiScope[];
  /** `null` = todos os imóveis da conta. */
  propertyIds: string[] | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

async function ownProperties(db: Db, userId: string): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await db
    .from("properties")
    .select("id, name")
    .eq("owner_id", userId)
    .is("archived_at", null)
    .order("name")
    .order("id");
  if (error) throw new Error("Não foi possível carregar os imóveis da conta.");
  return ((data ?? []) as Array<{ id: string; name: string | null }>).map((p) => ({ id: p.id, name: p.name ?? "Imóvel sem nome" }));
}

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ keys: ApiKeyListItem[]; properties: Array<{ id: string; name: string }> }> => {
    const db = context.supabase as unknown as Db;
    const { data, error } = await db
      .from("account_api_keys")
      .select("id, name, key_prefix, scopes, property_ids, last_used_at, expires_at, revoked_at, created_at")
      .eq("owner_id", context.userId)
      .order("created_at", { ascending: false })
      .order("id");
    if (error) throw new Error("Não foi possível carregar as chaves de API.");
    const keys = ((data ?? []) as Array<Record<string, unknown>>).map(
      (r): ApiKeyListItem => ({
        id: String(r["id"]),
        name: String(r["name"] ?? ""),
        keyPrefix: String(r["key_prefix"] ?? ""),
        scopes: normalizeScopes(r["scopes"]),
        propertyIds: Array.isArray(r["property_ids"]) ? (r["property_ids"] as unknown[]).filter((v): v is string => typeof v === "string") : null,
        lastUsedAt: (r["last_used_at"] as string | null) ?? null,
        expiresAt: (r["expires_at"] as string | null) ?? null,
        revokedAt: (r["revoked_at"] as string | null) ?? null,
        createdAt: String(r["created_at"]),
      }),
    );
    return { keys, properties: await ownProperties(db, context.userId) };
  });

const CreateInput = z
  .object({
    name: z.string().trim().min(2, "Dê um nome à chave.").max(60, "O nome pode ter até 60 caracteres."),
    scopes: z.array(z.enum(API_SCOPES)).min(1, "Marque ao menos uma permissão."),
    propertyIds: z.array(z.string().uuid()).min(1, "Marque ao menos um imóvel.").max(500).nullable(),
    expiresInDays: z.number().int().min(1).max(730).nullable(),
  })
  .refine((v) => !v.scopes.includes("finance:read") || v.scopes.includes("reservations:read") || v.scopes.includes("cleanings:read"), {
    message: "Valores só valem junto com Reservas ou Limpezas.",
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => CreateInput.parse(raw))
  .handler(async ({ data, context }): Promise<{ id: string; key: string }> => {
    const db = context.supabase as unknown as Db;
    const userId = context.userId;

    const own = await ownProperties(db, userId);
    if (own.length === 0) throw new Error("Só o titular de uma conta com imóveis pode criar chaves de API.");
    let propertyIds: string[] | null = null;
    if (data.propertyIds) {
      const ownIds = new Set(own.map((p) => p.id));
      propertyIds = [...new Set(data.propertyIds)];
      if (propertyIds.some((id) => !ownIds.has(id))) throw new Error("Acesso negado: recurso não pertence à sua conta.");
    }

    const active = await db
      .from("account_api_keys")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .is("revoked_at", null);
    if (active.error) throw new Error("Não foi possível conferir as chaves existentes.");
    if ((active.count ?? 0) >= MAX_ACTIVE_API_KEYS) {
      throw new Error(`Limite de ${MAX_ACTIVE_API_KEYS} chaves ativas. Revogue uma chave antes de criar outra.`);
    }

    const key = generateApiKey();
    const scopes = normalizeScopes(data.scopes);
    const expiresAt = data.expiresInDays ? new Date(Date.now() + data.expiresInDays * 86_400_000).toISOString() : null;
    const created = await db
      .from("account_api_keys")
      .insert({
        owner_id: userId,
        name: data.name,
        key_prefix: visiblePrefix(key),
        key_hash: await hashApiKey(key),
        scopes,
        property_ids: propertyIds,
        expires_at: expiresAt,
      })
      .select("id")
      .single();
    if (created.error || !created.data) throw new Error("Não foi possível criar a chave de API.");
    const id = String((created.data as { id: string }).id);

    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("api-keys", {
      action: "api_key.created",
      user_id: userId,
      table_name: "account_api_keys",
      record_id: id,
      // Nunca a chave nem o resumo: só o que ela pode ler e alterar.
      metadata: { name: data.name, scopes, properties: propertyIds ? propertyIds.length : "all", expires_at: expiresAt },
    });
    return { id, key };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const db = context.supabase as unknown as Db;
    const res = await db
      .from("account_api_keys")
      .update({ revoked_at: new Date().toISOString(), revoked_by: context.userId, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .is("revoked_at", null)
      .select("id");
    if (res.error) throw new Error("Não foi possível revogar a chave.");
    if (((res.data ?? []) as unknown[]).length === 0) throw new Error("Chave não encontrada ou já revogada.");
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("api-keys", {
      action: "api_key.revoked",
      user_id: context.userId,
      table_name: "account_api_keys",
      record_id: data.id,
    });
    return { ok: true };
  });
