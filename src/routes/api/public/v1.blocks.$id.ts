import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, isoDateField, uuidField } from "@/lib/public-api/handler.server";
import { noteField, removeBlock, updateBlock } from "@/lib/public-api/write.server";

/** API v1: altera (PATCH) ou libera (DELETE) um bloqueio manual pelo id. */
export const Route = createFileRoute("/api/public/v1/blocks/$id")({
  server: {
    handlers: apiHandlers({
      PATCH: {
        scope: "calendar:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await updateBlock(db, caller, propertyIds, uuidField(pathParams["id"], "id"), {
            ...(body["start"] !== undefined ? { start: isoDateField(body["start"], "start") } : {}),
            ...(body["end"] !== undefined ? { end: isoDateField(body["end"], "end") } : {}),
            ...(body["note"] !== undefined ? { note: noteField(body["note"]) } : {}),
          }),
        }),
      },
      DELETE: {
        scope: "calendar:write",
        run: async ({ db, caller, propertyIds, pathParams }) => ({
          data: await removeBlock(db, caller, propertyIds, uuidField(pathParams["id"], "id")),
        }),
      },
    }),
  },
});
