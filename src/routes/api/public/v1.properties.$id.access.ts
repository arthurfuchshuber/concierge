import { createFileRoute } from "@tanstack/react-router";
import { ApiNotFoundError, apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { readAccessFields } from "@/lib/public-api/read-account.server";
import { updateAccessField } from "@/lib/public-api/write-account.server";

/**
 * API v1: dados de acesso do imóvel (senhas, códigos, Wi-Fi, instruções de entrada), só com as permissões de Acessos.
 * GET lê os campos de acesso que o Dossiê edita; PATCH altera um deles pela rotina do Dossiê.
 */
export const Route = createFileRoute("/api/public/v1/properties/$id/access")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "access:read",
        run: async ({ db, propertyIds, pathParams }) => {
          const id = uuidField(pathParams["id"], "id");
          if (!propertyIds.includes(id)) throw new ApiNotFoundError("Imóvel não encontrado.");
          return { property_id: id, data: await readAccessFields(db, id) };
        },
      },
      PATCH: {
        scope: "access:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await updateAccessField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), { field: body["field"], value: body["value"] }),
        }),
      },
    }),
  },
});
