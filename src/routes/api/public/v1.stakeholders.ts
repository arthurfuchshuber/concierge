import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, enumField, enumParam } from "@/lib/public-api/handler.server";
import { readStakeholders } from "@/lib/public-api/read-account.server";
import { saveStakeholderViaKey, stakeholderPatchOf } from "@/lib/public-api/write-account.server";

const KINDS = ["owner", "provider"] as const;

/** API v1: cadastro de proprietários e prestadores. GET lista por tipo; POST cria pela rotina da Ficha. */
export const Route = createFileRoute("/api/public/v1/stakeholders")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "stakeholders:read",
        run: async ({ db, caller, propertyIds, params }) => {
          const kind = enumParam(params, "kind", KINDS);
          if (!kind) throw new ApiInputError('Informe "kind": owner ou provider.');
          return { data: await readStakeholders(db, caller, propertyIds, kind) };
        },
      },
      POST: {
        scope: "stakeholders:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body }) => ({
          data: await saveStakeholderViaKey(db, caller, propertyIds, enumField(body["kind"], "kind", KINDS), null, stakeholderPatchOf(body)),
        }),
      },
    }),
  },
});
