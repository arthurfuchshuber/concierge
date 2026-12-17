import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { LandingDesktop } from "@/components/landing/LandingDesktop";
import { LandingMobile } from "@/components/landing/LandingMobile";
import "@/components/landing/landing.css";
import { metaPixelTrackCustomOnce } from "@/lib/meta-pixel";
import { siteUrl } from "@/lib/site-url";

const TITLE = "ConciergeIA | O sistema operacional inteligente da sua hospedagem";
const DESCRIPTION =
  "Centralize imóveis, proprietários, fornecedores, rotinas e o atendimento ao hóspede em um só lugar. Operação organizada, padronizada e inteligente para quem gere hospedagem com equipe.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: siteUrl("/") },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: siteUrl("/") }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "ConciergeIA",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          description: DESCRIPTION,
          url: siteUrl("/"),
          offers: {
            "@type": "Offer",
            price: "199",
            priceCurrency: "BRL",
            availability: "https://schema.org/InStock",
          },
        }),
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  useEffect(() => {
    metaPixelTrackCustomOnce("LandingView", { page: "home" });
  }, []);

  return (
    // Tema escuro local: a landing tem identidade própria, sem alterar o tema do painel.
    // Duas visões do mesmo mockup aprovado: computador (a partir de 1024 px) e celular;
    // o CSS (`landing.css`) mostra uma e esconde a outra.
    <div className="dark min-h-dvh w-full overflow-x-clip bg-[#0e0b09] text-[#f6f3ef] antialiased">
      <div className="lpx">
        <LandingDesktop />
        <LandingMobile />
      </div>
    </div>
  );
}
