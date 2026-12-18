import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readProviders } from "@/lib/public-api/read.server";

/** API v1: prestadores da conta (id e nome), para direcionar limpezas, com os imóveis vinculados que a chave
 * enxerga e (com `finance:read`) os valores de limpeza cadastrados em cada imóvel. */
export const Route = createFileRoute("/api/public/v1/providers")({
  server: {
    handlers: apiReadHandlers("cleanings:read", async ({ db, caller, propertyIds, finance }) => ({
      data: await readProviders(db, caller, propertyIds, finance),
    })),
  },
});
