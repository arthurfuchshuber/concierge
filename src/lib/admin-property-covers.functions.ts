// H5.2 Onda 3A: capas dos imóveis para o PAINEL do administrador do SaaS (audiência admin_panel, 15 min, só em memória no cliente).
// Recebe só ids; a referência vem do banco; o papel de admin é consultado a CADA chamada; nenhuma conta precisa estar vinculada.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PropertyCover } from "@/lib/images/property-covers.server";

export const parseGetAdminPropertyCovers = (i: unknown) =>
  z.object({ propertyIds: z.array(z.string()).max(50) }).parse(i);

export const getAdminPropertyCovers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetAdminPropertyCovers)
  .handler(async ({ data, context }): Promise<PropertyCover[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
    const { resolveAdminPanelCovers } = await import("@/lib/images/property-covers.server");
    const { allowPublicRate } = await import("@/lib/public-rate-limit.server");
    const ports = createImageResolverPorts(supabaseAdmin as never, {
      supabaseOrigin: new URL(process.env.SUPABASE_URL ?? "").origin,
    });
    const scope = {
      // Contador POR INSTÂNCIA do servidor: não é limite global (reinício e várias instâncias contornam); não é a única proteção.
      allowAdminPanel(adminUserId: string) {
        return allowPublicRate(`covers-admin-panel:${adminUserId}`, 10, 60_000);
      },
      async audit(e: import("@/lib/images/property-covers.server").AdminPanelAuditEntry) {
        const { writeAuditLog } = await import("@/lib/audit-log.server");
        await writeAuditLog("property-covers", {
          action: "property_covers.admin_panel",
          user_id: e.adminUserId,
          table_name: "properties",
          metadata: { count: e.count, resolved: e.resolved, result: e.result, purpose: e.purpose },
        });
      },
    };
    return resolveAdminPanelCovers(data.propertyIds, context.userId, ports, {}, scope);
  });
