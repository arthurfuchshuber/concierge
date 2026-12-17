import { createFileRoute } from "@tanstack/react-router";
import { apiReadHandlers, payoutSummaryRange } from "@/lib/public-api/handler.server";
import { readPayoutSummary } from "@/lib/public-api/read.server";

/** API v1: resumo dos repasses por destino e por papel (anfitrião/coanfitrião). Só leitura, com `finance:read`. */
export const Route = createFileRoute("/api/public/v1/payouts/summary")({
  server: {
    handlers: apiReadHandlers("finance:read", async ({ db, caller, propertyIds, params }) => {
      const range = payoutSummaryRange(params);
      return { range, ...(await readPayoutSummary(db, caller.ownerId, propertyIds, range)) };
    }),
  },
});
