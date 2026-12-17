import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, addDays, apiReadHandlers, daysBetween, isoDateParam, todayIso } from "@/lib/public-api/handler.server";
import { readCalendar } from "@/lib/public-api/read.server";

const MAX_DAYS = 366;

/** API de leitura v1: períodos ocupados e bloqueados por imóvel, sem nenhum dado do hóspede. */
export const Route = createFileRoute("/api/public/v1/calendar")({
  server: {
    handlers: apiReadHandlers("calendar:read", async ({ db, propertyIds, params }) => {
      const start = isoDateParam(params, "start") ?? todayIso();
      const end = isoDateParam(params, "end") ?? addDays(start, 30);
      const span = daysBetween(start, end);
      if (span < 1 || span > MAX_DAYS) throw new ApiInputError(`O período deve ter de 1 a ${MAX_DAYS} dias ("end" depois de "start").`);
      return { range: { start, end }, data: await readCalendar(db, propertyIds, { start, end }) };
    }),
  },
});
