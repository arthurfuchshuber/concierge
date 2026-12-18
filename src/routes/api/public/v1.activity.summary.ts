import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers, payoutSummaryRange } from "@/lib/public-api/handler.server";
import { readAccountActivitiesSummary } from "@/lib/public-api/read.server";

/** API v1 (Fase 51): resumo de uso por pessoa no período; IA e automação fora da participação humana. */
export const Route = createFileRoute("/api/public/v1/activity/summary")({
  server: {
    handlers: apiReadHandlers("activity:read", async ({ db, caller, propertyIds, params }) => {
      const range = payoutSummaryRange(params);
      const restricted = caller.propertyIds !== null || !!params.get("property_id");
      return { range, ...(await readAccountActivitiesSummary(db, caller, propertyIds, restricted, range)) };
    }),
  },
});
