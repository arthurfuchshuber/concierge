import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, boolField, intParam, textField, uuidField } from "@/lib/public-api/handler.server";
import { readMessages } from "@/lib/public-api/read-account.server";
import { sendConversationMessage } from "@/lib/public-api/write-account.server";

/** API v1: mensagens de uma conversa. GET lê (mais recentes primeiro); POST envia pela rotina de envio humano do Atendimento. */
export const Route = createFileRoute("/api/public/v1/conversations/$id/messages")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "chat:read",
        run: async ({ db, propertyIds, params, pathParams }) => {
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const page = await readMessages(db, propertyIds, uuidField(pathParams["id"], "id"), { limit, offset });
          return { conversation: page.conversation, data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
      POST: {
        scope: "chat:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await sendConversationMessage(db, caller, propertyIds, uuidField(pathParams["id"], "id"), {
            content: textField(body["text"], "text", 4000),
            internalNote: body["internal_note"] === undefined ? false : boolField(body["internal_note"], "internal_note"),
          }),
        }),
      },
    }),
  },
});
