import { createFileRoute } from "@tanstack/react-router";
import { StakeholderDirectory } from "@/components/stakeholders/StakeholderDirectory";
import { PageShell } from "@/components/ds/PageShell";

/**
 * Prestadores — página própria (10/10/2026, pedido explícito: "desmembre
 * stakeholders em duas páginas distintas: Proprietários e Prestadores").
 * Mesmo diretório e mesmas permissões (`tenant.stakeholders`) da antiga aba.
 */
export const Route = createFileRoute("/_authenticated/admin/prestadores")({
  head: () => ({
    meta: [
      { title: "Prestadores de Serviços | ConciergeIA" },
      { name: "description", content: "Gestão de camareiras, diaristas e manutenção." },
      { property: "og:title", content: "Prestadores de Serviços | ConciergeIA" },
      { property: "og:description", content: "Gestão de camareiras, diaristas e manutenção." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrestadoresPage,
});

function PrestadoresPage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Equipe de Prestadores" />
      <StakeholderDirectory kind="provider" />
    </div>
  );
}
