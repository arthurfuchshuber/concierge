import { createFileRoute } from "@tanstack/react-router";

// Consulta diária às fontes oficiais de preço de IA (Etapa Financeira 1, 29/11/2026). Ver `runPriceSync` em
// `src/lib/ai-pricing/sync.server.ts`. Protegido por `x-cron-secret`. NÃO está agendado: o agendamento depende de
// autorização do titular (custo). Desligar sem mexer no banco: secret `AI_PRICE_SYNC=off`.
export const Route = createFileRoute("/api/public/cron/sync-ai-prices")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } =
          await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();
        const body = (await request.json().catch(() => ({}))) as { trigger?: unknown };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runPriceSync, createSupabasePriceSyncStore } =
          await import("@/lib/ai-pricing/sync.server");
        try {
          const result = await runPriceSync(
            { trigger: body.trigger === "manual" ? "manual" : "cron" },
            { store: createSupabasePriceSyncStore(supabaseAdmin as never) },
          );
          return Response.json(
            { ok: result.status !== "failed", ...result },
            { status: result.status === "failed" ? 500 : 200 },
          );
        } catch (err) {
          console.error("[cron:sync-ai-prices]", err instanceof Error ? err.message : "erro");
          return Response.json({ ok: false, error: "sync failed" }, { status: 500 });
        }
      },
    },
  },
});
