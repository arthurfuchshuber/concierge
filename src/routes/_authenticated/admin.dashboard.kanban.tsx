import { createFileRoute } from "@tanstack/react-router";
import { OperationWorkspace } from "@/components/dashboard/OperationWorkspace";

export const Route = createFileRoute("/_authenticated/admin/dashboard/kanban")({
  head: () => ({
    meta: [
      { title: "Kanban de Estadias | ConciergeIA" },
      { name: "description", content: "Fluxo visual de chegadas, estadias ativas e saídas." },
      { property: "og:title", content: "Kanban de Estadias | ConciergeIA" },
      { property: "og:description", content: "Fluxo visual de chegadas, estadias ativas e saídas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardKanban,
});

function DashboardKanban() {
  return <OperationWorkspace view="kanban" />;
}
