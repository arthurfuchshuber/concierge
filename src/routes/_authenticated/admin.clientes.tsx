import { createFileRoute } from "@tanstack/react-router";
import { ClientesPage } from "@/components/admin-pages/ClientesPage";

/** ADMIN SaaS › CLIENTES (P2, 25/12/2026): só o administrador da plataforma; o servidor recusa qualquer outra pessoa. */
export const Route = createFileRoute("/_authenticated/admin/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes | ConciergeIA" },
      { name: "description", content: "Ativação, uso e sinais de cada conta do ConciergeIA." },
      { property: "og:title", content: "Clientes | ConciergeIA" },
      {
        property: "og:description",
        content: "Ativação, uso e sinais de cada conta do ConciergeIA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ClientesPage,
});
