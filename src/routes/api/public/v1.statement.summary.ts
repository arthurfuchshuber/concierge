import { createFileRoute } from "@tanstack/react-router";
import {
  apiReadHandlers,
  channelParam,
  listingIdParam,
  statementRange,
} from "@/lib/public-api/handler.server";
import { readStatementSummary } from "@/lib/public-api/read.server";

/** API v1: totais do extrato por mês e perfil, iguais aos da página de Ganhos do canal. Só leitura. */
export const Route = createFileRoute("/api/public/v1/statement/summary")({
  server: {
    handlers: apiReadHandlers("finance:read", async ({ db, caller, propertyIds, params }) => {
      const range = statementRange(params);
      const restricted = caller.propertyIds !== null || Boolean(params.get("property_id"));
      return {
        range,
        ...(await readStatementSummary(db, caller, {
          ...range,
          channel: channelParam(params),
          listingId: listingIdParam(params),
          propertyIds,
          restricted,
        })),
      };
    }),
  },
});
