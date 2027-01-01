import { createFileRoute } from "@tanstack/react-router";
import { actionsFor } from "@/lib/public-api/actions";
import { discoveredActions } from "@/lib/public-api/actions.server";
import { apiHandlers } from "@/lib/public-api/handler.server";

/** API v1: ações que as telas fazem e que esta chave pode acionar agora. Lida do catálogo a cada chamada. */
export const Route = createFileRoute("/api/public/v1/actions")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: null,
        run: async ({ caller }) => ({
          how: "POST /actions/{action} com o corpo em JSON, nos mesmos campos que a tela usa. Leituras também são POST.",
          data: actionsFor(caller.scopes, caller.personalScopes, await discoveredActions()),
        }),
      },
    }),
  },
});
