import { SituationOutboxRunner } from "@/components/dashboard/SituationOutboxRunner";
import { StageOutboxRunner } from "@/components/dashboard/StageOutboxRunner";
import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LogOut, LayoutDashboard, Settings2, Menu, Users, Shield, Activity, Star, Headphones, Wrench, Home, Contact, Cpu, ChevronsLeft, ChevronsRight, Plus, Minus, GraduationCap, Tags, Landmark } from "lucide-react";
import conciergeLogo from "@/assets/concierge-logo.png";
import { ABRIR_MENU_EVENT } from "@/components/ui/tela-cheia-top";
import { LiveSync, useFallbackInterval } from "@/components/LiveSync";
import { ThemeToggle } from "@/components/ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient, useQuery, useIsFetching } from "@tanstack/react-query";
import { useManualOverlayLayer } from "@/lib/global-overlay-store";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useSubscription } from "@/hooks/useSubscription";
import { OnboardingCheckout } from "@/components/OnboardingCheckout";
import { CheckoutConfirming } from "@/components/billing/CheckoutConfirming";
import { ClientSwitcher } from "@/components/admin/ClientSwitcher";
import { AccountSwitcher } from "@/components/admin/AccountSwitcher";
import { FloatingHandoffDock } from "@/components/handoff/FloatingHandoffDock";
import { usePushNavigation } from "@/hooks/usePushNavigation";
import { FloatingDock } from "@/components/FloatingDock";
import { firstAllowedPage } from "@/lib/permissions/firstPage";
import { PushNotificationBanner } from "@/components/PushNotificationBanner";
import { countPendingHandoffs } from "@/lib/handoff.functions";
import { useHasSession } from "@/hooks/useHasSession";
import { listMyAccounts } from "@/lib/active-account.functions";
import { PendingInviteDialog } from "@/components/admin/PendingInviteDialog";
import { CompleteProfileDialog } from "@/components/admin/CompleteProfileDialog";
import { ForcePasswordChangeDialog } from "@/components/admin/ForcePasswordChangeDialog";
import { CancellationReviewDialog } from "@/components/stakeholders/CancellationReviewDialog";
import { SyncRequiredGate } from "@/components/stakeholders/SyncRequiredGate";
import { FullConnectGate } from "@/components/stakeholders/FullConnectGate";
import { PagamentoRecusadoGate } from "@/components/admin/PagamentoRecusadoGate";

import { listMyPendingInvites } from "@/lib/pending-invites.functions";
import { useAreaAccess } from "@/lib/permissions/useAreaAccess";
import { useActiveAccount } from "@/hooks/useActiveAccount";
import { useImpersonation, useImpersonationQuerySync } from "@/hooks/useImpersonation";
import { ROUTE_PERMISSION_LIST, permissionForPath } from "@/lib/permissions/routeAreas";
import { AccessCheckFailed, AccessDenied } from "@/components/permissions/AreaGate";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { AdminAreaError, adminAreaShouldCatch } from "@/components/admin/AdminAreaError";



export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
  // Falha da PRÓPRIA casca (raro): fica no painel, em vez de cair na tela cheia "Algo deu errado" da raiz. Falhas
  // das páginas filhas são seguradas pelo limite em volta do `<Outlet />`, com menu e filas intactos.
  errorComponent: ({ error, reset }) => <AdminAreaError error={error} onRetry={reset} />,
});

const baseNav = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: false },
  { to: "/admin/guias", label: "Guias Digitais", icon: Home, exact: false },
  { to: "/admin/proprietarios", label: "Proprietários", icon: Contact, exact: false },
  { to: "/admin/hospedes", label: "Hóspedes", icon: Users, exact: false },
  { to: "/admin/prestadores", label: "Prestadores", icon: Wrench, exact: false },
  
] as const;
/**
 * MENU LATERAL COM LISTAS EXPANSIVAS (mockups D/E aprovados no canvas,
 * 10/10/2026): grupos com um "+" (vira "−" aberto); só UM grupo fica aberto
 * por vez; clicar no título ou no "+" abre/fecha. O grupo da página atual
 * abre sozinho. Itens soltos (Guias Digitais, Atendimento, Administrativo)
 * continuam links simples.
 */
/** Filho do menu ativo? `except`: caminhos com item próprio que não contam. */
const isChildActive = (
  c: { to: string; exact: boolean; except?: readonly string[] },
  p: string,
) =>
  (c.exact ? p === c.to : p.startsWith(c.to)) &&
  !(c.except ?? []).some((e) => p.startsWith(e));

const SIDEBAR_GROUPS = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    // Operacional (Operacional, Kanban, Registros — abas da própria página) e
    // Financeiro (11/10/2026: a antiga aba "Limpeza" foi MOVIDA para cá).
    // "Operacional" casa com /admin/dashboard/*, exceto o que tem página própria.
    children: [
      { to: "/admin/dashboard", label: "Operacional", exact: false, except: ["/admin/dashboard/financeiro", "/admin/dashboard/bancos"] },
      { to: "/admin/dashboard/financeiro", label: "Financeiro", exact: false, except: [] },
      // "Bancos" (integração Malvo) oculto do menu por enquanto; rota e backend seguem ativos.
    ],
  },
  {
    key: "stakeholders",
    label: "Stakeholders",
    icon: Contact,
    children: [
      { to: "/admin/proprietarios", label: "Proprietários", exact: false },
      { to: "/admin/hospedes", label: "Hóspedes", exact: false },
      { to: "/admin/prestadores", label: "Prestadores", exact: false },
      // Equipe (Fase 2, 07/12/2026): página de membros e permissões, só para quem tem `tenant.administrativo.permissoes`.
      { to: "/admin/equipe", label: "Equipe", exact: false },
    ],
  },
] as const;
/** Ordem do menu (22/10/2026): Dashboard, Stakeholders, Guias Digitais, Atendimento, Administrativo. */
const SIDEBAR_ORDER = ["group:dashboard", "group:stakeholders", "/admin/guias", "/admin/atendimento", "/admin/aprendizados", "/admin/administrativo"] as const;

const adminOnlyNav = [
  { to: "/admin/engajamento", label: "Engajamento", icon: Activity, exact: false },
  { to: "/admin/recomendacoes-sigma", label: "Recomendações", icon: Star, exact: false },
  { to: "/admin/ia", label: "Telemetria IA", icon: Cpu, exact: false },
  // World HQ (Fase HQ-2, 12/12/2026): Central de Comando da diretoria; a página inteira vem sob demanda.
  { to: "/admin/hq", label: "World HQ", icon: Landmark, exact: false },
  { to: "/admin/taxonomia", label: "Taxonomia", icon: Tags, exact: false },
] as const;




// Rótulos curtos pro menu inferior mobile — a barra é apertada, então só ali
// (nunca na sidebar desktop nem na gaveta mobile, que têm espaço de sobra)
// usa-se uma versão encurtada do nome real da seção.
/** Páginas que dividem o botão "Stakeholders" da barra inferior mobile. */
const BOTTOM_NAV_PEOPLE_PATHS: string[] = ["/admin/proprietarios", "/admin/prestadores"];
const PEOPLE_MENU_WIDTH = 208;

const BOTTOM_NAV_SHORT_LABEL: Record<string, string> = {
  "Guias Digitais": "Guias",
  "Atendimento": "Suporte",
  "Administrativo": "Config.",
};

function AdminLayout() {
  const navigate = useNavigate();
  // Clique no push com o app aberto → vai direto ao destino (07/11/2026).
  usePushNavigation();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin, isLoading: adminLoading } = useIsAdmin();
  const [email, setEmail] = useState<string>("");
  const [open, setOpen] = useState(false);
  // O "menu" da barra repetida nas janelas de tela cheia fecha a janela e pede o menu lateral (22/11/2026).
  useEffect(() => {
    const abrir = () => setOpen(true);
    window.addEventListener(ABRIR_MENU_EVENT, abrir);
    return () => window.removeEventListener(ABRIR_MENU_EVENT, abrir);
  }, []);
  // Recolher o menu lateral (só desktop — no mobile o menu já é um overlay
  // que abre/fecha por cima, "recolher" não se aplica lá). Lembra a escolha
  // entre sessões.
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem("sidebar-collapsed");
    } catch {
      /* silent — browser storage may be restricted */
    }
    if (saved !== null) return saved === "1";
    // Sem preferência explícita: recolhida em tablets (768–1023px) para preservar área útil
    return window.innerWidth >= 768 && window.innerWidth < 1024;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("sidebar-collapsed", collapsed ? "1" : "0");
    } catch {
      /* silent — browser storage may be restricted */
    }
  }, [collapsed]);
  const hasSession = useHasSession();
  const pendingFn = useServerFn(countPendingHandoffs);
  const { impersonation } = useImpersonation();
  const activeAccountId = impersonation?.userId;
  const areaAccess = useAreaAccess(ROUTE_PERMISSION_LIST);
  // Visibilidade do Atendimento: somente pelo sistema unificado de permissões (estável, sem piscar).
  const atendimentoOn = areaAccess.ready && areaAccess.can("tenant.atendimento");
  const pendingInterval = useFallbackInterval(15_000);
  const pending = useQuery({
    queryKey: ["handoff-pending-count", activeAccountId ?? "self"],
    queryFn: async () => {
      try { return await pendingFn({ data: { accountOwnerId: activeAccountId } }); } catch { return { count: 0 }; }
    },
    enabled: hasSession === true && atendimentoOn,
    refetchInterval: pendingInterval,
    retry: false,
  });

  // Empresa ativa (auto-seleção para membros) + recarga dos dados ao trocar.
  const { resolving: resolvingAccount, awaitingAccountChoice } = useActiveAccount();
  const navAll = [
    ...baseNav,
    { to: "/admin/atendimento", label: "Atendimento", icon: Headphones, exact: false, badge: pending.data?.count ?? 0 },
    { to: "/admin/aprendizados", label: "Aprendizados", icon: GraduationCap, exact: false },
    { to: "/admin/administrativo", label: "Administrativo", icon: Settings2, exact: false },
  ] as const;
  // Admin do SaaS sem conta selecionada: o menu da conta do cliente fica
  // oculto até que ele escolha um cliente no seletor acima.
  const nav = (awaitingAccountChoice ? [] : navAll)
    .filter((item) => {
      const permission = permissionForPath(item.to);
      return !permission || areaAccess.can(permission);
    });

  /**
   * Barra inferior (mobile): no máximo 5 destinos — Dashboard, Guias,
   * Pessoas, IA e Suporte, como no mockup. "Administrativo" continua na
   * gaveta lateral; 6 itens não cabem numa tela de 390px sem virar rótulo
   * cortado.
   */
  const BOTTOM_NAV_PATHS = [
    "/admin/dashboard",
    "/admin/proprietarios",
    "/admin/prestadores",
    "/admin/guias",
    "/admin/atendimento",
  ];
  const liveBottomNav = nav
    .filter((item) => BOTTOM_NAV_PATHS.includes(item.to))
    // Ordem prioritária fixa, independente da ordem em que `nav` é montado.
    .sort((x, y) => BOTTOM_NAV_PATHS.indexOf(x.to) - BOTTOM_NAV_PATHS.indexOf(y.to));
  /**
   * ESTABILIDADE DA BARRA INFERIOR. Durante revalidações em segundo plano (acesso à
   * área, conta ativa, rajadas de `invalidateQueries`) `nav` oscila por instantes e
   * o botão "Prestadores" sumia e voltava. Só atualizamos a lista quando TODAS as
   * decisões de acesso estão assentadas; enquanto algo revalida, mantém-se a última
   * lista conhecida (nenhum botão aparece/desaparece de repente).
   */
  const navSettled = !resolvingAccount && !awaitingAccountChoice && areaAccess.ready;
  const stableBottomNavRef = useRef<typeof liveBottomNav>([]);
  if (navSettled || stableBottomNavRef.current.length === 0) stableBottomNavRef.current = liveBottomNav;
  const bottomNav = navSettled ? liveBottomNav : stableBottomNavRef.current;
  /**
   * PROPRIETÁRIOS + PRESTADORES = UM BOTÃO SÓ (pedido explícito, 29/10/2026): na barra
   * inferior mobile os dois viram "Stakeholders", que abre um menu pequeno com as duas
   * páginas. Se a pessoa só tem acesso a uma delas, o botão leva direto a ela.
   */
  const bottomEntries = bottomNav.reduce<
    Array<
      | { kind: "link"; item: (typeof bottomNav)[number] }
      | { kind: "people"; items: Array<(typeof bottomNav)[number]> }
    >
  >((acc, item) => {
    if (BOTTOM_NAV_PEOPLE_PATHS.includes(item.to)) {
      const group = acc.find((e) => e.kind === "people");
      if (group && group.kind === "people") group.items.push(item);
      else acc.push({ kind: "people", items: [item] });
    } else acc.push({ kind: "link", item });
    return acc;
  }, []);
  const [peopleMenu, setPeopleMenu] = useState<{ left: number } | null>(null);
  const peopleMenuRef = useManualOverlayLayer<HTMLDivElement>(peopleMenu !== null, () => setPeopleMenu(null));
  // O menu fecha ao trocar de página.
  useEffect(() => {
    setPeopleMenu(null);
  }, [pathname]);




  const routePermission = permissionForPath(pathname);
  useImpersonationQuerySync();

  // Primeiro acesso: se a página atual estiver bloqueada, leva o usuário
  // para a PRIMEIRA página do menu à qual ele tem acesso.
  const firstAllowedPath = firstAllowedPage(areaAccess.can) ?? undefined;
  // Aplicar filtros dispara consultas em série. Enquanto qualquer uma está em trânsito, a decisão de acesso
  // vale a ÚLTIMA conhecida (o `useAreaAccess` mantém o dado antigo no refetch): nunca redireciona por uma
  // negação momentânea nem por erro transitório — só quando tudo assentou.
  const fetchingCount = useIsFetching();
  useEffect(() => {
    if (resolvingAccount || awaitingAccountChoice) return;
    if (areaAccess.loading || areaAccess.failed) return;
    if (fetchingCount > 0) return;
    if (!areaAccess.ready) return;
    if (!routePermission) return;
    if (areaAccess.can(routePermission)) return;
    if (!firstAllowedPath || firstAllowedPath === pathname) return;
    navigate({ to: firstAllowedPath, replace: true });
  }, [
    resolvingAccount,
    awaitingAccountChoice,
    areaAccess.ready,
    areaAccess.loading,
    areaAccess.failed,
    fetchingCount,
    routePermission,
    firstAllowedPath,
    pathname,
  ]);




  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  // A gaveta fecha ao trocar de página — EXCETO quando a troca veio de abrir uma
  // categoria (seleção automática da 1ª subcategoria): ali o menu fica aberto e
  // só o usuário o fecha (11/10/2026).
  const keepMenuOpenRef = useRef(false);
  useEffect(() => {
    if (keepMenuOpenRef.current) {
      keepMenuOpenRef.current = false;
      return;
    }
    setOpen(false);
  }, [pathname]);
  // Só UM grupo aberto por vez; ao mudar de página, abre o grupo dela.
  const groupOfPath = (p: string) =>
    SIDEBAR_GROUPS.find((g) => g.children.some((c) => isChildActive(c, p)))?.key ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(() => groupOfPath(pathname));
  /* ACORDEÃO DE VERDADE (pedido explícito, 16/10/2026: "se o usuário clicar
     numa subcategoria e depois em outra categoria, a que havia sido expandida
     ao clicar na subcategoria deve ser recolhida"). Ao mudar de página o menu
     passa a mostrar SÓ o grupo da página nova — e, se a página nova não é de
     nenhum grupo (item solto: Guias Digitais, Atendimento, Administrativo),
     nenhum fica aberto. Antes só abria o grupo novo e deixava o antigo
     expandido quando o destino era um item solto. */
  useEffect(() => {
    setOpenGroup(groupOfPath(pathname));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  async function signOut() {
    try {
      const { recordClientEvent } = await import("@/lib/audit.functions");
      await recordClientEvent({
        data: { eventType: "logout", eventCategory: "AUTHENTICATION", description: "Sessão encerrada pelo usuário." },
      });
    } catch { /* silent — audit log failure must never block logout */ }
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true, search: { next: undefined } });
  }

  const initials = (email || "?").slice(0, 2).toUpperCase();

  const { info: sub, isSuccess: subSuccess, refetch: refetchSub } = useSubscription();

  // Team members of another owner's account don't need their own plan — they
  // ride on the owner's subscription. Skip the OnboardingCheckout gate for them.
  const accountsFn = useServerFn(listMyAccounts);
  // Mesma consulta (e formato) do useActiveAccount. Só roda com sessão
  // pronta: antes, após limpar o cache, ela disparava sem token, o erro era
  // engolido como "0 contas" e o membro de equipe caía na tela de documento.
  const myAccounts = useQuery({
    queryKey: ["my-accounts"],
    queryFn: () => accountsFn(),
    enabled: hasSession === true,
    staleTime: 5 * 60_000,
    retry: 2,
  });
  const isTeamMember = (myAccounts.data?.accounts?.length ?? 0) > 0;

  // Pending invites addressed to this user's e-mail — popup blocks the UI
  // until they accept or decline.
  const invitesFn = useServerFn(listMyPendingInvites);
  const pendingInvites = useQuery({
    queryKey: ["my-pending-invites"],
    queryFn: () => invitesFn(),
    enabled: hasSession === true,
    staleTime: 30_000,
    retry: 2,
  });
  const hasPendingInvite = (pendingInvites.data?.length ?? 0) > 0;

  const allowedWithoutPlan =
    pathname.startsWith("/admin/engajamento") ||
    pathname.startsWith("/admin/hospedes") ||
    pathname.startsWith("/admin/stakeholders") ||
    pathname.startsWith("/admin/proprietarios") ||
    pathname.startsWith("/admin/prestadores") ||
    pathname.startsWith("/admin/taxonomia") ||
    pathname.startsWith("/admin/recomendacoes-sigma");
  // Rule: without an invite in play AND without being a team member, the user
  // can only see the panel after completing the account creation + validation
  // (CPF/CNPJ + plan) flow inside OnboardingCheckout. Só decide com respostas
  // confirmadas — falha ou carregamento nunca vira "sem plano".
  const needsPlan =
    subSuccess && !adminLoading && myAccounts.isSuccess && pendingInvites.isSuccess &&
    !resolvingAccount &&
    !sub.plan && !allowedWithoutPlan && !isAdmin && !isTeamMember && !hasPendingInvite;

  /* VOLTA DO PAGAMENTO (`/admin?checkout=success`, decisão de 05/12/2026): a confirmação da assinatura
     pode chegar segundos depois. Enquanto o plano não é reconhecido, a consulta é refeita a cada 1,5 s por
     até 30 s, com a tela "Pagamento Recebido"; passado o prazo, "Confirmação Pendente" com "Verificar
     Novamente". A tela de cobrança NUNCA reabre nesse retorno (evita cobrança em dobro). Reconhecido o
     plano, o `?checkout=success` sai do endereço para um recarregamento não refazer a espera. */
  const [checkoutWait, setCheckoutWait] = useState<"off" | "waiting" | "late">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("checkout") === "success"
      ? "waiting"
      : "off",
  );
  useEffect(() => {
    if (checkoutWait === "off") return;
    if (sub.plan) {
      const url = new URL(window.location.href);
      url.searchParams.delete("checkout");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setCheckoutWait("off");
      return;
    }
    if (checkoutWait !== "waiting") return;
    const tick = window.setInterval(() => void refetchSub(), 1500);
    const limit = window.setTimeout(() => setCheckoutWait("late"), 30_000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(limit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutWait, sub.plan]);


  return (
    // `data-app-shell`: some no celular enquanto uma tela cheia está aberta (regra "uma página nunca fica sobre outra").
    <div data-app-shell className="min-h-screen bg-background text-foreground flex">
      {/* Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-40 h-dvh md:h-dvh [--nav-h:44px] md:[--nav-h:clamp(32px,calc((100dvh_-_372px)/9.8),56px)] shrink-0 border-r border-border bg-surface flex flex-col transition-[transform,width] duration-300 ${open ? "translate-x-0" : "-translate-x-full md:translate-x-0"} ${collapsed ? "md:w-[76px]" : "w-72 md:w-[268px]"}`}
      >
        <div className={`relative border-b border-border flex items-center ${collapsed ? "px-4 py-6 justify-center" : "px-6 py-6 justify-between md:px-4"}`}>
          <Link to="/admin" className="inline-flex items-center gap-2.5 min-w-0">
            <img src={conciergeLogo} alt="ConciergeIA" className="size-10 rounded-xl object-contain shrink-0" />
            {!collapsed && <div className="font-display text-xl leading-none whitespace-nowrap">ConciergeIA</div>}
          </Link>
          {/* Recolher/expandir — só aparece no desktop (lg+); no mobile o
              controle é o botão de hambúrguer que já existia. */}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            className={`hidden md:grid size-7 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shrink-0 ${collapsed ? "absolute -right-3 top-7 bg-surface shadow-sm" : ""}`}
          >
            {collapsed ? <ChevronsRight className="size-3.5" /> : <ChevronsLeft className="size-3.5" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 pb-4 space-y-1.5 overflow-y-auto min-h-0">
          {!collapsed && (isAdmin ? (
            <div className="px-1 pb-3 mb-2 border-b border-border/60">
              <ClientSwitcher />
            </div>
          ) : (
            <div className="px-1 pb-3 mb-2 border-b border-border/60">
              <AccountSwitcher />
            </div>
          ))}
          {SIDEBAR_ORDER.map((entry) => {
            const canSee = (to: string) => {
              if (awaitingAccountChoice) return false;
              const permission = permissionForPath(to);
              return !permission || areaAccess.can(permission);
            };
            if (entry.startsWith("group:")) {
              const group = SIDEBAR_GROUPS.find((g) => `group:${g.key}` === entry)!;
              const kids = group.children.filter((c) => canSee(c.to));
              if (kids.length === 0) return null;
              const Icon = group.icon;
              const isOpen = openGroup === group.key && !collapsed;
              const hasActive = kids.some((c) => isChildActive(c, pathname));
              return (
                <div key={group.key}>
                  {collapsed ? (
                    <Link
                      to={kids[0].to}
                      title={group.label}
                      className={`flex h-[var(--nav-h)] items-center justify-center rounded-xl text-sm transition-colors ${
                        hasActive ? "bg-accent/10 text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                      }`}
                    >
                      <Icon className={`size-4 shrink-0 ${hasActive ? "text-accent" : ""}`} strokeWidth={2} />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        if (isOpen) {
                          setOpenGroup(null);
                          return;
                        }
                        setOpenGroup(group.key);
                        // Abrir a categoria seleciona a 1ª subcategoria (11/10/2026),
                        // a menos que a página atual já seja uma delas.
                        if (!hasActive) {
                          keepMenuOpenRef.current = true;
                          navigate({ to: kids[0].to });
                        }
                      }}
                      className={`flex h-[var(--nav-h)] w-full items-center gap-3 rounded-xl px-3.5 text-left text-sm transition-colors hover:bg-secondary/60 ${
                        hasActive || isOpen ? "font-bold text-foreground" : "font-semibold text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className={`size-4 shrink-0 ${hasActive ? "text-accent" : ""}`} strokeWidth={2} />
                      {/* ÍCONE −/+ AO LADO DO NOME (mockup 1 aprovado, 17/10/2026):
                          sem caixinha, 12px, cinza suave, logo depois do texto. */}
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{group.label}</span>
                        {isOpen ? (
                          <Minus className="size-3 shrink-0 text-muted-foreground opacity-70" strokeWidth={2} strokeLinecap="round" aria-hidden />
                        ) : (
                          <Plus className="size-3 shrink-0 text-muted-foreground opacity-70" strokeWidth={2} strokeLinecap="round" aria-hidden />
                        )}
                      </span>
                    </button>
                  )}
                  {isOpen && (
                    <div className="ml-[23px] mt-0.5 mb-1.5 flex flex-col gap-0.5 border-l border-border pl-3.5">
                      {kids.map((c) => {
                        const active = isChildActive(c, pathname);
                        return (
                          <Link
                            key={c.to}
                            to={c.to}
                            /* 10/10/2026 (mockup E + barra do D, aprovados): sub-opção
                               NÃO selecionada = mesma cor e formatação das opções
                               principais não selecionadas (14px, semibold, cinza);
                               selecionada = fundo cinza quente neutro, negrito e a
                               barrinha de gradiente sobre o fio vertical. */
                            className={`relative flex h-[calc(var(--nav-h)*0.91)] items-center rounded-[10px] px-3 text-sm transition-colors ${
                              active
                                ? "bg-foreground/[0.06] font-bold text-foreground"
                                : "font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                            }`}
                          >
                            {active && (
                              <span
                                aria-hidden
                                className="absolute -left-[15px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-[3px] bg-gradient-to-b from-brand-purple to-brand-magenta"
                              />
                            )}
                            {c.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }
            const item = nav.find((n) => n.to === entry);
            if (!item) return null;
            const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
            const Icon = item.icon;
            const badge = ("badge" in item ? item.badge : 0) ?? 0;
            return (
              <Link
                key={item.label}
                to={item.to}
                title={collapsed ? item.label : undefined}
                /* PADRÃO "A · NOITE" (mockup aprovado, 17/09/2026): item ativo
                   com fundo de marca bem fraco, texto cheio e um traço de
                   gradiente na borda esquerda — em vez do bloco branco que
                   invertia a cor do texto. */
                className={`relative flex items-center gap-3 rounded-xl px-3.5 py-0 h-[var(--nav-h)] text-sm transition-colors ${collapsed ? "justify-center" : ""} ${
                  active
                    ? "bg-accent/10 font-bold text-foreground"
                    : "font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                {active && !collapsed && (
                  <span
                    aria-hidden
                    className="absolute -left-2 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-[3px] bg-gradient-to-b from-brand-purple to-brand-magenta"
                  />
                )}
                <Icon
                  className={`size-4 shrink-0 ${active ? "text-accent" : ""}`}
                  strokeWidth={2}
                />
                {/* Número de atendimentos COLADO ao nome (pedido explícito,
                    10/10/2026: "para não confundir"), não mais no canto. */}
                {!collapsed && <span className="truncate">{item.label}</span>}
                {badge > 0 && !collapsed && (
                  <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta px-1.5 text-[10px] font-extrabold text-white">
                    {badge}
                  </span>
                )}
                {!collapsed && <span className="flex-1" />}
                {badge > 0 && collapsed && (
                  <span className="absolute ml-6 -mt-5 size-2 rounded-full bg-destructive" aria-hidden />
                )}
              </Link>
            );
          })}

          {isAdmin && (
            <div className="pt-6 mt-2 border-t border-border/60">
              {!collapsed && (
                <div className="px-3 pb-2 flex items-center gap-2 ds-eyebrow">
                  <Shield className="size-3" /> Admin SaaS
                </div>
              )}
              {adminOnlyNav.map((item) => {
                const active = pathname.startsWith(item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    className={`relative flex items-center gap-3 rounded-xl px-3.5 py-0 h-[var(--nav-h)] text-sm transition-colors ${collapsed ? "justify-center" : ""} ${
                      active
                        ? "bg-accent/10 font-bold text-foreground"
                        : "font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    }`}
                  >
                    <Icon
                      className={`size-4 shrink-0 ${active ? "text-accent" : ""}`}
                      strokeWidth={2}
                    />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        <div className={`border-t border-border p-3 space-y-2 shrink-0 ${collapsed ? "flex flex-col items-center" : ""}`}>
          <div className={`flex items-center gap-3 px-2 py-1 ${collapsed ? "justify-center px-0" : ""}`}>
            <div className="size-9 rounded-full bg-accent text-accent-foreground grid place-items-center text-xs font-semibold shrink-0">
              {initials}
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{email ? "Conectado como" : "Anfitrião"}</div>
                <div className="text-[11px] leading-tight text-muted-foreground break-all">{email || "—"}</div>
              </div>
            )}
          </div>
          <div className={`flex items-center gap-2 ${collapsed ? "flex-col" : "w-full"}`}>
          <button type="button"
            onClick={signOut}
            title={collapsed ? "Sair / Trocar usuário" : undefined}
            className={`flex items-center gap-3 rounded-xl border border-border bg-secondary/40 text-sm md:text-[13px] font-semibold transition-colors hover:bg-secondary ${collapsed ? "size-9 justify-center px-0 py-0" : "min-h-11 min-w-0 flex-1 px-3.5 py-1.5"}`}
          >
            <LogOut className="size-4 shrink-0" strokeWidth={2} />
            {!collapsed && <span className="min-w-0 leading-tight">Sair / Trocar usuário</span>}
          </button>
            <ThemeToggle
              className={`hidden shrink-0 md:grid ${collapsed ? "!size-9 border border-border bg-secondary/40 hover:bg-secondary" : "md:!w-16 md:-ml-2 md:-mr-3 !rounded-none bg-transparent hover:!bg-transparent md:[&_svg]:!size-[22px]"}`}
            />
          </div>
        </div>
      </aside>

      {/* Backdrop mobile */}
      {open && (
        <div aria-hidden="true" className="md:hidden fixed inset-0 z-30 bg-black/40" onClick={() => setOpen(false)} />
      )}

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Botão de tema: no desktop fica no rodapé do menu lateral, ao lado de
            "Sair / Trocar usuário" (22/10/2026); no celular, no cabeçalho. */}
        {/* Mobile topbar */}
        {/* CABEÇALHO DO CELULAR — padrão "A · Noite" (mockup aprovado,
            17/09/2026): fundo do app com transparência e desfoque, fio de 1px
            embaixo, e o alvo do menu com 44px (o mínimo confortável no dedo).
            Sem cantos arredondados: ele é a borda da tela. */}
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-border bg-background/85 px-3 backdrop-blur-xl md:hidden">
          <button type="button"
            onClick={() => setOpen(true)}
            className="grid size-11 place-items-center rounded-xl text-foreground transition-colors hover:bg-secondary/60"
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </button>
          <Link to="/admin" className="inline-flex items-center gap-2.5">
            <img
              src={conciergeLogo}
              alt="ConciergeIA"
              className="size-9 shrink-0 rounded-lg object-contain"
            />
            <span className="font-display text-[18px] font-bold leading-none tracking-[-0.01em]">
              ConciergeIA
            </span>
          </Link>
          <ThemeToggle />
        </header>

        <main className="flex-1 pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-0">
          {/* Montado desde o 1º quadro (fora das telas de carregamento/acesso): a cobertura do aviso
              obrigatório já cobre o painel enquanto a conta e a consulta resolvem — sem piscada no F5. */}
          <SyncRequiredGate />
          <FullConnectGate />
          <PagamentoRecusadoGate />
          <PushNotificationBanner />
          {resolvingAccount || (routePermission && areaAccess.loading) ? (
            <div className="mx-auto w-full max-w-7xl space-y-3 px-4 py-10">
              <Skeleton className="h-10 w-64" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : needsPlan && checkoutWait !== "off" ? (
            <CheckoutConfirming late={checkoutWait === "late"} onRetry={() => {
              setCheckoutWait("waiting");
              void refetchSub();
            }}
            />
          ) : needsPlan ? (
            <OnboardingCheckout onSignOut={signOut} />

          ) : (routePermission || pathname.replace(/\/+$/, "") === "/admin") && areaAccess.failed ? (
            <AccessCheckFailed onRetry={areaAccess.retry} />
          ) : routePermission && !areaAccess.can(routePermission) ? (
            <AccessDenied reason={areaAccess.reasonFor(routePermission)} />
          ) : (
            <>
              <LiveSync />
              <SituationOutboxRunner />
              <StageOutboxRunner />
              {/* Limite da área (08/12/2026): erro de uma página filha (render ou carregamento) aparece aqui
                  dentro; menu, barra superior, conta e as filas acima continuam montados. No TanStack, o
                  `errorComponent` da rota envolve o layout inteiro, por isso o limite fica no Outlet. Trocar de
                  página tenta de novo sozinho (`resetKeys`). */}
              <ErrorBoundary
                name="AdminArea"
                resetKeys={[pathname]}
                shouldCatch={adminAreaShouldCatch}
                fallback={(error, reset) => <AdminAreaError error={error} onRetry={reset} />}
              >
                <Outlet />
              </ErrorBoundary>
            </>
          )}
        </main>

        {/* Menu inferior — só mobile (md:hidden); desktop usa a sidebar.
            Mesmo padrão visual do menu do guia do hóspede: emblema circular
            com gradiente da marca no item ativo, ícone monocromático nos
            demais. Os itens vêm do mesmo array `nav` já filtrado por
            permissão que alimenta a sidebar — nunca uma lista fixa própria,
            pra não desalinhar do que a pessoa realmente pode acessar. */}
        {!awaitingAccountChoice && bottomNav.length > 0 && (
          <nav className="md:hidden fixed bottom-0 left-0 right-0 z-20 flex items-stretch justify-around gap-1 border-t border-border bg-background/85 backdrop-blur-xl px-3 pt-2 pb-[max(env(safe-area-inset-bottom),8px)]">
            {bottomEntries.map((entry) => {
              if (entry.kind === "people") {
                const peopleActive = entry.items.some((i) => pathname.startsWith(i.to));
                const PeopleIcon = Contact;
                const inner = (
                  <>
                    {peopleActive && (
                      <span
                        aria-hidden
                        className="absolute -top-2 h-[3px] w-7 rounded-b-[3px] bg-gradient-to-r from-brand-purple to-brand-magenta"
                      />
                    )}
                    <span
                      className={`grid h-8 w-11 place-items-center rounded-xl ${
                        peopleActive ? "bg-accent/15 text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <PeopleIcon className="size-[18px]" strokeWidth={1.9} />
                    </span>
                    <span
                      className={`max-w-full truncate text-[10.5px] tracking-tight ${
                        peopleActive ? "font-extrabold text-foreground" : "font-semibold ds-faint"
                      }`}
                    >
                      Stakeholders
                    </span>
                  </>
                );
                const slot = "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl pt-1";
                // Só uma das duas páginas liberada: sem menu, vai direto.
                if (entry.items.length === 1) {
                  return (
                    <Link key="people" to={entry.items[0].to} className={slot}>
                      {inner}
                    </Link>
                  );
                }
                return (
                  <button
                    key="people"
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={peopleMenu !== null}
                    // Sem isso o toque no próprio botão contaria como "clique fora" e reabriria o menu.
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      if (peopleMenu) {
                        setPeopleMenu(null);
                        return;
                      }
                      const r = e.currentTarget.getBoundingClientRect();
                      const margin = 10;
                      const left = Math.max(
                        margin,
                        Math.min(window.innerWidth - PEOPLE_MENU_WIDTH - margin, r.left + r.width / 2 - PEOPLE_MENU_WIDTH / 2),
                      );
                      setPeopleMenu({ left });
                    }}
                    className={slot}
                  >
                    {inner}
                  </button>
                );
              }
              const item = entry.item;
              const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
              const Icon = item.icon;
              // O número do Atendimento é sempre o atual, mesmo quando a lista é a última conhecida.
              const badge = item.to === "/admin/atendimento" ? (pending.data?.count ?? 0) : 0;
              const shortLabel = BOTTOM_NAV_SHORT_LABEL[item.label] ?? item.label;
              return (
                /* PADRÃO "A · NOITE" (mockup aprovado, 17/09/2026): o item
                   ativo ganha um traço de gradiente no topo da barra e uma
                   caixinha com o rosa da marca bem fraco — o emblema cheio
                   virava uma mancha forte demais ao lado dos outros quatro. */
                <Link
                  key={item.label}
                  to={item.to}
                  className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl pt-1"
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute -top-2 h-[3px] w-7 rounded-b-[3px] bg-gradient-to-r from-brand-purple to-brand-magenta"
                    />
                  )}
                  <span
                    className={`grid h-8 w-11 place-items-center rounded-xl ${
                      active ? "bg-accent/15 text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    <Icon className="size-[18px]" strokeWidth={1.9} />
                  </span>
                  <span
                    className={`max-w-full truncate text-[10.5px] tracking-tight ${
                      active ? "font-extrabold text-foreground" : "font-semibold ds-faint"
                    }`}
                  >
                    {shortLabel}
                  </span>
                  {badge > 0 && (
                    <span className="absolute top-0 right-[18%] grid h-[15px] min-w-[15px] place-items-center rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta px-1 text-[9px] font-extrabold text-white ring-2 ring-background">
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
        {peopleMenu && (
          <div
            ref={peopleMenuRef}
            role="menu"
            onPointerDown={(e) => e.stopPropagation()}
            className="ds-overlay md:hidden fixed overflow-hidden"
            style={{
              left: peopleMenu.left,
              width: PEOPLE_MENU_WIDTH,
              // Logo acima da barra inferior (altura da barra ≈ 68px + área segura).
              bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 76px)",
              zIndex: 2147483000,
            }}
          >
            {bottomEntries
              .flatMap((e) => (e.kind === "people" ? e.items : []))
              .map((i, idx) => {
                const ItemIcon = i.icon;
                const on = pathname.startsWith(i.to);
                return (
                  <Link
                    key={i.to}
                    to={i.to}
                    role="menuitem"
                    className={`flex items-center gap-2.5 px-3.5 py-3 text-sm hover:bg-secondary/50 ${
                      idx > 0 ? "border-t border-border" : ""
                    } ${on ? "font-bold text-foreground" : "font-medium text-foreground/85"}`}
                  >
                    <ItemIcon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} />
                    <span className="flex-1">{i.label}</span>
                  </Link>
                );
              })}
          </div>
        )}


      </div>
      {/* Canto flutuante (07/09/2026): um botão só, que abre "Atendimento" e
          "Assistente". O Assistente vale para TODA a área logada — inclusive
          prestador de limpeza, que não atende hóspede e antes não via botão
          nenhum aqui; é justamente quem mais precisa de "onde eu marco isso?".
          Por isso o FloatingDock não depende da permissão de atendimento: ela
          só decide se o menu tem uma opção ou duas. */}
      {!awaitingAccountChoice && (
        <FloatingDock
          handoffAvailable={
            atendimentoOn &&
            !pathname.startsWith("/admin/atendimento")
          }
          pendingCount={pending.data?.count ?? 0}
        />
      )}
      {atendimentoOn &&
        !awaitingAccountChoice &&
        !pathname.startsWith("/admin/atendimento") && <FloatingHandoffDock launcher={false} />}
      <PendingInviteDialog />
      <CompleteProfileDialog />
      <ForcePasswordChangeDialog />
      <CancellationReviewDialog />

    </div>

  );
}
