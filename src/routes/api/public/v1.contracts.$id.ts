import { createFileRoute } from "@tanstack/react-router";
import { apiHandlers, uuidField } from "@/lib/public-api/handler.server";
import { contractById, readContractFile } from "@/lib/public-api/read-account.server";

/** API v1: um contrato do ClickSign. Com `include=file` traz também o PDF, baixado pela rotina da tela. */
export const Route = createFileRoute("/api/public/v1/contracts/$id")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "contracts:read",
        run: async ({ db, caller, propertyIds, params, pathParams }) => {
          const id = uuidField(pathParams["id"], "id");
          return { data: params.get("include") === "file" ? await readContractFile(db, caller, propertyIds, id) : await contractById(db, caller, propertyIds, id) };
        },
      },
    }),
  },
});
