import { createFileRoute } from "@tanstack/react-router";

/** Drena a fila de avisos do Malvo (reserva, 1x/hora via pg_cron). Nunca faz polling no banco. */
export const Route = createFileRoute("/api/public/cron/malvo-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();
        try {
          const { processMalvoQueue } = await import("@/lib/malvo.server");
          // Asaas chega por webhook (/api/public/webhooks/asaas); sem busca periódica.
          const queue = await processMalvoQueue();
          // A autorização do BTG cai em 10 dias sem uso: aqui só se renova a de contas paradas, sem ler dado nenhum.
          const { renewIdleBtgTokens } = await import("@/lib/btg.server");
          const btg = await renewIdleBtgTokens();
          return Response.json({ ok: true, ...queue, btg_renewed: btg.renewed });
        } catch (err) {
          console.error("[cron:malvo-sync]", err);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
