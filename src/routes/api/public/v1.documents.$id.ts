import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { documentById, readDocumentFile } from "@/lib/public-api/read-account.server";
import { removeDocument } from "@/lib/public-api/write-account.server";

/** API v1: um PDF da ficha do proprietário. GET traz os dados (e o arquivo com `include=file`); DELETE exclui. */
export const Route = createFileRoute("/api/public/v1/documents/$id")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "documents:read",
        run: async ({ db, caller, propertyIds, params, pathParams }) => {
          const id = uuidField(pathParams["id"], "id");
          return { data: params.get("include") === "file" ? await readDocumentFile(db, caller, propertyIds, id) : await documentById(db, caller, propertyIds, id) };
        },
      },
      DELETE: {
        scope: "documents:write",
        run: async ({ db, caller, propertyIds, pathParams }) => ({ data: await removeDocument(db, caller, propertyIds, uuidField(pathParams["id"], "id")) }),
      },
    }),
  },
});
