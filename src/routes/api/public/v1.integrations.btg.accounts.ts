import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readBtgAccounts } from "@/lib/public-api/read.server";

/** API v1: contas do BTG Pactual Empresas e saldos. Só leitura. */
export const Route = createFileRoute("/api/public/v1/integrations/btg/accounts")({
  server: { handlers: apiReadHandlers("banks:read", async ({ db, caller }) => ({ data: await readBtgAccounts(db, caller) })) },
});
