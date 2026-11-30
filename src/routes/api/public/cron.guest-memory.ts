import { createFileRoute } from "@tanstack/react-router";

/**
 * Memória do hóspede pós-checkout (diretriz do titular de 06/11/2026; revisão de 30/11/2026). O relógio do banco
 * chama esta rota a cada 5 minutos; cada chamada processa as estadias PRONTAS (23h do dia do check-out, no fuso do
 * imóvel), até 10 ao mesmo tempo, e a seguinte continua até a fila zerar. Sem nada pronto, termina sem custo.
 * Ver `runGuestMemoryCycle` em `src/lib/guest-memory/worker.server.ts`. Protegido por `x-cron-secret`.
 * Desligar sem mexer no banco: secret `GUEST_MEMORY_WORKER=off`. Ativação: `ops/guest-memory/README.md`.
 */
export const Route = createFileRoute("/api/public/cron/guest-memory")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } =
          await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runGuestMemoryCycle, createSupabaseGuestMemoryStore } =
          await import("@/lib/guest-memory/worker.server");
        try {
          const result = await runGuestMemoryCycle({
            store: createSupabaseGuestMemoryStore(supabaseAdmin as never),
          });
          return Response.json({ ok: true, ...result });
        } catch (err) {
          console.error("[cron:guest-memory]", err instanceof Error ? err.message : "erro");
          return Response.json({ ok: false, error: "cycle failed" }, { status: 500 });
        }
      },
    },
  },
});
