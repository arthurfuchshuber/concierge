import { useSyncExternalStore } from "react";
import { createFileRoute, redirect, useNavigate, useSearch } from "@tanstack/react-router";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { AssinaturaPage } from "@/components/admin-pages/AssinaturaPage";
import { MeuPerfilPage } from "@/components/admin-pages/MeuPerfilPage";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { useIsAdmin } from "@/hooks/useIsAdmin";

/**
 * PERFIL E ASSINATURA (grupo "Administrativo" do menu lateral, 15/12/2026). Regra: nada que está no menu lateral se
 * repete como aba no topo de uma página. Integrações e Equipe & Permissões são páginas próprias do menu.
 *  · COMPUTADOR (≥ 1024px): sem barra de abas; Perfil (5) e Assinatura (7) lado a lado. Membros veem só o Perfil.
 *  · CELULAR: a barra alterna só entre Perfil e Assinatura (Assinatura em modo leitura para quem não é titular).
 *  · `tab=integracoes` (links antigos) redireciona para /admin/integracoes.
 */
type Tab = "perfil" | "assinatura";

function coerceTab(v: unknown): Tab {
  // A aba "Permissões" foi removida e cai em "perfil"; "integracoes" é tratada no `beforeLoad`.
  return v === "assinatura" ? "assinatura" : "perfil";
}

/** Computador (≥ 1024px, o `lg` do Tailwind): decide qual visão montar, para não montar o Perfil duas vezes. */
const LG = "(min-width: 1024px)";
function useIsLg(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(LG);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(LG).matches,
    () => false,
  );
}

export const Route = createFileRoute("/_authenticated/admin/administrativo")({
  head: () => ({
    meta: [
      { title: "Perfil e Assinatura | ConciergeIA" },
      { name: "description", content: "Seus dados de perfil e a assinatura da conta." },
      { property: "og:title", content: "Perfil e Assinatura | ConciergeIA" },
      { property: "og:description", content: "Seus dados de perfil e a assinatura da conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // Links antigos da aba Integrações caem na página própria do menu lateral.
  beforeLoad: ({ location }) => {
    if ((location.search as Record<string, unknown>).tab === "integracoes") {
      throw redirect({ to: "/admin/integracoes", replace: true });
    }
  },
  validateSearch: (s: Record<string, unknown>) => ({
    tab: coerceTab(s.tab),
    checkout: typeof s.checkout === "string" ? s.checkout : undefined,
    // Volta do cadastro do cartão (`card=ok`), lida pela AssinaturaPage.
    ...(typeof s.card === "string" ? { card: s.card } : {}),
  }),
  component: AdministrativoPage,
});

function AdministrativoPage() {
  // `coerceTab` de novo só para o tipo: com a árvore de rotas atual o TypeScript resolve o search como `any`.
  const requestedTab = coerceTab(useSearch({ from: "/_authenticated/admin/administrativo" }).tab);
  const navigate = useNavigate();
  // Assinatura é informação do titular da conta — membros veem só o Perfil.
  const { isOwner } = useMyPermissions();
  const { isAdmin } = useIsAdmin();
  const canSeeBilling = isOwner || isAdmin;
  // Membros veem só o Perfil, no computador e no celular.
  const activeTab: Tab = canSeeBilling ? requestedTab : "perfil";

  const perfilLabel = canSeeBilling ? "Perfil e Assinatura" : "Meu Perfil";
  const isLg = useIsLg();
  const headers: Record<Tab, { title: string; mobileTitle: string }> = {
    perfil: { title: perfilLabel, mobileTitle: "Meu Perfil" },
    assinatura: { title: perfilLabel, mobileTitle: "Minha Assinatura" },
  };
  const head = headers[activeTab];
  const hoje = new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" })
    .replace(/^\w/, (c) => c.toUpperCase());
  // Barra só no celular e só com Perfil | Assinatura (membros sem assinatura não veem barra nenhuma).
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: "perfil", label: "Perfil" },
    { value: "assinatura", label: "Assinatura" },
  ];
  const showMobileTabs = canSeeBilling && !isLg;
  // Computador: Perfil (5) à esquerda, Assinatura (7) à direita; membros veem só o Perfil.
  const desktopPerfil = canSeeBilling ? (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <MeuPerfilPage />
      <AssinaturaPage embedded />
    </div>
  ) : (
    <MeuPerfilPage />
  );
  const wrap = "mx-auto w-full max-w-none px-[14px] lg:px-10 lg:pl-4";

  return (
    <div className="min-h-screen">
      {/* Cabeçalho único (celular e computador): data dourada e título. */}
      <div className={`${wrap} pt-5 pb-0 lg:pt-10`}>
        <div className="flex flex-col gap-1.5">
          <p className="ds-eyebrow ds-data truncate text-[10.5px] leading-[1.2] tracking-[0.2em]">{hoje}</p>
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="font-display text-[18px] font-bold leading-7 tracking-[-0.02em] [overflow-wrap:anywhere]">
              <span className="lg:hidden">{head.mobileTitle}</span>
              <span className="hidden lg:inline">{head.title}</span>
            </h1>
          </div>
        </div>
      </div>

      {isLg ? (
        <div className={`${wrap} pb-28 pt-5 lg:pb-16`}>{desktopPerfil}</div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            navigate({ to: "/admin/administrativo", search: { tab: coerceTab(v), checkout: undefined } })
          }
          className="w-full"
        >
          {showMobileTabs && (
            <div className={`${wrap} pt-5`}>
              {/* Barra `ds-tabs` do Dashboard (fatias iguais, sem ícones): só Perfil e Assinatura. */}
              <nav className="ds-tabs" aria-label="Perfil e Assinatura">
                {tabs.map((t) => {
                  const active = t.value === activeTab;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() =>
                        navigate({ to: "/admin/administrativo", search: { tab: t.value, checkout: undefined } })
                      }
                      className={`relative flex h-10 min-w-0 flex-1 items-center justify-center px-2 text-center text-sm leading-none transition-colors ${
                        active ? "ds-tab-active font-bold" : "font-semibold text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          )}
          <div className={`${wrap} pb-28 ${showMobileTabs ? "pt-2.5" : "pt-5"}`}>
            <TabsContent value="perfil" className="mt-0">
              <MeuPerfilPage />
            </TabsContent>
            <TabsContent value="assinatura" className="mt-0">
              {canSeeBilling ? <AssinaturaPage embedded /> : <MeuPerfilPage />}
            </TabsContent>
          </div>
        </Tabs>
      )}
    </div>
  );
}
