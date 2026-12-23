import { createFileRoute } from "@tanstack/react-router";
import { securePublicHandler } from "@/lib/public-response-security.server";

/** Avisos do BTG Pactual de cada conta (`?o=<conta>` + o código do aviso). Regra em `webhook-router.server.ts`. */
export const Route = createFileRoute("/api/public/webhooks/btg")({
  server: {
    handlers: {
      POST: securePublicHandler("webhook-btg", async ({ request }: { request: Request }) => {
        const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");
        return receiveAccountWebhook("btg", request);
      }),
    },
  },
});
