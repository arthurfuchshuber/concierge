import { createFileRoute } from "@tanstack/react-router";
import { AssinaturaPage } from "@/components/admin-pages/AssinaturaPage";

export const Route = createFileRoute("/_authenticated/admin/assinatura")({
  head: () => ({
    meta: [
      { title: "Plano e Assinatura | ConciergeIA" },
      { name: "description", content: "Gestão do plano por anúncio conectado ativo na Stripe." },
      { property: "og:title", content: "Plano e Assinatura | ConciergeIA" },
      { property: "og:description", content: "Gestão do plano por anúncio conectado ativo na Stripe." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    checkout: typeof s.checkout === "string" ? s.checkout : undefined,
  }),
  component: AssinaturaPage,
});
