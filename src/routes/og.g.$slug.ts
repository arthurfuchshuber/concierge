import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Prévia social estável do guia (og:image). Lógica em src/lib/images/og-image.server.ts.
async function handle({ request, params }: { request: Request; params: { slug: string } }): Promise<Response> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
  const { handleOgImageRequest } = await import("@/lib/images/og-image.server");
  const { allowPublicRate, clientIpFrom } = await import("@/lib/public-rate-limit.server");
  const origin = new URL(process.env["SUPABASE_URL"] ?? "").origin;
  const ports = createImageResolverPorts(supabaseAdmin as never, { supabaseOrigin: origin });
  return handleOgImageRequest(request, params.slug, {
    ports,
    allowRate: allowPublicRate,
    clientKey: (r) => clientIpFrom(r),
    findPublishedIdBySlug: async (slug) => {
      const r = await supabaseAdmin.from("properties").select("id").eq("slug", slug).eq("published", true).maybeSingle();
      if (r.error) throw new Error("slug lookup");
      return (r.data as { id: string } | null)?.id ?? null;
    },
  });
}

export const Route = createFileRoute("/og/g/$slug")({
  server: { handlers: { GET: handle, HEAD: handle, POST: handle, PUT: handle, PATCH: handle, DELETE: handle } },
});
