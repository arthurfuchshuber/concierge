import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, enumField, optionalTextField, uuidField } from "@/lib/public-api/handler.server";
import { updateTaskViaKey } from "@/lib/public-api/write.server";

/** API v1: conclui (`done`), reabre (`pending`) ou cancela (`canceled`) uma pendência pelo id. */
export const Route = createFileRoute("/api/public/v1/tasks/$id")({
  server: {
    handlers: apiHandlers({
      PATCH: {
        scope: "tasks:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await updateTaskViaKey(db, caller, propertyIds, uuidField(pathParams["id"], "id"), {
            status: enumField(body["status"], "status", ["pending", "done", "canceled"] as const),
            ...(body["resolution_note"] !== undefined ? { resolutionNote: optionalTextField(body["resolution_note"], "resolution_note", 2000) } : {}),
            ...(body["amount_spent"] !== undefined ? { amountSpent: body["amount_spent"] } : {}),
          }),
        }),
      },
    }),
  },
});
