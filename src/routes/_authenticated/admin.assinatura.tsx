import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * A Assinatura vive em Administrativo (`tab=assinatura`: no computador, "Perfil e Assinatura" lado a lado;
 * no celular, a aba Assinatura). Este endereço fica só por compatibilidade (favoritos e retornos antigos da
 * Stripe) e repassa `checkout`/`card`, para a volta do pagamento cair na aba certa.
 */
export const Route = createFileRoute("/_authenticated/admin/assinatura")({
  validateSearch: (s: Record<string, unknown>) => ({
    checkout: typeof s.checkout === "string" ? s.checkout : undefined,
    ...(typeof s.card === "string" ? { card: s.card } : {}),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/admin/administrativo",
      search: { tab: "assinatura" as const, checkout: search.checkout, ...(search.card ? { card: search.card } : {}) },
      replace: true,
    });
  },
});
