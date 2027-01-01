import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { confirmStayStep, stayEvidenceFields } from "@/lib/public-api/write.server";

/** API v1: confirma o check-in do hóspede pela mesma rotina da tela. */
export const Route = createFileRoute("/api/public/v1/reservations/$id/checkin")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "reservations:write",
        run: async ({ db, caller, propertyIds, pathParams, body }) => ({
          data: await confirmStayStep(db, caller, propertyIds, uuidField(pathParams["id"], "id"), "checkin", stayEvidenceFields(body)),
        }),
      },
    }),
  },
});
