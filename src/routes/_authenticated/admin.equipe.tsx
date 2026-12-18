import { createFileRoute } from "@tanstack/react-router";
import { EquipePage } from "@/components/admin-pages/EquipePage";
import { EquipeTabs } from "@/components/admin-pages/EquipeTabs";
import { PageShell } from "@/components/ds/PageShell";

/** EQUIPE & PERMISSÕES (15/12/2026): página própria do grupo "Administrativo" do menu lateral, sem abas internas.
 * Fase 51: quem pode auditar a equipe vê as abas "Equipe & Permissões | Atividade da Equipe" (EquipeTabs). */
export const Route = createFileRoute("/_authenticated/admin/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe & Permissões | ConciergeIA" },
      { name: "description", content: "Controle de acessos e permissões dos operadores." },
      { property: "og:title", content: "Equipe & Permissões | ConciergeIA" },
      { property: "og:description", content: "Controle de acessos e permissões dos operadores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EquipeRoutePage,
});

function EquipeRoutePage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Equipe & Permissões" />
      <EquipeTabs current="equipe" />
      <EquipePage />
    </div>
  );
}
