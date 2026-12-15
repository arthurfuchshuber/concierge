import { createFileRoute } from "@tanstack/react-router";
import { IntegracoesPage } from "@/components/admin-pages/IntegracoesPage";
import { PageShell } from "@/components/ds/PageShell";

/**
 * INTEGRAÇÕES (15/12/2026): página própria do grupo "Administrativo" do menu lateral. Antes era uma aba dentro de
 * /admin/administrativo; a aba saiu (regra: nada do menu lateral se repete como aba no topo de uma página) e
 * `/admin/administrativo?tab=integracoes` agora redireciona para cá.
 */
export const Route = createFileRoute("/_authenticated/admin/integracoes")({
  head: () => ({
    meta: [
      { title: "Integrações da Conta | ConciergeIA" },
      { name: "description", content: "Canais e integrações conectadas à sua conta." },
      { property: "og:title", content: "Integrações da Conta | ConciergeIA" },
      { property: "og:description", content: "Canais e integrações conectadas à sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IntegracoesRoutePage,
});

function IntegracoesRoutePage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Integrações da Conta" />
      <IntegracoesPage />
    </div>
  );
}
