import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, ApiNotFoundError, apiHandlers, textField, uuidField } from "@/lib/public-api/handler.server";
import { readAccessFields } from "@/lib/public-api/read-account.server";
import { addAccessField, removeAccessField, updateAccessField } from "@/lib/public-api/write-account.server";

/**
 * API v1: dados de acesso do imóvel (senhas, códigos, Wi-Fi, instruções de entrada), só com as permissões de Acessos.
 * GET lê os campos de acesso que o Dossiê edita e as linhas de acesso criadas à mão; PATCH altera um deles; POST cria
 * uma linha de acesso nova e DELETE exclui uma criada à mão, sempre pelas rotinas do Dossiê.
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
      POST: {
        scope: "access:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body, pathParams }) => {
          const section = body["section"] ?? 3;
          if (typeof section !== "number" || !Number.isInteger(section) || section < 1 || section > 6) throw new ApiInputError('O campo "section" deve ser um número de 1 a 6.');
          return { data: await addAccessField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), { label: textField(body["label"], "label", 120), value: body["value"], section }) };
        },
      },
      DELETE: {
        scope: "access:write",
        run: async ({ db, caller, propertyIds, body, params, pathParams }) => ({
          data: await removeAccessField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), body["field"] ?? params.get("field")),
        }),
      },
    }),
  },
});
