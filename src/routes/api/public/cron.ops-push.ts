import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron operacional: dispara notificações push de check-in/check-out.
 * Deve rodar a cada 30 minutos. Protegido pelo segredo `x-cron-secret`.
 */
export const Route = createFileRoute("/api/public/cron/ops-push")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runOpsPushScan } = await import("@/lib/ops-push.server");
        try {
          const result = await runOpsPushScan(supabaseAdmin);
          // Fase 59: mesma varredura da operação atualiza a agenda de quem ligou o envio. Nunca atrapalha os avisos.
          let calendars = 0;
          try {
            const { refreshAllMirrors } = await import("@/lib/google-calendar-mirror.server");
            calendars = await refreshAllMirrors();
          } catch (err) {
            console.error("[cron:ops-push] agenda não atualizada", err instanceof Error ? err.message : "erro");
          }
          return Response.json({ ok: true, ...result, calendars });
        } catch (err) {
          console.error("[cron:ops-push]", err);
          return Response.json({ ok: false, error: "scan failed" }, { status: 500 });
        }
      },
    },
  },
});
