import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers } from "@/lib/public-api/handler.server";
import { readBanks } from "@/lib/public-api/read.server";

/** API v1: bancos conectados da conta (Open Finance e Asaas), com contas e saldos. Só leitura. */
export const Route = createFileRoute("/api/public/v1/banks")({
  server: {
    handlers: apiReadHandlers("banks:read", async ({ db, caller }) => ({ data: await readBanks(db, caller) }), undefined, { personal: true }),
  },
});
