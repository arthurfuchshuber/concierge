import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, optionalTextField, uuidField } from "@/lib/public-api/handler.server";
import { setCleaningPrice } from "@/lib/public-api/write.server";

/** API v1: ajusta o valor de UMA limpeza (rotina "Ajustar valor desta limpeza"); o valor cadastrado do imóvel não muda. */
export const Route = createFileRoute("/api/public/v1/cleanings/price")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "finance:write",
        run: async ({ db, caller, propertyIds, body }) => ({
          data: await setCleaningPrice(db, caller, propertyIds, {
            reservationId: body["reservation_id"] == null ? null : uuidField(body["reservation_id"], "reservation_id"),
            cleaningId: body["cleaning_id"] == null ? null : uuidField(body["cleaning_id"], "cleaning_id"),
            price: body["price"],
            reason: optionalTextField(body["reason"], "reason", 300),
          }),
        }),
      },
    }),
  },
});
