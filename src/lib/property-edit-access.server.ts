/**
 * M7.5.77 · QUEM EDITA O DOSSIÊ E AS CREDENCIAIS RÁPIDAS (decisão do titular, 26/12/2026).
 *
 * Grava quem tem a permissão de editar imóveis (`library_edit`) na conta DONA do imóvel, a mesma que o editor do imóvel
 * já exige. Titular e administrador gravam como antes, com a própria sessão. O membro com a permissão grava pelo cliente
 * de serviço, porque a regra de `properties` e das listas só aceita titular e administrador; por isso a conferência é
 * feita AQUI, no servidor, e antes da primeira gravação. Sem a permissão, nada é gravado, nem as linhas próprias.
 *
 * Quem chama já conferiu que a pessoa enxerga cada imóvel (`user_can_access_property`) e filtra toda gravação feita com
 * `db` pelo imóvel conferido.
 */
import { NO_EDIT_PERMISSION } from "@/lib/confirmed-write";

const CHECK_FAILED = "Não conseguimos conferir seu acesso a este imóvel. Tente de novo.";

export type PropertyEditor = {
  /** Cliente que grava: a sessão da pessoa (titular, administrador, API) ou o de serviço (membro com a permissão). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  /**
   * Trilha do que o membro gravou, com o nome DELE. O gatilho do banco ignora o cliente de serviço, então sem isto a
   * edição ficaria sem autor. Titular e administrador já são registrados pelo gatilho. Só nomes de campos, nunca valores.
   */
  record: (
    action: "update" | "delete",
    propertyId: string,
    metadata: Record<string, unknown>,
  ) => Promise<void>;
};

/** Lança se a pessoa não pode editar TODOS os imóveis informados (todos da mesma conta). */
export async function resolvePropertyEditor(
  context: { supabase: unknown; userId: string },
  propertyIds: readonly string[],
): Promise<PropertyEditor> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = context.supabase as any;
  const { userId } = context;
  const ids = Array.from(new Set(propertyIds));
  const { data, error } = await sb.from("properties").select("id, owner_id").in("id", ids);
  if (error) throw new Error(CHECK_FAILED);
  const rows = (data ?? []) as Array<{ id: string; owner_id: string | null }>;
  const owners = new Set(rows.map((r) => r.owner_id));
  const ownerId = rows[0]?.owner_id;
  if (!ownerId || rows.length !== ids.length || owners.size !== 1)
    throw new Error(NO_EDIT_PERMISSION);

  const asSelf: PropertyEditor = { db: sb, record: async () => undefined };
  if (ownerId === userId) return asSelf;
  const admin = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (admin.error) throw new Error(CHECK_FAILED);
  if (admin.data === true) return asSelf;

  const { requireMemberPermission } = await import("@/lib/member-permissions.server");
  try {
    await requireMemberPermission(sb, userId, ownerId, "library_edit");
  } catch (e) {
    const denied = e instanceof Error && e.message === "Sem permissão para esta ação.";
    throw new Error(denied ? NO_EDIT_PERMISSION : CHECK_FAILED);
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    db: supabaseAdmin,
    record: async (action, propertyId, metadata) => {
      const { writeAuditLog } = await import("@/lib/audit-log.server");
      await writeAuditLog("dossie-membro", {
        action: `property.dossier.${action}`,
        user_id: userId,
        table_name: "properties",
        record_id: propertyId,
        metadata: { ...metadata, source: "dossie" },
      });
    },
  };
}
