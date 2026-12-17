import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { assignCleaning } from "@/lib/public-api/write.server";

/** API v1: direciona a limpeza a um prestador da conta; `provider_id: null` retira o direcionamento. */
export const Route = createFileRoute("/api/public/v1/cleanings/assign")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "cleanings:write",
        run: async ({ db, caller, propertyIds, body }) => {
          if (!("provider_id" in body)) throw new ApiInputError('Informe "provider_id" (ou null para retirar o prestador).');
          return {
            data: await assignCleaning(db, caller, propertyIds, {
              reservationId: body["reservation_id"] == null ? null : uuidField(body["reservation_id"], "reservation_id"),
              cleaningId: body["cleaning_id"] == null ? null : uuidField(body["cleaning_id"], "cleaning_id"),
              providerId: body["provider_id"] === null ? null : uuidField(body["provider_id"], "provider_id"),
            }),
          };
        },
      },
    }),
  },
});
