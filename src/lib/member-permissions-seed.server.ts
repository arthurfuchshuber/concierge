/**
 * FASE 53 (18/12/2026): quem entra na conta como co-titular (`owner`) ou operador (`agent`) já nasce com
 * TODAS as permissões do catálogo gravadas como concedidas em `account_member_permissions`.
 *
 * Regras:
 *  - só grava para vínculo ATIVO com papel `owner`/`agent` (leitor `viewer` segue só com o que é de ver);
 *  - prestador de serviço (`service_providers.member_user_id`) NUNCA recebe linha (salvaguarda da Fase 52);
 *  - nunca sobrescreve linha existente: revogação explícita do titular continua valendo (`ignoreDuplicates`);
 *  - best-effort: falha aqui não desfaz a entrada na conta. A função SQL `has_member_permission` já concede
 *    por padrão a operador e co-titular quando não há linha, então nada fica bloqueado se esta gravação falhar.
 */
import { MEMBER_PERMISSIONS } from "./member-permissions.functions";
import { rolesSeededWithAllPermissions } from "./member-permission-resolver";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

export type SeedResult =
  | { seeded: true; count: number }
  | {
      seeded: false;
      reason:
        | "not_active_member"
        | "role_not_seeded"
        | "service_provider"
        | "read_failed"
        | "write_failed";
    };

export async function seedAllPermissionsForMember(
  db: Db,
  ownerId: string,
  memberUserId: string,
): Promise<SeedResult> {
  if (!ownerId || !memberUserId || ownerId === memberUserId)
    return { seeded: false, reason: "not_active_member" };

  const [member, providers] = await Promise.all([
    db
      .from("account_members")
      .select("role")
      .eq("owner_id", ownerId)
      .eq("member_user_id", memberUserId)
      .eq("status", "active")
      .maybeSingle(),
    db.from("service_providers").select("id").eq("member_user_id", memberUserId).limit(1),
  ]);
  if (member?.error || providers?.error) return { seeded: false, reason: "read_failed" };
  if (!member?.data) return { seeded: false, reason: "not_active_member" };
  if ((providers?.data ?? []).length > 0) return { seeded: false, reason: "service_provider" };
  if (!rolesSeededWithAllPermissions(member.data.role as string))
    return { seeded: false, reason: "role_not_seeded" };

  const now = new Date().toISOString();
  const rows = MEMBER_PERMISSIONS.map((permission) => ({
    owner_id: ownerId,
    member_user_id: memberUserId,
    permission,
    granted: true,
    updated_by: null,
    updated_at: now,
  }));
  const { error } = await db
    .from("account_member_permissions")
    .upsert(rows, { onConflict: "owner_id,member_user_id,permission", ignoreDuplicates: true });
  if (error) return { seeded: false, reason: "write_failed" };
  return { seeded: true, count: rows.length };
}
