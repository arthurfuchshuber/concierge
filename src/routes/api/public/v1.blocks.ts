import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, addDays, apiHandlers, daysBetween, isoDateField, isoDateParam, todayIso, uuidField } from "@/lib/public-api/handler.server";
import { createBlock, noteField, readBlocks } from "@/lib/public-api/write.server";

const MAX_DAYS = 366;

/** API v1: bloqueios manuais do calendário. GET lista (com o id de cada um); POST cria. */
export const Route = createFileRoute("/api/public/v1/blocks")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "calendar:read",
        run: async ({ db, propertyIds, params }) => {
          const start = isoDateParam(params, "start") ?? todayIso();
          const end = isoDateParam(params, "end") ?? addDays(start, 90);
          const span = daysBetween(start, end);
          if (span < 1 || span > MAX_DAYS) throw new ApiInputError(`O período deve ter de 1 a ${MAX_DAYS} dias ("end" depois de "start").`);
          return { range: { start, end }, data: await readBlocks(db, propertyIds, { start, end }) };
        },
      },
      POST: {
        scope: "calendar:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body }) => ({
          data: await createBlock(db, caller, propertyIds, {
            propertyId: uuidField(body["property_id"], "property_id"),
            start: isoDateField(body["start"], "start"),
            end: isoDateField(body["end"], "end"),
            note: noteField(body["note"]),
          }),
        }),
      },
    }),
  },
});
