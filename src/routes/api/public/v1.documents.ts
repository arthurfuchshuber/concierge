import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, intParam, textField, uuidField } from "@/lib/public-api/handler.server";
import { readDocuments } from "@/lib/public-api/read-account.server";
import { MAX_DOCUMENT_BODY_BYTES, uploadDocument } from "@/lib/public-api/write-account.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** API v1: PDFs guardados na ficha dos proprietários. GET lista; POST envia um PDF pela rotina da Ficha. */
export const Route = createFileRoute("/api/public/v1/documents")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "documents:read",
        run: async ({ db, caller, propertyIds, params }) => {
          const ownerId = params.get("owner_id") || null;
          if (ownerId && !UUID.test(ownerId)) throw new ApiInputError('O parâmetro "owner_id" é inválido.');
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const page = await readDocuments(db, caller, propertyIds, { ownerId, limit, offset });
          return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
      POST: {
        scope: "documents:write",
        status: 201,
        maxBodyBytes: MAX_DOCUMENT_BODY_BYTES,
        run: async ({ db, caller, propertyIds, body }) => {
          const base64 = body["content_base64"];
          if (typeof base64 !== "string" || base64.length < 8) throw new ApiInputError('Informe o PDF em base64 no campo "content_base64".');
          return {
            data: await uploadDocument(db, caller, propertyIds, { ownerId: uuidField(body["owner_id"], "owner_id"), name: textField(body["name"], "name", 200), base64 }),
          };
        },
      },
    }),
  },
});
