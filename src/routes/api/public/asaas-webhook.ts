import { createFileRoute } from "@tanstack/react-router";

/** Avisos do Asaas de cada conta (`?o=<conta>` + o código gerado ao conectar). Regra em `webhook-router.server.ts`. */
export const Route = createFileRoute("/api/public/asaas-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");
        return receiveAccountWebhook("asaas", request);
      },
    },
  },
});
