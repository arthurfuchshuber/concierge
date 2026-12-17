import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers } from "@/lib/public-api/handler.server";
import { syncContracts } from "@/lib/public-api/write-account.server";

/** API v1: busca no ClickSign os contratos da conta, pela rotina do botão "Sincronizar" da tela. */
export const Route = createFileRoute("/api/public/v1/contracts/sync")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "contracts:write",
        run: async ({ db, caller }) => ({ data: await syncContracts(db, caller) }),
      },
    }),
  },
});
