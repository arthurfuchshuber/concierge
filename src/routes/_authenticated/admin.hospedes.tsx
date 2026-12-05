import { createFileRoute } from "@tanstack/react-router";
import { HospedesPage } from "@/components/admin-pages/HospedesPage";
import { PageShell } from "@/components/ds/PageShell";

/**
 * Hóspedes — página própria no menu (10/10/2026, pedido explícito, junto do
 * desmembramento de Stakeholders). Mesmo conteúdo de antes, agora com o
 * cabeçalho padrão das páginas (data + título), igual a Proprietários e
 * Prestadores. Permissão inalterada: `tenant.stakeholders.hospedes`.
 */
export const Route = createFileRoute("/_authenticated/admin/hospedes")({
  head: () => ({
    meta: [
      { title: "Hóspedes | ConciergeIA" },
      { name: "description", content: "Histórico de contatos e estadias de hóspedes." },
      { property: "og:title", content: "Hóspedes | ConciergeIA" },
      { property: "og:description", content: "Histórico de contatos e estadias de hóspedes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HospedesRoutePage,
});

function HospedesRoutePage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Cadastro de Hóspedes" />
      <HospedesPage embedded />
    </div>
  );
}
