import { createFileRoute } from "@tanstack/react-router";
import { Building2 } from "lucide-react";
import { PageShell } from "@/components/ds/PageShell";

export const Route = createFileRoute("/_authenticated/admin/acomodacoes")({
  head: () => ({
    meta: [
      { title: "Acomodações | ConciergeIA" },
      { name: "description", content: "Central de acomodações e unidades dos seus imóveis." },
      { property: "og:title", content: "Acomodações | ConciergeIA" },
      {
        property: "og:description",
        content: "Central de acomodações e unidades dos seus imóveis.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AcomodacoesPage,
});

/**
 * ACOMODAÇÕES (menu reestruturado, 15/12/2026): item próprio do menu, entre "Chat Atendimento" e "Guias Digitais".
 * A central de acomodações ainda está em desenvolvimento; a página mostra só o aviso "Em construção", com os
 * tokens do sistema (sem cor fixa) e texto que nunca corta.
 */
function AcomodacoesPage() {
  return (
    <div className="ds-page w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      <PageShell title="Acomodações" />
      <section
        aria-labelledby="acomodacoes-em-construcao"
        className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border border-border bg-card px-5 py-8 text-center sm:px-8 sm:py-10"
      >
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
          <Building2 className="size-7" strokeWidth={1.9} aria-hidden />
        </span>
        <span className="inline-flex items-center rounded-full bg-accent/10 px-3 py-1 text-xs font-bold text-foreground">
          Em construção
        </span>
        <h2
          id="acomodacoes-em-construcao"
          className="text-base font-bold text-foreground break-words"
        >
          Central de Acomodações
        </h2>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground break-words">
          Estamos preparando um lugar único para você ver e organizar todas as acomodações e
          unidades dos seus imóveis. Assim que estiver pronto, ele aparece aqui.
        </p>
      </section>
    </div>
  );
}
