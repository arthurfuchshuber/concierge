import { createFileRoute } from "@tanstack/react-router";
import { actionByName } from "@/lib/public-api/actions";
import { runAction } from "@/lib/public-api/actions.server";
import { apiHandlers } from "@/lib/public-api/handler.server";

const MAX_ACTION_BODY_BYTES = 262_144;

/**
 * API v1: aciona UMA rotina das telas pelo nome. A permissão é a da própria ação (conferida no motor); o pedido
 * passa pelo validador da tela e cada identificador é provado como da conta antes de a rotina rodar.
 */
export const Route = createFileRoute("/api/public/v1/actions/$name")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: null,
        // Só a ação que leva arquivo (áudio) aceita pedido maior; o limite vem do catálogo.
        maxBodyBytes: (pathParams) => actionByName(String(pathParams["name"] ?? ""))?.maxBodyBytes ?? MAX_ACTION_BODY_BYTES,
        run: async ({ db, caller, propertyIds, body, pathParams }) => runAction({ db, caller, propertyIds, name: String(pathParams["name"] ?? ""), body }),
      },
    }),
  },
});
