import { createFileRoute } from "@tanstack/react-router";
import { RecordsWorkspace } from "@/components/dashboard/RecordsWorkspace";

export const Route = createFileRoute("/_authenticated/admin/dashboard/registros")({
  validateSearch: (s: Record<string, unknown>): { q?: string } => ({
    q: typeof s.q === "string" && s.q.trim() ? s.q.slice(0, 120) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Registros Operacionais | ConciergeIA" },
      { name: "description", content: "Ocorrências, fotos e registros vinculados aos imóveis." },
      { property: "og:title", content: "Registros Operacionais | ConciergeIA" },
      { property: "og:description", content: "Ocorrências, fotos e registros vinculados aos imóveis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardRegistros,
});

function DashboardRegistros() {
  return <RecordsWorkspace />;
}
