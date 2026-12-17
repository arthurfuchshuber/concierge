import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, addDays, apiHandlers, daysBetween, enumField, enumParam, isoDateField, isoDateParam, optionalTextField, todayIso, uuidField } from "@/lib/public-api/handler.server";
import { readCleanings } from "@/lib/public-api/read.server";
import { createManualCleaningViaKey } from "@/lib/public-api/write.server";

const MAX_DAYS = 92;

/**
 * API v1: limpezas por data de saída (GET; valor pago ao prestador só com `finance:read`) e criação de limpeza
 * manual (POST, pela rotina "Nova limpeza" da tela; informar `price` exige `finance:write`).
 */
export const Route = createFileRoute("/api/public/v1/cleanings")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "cleanings:read",
        run: async ({ db, caller, propertyIds, params, finance }) => {
          const from = isoDateParam(params, "from") ?? todayIso();
          const to = isoDateParam(params, "to") ?? addDays(from, 14);
          const span = daysBetween(from, to);
          if (span < 0 || span > MAX_DAYS) throw new ApiInputError(`O período deve ter no máximo ${MAX_DAYS} dias ("to" igual ou depois de "from").`);
          const status = enumParam(params, "status", ["scheduled", "pending", "done", "not_performed"] as const);
          return { range: { from, to }, data: await readCleanings(db, caller, propertyIds, { from, to, status }, finance) };
        },
      },
      POST: {
        scope: "cleanings:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body }) => ({
          data: await createManualCleaningViaKey(db, caller, propertyIds, {
            propertyId: uuidField(body["property_id"], "property_id"),
            providerId: uuidField(body["provider_id"], "provider_id"),
            date: isoDateField(body["date"], "date"),
            cleaningType: body["cleaning_type"] === undefined ? "normal" : enumField(body["cleaning_type"], "cleaning_type", ["normal", "completa"] as const),
            ...(body["price"] !== undefined ? { price: body["price"] } : {}),
            note: optionalTextField(body["note"], "note", 1000),
            reservationId: body["reservation_id"] == null ? null : uuidField(body["reservation_id"], "reservation_id"),
            onConflict: body["on_conflict"] === undefined ? "ask" : enumField(body["on_conflict"], "on_conflict", ["ask", "add", "replace"] as const),
          }),
        }),
      },
    }),
  },
});
