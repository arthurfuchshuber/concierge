import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, enumField, uuidField } from "@/lib/public-api/handler.server";
import { completeCleaning } from "@/lib/public-api/write.server";

/** API v1: "Finalizar Limpeza" (com o tipo) ou "Limpeza não será realizada" (`performed: false`). */
export const Route = createFileRoute("/api/public/v1/cleanings/complete")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "cleanings:write",
        run: async ({ db, caller, propertyIds, body }) => {
          const performed = body["performed"] ?? true;
          if (typeof performed !== "boolean") throw new ApiInputError('O campo "performed" deve ser true ou false.');
          return {
            data: await completeCleaning(db, caller, propertyIds, {
              reservationId: body["reservation_id"] == null ? null : uuidField(body["reservation_id"], "reservation_id"),
              cleaningId: body["cleaning_id"] == null ? null : uuidField(body["cleaning_id"], "cleaning_id"),
              cleaningType: body["cleaning_type"] === undefined ? "normal" : enumField(body["cleaning_type"], "cleaning_type", ["normal", "completa"] as const),
              performed,
            }),
          };
        },
      },
    }),
  },
});
