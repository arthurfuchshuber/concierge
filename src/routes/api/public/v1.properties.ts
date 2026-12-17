import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readProperties } from "@/lib/public-api/read.server";

/** API de leitura v1: imóveis que a chave pode ver (sem nenhum dado de acesso), com os rótulos de anfitrião e coanfitrião. */
export const Route = createFileRoute("/api/public/v1/properties")({
  server: {
    handlers: apiReadHandlers("properties:read", async ({ db, caller, propertyIds }) => ({
      data: await readProperties(db, propertyIds, caller.ownerId),
    })),
  },
});
