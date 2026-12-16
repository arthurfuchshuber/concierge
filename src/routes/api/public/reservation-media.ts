import { createFileRoute } from "@tanstack/react-router";
import { securePublicHandler } from "@/lib/public-response-security.server";

export const Route = createFileRoute("/api/public/reservation-media")({
  server: { handlers: {
    GET: securePublicHandler("reservation-media:GET", async ({ request }: { request: Request }) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { serveReservationMedia } = await import("@/lib/reservation-media.server");
      return serveReservationMedia(request, supabaseAdmin);
    }),
  } },
});