import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers } from "@/lib/public-api/handler.server";
import { readOwners } from "@/lib/public-api/read.server";

/** API v1: proprietários da conta (id e nome), para ler e criar os lançamentos do financeiro. */
export const Route = createFileRoute("/api/public/v1/finance/owners")({
  server: {
    handlers: apiHandlers({
      GET: { scope: "finance:read", run: async ({ db, caller, propertyIds }) => ({ data: await readOwners(db, caller, propertyIds) }) },
    }),
  },
});
