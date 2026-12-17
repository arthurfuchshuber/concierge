// H5.2 Onda 1 / PR 1C: consulta própria das capas dos imóveis (URL assinada de vida curta, só em memória no cliente).
// Recebe só ids; a referência vem do banco; cada imóvel é autorizado pelo resolvedor central. Nenhuma tela usa ainda.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PropertyCover } from "@/lib/images/property-covers.server";

export const getPropertyCovers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ propertyIds: z.array(z.string()).max(50) }).parse(i))
  .handler(async ({ data, context }): Promise<PropertyCover[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
    const { resolvePropertyCovers } = await import("@/lib/images/property-covers.server");
    const origin = process.env.SUPABASE_URL ?? "";
    const ports = createImageResolverPorts(supabaseAdmin as never, {
      supabaseOrigin: new URL(origin).origin,
    });
    return resolvePropertyCovers(data.propertyIds, context.userId, ports);
  });
