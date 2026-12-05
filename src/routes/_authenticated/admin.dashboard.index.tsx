import { createFileRoute } from "@tanstack/react-router";
import { OperationWorkspace } from "@/components/dashboard/OperationWorkspace";

export const Route = createFileRoute("/_authenticated/admin/dashboard/")({
  head: () => ({
    meta: [
      { title: "Operação do Dia | ConciergeIA" },
      { name: "description", content: "Controle diário de check-ins, check-outs, limpezas e pendências." },
      { property: "og:title", content: "Operação do Dia | ConciergeIA" },
      { property: "og:description", content: "Controle diário de check-ins, check-outs, limpezas e pendências." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardResumo,
});

function DashboardResumo() {
  return <OperationWorkspace view="resumo" />;
}
