import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { announceBankReturn, integrationsReturnHref, parseBankReturn } from "@/lib/bank-return";

/**
 * Volta do banco (Open Finance, 29/12/2026): o Malvo devolve a pessoa para cá ao fim da autorização. A página avisa
 * a tela de Integrações que abriu a janela e se fecha; quando o navegador não deixa fechar (aba aberta pelo
 * aplicativo do banco, no celular), ela mesma vira a tela de Integrações, com o resultado.
 */
export const Route = createFileRoute("/banco/retorno")({
  component: BankReturnPage,
  head: () => ({
    meta: [
      { title: "Voltando ao ConciergeIA | Contas Bancárias" },
      { name: "description", content: "Finalizando a conexão da sua conta bancária com o ConciergeIA." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Voltando ao ConciergeIA | Contas Bancárias" },
      { property: "og:description", content: "Finalizando a conexão da sua conta bancária com o ConciergeIA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

/** Tempo dado ao navegador para fechar a janela antes de assumir que ele não vai fechar. */
const CLOSE_GRACE_MS = 600;

function BankReturnPage() {
  useEffect(() => {
    const r = parseBankReturn(window.location.search, Date.now());
    if (!r) {
      window.location.replace("/admin/integracoes");
      return;
    }
    announceBankReturn(r);
    window.close();
    const t = window.setTimeout(() => {
      if (!window.closed) window.location.replace(integrationsReturnHref(r));
    }, CLOSE_GRACE_MS);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      <p role="status" className="text-center text-sm text-muted-foreground">
        Autorização recebida. Voltando para o ConciergeIA…
      </p>
    </div>
  );
}
