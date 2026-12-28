/**
 * Lê o teto de uma pessoa da equipe na conta (ver `member-ceiling.ts`). Usado na criação da chave e em TODA chamada
 * de uma chave criada por membro. `null` = a pessoa não pode ter chave nesta conta (sem vínculo ativo, ou prestador
 * de serviço: fronteira da Fase 52). Falha de leitura LANÇA: quem chama fecha (nunca vira "tudo liberado").
 */
import { resolveMemberPermission } from "@/lib/member-permission-resolver";
import { propertiesWithinReach, scopesWithinReach, teamPermissionsInUse, treeChecksInUse, type MemberCeiling } from "./member-ceiling";

export async function loadMemberCeiling(ownerId: string, memberUserId: string): Promise<MemberCeiling | null> {
  if (!ownerId || !memberUserId || ownerId === memberUserId) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [member, rows, providers] = await Promise.all([
    supabaseAdmin.from("account_members").select("role").eq("owner_id", ownerId).eq("member_user_id", memberUserId).eq("status", "active").maybeSingle(),
    supabaseAdmin.from("account_member_permissions").select("permission, granted").eq("owner_id", ownerId).eq("member_user_id", memberUserId),
    supabaseAdmin.from("service_providers").select("id").eq("member_user_id", memberUserId).limit(1),
  ]);
  if (member.error || rows.error || providers.error) throw new Error("Não foi possível validar as permissões.");
  if (!member.data) return null;
  if ((providers.data ?? []).length > 0) return null;

  const explicit: Record<string, boolean> = {};
  for (const r of rows.data ?? []) explicit[String(r.permission)] = !!r.granted;
  const role = (member.data as { role?: string | null }).role ?? "unknown";
  const team: Record<string, boolean> = {};
  for (const p of teamPermissionsInUse()) {
    team[p] = resolveMemberPermission(p, { isAccountOwner: false, memberRole: role, isServiceProvider: false, explicitGrant: explicit[p] });
  }

  // Árvore de permissões: a MESMA decisão das telas (`enforce`), com o vínculo desta conta.
  const { resolveSubjectSnapshot } = await import("@/lib/permissions/permission.resolve.server");
  const { checkAccess } = await import("@/lib/permissions/permission.enforce.server");
  const snapshot = await resolveSubjectSnapshot(memberUserId, { tenantId: ownerId, strict: true });
  if (snapshot.status !== "active") return null;
  const tree = new Map<string, boolean>();
  for (const c of treeChecksInUse()) {
    const outcome = await checkAccess(memberUserId, c.node, { tenantId: ownerId, required: c.level, snapshot });
    tree.set(`${c.node}|${c.level}`, outcome.allowed === true);
  }

  return {
    // Sócio (papel `owner`, nunca prestador: já saiu acima) alcança o que é do titular ou sócio, como nas telas.
    scopes: scopesWithinReach((node, level) => tree.get(`${node}|${level}`) === true, team, role === "owner"),
    // Recorte por residência da pessoa (o mesmo das telas): todas, ou só as marcadas para ela.
    propertyIds: propertiesWithinReach(null, snapshot.allProperties === true ? null : snapshot.properties),
  };
}
