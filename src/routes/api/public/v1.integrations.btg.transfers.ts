import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers, enumParam, intParam } from "@/lib/public-api/handler.server";
import { readBtgTransfers } from "@/lib/public-api/read.server";

const STATUS = ["pending", "scheduled", "processing", "confirmed", "rejected", "canceled", "reverted", "failed", "creating", "unknown"] as const;

/** API v1: pagamentos, transferências e devoluções do BTG Pactual Empresas, do mais novo para o mais antigo. Só leitura. */
export const Route = createFileRoute("/api/public/v1/integrations/btg/transfers")({
  server: {
    handlers: apiReadHandlers("finance:read", async ({ db, caller, propertyIds, params }) => {
      const limit = intParam(params, "limit", 50, 1, 200);
      const offset = intParam(params, "offset", 0, 0, 100_000);
      const restricted = caller.propertyIds !== null || !!params.get("property_id");
      const page = await readBtgTransfers(db, caller, { propertyIds, restricted, status: enumParam(params, "status", STATUS), limit, offset });
      return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
    }),
  },
});
