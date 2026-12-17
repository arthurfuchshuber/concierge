import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, enumParam, uuidField } from "@/lib/public-api/handler.server";
import { stakeholderById } from "@/lib/public-api/read-account.server";
import { saveStakeholderViaKey, stakeholderPatchOf } from "@/lib/public-api/write-account.server";

const KINDS = ["owner", "provider"] as const;
const kindOf = (params: URLSearchParams) => {
  const kind = enumParam(params, "kind", KINDS);
  if (!kind) throw new ApiInputError('Informe "kind": owner ou provider.');
  return kind;
};

/** API v1: um cadastro de proprietário ou prestador. GET lê; PATCH altera só o que for enviado, pela rotina da Ficha. */
export const Route = createFileRoute("/api/public/v1/stakeholders/$id")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "stakeholders:read",
        run: async ({ db, caller, propertyIds, params, pathParams }) => ({ data: await stakeholderById(db, caller, propertyIds, kindOf(params), uuidField(pathParams["id"], "id")) }),
      },
      PATCH: {
        scope: "stakeholders:write",
        run: async ({ db, caller, propertyIds, params, body, pathParams }) => {
          const patch = stakeholderPatchOf(body);
          if (Object.keys(patch).length === 0) throw new ApiInputError("Informe ao menos um campo para alterar.");
          return { data: await saveStakeholderViaKey(db, caller, propertyIds, kindOf(params), uuidField(pathParams["id"], "id"), patch) };
        },
      },
    }),
  },
});
