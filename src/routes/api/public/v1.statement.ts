import { createFileRoute } from "@tanstack/react-router";
import { STATEMENT_ENTRY_TYPES } from "@/lib/channel-statement-file.server";
import {
  apiReadHandlers,
  channelParam,
  enumField,
  intParam,
  listingIdParam,
  statementRange,
} from "@/lib/public-api/handler.server";
import { readStatement } from "@/lib/public-api/read.server";

/** API v1: extrato dos canais, do mais novo para o mais antigo. Só leitura. */
export const Route = createFileRoute("/api/public/v1/statement")({
  server: {
    handlers: apiReadHandlers("finance:read", async ({ db, caller, propertyIds, params }) => {
      const range = statementRange(params);
      const type = params.get("type")
        ? enumField(params.get("type"), "type", STATEMENT_ENTRY_TYPES)
        : null;
      const limit = intParam(params, "limit", 100, 1, 200);
      const offset = intParam(params, "offset", 0, 0, 100_000);
      const restricted = caller.propertyIds !== null || Boolean(params.get("property_id"));
      const page = await readStatement(db, caller, {
        ...range,
        channel: channelParam(params),
        listingId: listingIdParam(params),
        type,
        propertyIds,
        restricted,
        limit,
        offset,
      });
      return { range, data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
    }),
  },
});
