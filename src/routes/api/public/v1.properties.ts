import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readProperties } from "@/lib/public-api/read.server";

/** API de leitura v1: imóveis que a chave pode ver (sem nenhum dado de acesso), com os rótulos de anfitrião e coanfitrião,
 * proprietário, prestador vinculado e (com `finance:read`) os valores de limpeza. */
export const Route = createFileRoute("/api/public/v1/properties")({
  server: {
    handlers: apiReadHandlers("properties:read", async ({ db, caller, propertyIds, finance }) => ({
      data: await readProperties(db, propertyIds, caller.ownerId, finance),
    })),
  },
});
