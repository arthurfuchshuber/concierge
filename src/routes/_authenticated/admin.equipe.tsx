import { createFileRoute } from "@tanstack/react-router";
import { EquipePage } from "@/components/admin-pages/EquipePage";

export const Route = createFileRoute("/_authenticated/admin/equipe")({
  head: () => ({
    meta: [
      { title: "Membros da Equipe | ConciergeIA" },
      { name: "description", content: "Controle de acessos e permissões dos operadores." },
      { property: "og:title", content: "Membros da Equipe | ConciergeIA" },
      { property: "og:description", content: "Controle de acessos e permissões dos operadores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EquipePage,
});
