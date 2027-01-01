import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { CHECKIN_BASIS, readReservationById } from "@/lib/public-api/read.server";

/** API v1: uma reserva pelo id (só leitura), com o mesmo recorte de `/reservations`. */
export const Route = createFileRoute("/api/public/v1/reservations/$id")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "reservations:read",
        run: async ({ db, caller, propertyIds, pathParams, finance }) => {
          const data = await readReservationById(db, propertyIds, uuidField(pathParams["id"], "id"), finance, caller.ownerId);
          return { ...(finance ? CHECKIN_BASIS : {}), data };
        },
      },
    }),
  },
});
