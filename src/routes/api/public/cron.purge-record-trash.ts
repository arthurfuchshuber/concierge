import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron diário: apaga de vez os registros que ficaram 30 dias na lixeira
 * oculta (pedido explícito, 04/10/2026). Protegido por `x-cron-secret`.
 * Roda logo depois da meia-noite de São Paulo, por isso também torna definitivos os cancelamentos de prestador do dia que terminou.
 */
export const Route = createFileRoute("/api/public/cron/purge-record-trash")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { purgeExpiredRecordTrash } = await import("@/lib/record-trash.server");
        const { promoteDueProviderCancellations } = await import("@/lib/provider-cancellation.server");
        // Separado da lixeira: uma falha aqui não impede a limpeza, e vice-versa.
        const providers = await promoteDueProviderCancellations().catch((err) => {
          console.error("[cron:prestador-cancelado]", err);
          return { canceled: 0, failed: 1 };
        });
        try {
          const result = await purgeExpiredRecordTrash(supabaseAdmin as never);
          return Response.json({ ok: true, ...result, providers });
        } catch (err) {
          console.error("[cron:purge-record-trash]", err);
          return Response.json({ ok: false, error: "purge failed" }, { status: 500 });
        }
      },
    },
  },
});
