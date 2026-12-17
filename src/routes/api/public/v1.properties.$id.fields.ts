import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, ApiNotFoundError, apiHandlers, boolField, enumField, textField, uuidField } from "@/lib/public-api/handler.server";
import { readPropertyFields } from "@/lib/public-api/read.server";
import { addPropertyField, removePropertyField, updatePropertyField } from "@/lib/public-api/write.server";

/**
 * API v1: campos do imóvel que a chave pode ler (GET), alterar um por vez (PATCH), criar (POST) e excluir (DELETE).
 * A lista é montada a cada chamada a partir do Dossiê, do anúncio e das linhas criadas à mão. Sem dados de acesso.
 */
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
            ...(body["dry_run"] !== undefined ? { dryRun: boolField(body["dry_run"], "dry_run") } : {}),
          }),
        }),
      },
      POST: {
        scope: "properties:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body, pathParams }) => {
          const section = body["section"] === undefined ? 6 : body["section"];
          if (typeof section !== "number" || !Number.isInteger(section) || section < 1 || section > 6) throw new ApiInputError('O campo "section" deve ser um número de 1 a 6.');
          const value = body["value"] ?? "";
          if (typeof value !== "string" || value.length > 8000) throw new ApiInputError('O campo "value" deve ser um texto de até 8000 caracteres.');
          return {
            data: await addPropertyField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), {
              label: textField(body["label"], "label", 120),
              value,
              section,
              audience: body["audience"] === undefined ? "I" : enumField(body["audience"], "audience", ["G", "P", "I"] as const),
            }),
          };
        },
      },
      DELETE: {
        scope: "properties:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => ({
          data: await removePropertyField(db, caller, propertyIds, uuidField(pathParams["id"], "id"), body["field"]),
        }),
      },
    }),
  },
});
