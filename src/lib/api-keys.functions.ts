import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { API_SCOPES, API_SCOPE_LABELS, effectiveScopes, normalizeScopes, type ApiScope } from "@/lib/public-api/scopes";
import { generateApiKey, hashApiKey, visiblePrefix } from "@/lib/public-api/key-format";

/**
 * CHAVES DA API DO CONCIERGEIA (17/12/2026; aberta à equipe em 28/12/2026, regra do titular).
 *
 * Qualquer pessoa com vínculo ativo na conta cria chaves, menos prestador de serviço (fronteira da Fase 52).
 * - Titular: cria com qualquer permissão, vê e revoga TODAS as chaves da conta (inclusive as da equipe).
 * - Membro da equipe: só oferece e só aceita o que a própria pessoa pode ver e fazer na conta
 *   (`public-api/member-ceiling.ts`), nos imóveis dela; vê e revoga só as chaves que criou. A chave guarda o
 *   autor (`created_by`) e, a cada chamada, vale no máximo pelo que a pessoa pode naquele momento.
 * Toda consulta usa a sessão de quem está logado e a regra do banco. A chave inteira é devolvida UMA vez, na
 * criação; o banco guarda apenas o resumo.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

export const MAX_ACTIVE_API_KEYS = 20;

export type ApiKeyListItem = {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiScope[];
  /** `null` = todos os imóveis da conta (ou todos os da pessoa, na chave de um membro). */
  propertyIds: string[] | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  /** Nome de quem criou, quando não foi a própria pessoa que está vendo a lista. */
  createdByName?: string | null;
};

export type ApiKeysList = {
  keys: ApiKeyListItem[];
  properties: Array<{ id: string; name: string }>;
  /** Permissões que esta pessoa pode marcar numa chave nova. */
  availableScopes: ApiScope[];
  /** `false` = a pessoa não pode ter chaves nesta conta. */
  canManage: boolean;
  /** A pessoa é o titular da conta aberta. */
  isOwner: boolean;
};

/** Alcance de quem está logado na conta aberta; `null` = não pode ter chaves nela. */
type Reach = { ownerId: string; isOwner: boolean; scopes: ApiScope[]; propertyIds: string[] | null };

const AccountInput = z.object({ accountOwnerId: z.string().uuid().nullable().optional() });

async function accountProperties(db: Db, ownerId: string): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await db
    .from("properties")
    .select("id, name")
    .eq("owner_id", ownerId)
    .is("archived_at", null)
    .order("name")
    .order("id");
  if (error) throw new Error("Não foi possível carregar os imóveis da conta.");
  return ((data ?? []) as Array<{ id: string; name: string | null }>).map((p) => ({ id: p.id, name: p.name ?? "Imóvel sem nome" }));
}

async function reachOf(db: Db, userId: string, accountOwnerId: string | null | undefined): Promise<Reach | null> {
  let ownerId = accountOwnerId ?? null;
  if (!ownerId) {
    // Sem conta aberta informada: a própria conta de quem tem imóveis; senão, a conta em que a pessoa trabalha.
    const own = await db.from("properties").select("id", { count: "exact", head: true }).eq("owner_id", userId).is("archived_at", null);
    if (own.error) throw new Error("Não foi possível carregar os imóveis da conta.");
    if ((own.count ?? 0) > 0) ownerId = userId;
    else ownerId = (await (await import("@/lib/permissions/permission.resolve.server")).resolveTenantOf(userId)).tenantId;
  }
  if (ownerId === userId) return { ownerId, isOwner: true, scopes: [...API_SCOPES], propertyIds: null };
  const { loadMemberCeiling } = await import("@/lib/public-api/member-ceiling.server");
  const ceiling = await loadMemberCeiling(ownerId, userId);
  return ceiling ? { ownerId, isOwner: false, scopes: ceiling.scopes, propertyIds: ceiling.propertyIds } : null;
}

async function reachableProperties(db: Db, reach: Reach): Promise<Array<{ id: string; name: string }>> {
  const all = await accountProperties(db, reach.ownerId);
  if (reach.propertyIds === null) return all;
  const allowed = new Set(reach.propertyIds);
  return all.filter((p) => allowed.has(p.id));
}

const LIST_COLUMNS = "id, name, key_prefix, scopes, property_ids, last_used_at, expires_at, revoked_at, created_at";

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => AccountInput.parse(raw ?? {}))
  .handler(async ({ data, context }): Promise<ApiKeysList> => {
    const db = context.supabase as unknown as Db;
    const userId = context.userId;
    const reach = await reachOf(db, userId, data.accountOwnerId);
    if (!reach) return { keys: [], properties: [], availableScopes: [], canManage: false, isOwner: false };

    const base = (cols: string) => db.from("account_api_keys").select(cols).eq("owner_id", reach.ownerId);
    let res = await (reach.isOwner ? base(`${LIST_COLUMNS}, created_by`) : base(`${LIST_COLUMNS}, created_by`).eq("created_by", userId))
      .order("created_at", { ascending: false })
      .order("id");
    // Banco ainda sem a coluna do autor: só o titular tem chaves, lidas como antes.
    if (res.error && reach.isOwner) res = await base(LIST_COLUMNS).order("created_at", { ascending: false }).order("id");
    if (res.error) throw new Error("Não foi possível carregar as chaves de API.");
    const rows = (res.data ?? []) as Array<Record<string, unknown>>;

    // Para o titular: de quem é cada chave criada pela equipe (o nome é informativo; sem ele a lista segue).
    const names = new Map<string, string>();
    const authors = [...new Set(rows.map((r) => r["created_by"]).filter((v): v is string => typeof v === "string" && v !== userId))];
    if (authors.length > 0) {
      const profiles = await db.from("profiles").select("id, full_name").in("id", authors);
      for (const p of ((profiles.data ?? []) as Array<{ id: string; full_name: string | null }>)) names.set(p.id, p.full_name?.trim() || "Pessoa da equipe");
    }

    const keys = rows.map((r): ApiKeyListItem => {
      const author = typeof r["created_by"] === "string" && r["created_by"] !== userId ? (r["created_by"] as string) : null;
      return {
        id: String(r["id"]),
        name: String(r["name"] ?? ""),
        keyPrefix: String(r["key_prefix"] ?? ""),
        // Fase 53: mostra o que a chave pode de fato (chave mestra inclui escopos criados depois).
        scopes: effectiveScopes(r["scopes"]),
        propertyIds: Array.isArray(r["property_ids"]) ? (r["property_ids"] as unknown[]).filter((v): v is string => typeof v === "string") : null,
        lastUsedAt: (r["last_used_at"] as string | null) ?? null,
        expiresAt: (r["expires_at"] as string | null) ?? null,
        revokedAt: (r["revoked_at"] as string | null) ?? null,
        createdAt: String(r["created_at"]),
        ...(author ? { createdByName: names.get(author) ?? "Pessoa da equipe" } : {}),
      };
    });
    return { keys, properties: await reachableProperties(db, reach), availableScopes: reach.scopes, canManage: true, isOwner: reach.isOwner };
  });

const CreateInput = z
  .object({
    name: z.string().trim().min(2, "Dê um nome à chave.").max(60, "O nome pode ter até 60 caracteres."),
    scopes: z.array(z.enum(API_SCOPES)).min(1, "Marque ao menos uma permissão."),
    propertyIds: z.array(z.string().uuid()).min(1, "Marque ao menos um imóvel.").max(500).nullable(),
    expiresInDays: z.number().int().min(1).max(730).nullable(),
    accountOwnerId: z.string().uuid().nullable().optional(),
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => CreateInput.parse(raw))
  .handler(async ({ data, context }): Promise<{ id: string; key: string }> => {
    const db = context.supabase as unknown as Db;
    const userId = context.userId;

    const reach = await reachOf(db, userId, data.accountOwnerId);
    if (!reach) throw new Error("Seu acesso não permite criar chaves de API nesta conta.");
    const visible = await reachableProperties(db, reach);
    if (visible.length === 0) throw new Error(reach.isOwner ? "Só uma conta com imóveis pode criar chaves de API." : "Você ainda não atende nenhum imóvel desta conta.");

    // A chave nunca nasce com mais do que a pessoa pode: permissão fora do alcance dela é recusada.
    const scopes = normalizeScopes(data.scopes);
    const within = new Set(reach.scopes);
    const beyond = scopes.filter((s) => !within.has(s));
    if (beyond.length > 0) {
      throw new Error(`Seu acesso não permite liberar: ${beyond.map((s) => API_SCOPE_LABELS[s].title).join(", ")}.`);
    }

    let propertyIds: string[] | null = null;
    if (data.propertyIds) {
      const visibleIds = new Set(visible.map((p) => p.id));
      propertyIds = [...new Set(data.propertyIds)];
      if (propertyIds.some((id) => !visibleIds.has(id))) throw new Error("Acesso negado: recurso não pertence à sua conta.");
    }

    const mine = db.from("account_api_keys").select("id", { count: "exact", head: true }).eq("owner_id", reach.ownerId).is("revoked_at", null);
    const active = await (reach.isOwner ? mine : mine.eq("created_by", userId));
    if (active.error) throw new Error("Não foi possível conferir as chaves existentes.");
    if ((active.count ?? 0) >= MAX_ACTIVE_API_KEYS) {
      throw new Error(`Limite de ${MAX_ACTIVE_API_KEYS} chaves ativas. Revogue uma chave antes de criar outra.`);
    }

    const key = generateApiKey();
    const expiresAt = data.expiresInDays ? new Date(Date.now() + data.expiresInDays * 86_400_000).toISOString() : null;
    const created = await db
      .from("account_api_keys")
      .insert({
        owner_id: reach.ownerId,
        name: data.name,
        key_prefix: visiblePrefix(key),
        key_hash: await hashApiKey(key),
        scopes,
        property_ids: propertyIds,
        expires_at: expiresAt,
        // Chave do titular segue sem autor explícito (o banco preenche); a de um membro SEMPRE leva o autor.
        ...(reach.isOwner ? {} : { created_by: userId }),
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
      metadata: { name: data.name, scopes, properties: propertyIds ? propertyIds.length : "all", expires_at: expiresAt, account_owner_id: reach.ownerId, by_member: !reach.isOwner },
    });
    return { id, key };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const db = context.supabase as unknown as Db;
    const patch = { revoked_at: new Date().toISOString(), revoked_by: context.userId, updated_at: new Date().toISOString() };
    // Titular: qualquer chave da própria conta. Membro: só a chave que ele mesmo criou.
    const revoke = (column: "owner_id" | "created_by") =>
      db.from("account_api_keys").update(patch).eq("id", data.id).eq(column, context.userId).is("revoked_at", null).select("id");
    let res = await revoke("owner_id");
    if (res.error) throw new Error("Não foi possível revogar a chave.");
    if (((res.data ?? []) as unknown[]).length === 0) {
      res = await revoke("created_by");
      if (res.error || ((res.data ?? []) as unknown[]).length === 0) throw new Error("Chave não encontrada ou já revogada.");
    }
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("api-keys", {
      action: "api_key.revoked",
      user_id: context.userId,
      table_name: "account_api_keys",
      record_id: data.id,
    });
    return { ok: true };
  });
