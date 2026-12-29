import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { noteLogin } from "@/lib/session-activity";
import { activeAccountIdSync } from "@/lib/active-account-sync";
import { shouldPersistQuery } from "@/lib/images/cover-persistence";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { mudouDePessoa, precisaRevalidarAoAbrir } from "@/lib/session-events";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { I18nProvider } from "../lib/i18n";
import { installPermissionDeniedHandler } from "@/lib/permissions/permissionClient";
import { installScrollIndicators } from "@/lib/scroll-indicators";
import { Toaster } from "../components/ui/sonner";
import { UndoActionBar } from "../components/UndoActionBar";
import { OfflineBanner } from "../components/OfflineBanner";
import { GlobalOverlayScrim } from "../components/GlobalOverlayScrim";
import { supabase } from "../integrations/supabase/client";
import { META_PIXEL_ID, initMetaPixel, metaPixelPageView } from "../lib/meta-pixel";
import { startTrail, trackPageView } from "../lib/trail";
import { useAppVersionWatcher, CLIENT_BUILD_ID } from "../lib/app-version";
import { useInlineFieldFollow } from "../lib/inline-field-follow";
import {
  esquecerRota,
  lembrarRota,
  limparCachesDoNavegador,
  registrarCacheOffline,
  ultimaRota,
} from "@/lib/offline/sw-register";
import { idbLimparTudo } from "@/lib/offline/idb";
import { SITE_ORIGIN, siteUrl } from "@/lib/site-url";
import { destinoAoAbrirRaiz } from "@/lib/root-entry";
import { currentAuthUserIdSync } from "@/lib/auth-user-sync";
import { consumeReauthFreeze, discardWindowRestore, reauthFreezeOwner } from "@/lib/window-restore";

/** Marca da sessão do app/aba: some quando o app é fechado por completo. */
const SESSAO_ABERTA_KEY = "ci-sessao-aberta";

/** Prefixo das chaves de cache offline (uma por usuário). */
const CACHE_PREFIX = "cia-cache-v2:";


/** Apaga todo cache offline guardado no aparelho (qualquer usuário). */
/** Tira do retrato restaurado TODOS os dados do servidor quando há internet (ver comentário do persister). */
export function semDadosVelhos<
  T extends { clientState: { queries: Array<{ queryKey: readonly unknown[] }> } },
>(client: T, online: boolean): T {
  if (!online) return client;
  return { ...client, clientState: { ...client.clientState, queries: [] } };
}

function purgePersistedCache() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) ?? "";
      if (k.startsWith(CACHE_PREFIX) || k === "cia-cache-v1") keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* silent — browser storage may be restricted */
  }
  /* SAIR APAGA TUDO (decisão do cliente, 11/09/2026). Celular de operação é
     compartilhado, e a partir de agora o aparelho guarda bem mais do que
     antes: as páginas e imagens no cache do navegador, e os rascunhos de
     situação com os vídeos dentro. Nada disso pode sobreviver ao logout. */
  esquecerRota();
  void limparCachesDoNavegador();
  void idbLimparTudo();
}

const PANEL_PATH_RE = /^\/(dashboard|app|painel|admin)(\/|$)/i;

function NotFoundComponent() {
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    if (PANEL_PATH_RE.test(window.location.pathname)) {
      setRedirecting(true);
      window.location.replace("/admin");
    }
  }, []);
  if (redirecting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 text-sm text-muted-foreground">
        Redirecionando você para o painel...
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-md text-center">
        <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-2">
          404
        </p>
        <h1 className="font-display text-4xl">Página não encontrada</h1>
        <p className="mt-3 text-sm text-muted-foreground">O caminho que você procura não existe.</p>
        <a
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          Voltar ao início
        </a>
      </div>
    </div>
  );
}

const TRANSIENT_ERROR_RE =
  /unauthori[sz]ed|jwt|token|sess[ãa]o|session|401|network|failed to fetch|aborted|load failed|tempo esgotado|timeout|conex[ãa]o/i;
const AUTO_RECOVER_KEY = "sg-auto-recover-at";

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    // Erro passageiro (sessão renovando, rede oscilando): tenta de novo
    // sozinho uma vez, sem mostrar a tela de erro como definitiva.
    const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
    if (!TRANSIENT_ERROR_RE.test(msg)) return;
    try {
      const last = Number(window.sessionStorage.getItem(AUTO_RECOVER_KEY) ?? 0);
      if (Date.now() - last < 30_000) return;
      window.sessionStorage.setItem(AUTO_RECOVER_KEY, String(Date.now()));
    } catch {
      /* silent — browser storage may be restricted */
    }
    const t = window.setTimeout(() => {
      void router.invalidate();
      reset();
    }, 1500);
    return () => window.clearTimeout(t);
  }, [error, reset, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-md text-center">
        <h1 className="font-display text-3xl">Algo deu errado</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Não conseguimos carregar esta página. Tente novamente.
        </p>
        <button type="button"
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className="mt-6 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          Tentar de novo
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      /**
       * `interactive-widget=resizes-content` é o que faz o cabeçalho dos chats
       * ficar realmente fixo com o teclado aberto (pedido explícito, repetido
       * várias vezes — e as tentativas anteriores falharam por atacar o lado
       * errado do problema).
       *
       * Sem essa diretiva, o Android usa o padrão `resizes-visual`: o teclado
       * apenas SOBREPÕE a tela e o viewport de LAYOUT continua do tamanho
       * original. Como `position: fixed` se ancora no viewport de layout, o
       * overlay do chat continuava com a altura da tela inteira, e o navegador
       * rolava o viewport visual para revelar o campo de digitação — levando o
       * cabeçalho para fora da área visível. Nenhum ajuste de CSS ou de
       * `visualViewport` no componente resolvia isso, porque o elemento estava
       * corretamente posicionado num viewport que já não era o que se enxergava.
       *
       * Com `resizes-content`, o viewport de layout ENCOLHE junto com o teclado:
       * `position: fixed` volta a significar "preso à tela visível", e o
       * cabeçalho fica onde deve — no chat do painel, no do hóspede e em
       * qualquer outro que venha depois.
       */
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "theme-color", content: "#FDF9F2" },
      // O nome que fica embaixo do ícone na tela inicial do iPhone — sem
      // isto, o iPhone usa o título da página, que é uma frase inteira.
      { name: "apple-mobile-web-app-title", content: "ConciergeIA" },
      { name: "application-name", content: "ConciergeIA" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ConciergeIA" },
      { name: "twitter:card", content: "summary_large_image" },
      /**
       * Imagem de preview do link (07/09/2026). Precisa estar declarada AQUI,
       * no root: enquanto a tag faltava, o deploy do Lovable preenchia a lacuna
       * sozinho com um screenshot automático do preview do projeto — um print de
       * 11/06/2026, da época do SigmaGuide, que aparecia no LinkedIn, WhatsApp e
       * em qualquer lugar onde o link fosse colado.
       *
       * URL absoluta é obrigatória: crawler nenhum resolve caminho relativo.
       * As páginas públicas de guia (g.$slug) sobrescrevem com a foto do imóvel,
       * que é o comportamento certo lá.
       */
      { property: "og:image", content: siteUrl(`/og-cover-2026-10.png?v=${CLIENT_BUILD_ID}`) },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "ConciergeIA — seus hóspedes atendidos em 3 segundos, 24 horas por dia.",
      },
      { name: "twitter:image", content: siteUrl(`/og-cover-2026-10.png?v=${CLIENT_BUILD_ID}`) },
      { name: "google-site-verification", content: "o7m2Z68kLI_sgZFwkIsA1VQzKGI1OYfiqw6FKxsup5E" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      /**
       * A MARCA EM TODO LUGAR (17/09/2026, pedido do cliente com prints do
       * resultado do Google, do atalho do Chrome e do ícone na tela inicial
       * do iPhone: "há a logo do lovable (ou nenhuma logo) em várias páginas
       * — precisamos migrar COMPLETAMENTE para a logo com fundo preto do
       * ConciergeIA").
       *
       * Cada lugar procura um arquivo diferente, e era isso que fazia a marca
       * sumir em uns e não em outros:
       *
       *   · Google e atalho do Windows  →  /favicon.ico (16/32/48/64/128/256)
       *   · aba do navegador            →  /favicon.png
       *   · tela inicial do iPhone      →  /apple-touch-icon.png (180 px)
       *   · atalho do Chrome e Android  →  os ícones do manifest
       *
       * Todos saem da mesma arte (`src/assets/concierge-logo.png`) sobre o
       * preto do produto — nada de fundo transparente, que no iPhone vira um
       * quadrado branco. `sizes` no .ico é o que faz o Google escolher a
       * versão certa em vez de espremer a maior.
       */
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", type: "image/png", href: "/favicon.png", sizes: "512x512" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      // Blindagem do WebClip (iOS): tag coringa SEM `sizes` + versão precomposed,
      // para o Safari não cair no "C" genérico.
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "apple-touch-icon-precomposed", href: "/apple-touch-icon-precomposed.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Sora:wght@300;400;500;600;700;800&family=Manrope:wght@300;400;500;600;700;800&display=swap",
      },
    ],
    scripts: [
      {
        children: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${META_PIXEL_ID}');fbq('track','PageView');window.__metaPixelInitialized=true;window.__metaPixelLastPath=(location.pathname+location.search);`,
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "ConciergeIA",
          url: SITE_ORIGIN,
          logo: siteUrl("/favicon.png"),
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `(()=>{try{const t=localStorage.getItem('sg-theme');const m=window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(!t&&m))document.documentElement.classList.add('dark');}catch{/* silent — browser storage or matchMedia may be restricted */}})();`,
          }}
        />
      </head>
      <body>
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: "none" }}
            alt=""
            src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          />
        </noscript>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  // A suspensão de tela por inatividade foi descontinuada: apaga as marcas que ela deixou em navegadores já bloqueados.
  useEffect(() => {
    try {
      window.localStorage.removeItem("concierge:idle:locked");
      window.localStorage.removeItem("concierge:idle:last-activity");
    } catch {
      /* silent — browser storage may be restricted */
    }
  }, []);

  const pessoaConhecida = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Sem isto, o canal ao vivo continua com o token antigo depois da
      // renovação e o servidor simplesmente para de mandar as mudanças —
      // a tela fica parada sem nenhum erro visível.
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") {
        try {
          supabase.realtime.setAuth(session?.access_token ?? null);
        } catch {
          /* silent — realtime client may be disconnected or uninitialized */
        }
      }
      // Fase 51: entrada no sistema no registro de atividade (uma vez por sessão de login; nunca bloqueia).
      if (event === "SIGNED_IN") noteLogin(session?.access_token);
      // O login só é "novo" quando a PESSOA mudou. O cliente de login repete `SIGNED_IN` para a mesma pessoa
      // ao abrir a página e toda vez que a aba volta ao primeiro plano; tratar cada um como login novo relia
      // o sistema inteiro várias vezes seguidas (29/12/2026). `INITIAL_SESSION` só informa quem já estava.
      const pessoa = session?.user?.id ?? null;
      const mudou = mudouDePessoa(pessoaConhecida.current, event, pessoa);
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") {
        pessoaConhecida.current = event === "SIGNED_OUT" ? null : pessoa;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_IN" && !mudou) return;
      if (event === "SIGNED_OUT") {
        // Nada do usuário anterior pode sobreviver no aparelho: sem isso, o
        // próximo login enxergava a última visão em cache de outra empresa.
        purgePersistedCache();
        try {
          window.sessionStorage.removeItem("sg-impersonate");
        } catch {
          /* silent — browser storage may be restricted */
        }
        queryClient.clear();
      }
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => subscription.unsubscribe();
  }, [router, queryClient]);

  // Tratamento global de PERMISSION_DENIED (não quebra a aplicação).
  useEffect(() => installPermissionDeniedHandler(), []);

  // Barra de rolagem sempre visível em toda janela que rola (celular/emulador
  // têm barra nativa "overlay" que some) — ver src/lib/scroll-indicators.ts.
  useEffect(() => installScrollIndicators(), []);

  // Um som por vez no sistema inteiro: ao dar play numa mídia, pausa as demais.
  useEffect(() => {
    const onPlay = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLMediaElement)) return;
      document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => {
        if (m !== t && !m.paused) m.pause();
      });
    };
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);

  // Nova versão publicada: recarrega automaticamente a página de todos.
  useAppVersionWatcher();

  // Campo de uma linha sempre mostra o fim do que está sendo digitado (08/10/2026).
  useInlineFieldFollow();

  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const coberto = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      /* SÓ TECLADO CONTA (19/09/2026, pedido com print: "a janela abre em uma
         posição acima e segundos depois vai para o centro"). No celular, a
         barra de endereço do navegador também deixa `coberto` positivo — e a
         janela nascia deslocada para cima, voltando ao centro no primeiro
         evento de rolagem. Abaixo de 120px não é teclado: é a casca do
         navegador, e ela não pode mexer no centro da janela. */
      const inset = coberto > 120 ? Math.round(coberto) : 0;
      const root = document.documentElement.style;
      root.setProperty("--kb-inset", `${inset}px`);
      /* CENTRO REAL (18/10/2026): janelas grandes ficam SEMPRE no meio da área
         visível — com teclado aberto, no meio entre o topo do aparelho e o
         teclado (inclui o deslocamento do iOS ao rolar a área visível). */
      const keyboard = inset > 0 || vv.offsetTop > 8;
      root.setProperty("--vv-center", keyboard ? `${Math.round(vv.offsetTop + vv.height / 2)}px` : "50%");
      root.setProperty("--vv-h", keyboard ? `${Math.round(vv.height)}px` : "100dvh");
      /* TECLADO EM TODO O SISTEMA (15/11/2026): com teclado aberto, toda janela fica ENCOSTADA nele
         (borda de baixo 8px acima do teclado) e o campo em edição fica logo acima do teclado. */
      root.setProperty("--vv-dock-bottom", `${Math.round(vv.offsetTop + vv.height - 8)}px`);
      document.documentElement.toggleAttribute("data-kb", keyboard);
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  // CAMPO LOGO ACIMA DO TECLADO (15/11/2026, vale para o sistema inteiro): ao focar um campo de texto,
  // rola o ancestral rolável (corpo da janela ou a página) até o campo ficar colado acima do teclado.
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const isField = (el: Element | null): el is HTMLElement =>
      !!el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || (el as HTMLElement).isContentEditable) &&
      !/^(checkbox|radio|button|submit|file|range|color)$/.test((el as HTMLInputElement).type ?? "");
    const scrollable = (el: HTMLElement | null): HTMLElement | null => {
      for (let n = el?.parentElement ?? null; n && n !== document.body; n = n.parentElement) {
        const oy = getComputedStyle(n).overflowY;
        if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
      }
      return null;
    };
    const run = (el: HTMLElement) => {
      if (document.activeElement !== el) return;
      const limit = vv.offsetTop + vv.height - 12; // 12px acima do teclado
      const f = el.getBoundingClientRect();
      const box = scrollable(el);
      if (box) {
        const sb = box.getBoundingClientRect().bottom;
        const delta = f.bottom + 12 - Math.min(sb, limit + 12);
        if (delta > 0) box.scrollBy({ top: delta, behavior: "smooth" });
      } else if (f.bottom > limit) {
        window.scrollBy({ top: f.bottom - limit, behavior: "smooth" });
      }
    };
    const onFocus = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (!isField(el)) return;
      [60, 300, 650].forEach((ms) => window.setTimeout(() => run(el), ms));
    };
    const onVv = () => {
      const el = document.activeElement;
      if (isField(el)) run(el);
    };
    document.addEventListener("focusin", onFocus);
    vv.addEventListener("resize", onVv);
    return () => {
      document.removeEventListener("focusin", onFocus);
      vv.removeEventListener("resize", onVv);
    };
  }, []);

  // Ao trocar de rota, garante que a próxima página abra no topo.
  const pathname = router.state.location.pathname;
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  // Meta Pixel: init once, then PageView on every client-side navigation.
  useEffect(() => {
    initMetaPixel();
  }, []);
  useEffect(() => {
    metaPixelPageView(pathname);
  }, [pathname]);

  // Rastro completo de uso: cliques, campos, envios, rolagem, erros e sessão.
  useEffect(() => {
    const slug = window.location.pathname.startsWith("/g/")
      ? window.location.pathname.split("/")[2]
      : undefined;
    return startTrail(slug);
  }, []);
  useEffect(() => {
    trackPageView(pathname);
    // A última rota aberta, para a rede de segurança de quando o app abrir
    // sem internet numa página que ele nunca guardou.
    lembrarRota(pathname);
  }, [pathname]);

  /**
   * A RAIZ ("/") É SEMPRE A LANDING (18/12/2026, ordem do titular; substitui a regra de
   * 19/09/2026 que trocava a landing pela última página do painel no app instalado).
   *
   * O link padrão (https://conciergeia.app) abre a landing pública em 100% dos casos,
   * com sessão ativa, app instalado ou histórico no navegador. O sistema interno só abre
   * por `/admin` — inclusive o app da equipe, cujo `start_url` agora é `/admin`
   * (`public/manifest.webmanifest`).
   *
   * ÚNICA exceção preservada: o hóspede (22/09/2026). Quem estava num guia (`/g/*`) e abre
   * um atalho instalado na raiz volta para o guia em toda abertura; a landing mostra a
   * amostra de outro imóvel e já confundiu uma hóspede. A decisão é pura e testada em
   * `src/lib/root-entry.ts`.
   */
  useEffect(() => {
    if (pathname !== "/") return;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    const comoApp =
      new URLSearchParams(window.location.search).get("app") === "1" ||
      nav.standalone === true ||
      (window.matchMedia?.("(display-mode: standalone)").matches ?? false) ||
      (window.matchMedia?.("(display-mode: minimal-ui)").matches ?? false) ||
      (window.matchMedia?.("(display-mode: window-controls-overlay)").matches ?? false);
    const destino = destinoAoAbrirRaiz({ pathname, ultimaRota: ultimaRota(), comoApp });
    if (destino) window.location.replace(destino);
  }, [pathname]);

  /**
   * ABRIU O SISTEMA = PRIMEIRA PÁGINA DO MENU (pedido do titular, 30/11/2026).
   *
   * Toda abertura nova do painel (app fechado por completo e aberto de novo, aba ou
   * navegador novos, link direto) cai na primeira página que o menu oferece àquele
   * usuário — `/admin` escolhe pela permissão (`firstPage.ts`). ÚNICA exceção: o app que
   * só foi para o segundo plano continua na tela em que estava (ele não recarrega, então
   * este efeito nem roda). Recarregar a mesma aba também mantém a tela, porque a marca
   * da sessão (sessionStorage) só some quando o app/aba é fechado de vez.
   * Toque em notificação push NÃO entra na regra: abre direto a tela da notificação.
   *
   * VOLTA DA REAUTENTICAÇÃO (Fase 48.2, 13/12/2026): saiu pela tela de bloqueio e entrou de
   * novo ⇒ a mesma tela, com as janelas congeladas (`freezeWindowRestoreForReauth`), mesmo se a
   * marca da aba se perdeu no caminho. Se entrou outra pessoa, o congelado é descartado e vale a
   * primeira página do menu.
   */
  useEffect(() => {
    const path = window.location.pathname;
    let voltaDeReauth = false;
    if (path.startsWith("/admin")) {
      const dono = reauthFreezeOwner();
      voltaDeReauth = consumeReauthFreeze();
      const atual = currentAuthUserIdSync();
      if (voltaDeReauth && dono && atual && dono !== atual) {
        discardWindowRestore();
        voltaDeReauth = false;
        if (path.startsWith("/admin/")) {
          try {
            window.sessionStorage.setItem(SESSAO_ABERTA_KEY, "1");
          } catch {
            /* silent — browser storage may be restricted */
          }
          void router.navigate({ to: "/admin", replace: true });
          return;
        }
      }
    }
    let jaAberto = true;
    try {
      jaAberto = window.sessionStorage.getItem(SESSAO_ABERTA_KEY) === "1";
      window.sessionStorage.setItem(SESSAO_ABERTA_KEY, "1");
    } catch {
      /* silent — browser storage may be restricted */
      return;
    }
    if (jaAberto || voltaDeReauth) return;
    if (!path.startsWith("/admin/")) return;
    // Toque numa notificação push abre DIRETO a tela daquela notificação (o nível mais
    // baixo do funil: `?janela=`, `?conv=`…), mesmo com o app fechado. O SW marca `push=1`;
    // qualquer parâmetro de destino também conta, para pushes de versões anteriores do SW.
    const params = new URLSearchParams(window.location.search);
    params.delete("app");
    if ([...params.keys()].length > 0) return;
    void router.navigate({ to: "/admin", replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * O CACHE DE PÁGINAS E ARQUIVOS (11/09/2026).
   *
   * O cache de CONSULTAS abaixo já existia e faz a última visão continuar
   * desenhada. Só que ele mora dentro do app — e sem internet o app não
   * chegava a carregar: o navegador pedia o HTML e o JavaScript, não tinha
   * quem respondesse, e a pessoa via a tela em branco. O retrato estava
   * guardado, e inalcançável.
   *
   * É esse o buraco que o service worker fecha: ele guarda a própria página e
   * os arquivos do build. Ver `public/sw-cache.js`, inclusive para o botão de
   * desligamento, que existe porque service worker mal configurado é a
   * maneira mais eficiente de impedir uma correção de chegar em alguém.
   */
  useEffect(() => {
    void registrarCacheOffline();
  }, []);

  /**
   * Cache persistente: guardamos TUDO no aparelho para que a última visão
   * fique disponível mesmo sem internet.
   *
   * Ao abrir, a tela pinta IMEDIATAMENTE com a última visão salva. Dados
   * operacionais são apenas marcados como desatualizados (revalidação em
   * segundo plano) — nunca apagados — para não deixar a tela vazia enquanto
   * a rede responde. Sem internet, permanecem visíveis do mesmo jeito.
   */
  const VOLATILE_PREFIXES = [
    "dash-",
    "handoff",
    "conversations",
    "conversation",
    "guest",
    "notifications",
    "ops-",
  ];

  // O cache offline é POR USUÁRIO. Com uma chave única, o próximo login no
  // mesmo aparelho reidratava a última visão da conta anterior (vazamento
  // entre empresas). A chave carrega o id do usuário da sessão atual.
  const basePersister =
    typeof window !== "undefined"
      ? createSyncStoragePersister({
          storage: window.localStorage,
          key: `${CACHE_PREFIX}${currentAuthUserIdSync() ?? "anon"}:${activeAccountIdSync() ?? "own"}`,
          throttleTime: 1000,
        })
      : null;
  // NENHUM DADO DO SERVIDOR VEM DO CACHE COM INTERNET (09/11/2026, bug real no Studio 102): ao abrir o app, a
  // tela pintava a última cópia salva e mostrava como pendente um check-out que a IA já tinha concluído; o
  // clique saía antes da releitura. Com internet, nada do servidor é restaurado (pedido: toda ação reflete na hora para todos;
  // filtros são estado local de cada tela e não passam por aqui) — a tela espera a resposta em vez de mostrar estado velho. Sem internet continuam vindo do aparelho
  // (última visão, com a faixa "de quando é").
  const persister = basePersister
    ? {
        ...basePersister,
        restoreClient: async () => {
          const c = await basePersister.restoreClient();
          return c ? semDadosVelhos(c, typeof navigator === "undefined" || navigator.onLine !== false) : c;
        },
      }
    : null;

  const content = (
    <I18nProvider>
      <OfflineBanner />
      <Outlet />
      <Toaster position="top-center" />
      <UndoActionBar />
      {/* Fundo com desfoque global atrás de qualquer Popover/DropdownMenu
          aberto (pedido explícito, 24/09/2026) — montado uma única vez aqui,
          ver GlobalOverlayScrim. */}
      <GlobalOverlayScrim />
    </I18nProvider>
  );

  return persister ? (
    <PersistQueryClientProvider
      client={queryClient}
      onSuccess={() => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        // Ao abrir (logado ou voltando de sessão salva) TUDO o que veio da última visão é revalidado: a tela
        // pinta com ela e o servidor corrige na hora, sem exceção de prefixo. Só entra o que JÁ tem dado e não
        // está sendo lido (29/12/2026): com internet nada é restaurado, e invalidar tudo cancelava as leituras
        // que a tela acabara de pedir e as disparava de novo (cada chamada da abertura saía duas vezes).
        queryClient.invalidateQueries({ predicate: precisaRevalidarAoAbrir });
      }}

      persistOptions={{
        persister,
        maxAge: 1000 * 60 * 60 * 24 * 7 /* 7 dias */,
        // Versão nova publicada = consultas guardadas descartadas. Sem isso,
        // depois de um deploy a tela podia abrir com dados no formato da
        // versão anterior até cada consulta revalidar (pedido explícito,
        // 24/09/2026: forçar o refresh de todos os usuários a cada deploy).
        buster: CLIENT_BUILD_ID,
        dehydrateOptions: {
          // Capas assinadas (["property-covers"]) vivem só em memória: nunca vão ao localStorage (H5.2, PR 1C).
        shouldDehydrateQuery: shouldPersistQuery,
        },
      }}
    >
      {content}
    </PersistQueryClientProvider>
  ) : (
    <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>
  );
}
