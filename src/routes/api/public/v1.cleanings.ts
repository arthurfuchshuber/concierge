import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, addDays, apiReadHandlers, daysBetween, enumParam, isoDateParam, todayIso } from "@/lib/public-api/handler.server";
import { readCleanings } from "@/lib/public-api/read.server";

const MAX_DAYS = 92;

/** API de leitura v1: limpezas por data de saída. Valor pago ao prestador só com o escopo `finance:read`. */
export const Route = createFileRoute("/api/public/v1/cleanings")({
  server: {
    handlers: apiReadHandlers("cleanings:read", async ({ db, caller, propertyIds, params, finance }) => {
      const from = isoDateParam(params, "from") ?? todayIso();
      const to = isoDateParam(params, "to") ?? addDays(from, 14);
      const span = daysBetween(from, to);
      if (span < 0 || span > MAX_DAYS) throw new ApiInputError(`O período deve ter no máximo ${MAX_DAYS} dias ("to" igual ou depois de "from").`);
      const status = enumParam(params, "status", ["scheduled", "pending", "done", "not_performed"] as const);
      return { range: { from, to }, data: await readCleanings(db, caller, propertyIds, { from, to, status }, finance) };
    }),
  },
});
