import { createFileRoute } from "@tanstack/react-router";
import { runAction } from "@/lib/public-api/actions.server";
import { apiHandlers, enumParam } from "@/lib/public-api/handler.server";

const KINDS = ["checkin", "checkout"] as const;
const RANGES = ["today", "tomorrow", "7d", "all"] as const;

/**
 * API v1: o quadro do dia do painel (entradas e saídas), pela MESMA ação `listDashboardArrivalsBatch`: mesmas
 * permissões (Reservas e Valores), mesma recusa de chave restrita a alguns imóveis e mesma rotina da tela.
 */
export const Route = createFileRoute("/api/public/v1/operations/board")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "reservations:read",
        run: async ({ db, caller, propertyIds, params }) => {
          const kind = enumParam(params, "kind", KINDS);
          const range = enumParam(params, "range", RANGES) ?? "today";
          const kinds = kind ? [kind] : [...KINDS];
          const out = await runAction({ db, caller, propertyIds, name: "listDashboardArrivalsBatch", body: { requests: kinds.map((k) => ({ kind: k, range })) } });
          const { results } = out.data as { results: Array<{ rows: unknown[] }> };
          return { range, data: Object.fromEntries(kinds.map((k, i) => [k, results[i]?.rows ?? []])) };
        },
      },
    }),
  },
});
