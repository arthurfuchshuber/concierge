import { createFileRoute } from "@tanstack/react-router";
import { ApiNotFoundError, apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { readPropertyFields } from "@/lib/public-api/read.server";
import { updatePropertyField } from "@/lib/public-api/write.server";

/** API v1: campos do Dossiê do imóvel que a chave pode ler (GET) e alterar, um por vez (PATCH). Sem dados de acesso. */
export const Route = createFileRoute("/api/public/v1/properties/$id/fields")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "properties:read",
        run: async ({ db, propertyIds, pathParams, finance }) => {
          const id = uuidField(pathParams["id"], "id");
          if (!propertyIds.includes(id)) throw new ApiNotFoundError("Imóvel não encontrado.");
          return { property_id: id, data: await readPropertyFields(db, id, finance) };
        },
      },
      PATCH: {
        scope: "properties:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await updatePropertyField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), {
            field: body["field"],
            ...(body["value"] !== undefined ? { value: body["value"] } : {}),
            ...(body["parts"] !== undefined ? { parts: body["parts"] } : {}),
          }),
        }),
      },
    }),
  },
});
