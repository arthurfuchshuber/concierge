import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readOwnersWithProperties } from "@/lib/public-api/read.server";

/** API v1 (Fase 50): proprietários cadastrados na conta e os imóveis que a chave enxerga vinculados a cada um. */
export const Route = createFileRoute("/api/public/v1/owners")({
  server: {
    handlers: apiReadHandlers("properties:read", async ({ db, caller, propertyIds }) => ({
      data: await readOwnersWithProperties(db, caller, propertyIds),
    })),
  },
});
