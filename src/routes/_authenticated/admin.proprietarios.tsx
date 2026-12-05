import { createFileRoute } from "@tanstack/react-router";
import { StakeholderDirectory } from "@/components/stakeholders/StakeholderDirectory";
import { PageShell } from "@/components/ds/PageShell";

/**
 * Proprietários — página própria (10/10/2026, pedido explícito: "desmembre
 * stakeholders em duas páginas distintas: Proprietários e Prestadores").
 * Mesmo diretório e mesmas permissões (`tenant.stakeholders`) da antiga aba.
 */
export const Route = createFileRoute("/_authenticated/admin/proprietarios")({
  head: () => ({
    meta: [
      { title: "Proprietários | ConciergeIA" },
      { name: "description", content: "Gestão e comunicação com proprietários de imóveis." },
      { property: "og:title", content: "Proprietários | ConciergeIA" },
      { property: "og:description", content: "Gestão e comunicação com proprietários de imóveis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProprietariosPage,
});

function ProprietariosPage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Proprietários e Imóveis" />
      <StakeholderDirectory kind="owner" />
    </div>
  );
}
