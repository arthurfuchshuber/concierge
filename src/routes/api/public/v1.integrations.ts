import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers } from "@/lib/public-api/handler.server";
import { readIntegrations } from "@/lib/public-api/read-account.server";

/** API v1: o que está conectado na conta (ClickSign, Airbnb, bancos…) e a situação de cada conexão, sem chaves. */
export const Route = createFileRoute("/api/public/v1/integrations")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "integrations:read",
        run: async ({ db, caller }) => ({ data: await readIntegrations(db, caller) }),
      },
    }),
  },
});
