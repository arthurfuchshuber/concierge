import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiReadHandlers, enumParam, intParam, payoutSummaryRange } from "@/lib/public-api/handler.server";
import { readAccountActivities } from "@/lib/public-api/read.server";
import { ACTIVITY_AREAS } from "@/lib/activity-log";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** API v1 (Fase 51): registro de atividade da equipe da conta da chave, mais recente primeiro. */
export const Route = createFileRoute("/api/public/v1/activity")({
  server: {
    handlers: apiReadHandlers("activity:read", async ({ db, caller, propertyIds, params }) => {
      const userId = params.get("user_id") || null;
      if (userId && !UUID.test(userId)) throw new ApiInputError('O parâmetro "user_id" é inválido.');
      const area = enumParam(params, "area", ACTIVITY_AREAS);
      const range = payoutSummaryRange(params);
      const limit = intParam(params, "limit", 50, 1, 200);
      const offset = intParam(params, "offset", 0, 0, 100_000);
      const restricted = caller.propertyIds !== null || !!params.get("property_id");
      const page = await readAccountActivities(db, caller, propertyIds, restricted, { userId, area, ...range, limit, offset });
      return { range, data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
    }),
  },
});
