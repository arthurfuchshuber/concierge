import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiReadHandlers, enumParam, intParam, isoDateParam } from "@/lib/public-api/handler.server";
import { CHECKIN_BASIS, readReservations } from "@/lib/public-api/read.server";

/** API de leitura v1: reservas dos imóveis da chave. Valores só com o escopo `finance:read`. */
export const Route = createFileRoute("/api/public/v1/reservations")({
  server: {
    handlers: apiReadHandlers("reservations:read", async ({ db, caller, propertyIds, params, finance }) => {
      const status = enumParam(params, "status", ["confirmed", "cancelled", "all"] as const) ?? "confirmed";
      const from = isoDateParam(params, "from");
      const to = isoDateParam(params, "to");
      if (from && to && from > to) throw new ApiInputError('"to" deve ser igual ou posterior a "from".');
      const limit = intParam(params, "limit", 50, 1, 100);
      const offset = intParam(params, "offset", 0, 0, 100_000);
      const page = await readReservations(db, propertyIds, { status, from, to, limit, offset }, finance, caller.ownerId);
      return { ...(finance ? CHECKIN_BASIS : {}), data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
    }),
  },
});
