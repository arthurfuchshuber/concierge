import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readProviders } from "@/lib/public-api/read.server";

/** API v1: prestadores da conta (id e nome), para direcionar limpezas. */
export const Route = createFileRoute("/api/public/v1/providers")({
  server: {
    handlers: apiReadHandlers("cleanings:read", async ({ db, caller }) => ({ data: await readProviders(db, caller) })),
  },
});
