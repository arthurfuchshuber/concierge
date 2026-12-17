// H5.2 Onda 1 / PR 1C: consulta própria das capas dos imóveis (URL assinada de vida curta, só em memória no cliente).
// Recebe só ids; a referência vem do banco; cada imóvel é autorizado pelo resolvedor central. Nenhuma tela usa ainda.
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PropertyCover } from "@/lib/images/property-covers.server";

export const parseGetPropertyCovers = (i: unknown) => z.object({ propertyIds: z.array(z.string()).max(50), accountOwnerId: z.string().uuid().nullable().optional() }).parse(i);
export const getPropertyCovers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPropertyCovers)
  .handler(async ({ data, context }) => runGetPropertyCovers(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPropertyCovers = createServerOnlyFn(async (data: ReturnType<typeof parseGetPropertyCovers>, context: ScreenContext): Promise<PropertyCover[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
    const { resolvePropertyCovers } = await import("@/lib/images/property-covers.server");
    const { allowPublicRate } = await import("@/lib/public-rate-limit.server");
    const origin = process.env.SUPABASE_URL ?? "";
    const ports = createImageResolverPorts(supabaseAdmin as never, {
      supabaseOrigin: new URL(origin).origin,
    });
    // L7: a conta pedida pelo painel é só uma SUGESTÃO; o servidor decide a audiência (team ou admin_audit).
    const scope = {
      requestedOwnerId: data.accountOwnerId ?? null,
      async isActiveMember(ownerId: string, userId: string) {
        const r = await supabaseAdmin
          .from("account_members")
          .select("id")
          .eq("owner_id", ownerId)
          .eq("member_user_id", userId)
          .eq("status", "active")
          .maybeSingle();
        if (r.error) throw new Error("account_members");
        return r.data != null;
      },
      allowAdminAudit(adminUserId: string, accountOwnerId: string) {
        return allowPublicRate(`covers-admin-audit:${adminUserId}:${accountOwnerId}`, 10, 60_000);
      },
      async audit(e: import("@/lib/images/property-covers.server").AuditCoverEntry) {
        const { writeAuditLog } = await import("@/lib/audit-log.server");
        await writeAuditLog("property-covers", {
          action: "property_covers.admin_audit",
          user_id: e.adminUserId,
          table_name: "properties",
          metadata: {
            accountOwnerId: e.accountOwnerId,
            count: e.count,
            resolved: e.resolved,
            result: e.result,
            purpose: e.purpose,
          },
        });
      },
    };
    return resolvePropertyCovers(data.propertyIds, context.userId, ports, {}, scope);
  });

