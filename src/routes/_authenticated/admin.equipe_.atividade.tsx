import { createFileRoute } from "@tanstack/react-router";
import { AtividadeEquipePage } from "@/components/admin-pages/AtividadeEquipePage";
import { EquipeTabs } from "@/components/admin-pages/EquipeTabs";
import { PageShell } from "@/components/ds/PageShell";

/** ATIVIDADE DA EQUIPE (Fase 51, 18/12/2026): auditoria do que cada operador fez na conta. */
export const Route = createFileRoute("/_authenticated/admin/equipe_/atividade")({
  head: () => ({
    meta: [
      { title: "Atividade da Equipe | ConciergeIA" },
      { name: "description", content: "O que cada pessoa da equipe fez na conta, por dia, área e imóvel." },
      { property: "og:title", content: "Atividade da Equipe | ConciergeIA" },
      { property: "og:description", content: "O que cada pessoa da equipe fez na conta, por dia, área e imóvel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AtividadeRoutePage,
});

function AtividadeRoutePage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Atividade da Equipe" />
      <EquipeTabs current="atividade" />
      <AtividadeEquipePage />
    </div>
  );
}
