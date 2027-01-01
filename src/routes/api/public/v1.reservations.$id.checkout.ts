import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { confirmStayStep, stayEvidenceFields } from "@/lib/public-api/write.server";

/** API v1: confirma o check-out do hóspede pela mesma rotina da tela. */
export const Route = createFileRoute("/api/public/v1/reservations/$id/checkout")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "reservations:write",
        run: async ({ db, caller, propertyIds, pathParams, body }) => ({
          data: await confirmStayStep(db, caller, propertyIds, uuidField(pathParams["id"], "id"), "checkout", stayEvidenceFields(body)),
        }),
      },
    }),
  },
});
