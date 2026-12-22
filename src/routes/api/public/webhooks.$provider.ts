import { createFileRoute } from "@tanstack/react-router";

/** Porta genérica dos avisos por conta (contrato universal). Os endereços próprios já existentes continuam valendo. */
export const Route = createFileRoute("/api/public/webhooks/$provider")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");
        return receiveAccountWebhook(params.provider, request);
      },
    },
  },
});
