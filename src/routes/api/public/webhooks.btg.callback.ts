import { createFileRoute } from "@tanstack/react-router";
import { securePublicHandler } from "@/lib/public-response-security.server";

/** Volta do login no BTG Pactual. Só vale com o `state` assinado e o cookie de quem começou (`btg.server.ts`). */
export const Route = createFileRoute("/api/public/webhooks/btg/callback")({
  server: {
    handlers: {
      GET: securePublicHandler("btg-callback", async ({ request }: { request: Request }) => {
        const { finishBtgAuthorization } = await import("@/lib/btg.server");
        return finishBtgAuthorization(request);
      }),
    },
  },
});
