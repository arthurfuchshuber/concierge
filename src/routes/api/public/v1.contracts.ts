import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, enumParam, intParam } from "@/lib/public-api/handler.server";
import { readContracts } from "@/lib/public-api/read-account.server";

/** API v1: contratos do ClickSign já sincronizados na conta, com situação e signatários. */
export const Route = createFileRoute("/api/public/v1/contracts")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "contracts:read",
        run: async ({ db, caller, propertyIds, params }) => {
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const restricted = caller.propertyIds !== null || !!params.get("property_id");
          const page = await readContracts(db, caller, propertyIds, restricted, { status: enumParam(params, "status", ["signed", "pending", "canceled"] as const), limit, offset });
          return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
    }),
  },
});
