import { createFileRoute } from "@tanstack/react-router";
import { actionsFor } from "@/lib/public-api/actions";
import { discoveredActions } from "@/lib/public-api/actions.server";
import { apiHandlers } from "@/lib/public-api/handler.server";
import { apiAccessFields, apiEditableFields } from "@/lib/public-api/property-fields";
import { resourcesFor } from "@/lib/public-api/registry";
import { API_SCOPES, API_SCOPE_LABELS } from "@/lib/public-api/scopes";

/**
 * API v1: o que ESTA chave pode fazer agora. Lê o registro único da API e o catálogo do Dossiê a cada chamada,
 * então recurso, ação ou campo novo aparece aqui sozinho (e some quando deixa de existir). Vale para qualquer chave.
 */
export const Route = createFileRoute("/api/public/v1/capabilities")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: null,
        run: async ({ caller, propertyIds }) => ({
          version: "v1",
          key: { properties: caller.propertyIds === null ? "all" : "selected", property_count: propertyIds.length },
          permissions: API_SCOPES.map((s) => ({ permission: s, title: API_SCOPE_LABELS[s].title, description: API_SCOPE_LABELS[s].hint, granted: caller.scopes.includes(s) })),
          resources: resourcesFor(caller.scopes, caller.personalScopes),
          actions: {
            how: "POST /actions/{action} roda a mesma rotina da tela, com os mesmos campos. GET /actions traz a lista.",
            catalog: actionsFor(caller.scopes, caller.personalScopes, await discoveredActions()),
          },
          property_fields: {
            how: "GET /properties/{id}/fields traz os campos de cada imóvel com o valor atual: Dossiê, taxas e regras do anúncio e linhas criadas à mão.",
            catalog: apiEditableFields().map((d) => ({
              field: d.key,
              label: d.label,
              section: d.section,
              type: d.kind,
              ...(d.parts ? { parts: d.parts.map((p) => ({ id: p.id, label: p.label, kind: p.kind })) } : {}),
            })),
          },
          access_fields: {
            how: "GET /properties/{id}/access traz senhas, códigos e Wi-Fi de cada imóvel; exige a permissão Acessos.",
            granted: caller.scopes.includes("access:read"),
            catalog: apiAccessFields().map((d) => ({ field: d.key, label: d.label, section: d.section })),
          },
        }),
      },
    }),
  },
});
