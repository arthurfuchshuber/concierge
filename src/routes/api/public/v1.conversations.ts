import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, enumParam, intParam } from "@/lib/public-api/handler.server";
import { CONVERSATION_STATUSES, readConversations } from "@/lib/public-api/read-account.server";

/** API v1: conversas do Atendimento nos imóveis da chave, da mais recente para a mais antiga. */
export const Route = createFileRoute("/api/public/v1/conversations")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "chat:read",
        run: async ({ db, propertyIds, params }) => {
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const page = await readConversations(db, propertyIds, { status: enumParam(params, "status", CONVERSATION_STATUSES), limit, offset });
          return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
    }),
  },
});
