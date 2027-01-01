import { createFileRoute } from "@tanstack/react-router";
import { discoveredActions } from "@/lib/public-api/actions.server";
import { apiHandlers } from "@/lib/public-api/handler.server";
import { openApiDocument } from "@/lib/public-api/openapi";

/** API v1: especificação OpenAPI 3.0, gerada a cada chamada. Vale para qualquer chave e não dá permissão nenhuma. */
export const Route = createFileRoute("/api/public/v1/openapi.json")({
  server: {
    handlers: apiHandlers({
      GET: { scope: null, run: async () => openApiDocument(await discoveredActions()) },
    }),
  },
});
