import { guideSocialImage } from "@/lib/guide-og";
import { readStayToken } from "@/lib/stay-token-client";
import { createFileRoute, notFound, redirect, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  createContext,
  useContext,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  getPublicGuide,
  submitPin,
  submitAccessPin,
  revealGuideAccessCodes,
} from "@/lib/guide.functions";
import {
  getGuideStayStatus,
  markGuideStayStep,
  undoGuideStayStep,
  getReservationLiveStatus,
} from "@/lib/guide-access.functions";
import { ETIQUETA_CHECKIN_CHECKOUT } from "@/lib/publish-requirements";
import { trackGuideEvent } from "@/lib/guide-analytics.functions";
import { readPass } from "@/lib/guest-pass-client";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { WindowTabsList, WINDOW_TAB_TRIGGER } from "@/components/ds/WindowTabs";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import {
  Lock,
  MapPin,
  Wifi,
  Phone,
  KeyRound,
  Compass,
  ListChecks,
  LifeBuoy,
  HelpCircle,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  Home,
  Eye,
  EyeOff,
  Clock,
  ExternalLink,
  Car,
  Sun,
  Moon,
  UserRound,
  UtensilsCrossed,
  Wind,
  Tv,
  ShowerHead,
  PawPrint,
  WashingMachine,
  Waves,
  Refrigerator,
  Flame,
  Lightbulb,
  Trash2,
  Bath,
  BedDouble,
  ChevronRight,
  ChevronDown,
  MessageCircle,
  LogIn,
  LogOut,
  PlayCircle,
  ListOrdered,
  Loader2,
  ArrowUpDown,
  Building2,
  Layers,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { GuideAiChat } from "@/components/GuideAiChat";
import { GUIDE_LIVE_EVENT } from "@/lib/guide-live";
import { HomeIntelligence } from "@/components/guide/HomeIntelligence";
import { CityNewsFeed } from "@/components/guide/CityNewsFeed";
import { openGuideChat } from "@/lib/guide-chat-event";
import { CheckinCountdown } from "@/components/guide/CheckinCountdown";
import { PredictedTimeCard } from "@/components/guide/PredictedTimeCard";
import { propertyTimeZone, todayInTZ, zonedTimeToUtc } from "@/lib/property-timezone";
import { BottomNav, type BottomNavKey } from "@/components/guide/BottomNav";
import {
  StayActionBar,
  StayActionBarSpacer,
  STAY_BAR_HEIGHT,
  type StayBarKind,
  type StayBarPhase,
} from "@/components/guide/StayActionBar";
import waterfallImg from "@/assets/rec-waterfall.jpg";
import conciergeLogo from "@/assets/concierge-logo.png";
import {
  GuideAccessGate,
  readAccessRecord,
  clearAccessRecord,
  NO_SHOW_MESSAGE,
  hasPendingOnboarding,
  clearPendingOnboarding,
  type AccessRecord,
} from "@/components/GuideAccessGate";
import { InlineTagText } from "@/components/tags/InlineTagText";
import { slugForTag, expandInfoTags, type GuideTagKey } from "@/lib/guide-tags";
import { complementItems } from "@/lib/property-location";
import { toast } from "sonner";
import { UNDO_WINDOW_MS } from "@/components/UndoActionBar";
import { cn } from "@/lib/utils";
import { guideUrl } from "@/lib/site-url";
import { useRestorableState } from "@/lib/window-restore";
import { toWhatsappNumber } from "@/lib/masks";
import { readStoredGuideTheme } from "@/lib/guide-theme";

/** Contexto para que qualquer bloco de texto do guia (incluindo a lista de
 *  passos) renderize `[[tag:...]]` como link clicável e `[[info:...]]` com o
 *  valor correto — sem precisar repassar props por toda a árvore. */
type GuideTagCtxValue = {
  onNavigate?: (key: GuideTagKey, param: string | null) => void;
  info?: React.ComponentProps<typeof InlineTagText>["info"];
};
const GuideTagCtx = createContext<GuideTagCtxValue>({});


// Identificador estável da sessão do hóspede usado na analítica do guia.
// Sempre tem ao menos 8 caracteres — o servidor rejeita valores curtos como "anon".
function getGuideSessionId(slug: string): string {
  if (typeof window === "undefined") return "anon-ssr-session";
  const key = `guide-chat-session:${slug}`;
  let existing: string | null = null;
  try {
    existing = localStorage.getItem(key);
  } catch {
    /* silent — browser storage may be restricted */
  }
  if (existing && existing.length >= 8) return existing;
  const generated = `anon-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  try {
    localStorage.setItem(key, generated);
  } catch {
    /* silent — browser storage may be restricted */
  }
  return generated;
}

export const Route = createFileRoute("/g/$slug/")({
  validateSearch: (search: Record<string, unknown>): { preview?: string; t?: string } => ({
    ...(typeof search["preview"] === "string" ? { preview: search["preview"] as string } : {}),
    ...(typeof search["t"] === "string" ? { t: search["t"] as string } : {}),
  }),
  loaderDeps: ({ search }) => ({ t: search.t }),
  loader: async ({ params, deps }) => {
    const r = await getPublicGuide({
      data: { slug: params.slug, previewToken: deps.t ?? null },
    });
    if (r.status === "moved") {
      throw redirect({ to: "/g/$slug", params: { slug: r.slug }, replace: true });
    }
    if (r.status === "not_found") throw notFound();
    return r;
  },
  head: ({ loaderData, params, match }) => {
    if (!loaderData || loaderData.status !== "ok") {
      return {
        meta: [{ title: "ConciergeIA — ConciergeIA" }, { name: "robots", content: "noindex" }],
      };
    }
    const p = loaderData.property as Record<string, unknown>;
    // Prévia social: tabela única em guide-og.ts (previa e guia fechado sem imagem; bucket pela rota estável).
    const search = ((match as { search?: Record<string, unknown> } | undefined)?.search ?? {}) as Record<string, unknown>;
    const socialImage = guideSocialImage({
      slug: params.slug,
      hero: p.hero_image_url,
      published: p.published as boolean | null,
      access_mode: p.access_mode as string | null,
      require_access_gate: p.require_access_gate as boolean | null,
      preview: Boolean(search["t"] || search["preview"]),
    });
    const name = p.name as string;
    const city = (p.city as string | null) ?? null;
    const tagline = (p.tagline as string | null) ?? null;
    const title = `${name} — ConciergeIA do Hóspede`;
    const baseDesc =
      tagline ||
      `ConciergeIA digital de ${name}${city ? ` em ${city}` : ""}: instruções de chegada, Wi-Fi, manual da casa e recomendações selecionadas pelo anfitrião.`;
    const desc =
      baseDesc.length < 60
        ? `${baseDesc} Tudo o que você precisa para uma estadia tranquila${city ? ` em ${city}` : ""}.`
        : baseDesc;
    const url = guideUrl(params.slug);
    const address = (p.address as string | null) ?? null;
    const ldAccommodation: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "LodgingBusiness",
      name,
      description: desc,
      url,
      ...(socialImage ? { image: socialImage } : {}),
      ...(address || city
        ? {
            address: {
              "@type": "PostalAddress",
              ...(address ? { streetAddress: address } : {}),
              ...(city ? { addressLocality: city } : {}),
            },
          }
        : {}),
      ...(p.lat != null && p.lng != null
        ? {
            geo: {
              "@type": "GeoCoordinates",
              latitude: p.lat as number,
              longitude: p.lng as number,
            },
          }
        : {}),
    };
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        ...(socialImage ? [{ property: "og:image", content: socialImage }] : []),
        { name: "twitter:card", content: "summary_large_image" },
        ...(socialImage ? [{ name: "twitter:image", content: socialImage }] : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(ldAccommodation),
        },
      ],
    };
  },
  component: GuidePage,
  // Falha ao carregar o guia (08/12/2026, Fase 2): tela acolhedora para o hóspede, sem termo técnico, no tema do
  // guia. `notFound`/`redirect` do carregador seguem o tratamento próprio do roteador.
  errorComponent: GuideLoadError,
});

function GuideLoadError({ error }: { error: unknown }) {
  useEffect(() => {
    console.error("[guide] falha ao carregar o guia:", error);
  }, [error]);
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-6 text-foreground" role="alert">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <Home className="h-6 w-6 text-muted-foreground" aria-hidden />
        </div>
        <p className="mt-5 text-base">Não foi possível carregar as informações do guia no momento.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          Atualizar página
        </button>
      </div>
    </div>
  );
}

function GuidePage() {
  const r = Route.useLoaderData();
  if (r.status === "locked" || r.status === "expired") {
    return <PinGate slug={Route.useParams().slug} status={r.status} name={r.propertyName ?? ""} />;
  }
  return <Guide data={r} />;
}

function PinGate({
  slug,
  status,
  name,
}: {
  slug: string;
  status: "locked" | "expired";
  name: string;
}) {
  const submit = useServerFn(submitPin);
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const { t } = useI18n();

  if (status === "expired") {
    return (
      <div className="min-h-screen grid place-items-center bg-background px-6">
        <div className="text-center max-w-sm">
          <Lock className="size-10 mx-auto text-muted-foreground mb-4" />
          <h1 className="font-serif text-3xl">{name}</h1>
          <p className="text-sm text-muted-foreground mt-3">{t("pin.expired")}</p>
        </div>
      </div>
    );
  }

  async function handle(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const r = await submit({ data: { slug, pin } });
      if (r.ok) window.location.reload();
      else toast.error(t("pin.error"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-background px-6">
      <form onSubmit={handle} className="w-full max-w-sm text-center">
        <Lock className="size-10 mx-auto text-muted-foreground mb-4" />
        <h1 className="font-serif text-3xl">{name}</h1>
        <p className="text-sm text-muted-foreground mt-3 mb-6">{t("pin.desc")}</p>
        <Input
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder={t("pin.placeholder")}
          maxLength={20}
          autoFocus
          aria-label={t("pin.desc")}
          className="text-center text-lg tracking-widest h-12"
        />
        <Button type="submit" disabled={loading || !pin} className="w-full mt-4 rounded-full h-11">
          {t("pin.submit")}
        </Button>
      </form>
    </div>
  );
}

type GuideOk = Extract<Awaited<ReturnType<typeof getPublicGuide>>, { status: "ok" }>;
type Section = "home" | "checkin" | "saida" | "wifi" | "residencia" | "regras" | "faq";

function safeHttpsHref(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isRule(item: { title: string; description?: string | null }) {
  const s = `${item.title} ${item.description ?? ""}`.toLowerCase();
  return /(regra|norma|polít|proibi|não\s+|no\s+smoking|rule|policy)/i.test(s);
}

function Lockable({ locked, children }: { locked: boolean; children: React.ReactNode }) {
  if (!locked) return <>{children}</>;
  return (
    <div className="relative min-h-[80px]">
      {/* Blurred content behind — kept for layout space */}
      <div className="blur-md select-none pointer-events-none opacity-60" aria-hidden>
        {children}
      </div>
      {/* Overlay — always fully visible, never clipped */}
      <div className="absolute inset-0 flex items-center justify-center px-3 py-2">
        <div className="w-full rounded-[0.3rem] bg-background/95 backdrop-blur-sm border border-border/60 shadow-lg overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3">
            <div className="size-8 rounded-[0.3rem] bg-muted grid place-items-center shrink-0">
              <Lock className="size-4 text-muted-foreground" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-foreground leading-tight">
                Acesso encerrado
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                Disponível 24h antes até 12h após o check-in.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Guide({ data }: { data: GuideOk }) {
  const router = useRouter();
  const baseProp = data.property as Record<string, any>;
  const [revealedCodes, setRevealedCodes] = useState<{
    wifi_password?: string | null;
    lock_code?: string | null;
    gate_code?: string | null;
    arrival?: Record<string, string | number | null>;
  }>({});
  const p = useMemo(() => {
    if (
      !revealedCodes ||
      (revealedCodes.wifi_password == null &&
        revealedCodes.lock_code == null &&
        revealedCodes.gate_code == null &&
        !revealedCodes.arrival)
    ) {
      return baseProp;
    }
    const { arrival, ...codes } = revealedCodes;
    return { ...baseProp, ...(arrival ?? {}), ...codes };
  }, [baseProp, revealedCodes]);
  const { slug } = Route.useParams();
  const [section, setSectionRaw] = useState<Section>(() => {
    if (typeof window === "undefined") return "home";
    const raw = window.location.hash.replace("#", "");
    const map: Record<string, Section> = {
      home: "home",
      checkin: "checkin",
      saida: "saida",
      residencia: "residencia",
      faq: "faq",
      wifi: "checkin",
      "senhas-acesso": "checkin",
      endereco: "checkin",
      "checkin-instrucoes": "checkin",
      "manual-casa": "residencia",
      "regras-casa": "residencia",
      "checkout-instrucoes": "saida",
      emergencias: "faq",
      "contato-anfitriao": "faq",
    };
    if (map[raw]) return map[raw];
    if (raw.startsWith("faq-") || raw.startsWith("local-")) return "faq";
    return "home";
  });
  // Ao trocar de seção, persiste no hash para que o refresh mantenha a página atual.
  const setSection = useCallback((s: Section) => {
    setSectionRaw(s);
    if (typeof window !== "undefined") {
      try {
        window.history.replaceState(null, "", `#${s}`);
      } catch (err) {
        /* silent — restricted history API still allows section change */
        console.warn("[guia:storage]", err);
      }
    }
  }, []);
  const trackEventRaw = useServerFn(trackGuideEvent);
  const trackEvent = useMemo(
    () => (a: { data: { slug: string; section: string; sessionId: string; guestName?: string | null; guestPhone?: string | null; pagePath?: string | null } }) =>
      trackEventRaw({ data: { ...a.data, guestPass: readPass(`guide:${a.data.slug}`) } }),
    [trackEventRaw],
  );

  // Suporta navegação por hash. Sintaxe:
  //   #home | #checkin | #saida | #residencia | #faq  → apenas troca de seção
  //   #wifi | #senhas-acesso | #endereco | #checkin-instrucoes → seção checkin + scroll no bloco
  //   #manual-casa | #regras-casa → seção residencia + scroll
  //   #checkout-instrucoes → seção saida + scroll
  //   #faq-<slug> → seção faq + scroll na FAQ correspondente
  //   #local-<slug> → seção explorar / recomendações
  useEffect(() => {
    if (typeof window === "undefined") return;
    const SECTION_ALIASES: Record<string, Section> = {
      home: "home",
      checkin: "checkin",
      saida: "saida",
      residencia: "residencia",
      faq: "faq",
      wifi: "checkin",
      "senhas-acesso": "checkin",
      endereco: "checkin",
      "checkin-instrucoes": "checkin",
      "manual-casa": "residencia",
      "regras-casa": "residencia",
      "checkout-instrucoes": "saida",
      emergencias: "faq",
      "contato-anfitriao": "faq",
    };
    const apply = () => {
      const raw = window.location.hash.replace("#", "");
      if (!raw) return;
      // Tenta match direto
      let target: Section | null = SECTION_ALIASES[raw] ?? null;
      let scrollToId: string | null = null;
      if (!target) {
        if (raw.startsWith("faq-")) {
          target = "faq";
          scrollToId = raw;
        } else if (raw.startsWith("local-")) {
          target = "faq";
          scrollToId = raw; /* fallback quando /explorar não é rota separada */
        }
      } else if (
        SECTION_ALIASES[raw] &&
        raw !== "home" &&
        raw !== "checkin" &&
        raw !== "saida" &&
        raw !== "residencia" &&
        raw !== "faq"
      ) {
        scrollToId = raw;
      }
      if (target) {
        gotoSection(target);
        // Aguarda o próximo frame para o DOM da nova seção existir antes do scroll
        requestAnimationFrame(() => {
          if (scrollToId) {
            const el = document.getElementById(scrollToId);
            if (el) {
              el.scrollIntoView({ behavior: "smooth", block: "start" });
              return;
            }
          }
          window.scrollTo({ top: 0, behavior: "auto" });
        });
      }
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  // Navega para uma tag do guia (usada por links inline `[[tag:...]]`).
  function navigateGuideTag(key: GuideTagKey, param: string | null) {
    const hash = param ? `#${key}-${param}` : `#${key}`;
    // Se o hash já for o atual, força re-aplicação disparando hashchange manual
    if (window.location.hash === hash) {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else {
      window.location.hash = hash;
    }
  }

  function gotoSection(s: Section) {
    setSection(s);
    // Fire-and-forget analytics — never blocks navigation
    const sid = getGuideSessionId(slug);
    const pagePath = typeof window !== "undefined" ? window.location.pathname : null;
    trackEvent({
      data: {
        slug,
        section: s,
        sessionId: sid,
        guestName: accessRec?.name ?? null,
        guestPhone: accessRec?.phone ?? null,
        pagePath,
      },
    }).catch(() => { /* silent — best-effort guide access analytics */ });
  }

  const { lang, setLang } = useI18n();

  // Auto-detect browser language on first visit (if no saved preference)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("sg-lang");
    } catch {
      /* silent — browser storage may be restricted */
    }
    if (saved === "pt" || saved === "en") return; // respect saved preference
    const nav = navigator.language ?? navigator.languages?.[0] ?? "";
    if (nav.toLowerCase().startsWith("pt")) setLang("pt");
    else setLang("en");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Identification gate is ALWAYS shown on first access (per host requirement).
  // The reservation code is only required when "exigir identificação do hóspede" is enabled.
  const gateEnabled = !!p.require_access_gate;
  // Guias do tipo "Check-In & Check-Out": o acesso depende de um código de
  // reserva ativo no Airbnb, revalidado continuamente enquanto o hóspede usa
  // o guia (reserva cancelada = acesso derrubado na hora).
  const reservationCodeGate =
    String((p as { tagline?: string | null }).tagline ?? "").trim() === ETIQUETA_CHECKIN_CHECKOUT;
  // Modo "preview" para admin do SaaS dentro do iframe (?preview=1): pula o gate
  // e mostra o conteúdo do guia diretamente, sem exigir preenchimento.
  const [isPreview, setIsPreview] = useState(false);
  const [accessRec, setAccessRec] = useState<AccessRecord | null>(null);

  // "Leu as instruções": só conta se o hóspede ficar ao menos 5 segundos na
  // aba Chegada. Sai antes disso, não registramos nada.
  const readInstructionsRef = useRef(false);
  useEffect(() => {
    if (section !== "checkin" || readInstructionsRef.current) return;
    const t = setTimeout(() => {
      readInstructionsRef.current = true;
      const sid = getGuideSessionId(slug);
      trackEvent({
        data: {
          slug,
          section: "checkin-lido",
          sessionId: sid,
          guestName: accessRec?.name ?? null,
          guestPhone: accessRec?.phone ?? null,
          pagePath: typeof window !== "undefined" ? window.location.pathname : null,
        },
      }).catch(() => { /* silent — best-effort guide access analytics */ });
    }, 5000);
    return () => clearTimeout(t);
  }, [section, slug, accessRec?.name, accessRec?.phone]);
  const [formPrefill, setFormPrefill] = useState<AccessRecord | null>(null);
  const [tourActive, setTourActive] = useState(false);
  // Hidrata o registro do localStorage somente após mount (evita mismatch SSR
  // que descartava o registro e fazia o popup reaparecer a cada acesso).
  // Decide, na MESMA passada, se o onboarding pós-formulário ainda está
  // pendente — sem isso, a home "piscava" por trás do formulário/onboarding
  // por uma fração de segundo antes de qualquer decisão ser tomada, e um
  // segundo efeito com delay artificial (450ms) só piorava a janela de flash.
  const [gateReady, setGateReady] = useState(false);
  useEffect(() => {
    const preview = new URLSearchParams(window.location.search).get("preview") === "1";
    if (preview) {
      const today = new Date().toISOString().slice(0, 10);
      // Estadia fictícia em andamento (3 dias) — evita que o guia entre em
      // estado de "dia do check-out" e esconda etapas durante a pré-visualização.
      const inThree = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
      setIsPreview(true);
      setAccessRec({
        name: "Hóspede de teste",
        code: "TESTE000",
        checkinDate: today,
        checkoutDate: inThree,
        phone: null,
        phoneCountry: null,
      });
      setGateReady(true);
      return;
    }
    const rec = p.identificationRequired ? null : readAccessRecord(slug);
    if (p.identificationRequired) clearAccessRecord(slug);
    if (rec) {
      setAccessRec(rec);
      // Onboarding pendente desta reserva (nunca concluído, ou a tela foi
      // atualizada no meio dele) — continua obrigatório até o hóspede
      // passar por todas as etapas, mesmo depois de um refresh.
      if (hasPendingOnboarding(slug)) {
        gotoSection("checkin");
        setTourActive(true);
      }
    }
    setGateReady(true);
  }, [slug]);
  const needsGate = gateReady && !accessRec && !isPreview;
  /**
   * O ATALHO DO HÓSPEDE PRECISA ABRIR O GUIA DELE (22/09/2026).
   *
   * O manifesto do site é um só e manda o atalho abrir "/" — a página
   * inicial do produto. Quem salvou o guia na tela do celular (ou reabriu o
   * app depois) caía na landing, que mostra uma amostra de OUTRO imóvel; foi
   * assim que uma hóspede do Studio 105 acabou conversando na demonstração da
   * Casa Charmosa. Enquanto o guia está aberto, trocamos o manifesto pelo
   * manifesto DESTE guia, cujo endereço de abertura é o próprio guia.
   */
  useEffect(() => {
    if (isPreview) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) return;
    const anterior = link.getAttribute("href");
    link.setAttribute("href", `/g/${slug}/app.webmanifest`);
    return () => {
      if (anterior) link.setAttribute("href", anterior);
    };
  }, [slug, isPreview]);

  // Revalidação contínua da reserva: se o código deixar de existir/ficar
  // ativo no calendário do Airbnb (cancelamento, alteração de datas ou
  // checkout), o acesso é derrubado imediatamente para todos os aparelhos
  // que entraram com aquela reserva.
  const revalidateCode = useServerFn(getReservationLiveStatus);
  useEffect(() => {
    if (isPreview || !reservationCodeGate) return;
    const codeValue = accessRec?.code?.trim();
    if (!codeValue) return;
    let cancelled = false;
    const check = async () => {
      try {
        const r = await revalidateCode({ data: { slug, property_id: p.id, code: codeValue } });
        // active === null ⇒ estado desconhecido (sem reserva oficial, imóvel indisponível
        // no momento, rate-limit): nunca derruba o hóspede.
        if (cancelled || r.active !== false) return;
        clearAccessRecord(slug);
        setAccessRec(null);
        toast.error(
          "reason" in r && r.reason === "no_show"
            ? NO_SHOW_MESSAGE
            : "Sua reserva não está mais ativa. O acesso a este guia foi encerrado.",
        );
      } catch {
        /* silent — network glitch keeps current access and retries next cycle */
      }
    };
    void check();
    const id = setInterval(check, 60 * 1000);
    const onFocus = () => void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    window.addEventListener(GUIDE_LIVE_EVENT, onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.removeEventListener(GUIDE_LIVE_EVENT, onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isPreview, reservationCodeGate, accessRec?.code, slug, p.id, revalidateCode]);

  // SENHAS COM PROVA DE RESERVA (16/09/2026): nos guias com código, o servidor
  // não manda mais Wi-Fi/portão/fechadura junto com o guia. Elas chegam aqui,
  // em troca do código que o hóspede já informou no formulário — inclusive
  // para quem já tinha preenchido antes desta mudança (o código fica salvo
  // no aparelho). Sem código válido, os campos ficam como estão (vazios).
  const revealCodes = useServerFn(revealGuideAccessCodes);
  const codesNeedReservation = !!(baseProp as { codesNeedReservation?: boolean })
    .codesNeedReservation;
  // Tentativa manual: se a liberação falhar (rede/limite/reserva), o hóspede
  // toca no olho e tentamos de novo — nunca fica um campo vazio e mudo.
  const [revealAttempt, setRevealAttempt] = useState(0);
  useEffect(() => {
    if (isPreview || !codesNeedReservation) return;
    const codeValue = accessRec?.code?.trim();
    if (!codeValue || codeValue.length < 4) return;
    let cancelled = false;
    revealCodes({ data: { slug, property_id: p.id, code: codeValue } })
      .then((r) => {
        if (cancelled) return;
        if (!r?.ok) {
          if (revealAttempt > 0) {
            toast.error("Não conseguimos liberar as senhas agora. Tente novamente em instantes.");
          }
          return;
        }
        setRevealedCodes({
          wifi_password: r.wifi_password,
          lock_code: r.lock_code,
          gate_code: r.gate_code,
          arrival: r.arrival,
        });
      })
      .catch(() => {
        if (cancelled) return;
        if (revealAttempt > 0) {
          toast.error("Não conseguimos liberar as senhas agora. Verifique sua conexão.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isPreview, codesNeedReservation, accessRec?.code, slug, p.id, revealCodes, revealAttempt]);

  const retryRevealCodes = useCallback(() => {
    if (!codesNeedReservation) return;
    const codeValue = accessRec?.code?.trim();
    if (!codeValue || codeValue.length < 4) {
      toast.error("Informe o código da sua reserva para liberar as senhas.");
      return;
    }
    toast.loading("Liberando suas senhas…", { duration: 1500 });
    setRevealAttempt((n) => n + 1);
  }, [codesNeedReservation, accessRec?.code]);

  // Enquanto o estado real ainda não foi decidido (gateReady === false), a
  // página de fundo fica coberta — nunca "pisca" a home por trás do
  // formulário ou do onboarding, em nenhuma etapa.
  const hidePageBehindOverlay = !gateReady;

  // (Wi-Fi e senhas de acesso agora seguem apenas a regra de check-out às
  // 15h00 — `checkinLocked` abaixo. A antiga regra "12h após check-in" foi
  // removida porque o hóspede pode precisar consultar as senhas a qualquer
  // momento durante a estadia.)

  // Check-in / check-out confirmados pelo próprio hóspede (persistidos no
  // dispositivo). Guiam a visibilidade das faixas, senhas e abas.
  const [checkinConcluded, setCheckinConcluded] = useState(false);
  /**
   * CONFIRMADO DE FATO — e por que não dá para reusar `checkinConcluded`
   * (11/09/2026).
   *
   * `checkinConcluded` fica verdadeiro também quando o RELÓGIO passa do
   * horário de check-in. Para esconder a faixa de chegada isso está certo: às
   * 20h ninguém quer mais ler "seu check-in libera às 14h".
   *
   * Só que o aviso de check-out estava pendurado nesse mesmo valor — e a regra
   * combinada é outra: "enquanto o card de check-in não for dado como
   * CONFIRMADO, o quadrante de check-out não aparece". Com o relógio no meio,
   * bastava o horário passar para os dois aparecerem juntos, que é exatamente
   * o que o cliente viu em 11/09.
   *
   * Este aqui só vira verdadeiro quando alguém confirma: o hóspede tocando no
   * card, ou o anfitrião marcando pelo painel.
   */
  const [checkinConfirmado, setCheckinConfirmado] = useState(false);
  const [checkoutConcluded, setCheckoutConcluded] = useState(false);
  // Status marcado pelo ANFITRIÃO no Kanban da Operação (fonte compartilhada).
  const [hostStatus, setHostStatus] = useState<{
    checkinDone: boolean;
    checkoutDone: boolean;
    /** Previsão de chegada gravada pela EQUIPE (editor de Previsão do
     * painel) — pedido explícito, 24/09/2026, corrigido no mesmo dia: só
     * essa origem pode antecipar a liberação da faixa "Já acessei o
     * Airbnb!"; o que o PRÓPRIO hóspede informa nunca entra aqui (o
     * servidor já filtra por `arrival_time_source === "staff"`).
     * `null` = equipe não gravou nenhuma previsão; usa o horário padrão do
     * imóvel. */
    predictedCheckinDate: string | null;
    predictedCheckinTime: string | null;
    /** Turnover (saída anterior) ainda não concluído no imóvel — trava a
     * faixa de check-in independente de qualquer horário (critério 1). */
    cleaningBlocked: boolean;
    cleaningBlockedReason: string | null;
  }>({
    checkinDone: false,
    checkoutDone: false,
    predictedCheckinDate: null,
    predictedCheckinTime: null,
    cleaningBlocked: false,
    cleaningBlockedReason: null,
  });
  // Só depois da 1ª resposta do servidor as barras de "Já acessei"/"Já saí"
  // podem aparecer — senão elas piscariam para quem já teve o card marcado.
  const [stayStatusReady, setStayStatusReady] = useState(false);
  const fetchStayStatus = useServerFn(getGuideStayStatus);
  const markStayStep = useServerFn(markGuideStayStep);
  const undoStayStep = useServerFn(undoGuideStayStep);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isPreview) return;
    const checkin = accessRec?.checkinDate;
    if (!checkin) return;
    let cancelled = false;
    const load = async () => {
      try {
        const { ensureGuidePass } = await import("@/lib/guest-pass-client");
        const guestPass = await ensureGuidePass(slug, {
          name: accessRec?.name ?? null,
          code: accessRec?.code ?? null,
        });
        if (!guestPass) return;
        const res = await fetchStayStatus({
          data: {
            slug,
            guest_pass: guestPass,
            guest_name: accessRec?.name ?? null,
            checkin_date: checkin,
            checkout_date: accessRec?.checkoutDate ?? null,
          },
        });
        if (cancelled || !res) return;
        // "Não compareceu" marcado no sistema derruba o acesso na hora
        // (pedido explícito, 24/09/2026) — também nos guias sem código de
        // reserva, que não passam pela revalidação do código acima.
        if ("noShow" in res && res.noShow) {
          clearAccessRecord(slug);
          setAccessRec(null);
          toast.error(NO_SHOW_MESSAGE);
          return;
        }
        setHostStatus({
          checkinDone: !!res.checkinDone,
          checkoutDone: !!res.checkoutDone,
          predictedCheckinDate: ("predictedCheckinDate" in res && res.predictedCheckinDate) || null,
          predictedCheckinTime: ("predictedCheckinTime" in res && res.predictedCheckinTime) || null,
          cleaningBlocked: ("cleaningBlocked" in res && !!res.cleaningBlocked) || false,
          cleaningBlockedReason: ("cleaningBlockedReason" in res && res.cleaningBlockedReason) || null,
        });
        setStayStatusReady(true);
      } catch {
        /* silent — offline mode preserves last known state */
      }
    };
    void load();
    // Tempo real para quem NÃO tem login (hóspede): a cada 10 s e ao voltar à
    // aba/rede, para o guia refletir na hora o que a equipe ou a IA mudar.
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 10_000);
    const onFocus = () => void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    window.addEventListener(GUIDE_LIVE_EVENT, onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.removeEventListener(GUIDE_LIVE_EVENT, onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [
    slug,
    isPreview,
    accessRec?.name,
    accessRec?.checkinDate,
    accessRec?.checkoutDate,
    fetchStayStatus,
  ]);

  /* BARRAS "JÁ ACESSEI O AIRBNB!" / "JÁ SAÍ DO AIRBNB!" (mockup aprovado,
   * 24/09/2026). O toque do hóspede move o card da reserva no sistema
   * (`markGuideStayStep` → mesmo avanço do botão do painel) e oferece
   * "Desfazer" por 5 s. As datas contam no fuso do IMÓVEL, nunca no do
   * aparelho: a barra laranja sobe à 00:00 do dia do check-out lá. */
  const guideTz = propertyTimeZone(
    p.city as string | null,
    (p as { country?: string | null }).country ?? null,
  );
  const [clockTick, setClockTick] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 30_000);
    const onFocus = () => setClockTick(Date.now());
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  const guideToday = todayInTZ(guideTz, new Date(clockTick));
  const [stayBar, setStayBar] = useState<{
    kind: StayBarKind;
    phase: Exclude<StayBarPhase, "idle">;
    token: string | null;
    until: number;
  } | null>(null);
  const stayBarTimer = useRef<number | null>(null);
  const stayBusyRef = useRef(false);
  // CHECK-IN ANTES DO HORÁRIO PERMITIDO (pedido explícito, 08/10/2026): em vez
  // de só bloquear com um aviso, o guia pergunta "Confirma mesmo assim que já
  // acessou o imóvel? SIM ou NÃO" (janela de confirmação padrão do sistema,
  // mockup aprovado). NÃO só fecha, sem marcar nada; SIM segue o fluxo normal.
  // `earlyCheckinRef` é atualizado a cada render (mais abaixo, junto da regra
  // do horário) para valer também no "Consegui fazer o check-in!" do onboarding.
  const [earlyCheckinOpen, setEarlyCheckinOpen] = useRestorableState("g.$slug.index:Guide:earlyCheckinOpen", false, { perInstance: true });
  const earlyCheckinRef = useRef(false);
  useEffect(
    () => () => {
      if (stayBarTimer.current) window.clearTimeout(stayBarTimer.current);
    },
    [],
  );
  const applyStayDone = (kind: StayBarKind, done: boolean) => {
    const k = kind === "checkin" ? `guide-checkin-done:${slug}` : `guide-checkout-done:${slug}`;
    try {
      if (done) localStorage.setItem(k, "1");
      else localStorage.removeItem(k);
    } catch {
      /* silent — restricted browser storage relies on server-side state */
    }
    setHostStatus((s) =>
      kind === "checkin" ? { ...s, checkinDone: done } : { ...s, checkoutDone: done },
    );
  };
  const markStay = async (kind: StayBarKind, opts?: { skipEarlyAsk?: boolean }) => {
    if (kind === "checkin" && !opts?.skipEarlyAsk && earlyCheckinRef.current) {
      setEarlyCheckinOpen(true);
      return;
    }
    if (stayBusyRef.current) return;
    stayBusyRef.current = true;
    if (stayBarTimer.current) window.clearTimeout(stayBarTimer.current);
    setStayBar({ kind, phase: "sending", token: null, until: 0 });
    let token: string | null = null;
    try {
      if (!isPreview && accessRec?.checkinDate) {
        const r = await markStayStep({
          data: {
            slug,
            kind,
            guest_name: accessRec?.name ?? null,
            checkin_date: accessRec.checkinDate,
            checkout_date: accessRec?.checkoutDate ?? null,
            reservation_code: accessRec?.code ?? null,
            stay_token: readStayToken(slug),
          },
        });
        if (!r.ok) {
          setStayBar(null);
          const reason = "reason" in r ? r.reason : null;
          toast.error(
            reason === "no_show"
              ? NO_SHOW_MESSAGE
              : reason === "too_early"
                ? kind === "checkin"
                  ? "O aviso de chegada fica disponível no dia do check-in."
                  : "O aviso de saída fica disponível no dia do check-out."
                : "Não conseguimos registrar agora. Tente de novo em alguns minutos ou avise o anfitrião.",
          );
          return;
        }
        token = r.undoToken;
      }
      applyStayDone(kind, true);
      setStayBar({ kind, phase: "confirmed", token, until: Date.now() + UNDO_WINDOW_MS });
      stayBarTimer.current = window.setTimeout(() => setStayBar(null), UNDO_WINDOW_MS);
    } catch {
      setStayBar(null);
      toast.error("Sem conexão agora. Tente de novo em instantes.");
    } finally {
      stayBusyRef.current = false;
    }
  };
  const undoStay = async () => {
    const cur = stayBar;
    if (!cur || cur.phase !== "confirmed") return;
    if (stayBarTimer.current) window.clearTimeout(stayBarTimer.current);
    setStayBar(null);
    if (cur.token) {
      try {
        const r = await undoStayStep({ data: { token: cur.token } });
        if (!r.ok) {
          toast.error("Não foi possível desfazer. Fale com o anfitrião.");
          return;
        }
      } catch {
        toast.error("Sem conexão para desfazer agora. Fale com o anfitrião.");
        return;
      }
    }
    applyStayDone(cur.kind, false);
  };
  const markStayRef = useRef(markStay);
  markStayRef.current = markStay;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = `guide-checkin-done:${slug}`;
    const outKey = `guide-checkout-done:${slug}`;
    const storedFlag = (k: string) => {
      try {
        return localStorage.getItem(k) === "1";
      } catch {
        /* silent — browser storage may be restricted */
        return false;
      }
    };
    const confirmed = () => storedFlag(key);
    const passedCheckinMoment = () => {
      const d = accessRec?.checkinDate;
      if (!d) return false;
      const [y, mo, day] = d.split("-").map(Number);
      if (!y || !mo || !day) return false;
      const t = String(p.checkin_time ?? "").match(/^(\d{1,2}):(\d{2})/);
      const start = new Date(
        y,
        mo - 1,
        day,
        t ? Number(t[1]) : 15,
        t ? Number(t[2]) : 0,
        0,
        0,
      ).getTime();
      return Date.now() >= start;
    };
    const evaluate = () => {
      /* A PRÉ-VISUALIZAÇÃO SEGUE A MESMA SEQUÊNCIA (11/09/2026).
       *
       * Antes ela forçava "check-in concluído" e "check-out não concluído"
       * para o anfitrião ver todo o conteúdo de uma vez. O efeito colateral é
       * que a pré-visualização mostrava uma combinação que o hóspede NUNCA
       * veria — a barra de chegada junto do aviso de saída —, e o botão "Já
       * fiz o check-out" não respondia. Uma pré-visualização que mente sobre a
       * ordem das telas não serve para conferir a ordem das telas.
       *
       * O anfitrião continua vendo tudo: é só tocar nos cards, na mesma ordem
       * do hóspede. O que ele não vê mais é uma tela impossível. */
      const confirmadoDeFato = confirmed() || hostStatus.checkinDone || hostStatus.checkoutDone;
      setCheckinConfirmado(confirmadoDeFato);
      setCheckinConcluded(confirmadoDeFato || passedCheckinMoment());
      setCheckoutConcluded(storedFlag(outKey) || hostStatus.checkoutDone);
    };
    evaluate();
    // "Consegui fazer o check-in!" (tela final do onboarding) e qualquer outro
    // ponto que dispare estes eventos passam pelo MESMO caminho das barras —
    // avanço do card no sistema + "Desfazer" por 5 s na barra.
    const onDone = () => void markStayRef.current("checkin");
    const onCheckout = () => void markStayRef.current("checkout");
    window.addEventListener("guide-checkin-done", onDone as EventListener);
    window.addEventListener("guide-checkout-done", onCheckout as EventListener);
    const id = window.setInterval(evaluate, 60_000);
    return () => {
      window.removeEventListener("guide-checkin-done", onDone as EventListener);
      window.removeEventListener("guide-checkout-done", onCheckout as EventListener);
      window.clearInterval(id);
    };
  }, [
    slug,
    accessRec?.checkinDate,
    accessRec?.checkoutDate,
    accessRec?.name,
    p.checkin_time,
    hostStatus.checkinDone,
    hostStatus.checkoutDone,
    isPreview,
  ]);

  // Janela de senhas: liberadas 24h ANTES do horário previsto de check-in e
  // encerradas no horário previsto de check-out (ou assim que o check-out for
  // dado como feito pelo hóspede ou pelo anfitrião).
  const parseHm = (v: unknown, fallbackH: number): [number, number] => {
    const m = String(v ?? "").match(/^(\d{1,2}):(\d{2})/);
    return m ? [Number(m[1]), Number(m[2])] : [fallbackH, 0];
  };
  const checkinLocked = (() => {
    if (isPreview) return false;
    if (checkoutConcluded) return true;
    const now = Date.now();
    // Fim: horário configurado de check-out
    if (accessRec?.checkoutDate) {
      const [y, mo, d] = accessRec.checkoutDate.split("-").map(Number);
      if (y && mo && d) {
        const [hh, mm] = parseHm(p.checkout_time, 15);
        if (now > new Date(y, mo - 1, d, hh, mm, 0, 0).getTime()) return true;
      }
    }
    // Início: 24h antes do horário configurado de check-in
    if (accessRec?.checkinDate) {
      const [y, mo, d] = accessRec.checkinDate.split("-").map(Number);
      if (y && mo && d) {
        const [hh, mm] = parseHm(p.checkin_time, 15);
        const release = new Date(y, mo - 1, d, hh, mm, 0, 0).getTime() - 86_400_000;
        if (now < release) return true;
      }
    }
    return false;
  })();

  // Faixas da home (Wi-Fi/Acesso e aviso de check-in): visíveis sempre que
  // o hóspede já preencheu o formulário de acesso — sem janela temporal.
  // A revelação das senhas continua gated por `checkinLocked`.
  const homeStripsVisible = !!accessRec;

  // Faixa de check-in: some assim que o check-in é concluído.
  const checkinNoticeVisible = homeStripsVisible && !checkinConcluded && !checkoutConcluded;

  // Aviso de check-out: aparece como faixa na home a partir das 3h00 do
  // dia do check-out e até as 15h00 do mesmo dia — só depois do check-in
  // concluído e some quando o hóspede confirma a saída.
  const checkoutNoticeVisible = (() => {
    // Sem atalho para a pré-visualização: a ordem que o anfitrião confere
    // precisa ser a ordem que o hóspede vive.
    if (!checkinConfirmado || checkoutConcluded) return false;
    if (!accessRec?.checkoutDate) return false;
    if (!p.checkout_note && !p.checkout_time) return false;
    const [y, mo, d] = accessRec.checkoutDate.split("-").map(Number);
    if (!y || !mo || !d) return false;
    const start = new Date(y, mo - 1, d, 3, 0, 0, 0).getTime();
    const end = new Date(y, mo - 1, d, 15, 0, 0, 0).getTime();
    const now = Date.now();
    return now >= start && now <= end;
  })();

  // Qual barra inferior aparece agora (regras do mockup aprovado, 24/09/2026):
  // • laranja "Já saí do Airbnb!": da 00:00 do dia do check-out (fuso do
  //   imóvel) até o card de check-out ser dado como feito;
  // • verde "Já acessei o Airbnb!": do dia do check-in em diante, até o card
  //   de check-in ser dado como feito — no onboarding, só a partir da etapa
  //   de instruções (quem decide isso é o próprio onboarding).
  // Durante o "Avisando…"/"Desfazer" a barra fica na tela mesmo já feita.
  const checkoutBarDue =
    stayStatusReady &&
    !!accessRec?.checkoutDate &&
    guideToday >= accessRec.checkoutDate &&
    !hostStatus.checkoutDone;
  const checkinBarDue =
    stayStatusReady &&
    !checkoutBarDue &&
    !!accessRec?.checkinDate &&
    guideToday >= accessRec.checkinDate &&
    !hostStatus.checkinDone &&
    !hostStatus.checkoutDone;
  const stayBarKind: StayBarKind | null = stayBar
    ? stayBar.kind
    : checkoutBarDue
      ? "checkout"
      : checkinBarDue
        ? "checkin"
        : null;
  const stayBarPhase: StayBarPhase = stayBar ? stayBar.phase : "idle";

  // TRAVA da faixa "Já acessei o Airbnb!" (pedido explícito, 24/09/2026,
  // corrigido no mesmo dia com 3 critérios explícitos). A faixa continua
  // sempre visível desde o dia do check-in (regra de cima, inalterada); só
  // o TOQUE fica bloqueado, com o motivo aparecendo ao tentar, enquanto:
  //   1. Não passou o horário INICIAL PADRÃO de check-in do imóvel — a
  //      menos que haja LIMPEZA/turnover travando, que manda mais que
  //      qualquer horário e trava independente da hora;
  //   2. Havendo um horário gravado pela EQUIPE (nunca pelo hóspede — ver
  //      critério 3) que seja ANTERIOR ao padrão, e também sem limpeza
  //      travando, é ELE quem libera mais cedo;
  //   3. O horário que o PRÓPRIO HÓSPEDE informou NUNCA entra nesta conta —
  //      só os dois critérios acima. `hostStatus.predictedCheckin*` já vem
  //      filtrado pelo servidor (`arrival_time_source === "staff"`), então
  //      aqui não precisa (nem pode) checar a origem de novo.
  // ATUALIZAÇÃO 08/10/2026: no motivo de HORÁRIO (1 e 2) o toque agora abre a
  // janela "Check-in fora do horário — SIM/NÃO" em vez de só avisar; o motivo de
  // LIMPEZA continua bloqueando com o aviso.
  const computeCheckinLock = (): string | null => {
    // Critério 1 (parte limpeza): trava por turnover não concluído — manda
    // mais que qualquer horário, verificado antes de tudo.
    if (hostStatus.cleaningBlocked) {
      return (
        hostStatus.cleaningBlockedReason ??
        "O imóvel ainda está em turnover — aguarde a liberação para avisar sua chegada."
      );
    }

    const checkinDate = accessRec?.checkinDate || null;
    const standardTimeRaw = p.checkin_time as string | null;
    if (!checkinDate || !standardTimeRaw) return null;
    const stdMatch = String(standardTimeRaw).match(/^(\d{1,2}):(\d{2})/);
    if (!stdMatch) return null;
    const [sy, smo, sd] = checkinDate.split("-").map(Number);
    if (!sy || !smo || !sd) return null;

    // Critério 1: horário padrão do imóvel — ponto de partida.
    let gateTs = zonedTimeToUtc(
      sy,
      smo,
      sd,
      Number(stdMatch[1]),
      Number(stdMatch[2]),
      guideTz,
    ).getTime();
    let gateLabel = `${stdMatch[1].padStart(2, "0")}h${stdMatch[2]}`;

    // Critério 2: só antecipa se for da EQUIPE e ANTERIOR ao padrão.
    if (hostStatus.predictedCheckinTime) {
      const staffMatch = String(hostStatus.predictedCheckinTime).match(/^(\d{1,2}):(\d{2})/);
      const staffDateStr = hostStatus.predictedCheckinDate || checkinDate;
      const [py, pmo, pd] = staffDateStr.split("-").map(Number);
      if (staffMatch && py && pmo && pd) {
        const staffGateTs = zonedTimeToUtc(
          py,
          pmo,
          pd,
          Number(staffMatch[1]),
          Number(staffMatch[2]),
          guideTz,
        ).getTime();
        if (staffGateTs < gateTs) {
          gateTs = staffGateTs;
          gateLabel = `${staffMatch[1].padStart(2, "0")}h${staffMatch[2]}`;
        }
      }
    }

    if (clockTick >= gateTs) return null;
    return `Ainda não deu ${gateLabel} — horário previsto da sua chegada. Você poderá avisar a partir daí.`;
  };
  const checkinLockReason: string | null = stayBarKind === "checkin" ? computeCheckinLock() : null;
  // Só o HORÁRIO pergunta; a trava por limpeza/turnover continua bloqueando com
  // o aviso de sempre (manda mais que qualquer horário).
  earlyCheckinRef.current = !isPreview && !hostStatus.cleaningBlocked && !!computeCheckinLock();

  // Instruções de check-out abrem SOZINHAS à 00:00 do dia da saída (ou na 1ª
  // vez que o hóspede abrir o guia depois disso) — uma vez só por reserva.
  const [checkoutTipOpen, setCheckoutTipOpen] = useRestorableState("g.$slug.index:Guide:checkoutTipOpen", false, { perInstance: true });
  useEffect(() => {
    if (!checkoutBarDue || tourActive || needsGate || !accessRec?.checkoutDate) return;
    const k = `guide-checkout-tip:${slug}:${accessRec.checkoutDate}`;
    try {
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
    } catch {
      return;
    }
    setCheckoutTipOpen(true);
  }, [checkoutBarDue, tourActive, needsGate, accessRec?.checkoutDate, slug]);

  // Shared "access PIN unlock" state — once unlocked, all gated codes/Wi-Fi reveal.
  // The actual PIN never reaches the browser; only the boolean flags do.
  // No preview o anfitrião vê os códigos direto: o PIN de acesso não trava nada.
  const hasAccessPin = !isPreview && !!(p as any).hasAccessPin;
  const initialUnlocked = !!(p as any).accessUnlocked;
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  // Só registramos "viu a senha de acesso" quando o código foi de fato
  // exibido na tela (não basta abrir a seção ou destravar o PIN).
  // Rastreamos por tipo de senha (fechadura/portão) — o dashboard só marca
  // "viu as senhas" quando TODAS as senhas de acesso foram abertas. Wi-Fi não
  // é senha de acesso ao imóvel, portanto não é registrado.
  const passwordsTrackedRef = useRef<Set<string>>(new Set());
  // `force`: o hóspede está CONCLUINDO a etapa de senhas do onboarding — se ele
  // passou por ela com o resumo de acesso na tela, já tomou ciência das senhas,
  // então não descartamos o evento mesmo com a janela de check-in ainda travada.
  // "onboarding" grava um evento consolidado ("senhas:onboarding") que o painel
  // lê como "viu fechadura e portão" (ver arrival-passwords.ts).
  const markPasswordsSeen = (
    kind: "lock" | "gate" | "wifi" | "onboarding" = "lock",
    opts?: { force?: boolean },
  ) => {
    if (kind === "wifi") return;
    if (passwordsTrackedRef.current.has(kind) || (checkinLocked && opts?.force !== true)) return;
    passwordsTrackedRef.current.add(kind);
    const sid = getGuideSessionId(slug);
    const pagePath = typeof window !== "undefined" ? window.location.pathname : null;
    trackEvent({
      data: {
        slug,
        section: `senhas:${kind}`,
        sessionId: sid,
        guestName: accessRec?.name ?? null,
        guestPhone: accessRec?.phone ?? null,
        pagePath,
      },
    }).catch(() => { /* silent — best-effort guide access analytics */ });
  };

  // Expansividade da barra "check-in libera em" — abre wi-fi/senhas
  const [codesOpen, setCodesOpen] = useRestorableState("g.$slug.index:Guide:codesOpen", false, { perInstance: true });
  const [locWifiOpen, setLocWifiOpen] = useRestorableState("g.$slug.index:Guide:locWifiOpen", false, { perInstance: true });
  const [quickDialog, setQuickDialog] = useRestorableState<"checkin" | "saida" | null>("g.$slug.index:Guide:quickDialog", null, { perInstance: true });



  const [pinDialog, setPinDialog] = useState<{ open: boolean; cb: (() => void) | null }>({
    open: false,
    cb: null,
  });
  const requestUnlock = (cb?: () => void) => {
    if (!hasAccessPin || unlocked) {
      if (!unlocked) setUnlocked(true);
      cb?.();
      return;
    }
    setPinDialog({ open: true, cb: cb ?? null });
  };

  // Contexto compartilhado para renderizar [[tag:...]] e [[info:...]] inline.
  const infoCtx: GuideTagCtxValue["info"] = {
    snapshot: p as never,
    unlocked,
    hasAccessPin,
    checkinLocked,
    onRequestUnlock: () => requestUnlock(),
  };

  // Theme: admin default, override per-visitor via localStorage
  const adminTheme: "dark" | "light" = p.guide_theme === "light" ? "light" : "dark";
  // Leitura protegida: navegação privada pode lançar SecurityError (ver readStoredGuideTheme).
  const [theme, setTheme] = useState<"dark" | "light">(() => readStoredGuideTheme(slug, adminTheme));
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      window.localStorage.setItem(`guide-theme:${slug}`, next);
    } catch (err) {
      /* silent — private mode theme change is session-only */
      console.warn("[guia:storage]", err);
    }
  }

  function toggleLang() {
    const cycle: import("@/lib/i18n").Lang[] = ["pt", "en", "es", "fr"];
    const idx = cycle.indexOf(lang as import("@/lib/i18n").Lang);
    const next = cycle[(idx + 1) % cycle.length];
    setLang(next);
  }

  const galleryRaw: string[] = Array.isArray(p.gallery_images) ? p.gallery_images : [];
  const photos: string[] = galleryRaw.length
    ? galleryRaw
    : p.hero_image_url
      ? [p.hero_image_url]
      : [];
  const heroImg = photos[0];
  const heroParts = splitGuideHeroTitle(cleanGuideTitle(p.name, p.city), p.tagline);

  const rules = data.manual.filter(isRule);
  const houseManual = data.manual.filter((m: any) => !isRule(m));

  // Card "Chegada/Saída" some 24h após a hora do check-in.
  // Mesmo assim, essas seções continuam acessíveis pela barra inferior.
  const stayCardsExpired = (() => {
    if (isPreview) return false;
    if (!accessRec?.checkinDate) return false;
    const t = String(p.checkin_time ?? "15:00").match(/^(\d{1,2}):(\d{2})/);
    const hh = t ? Number(t[1]) : 15;
    const mm = t ? Number(t[2]) : 0;
    const [y, mo, d] = accessRec.checkinDate.split("-").map(Number);
    if (!y || !mo || !d) return false;
    const ci = new Date(y, mo - 1, d, hh, mm, 0, 0).getTime();
    return Date.now() > ci + 24 * 3600_000;
  })();

  // Category availability — hide a card entirely when no sub-item has content
  const hasCheckinData = !!(
    p.checkin_time ||
    p.checkin_note ||
    p.address ||
    p.maps_url ||
    p.address_note ||
    complementItems(p as never).length > 0 ||
    p.gate_code ||
    p.lock_code ||
    p.wifi_ssid ||
    p.checkin_instructions
  );
  const hasCheckin = hasCheckinData && !stayCardsExpired && !checkoutConcluded;
  const hasSaidaData = !!(p.checkout_time || p.checkout_note || p.checkout_instructions);
  const hasSaida = hasSaidaData && !stayCardsExpired && !checkoutConcluded;
  // Após o check-out concluído, TUDO que é do imóvel / da estadia some:
  // manual da residência, localização, Wi-Fi, senhas, chegada e saída.
  const hasResidencia = houseManual.length > 0 && !checkoutConcluded;
  const hasLocWifi =
    !hasResidencia &&
    !checkoutConcluded &&
    !!(p.address || p.maps_url || p.wifi_ssid || (p as any).wifi_password_set);
  const hasFaq =
    !!(p.host_name || p.host_phone) || data.emergency.length > 0 || data.faqs.length > 0;
  const hasExplore =
    (Array.isArray(data.recommendations) && data.recommendations.length > 0) ||
    (Array.isArray((data as any).cityReferences) && (data as any).cityReferences.length > 0);

  // Pick images for cards: theme_images first, then gallery fallback, then hero
  const themeImages = (p.theme_images ?? {}) as Record<string, string | undefined>;
  const pick = (i: number) => photos[i % Math.max(photos.length, 1)] ?? heroImg;
  const themePick = (key: string, fallbackIdx: number) => themeImages[key] || pick(fallbackIdx);

  // Dynamic descriptions — real info visible before the card is opened
  const checkinDesc = (() => {
    const parts: string[] = [];
    if (p.checkin_time) {
      const t = String(p.checkin_time).match(/^(\d{1,2}):(\d{2})/);
      if (t)
        parts.push(`Check-in a partir das ${t[1].padStart(2, "0")}h${t[2] !== "00" ? t[2] : ""}`);
    }
    if (p.wifi_ssid) parts.push(`Wi-Fi: ${p.wifi_ssid}`);
    return parts[0] ?? "Endereço, códigos de acesso e horários.";
  })();

  const saidaDesc = (() => {
    if (p.checkout_time) {
      const t = String(p.checkout_time).match(/^(\d{1,2}):(\d{2})/);
      if (t) return `Check-out até ${t[1].padStart(2, "0")}h${t[2] !== "00" ? t[2] : ""}`;
    }
    return "Horário e instruções para o check-out.";
  })();

  const residenciaDesc =
    houseManual.length > 0
      ? `${houseManual.length} ${houseManual.length === 1 ? "item" : "itens"} no manual da casa`
      : "Manual, comodidades e detalhes da casa.";

  const exploreDesc = (() => {
    const total =
      (Array.isArray(data.recommendations) ? data.recommendations.length : 0) +
      (Array.isArray((data as any).cityReferences) ? (data as any).cityReferences.length : 0);
    if (total > 0)
      return `${total} ${total === 1 ? "lugar curado" : "lugares curados"} pelo anfitrião`;
    return "Restaurantes, atrações e experiências.";
  })();

  const faqDesc = (() => {
    if (p.host_name) return `Fale com ${p.host_name}`;
    if (data.faqs.length > 0)
      return `${data.faqs.length} pergunta${data.faqs.length > 1 ? "s" : ""} frequente${data.faqs.length > 1 ? "s" : ""}`;
    return "Anfitrião, emergências e respostas rápidas.";
  })();

  const allCards: Array<{
    key: Exclude<Section, "home"> | "explore" | "locwifi";
    title: string;
    desc: string;
    /** Informação principal em destaque (variante compacta "texto primeiro"). */
    value?: string;
    /** Linha de apoio curta abaixo do valor. */
    hint?: string;
    icon: React.ReactNode;

    variant: "hero-wide" | "compact" | "horizontal-wide";
    tone: "gold" | "blue" | "green" | "purple" | "rose";
    badge?: string;
    visible: boolean;
    to?:
      | { kind: "section"; value: Section }
      | { kind: "link"; to: string }
      | { kind: "dialog"; value: "locwifi" | "checkin" | "saida" };
  }> = [
    {
      key: "checkin",
      title: "Chegada",
      desc: checkinDesc,
      icon: <KeyRound strokeWidth={1.6} />,
      variant: "hero-wide",
      tone: "gold",
      badge: "comece aqui",
      visible: hasCheckin,
      to: { kind: "dialog", value: "checkin" },
    },
    {
      key: "saida",
      title: "Saída",
      desc: saidaDesc,
      value: saidaDesc,
      hint: p.checkout_instructions ? "Passo a passo da saída" : undefined,
      icon: <LogOut strokeWidth={1.6} />,
      variant: "compact",
      tone: "blue",
      visible: hasSaida,
      to: { kind: "dialog", value: "saida" },
    },

    {
      key: "residencia",
      title: "A residência",
      desc: residenciaDesc,
      icon: <Home strokeWidth={1.6} />,
      variant: "compact",
      tone: "green",
      visible: hasResidencia,
      to: { kind: "section", value: "residencia" },
    },
    {
      key: "locwifi",
      title: "Localização",
      desc: (() => {
        const bits: string[] = [];
        if (p.address || p.maps_url) bits.push("Endereço");
        if (p.wifi_ssid || (p as any).wifi_password_set) bits.push("Wi-Fi");
        return bits.length ? bits.join(" · ") : "Endereço e rede da residência.";
      })(),
      value: (() => {
        const city = [p.city, p.state].filter(Boolean).join(", ");
        if (city) return city;
        const addr = shortAddress(p.address);
        if (addr) return addr;
        return p.maps_url ? "Ver no mapa" : "Endereço da residência";
      })(),
      hint: (() => {
        if (p.wifi_ssid) return `Wi-Fi: ${p.wifi_ssid}`;
        if ((p as any).wifi_password_set) return "Wi-Fi disponível";
        return undefined;
      })(),
      icon: <Wifi strokeWidth={1.6} />,
      variant: "compact",
      tone: "green",
      visible: hasLocWifi,
      to: { kind: "dialog", value: "locwifi" },
    },

    {
      key: "explore",
      title: "Explore a região",
      desc: exploreDesc,
      icon: <Compass strokeWidth={1.6} />,
      variant: "horizontal-wide",
      tone: "purple",
      visible: hasExplore,
      to: { kind: "link", to: `/g/${slug}/explorar` },
    },
    {
      key: "faq",
      title: "Dúvidas",
      desc: faqDesc,
      icon: <HelpCircle strokeWidth={1.6} />,
      variant: "compact",
      tone: "rose",
      visible: hasFaq,
      to: { kind: "section", value: "faq" },
    },
  ];
  const cards = allCards.filter((c) => c.visible);
  const quickCards = cards.filter((c) => c.key !== "faq");
  const faqCard = cards.find((c) => c.key === "faq");

  // Itens do menu inferior real — usados tanto na navegação normal do guia
  // quanto no formulário de identificação e no onboarding pós-formulário
  // (ambos agora em tela cheia, com o mesmo menu real embaixo, travado em
  // "Chegada" até o hóspede terminar).
  const guideNavItems: Array<{ key: BottomNavKey; label: string }> = [
    { key: "home", label: "Início" },
  ];
  if (hasCheckinData && !checkoutConcluded)
    guideNavItems.push({ key: "checkin", label: "Chegada" });
  if (hasSaidaData && !checkoutConcluded) guideNavItems.push({ key: "saida", label: "Saída" });
  if (hasResidencia) guideNavItems.push({ key: "residencia", label: "Residência" });
  if (hasExplore) guideNavItems.push({ key: "explore", label: "Explorar" });

  // A barra do guia em si (fora do onboarding — lá dentro quem desenha é o
  // próprio onboarding, a partir da etapa de instruções).
  const mainStayBarVisible = !!stayBarKind && !!accessRec && !needsGate && !tourActive;

  // Check-out concluído: sai de qualquer seção do imóvel/estadia e fecha popups
  useEffect(() => {
    if (!checkoutConcluded) return;
    setLocWifiOpen(false);
    setSectionRaw((cur) =>
      cur === "checkin" || cur === "saida" || cur === "residencia" ? "home" : cur,
    );
  }, [checkoutConcluded]);

  return (
    <GuideTagCtx.Provider value={{ onNavigate: navigateGuideTag, info: infoCtx }}>
    <div
      className={`sigma-public-guide relative min-h-screen bg-background text-foreground pb-10 overflow-x-hidden ${theme === "light" ? "theme-light" : ""}`}
    >
      {hidePageBehindOverlay && <div className="fixed inset-0 z-[80] bg-background" aria-hidden />}
      {needsGate && (
        <GuideAccessGate
          slug={slug}
          propertyId={p.id as string}
          propertyName={p.name as string}
          requireReservationCode={gateEnabled}
          reservationCodeGate={reservationCodeGate}
          collection={{
            arrivalTime:
              ((p as unknown as { collect_arrival_time?: string }).collect_arrival_time as
                "off" | "optional" | "required") ?? "off",
            vehicles:
              ((p as unknown as { collect_vehicles?: string }).collect_vehicles as
                "off" | "optional" | "required") ?? "off",
            vehiclesMax: (p as unknown as { vehicles_max?: number }).vehicles_max ?? 2,
            document:
              ((p as unknown as { collect_document?: string }).collect_document as
                "off" | "optional" | "required") ?? "off",
            documentScope:
              ((p as unknown as { document_scope?: string }).document_scope as "main" | "all") ??
              "main",
          }}
          onUnlock={(rec) => {
            void router.invalidate().catch((error) => { console.warn("[guide] identification reload failed", error instanceof Error ? error.message : "unknown"); });
            setAccessRec(rec);
            // Submissão nova de verdade (não um refresh que já reidratou o
            // accessRec no efeito de montagem) — dispara o onboarding aqui,
            // na hora, em vez de depender só do efeito inicial (que já
            // rodou antes do formulário existir e não roda de novo sozinho).
            if (hasPendingOnboarding(slug)) {
              gotoSection("checkin");
              setTourActive(true);
            }
          }}
          timeZone={propertyTimeZone(p.city as string | null, (p as any).country as string | null)}
          minArrivalTime={(p.checkin_time as string | null) ?? null}
          checkinTimeMax={(p.checkin_time_max as string | null) ?? null}
          checkoutTime={(p.checkout_time as string | null) ?? null}
          checkoutTimeMin={(p.checkout_time_min as string | null) ?? null}
          theme={theme === "light" ? "light" : "dark"}
          navItems={guideNavItems}
          prefill={formPrefill}
        />
      )}
      <PostAccessOnboarding
        active={tourActive}
        onDone={() => {
          clearPendingOnboarding(slug);
          setTourActive(false);
          // Ao concluir o passo a passo, o hóspede vai para a página inicial.
          gotoSection("home");
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
        guestName={accessRec?.name ?? "hóspede"}
        propertyName={(p.name as string | null) ?? ""}
        city={(p.city as string | null) ?? null}
        slug={slug}
        reservationCode={accessRec?.code ?? null}
        checkinDate={accessRec?.checkinDate ?? ""}
        checkoutDate={accessRec?.checkoutDate ?? ""}

        checkinTime={fmtOnbTime(p.checkin_time)}
        checkoutTime={fmtOnbTime(p.checkout_time)}
        checkinTimeRaw={(p.checkin_time as string | null) ?? null}
        checkinTimeMaxRaw={(p.checkin_time_max as string | null) ?? null}
        address={(p.address as string | null) ?? null}
        hasAccessPin={hasAccessPin}
        checkinAlreadyConfirmed={checkinConcluded || checkoutConcluded}
        hasCheckinSteps={
          !!(
            p.checkin_instructions ||
            (Array.isArray(p.checkin_media) && p.checkin_media.length > 0)
          )
        }
        checkinInstructionsText={p.checkin_instructions ? String(p.checkin_instructions) : null}
        lockCode={p.lock_code ? String(p.lock_code) : null}
        gateCode={p.gate_code ? String(p.gate_code) : null}
        lockLabel={(p.lock_label as string | null) ?? null}
        gateLabel={(p.gate_label as string | null) ?? null}
        wifiPassword={p.wifi_password ? String(p.wifi_password) : null}
        wifiSsid={p.wifi_ssid ? String(p.wifi_ssid) : null}
        requestUnlock={requestUnlock}
        markPasswordsSeen={markPasswordsSeen}
        theme={theme === "light" ? "light" : "dark"}
        navItems={guideNavItems}
        actionBar={
          stayBarKind ? (
            <StayActionBar
              kind={stayBarKind}
              phase={stayBarPhase}
              theme={theme === "light" ? "light" : "dark"}
              undoMs={stayBar ? Math.max(0, stayBar.until - Date.now()) : undefined}
              locked={!!checkinLockReason}
              lockedReason={checkinLockReason ?? undefined}
              onTap={() => {
                if (checkinLockReason && hostStatus.cleaningBlocked) {
                  toast.error(checkinLockReason);
                  return;
                }
                void markStay(stayBarKind);
              }}
              onUndo={() => void undoStay()}
              aboveNav={guideNavItems.length > 1}
            />
          ) : null
        }
        onBackToForm={() => {
          // A flag de onboarding pendente continua lá — reabrir o formulário
          // não conta como "concluir", então o onboarding volta a disparar
          // assim que o hóspede confirmar os dados de novo.
          setTourActive(false);
          setFormPrefill(accessRec);
          // Sem limpar o registro salvo, o gate remonta e destrava na hora.
          clearAccessRecord(slug);
          setAccessRec(null);
        }}
      />
      <div className="relative z-10 mx-auto w-full max-w-[490px] md:max-w-[520px]">
        <AnimatePresence mode="wait" initial={false}>
          {section === "home" ? (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            >
              <HeroCompact
                name={heroParts.title}
                tagline={heroParts.tagline}
                city={p.city}
                photos={photos}
                theme={theme}
                onToggleTheme={toggleTheme}
                lang={lang}
                onToggleLang={toggleLang}
                brandName={(p.brand_name as string | null) ?? null}
                brandLogoUrl={(p.brand_logo_url as string | null) ?? null}
              />

              {/* Bloco de check-in — topo, logo abaixo da imagem.
                  Barra "check-in libera em" é clicável e expande as senhas. */}
              {homeStripsVisible && !checkoutConcluded && (
                /* COLADA NA FOTO (pedido explícito, 11/09/2026): "preciso que a
                   faixa do check-in fique menos espaçada com a imagem do
                   cabeçalho". Era mt-3/mt-4 (12/16px); agora 6/8px, a mesma
                   densidade das listas do painel. */
                <div className="mt-1.5 md:mt-2">
                  {(() => {
                    const hasCodes =
                      p.wifi_ssid ||
                      (p as any).gate_code_set ||
                      (p as any).lock_code_set ||
                      p.gate_code ||
                      p.lock_code;
                    if (!hasCodes) {
                      return (
                        <CheckinCountdown
                          checkinTime={p.checkin_time as string | null}
                          checkinDate={accessRec?.checkinDate ?? null}
                          timeZone={propertyTimeZone(
                            p.city as string | null,
                            (p as any).country as string | null,
                          )}
                          theme={theme}
                        />
                      );
                    }
                    return (
                      <>
                        <CheckinCountdown
                          checkinTime={p.checkin_time as string | null}
                          checkinDate={accessRec?.checkinDate ?? null}
                          timeZone={propertyTimeZone(
                            p.city as string | null,
                            (p as any).country as string | null,
                          )}
                          theme={theme}
                          expandable
                          open={codesOpen}
                          onToggle={() => setCodesOpen((v) => !v)}
                        />
                        {/* Trigger neutro — aparece quando o countdown não está visível (fora da janela) */}
                        <CodesTrigger
                          timeZone={propertyTimeZone(
                            p.city as string | null,
                            (p as any).country as string | null,
                          )}
                          theme={theme}
                          open={codesOpen}
                          onToggle={() => setCodesOpen((v) => !v)}
                          checkinTime={p.checkin_time as string | null}
                          checkinDate={accessRec?.checkinDate ?? null}
                        />
                      </>
                    );
                  })()}

                  <AnimatePresence initial={false}>
                    {codesOpen &&
                      (p.wifi_ssid ||
                        (p as any).gate_code_set ||
                        (p as any).lock_code_set ||
                        p.gate_code ||
                        p.lock_code) && (
                        <motion.div
                          key="codes"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="px-4 md:px-10 lg:px-16 pt-1 pb-1 relative z-10 flex flex-col md:flex-row md:items-stretch gap-2.5 md:gap-3">
                            {p.wifi_ssid && (
                              <div className="md:flex-1 md:min-w-0">
                                <WifiStrip
                                  ssid={p.wifi_ssid}
                                  password={p.wifi_password}
                                  passwordSet={!!((p as any).wifi_password_set || p.wifi_password)}
                                  theme={theme}
                                  unlocked={unlocked}
                                  requestUnlock={requestUnlock}
                                  checkinLocked={checkinLocked}
                                  hasAccessRec={!!accessRec}
                                  gateEnabled={gateEnabled}
                                  onMissingCodes={retryRevealCodes}
                                />
                              </div>
                            )}
                            {((p as any).gate_code_set ||
                              (p as any).lock_code_set ||
                              p.gate_code ||
                              p.lock_code) && (
                              <div className="md:flex-1 md:min-w-0">
                                <AccessCodesStrip
                                  gateCode={p.gate_code as string | null}
                                  lockCode={p.lock_code as string | null}
                                  gateCodeSet={!!((p as any).gate_code_set || p.gate_code)}
                                  lockCodeSet={!!((p as any).lock_code_set || p.lock_code)}
                                  gateLabel={(p.gate_label as string | null) || "Código do Portão"}
                                  lockLabel={(p.lock_label as string | null) || "Código da Porta"}
                                  unlocked={unlocked}
                                  requestUnlock={requestUnlock}
                                  checkinLocked={checkinLocked}
                                  hasAccessRec={!!accessRec}
                                  gateEnabled={gateEnabled}
                                  onMissingCodes={retryRevealCodes}
                                  theme={theme}
                                  onShown={markPasswordsSeen}
                                  gateInstructions={p.gate_instructions as string | null}
                                  lockInstructions={p.lock_instructions as string | null}
                                  gateVideoUrl={p.gate_video_url as string | null}
                                  lockVideoUrl={p.lock_video_url as string | null}
                                  gateMedia={
                                    Array.isArray(p.gate_media)
                                      ? (p.gate_media as Array<{
                                          url: string;
                                          type: "image" | "video";
                                        }>)
                                      : []
                                  }
                                  lockMedia={
                                    Array.isArray(p.lock_media)
                                      ? (p.lock_media as Array<{
                                          url: string;
                                          type: "image" | "video";
                                        }>)
                                      : []
                                  }
                                />
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                  </AnimatePresence>
                </div>
              )}

              {/* Faixa amarela — informações importantes de check-in/check-out. */}
              {((checkinNoticeVisible && p.checkin_note) ||
                (checkoutNoticeVisible && (p.checkout_note || p.checkout_time))) && (
                <div className="px-4 md:px-10 lg:px-16 mt-3">
                  <div
                    className={`rounded-[0.3rem] border px-4 py-4 flex flex-col gap-4 border-warning/30 bg-warning/10 text-foreground`}
                  >
                    {checkinNoticeVisible && p.checkin_note && (
                      <div className="flex items-start gap-3 md:flex-1 md:min-w-0">
                        <span className="grid size-9 shrink-0 place-items-center rounded-[0.3rem] bg-warning/15 text-warning">
                          <LogIn className="size-[18px]" strokeWidth={2} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-[0.18em] font-black opacity-75 truncate whitespace-nowrap">
                            Importante · Check-in
                          </p>
                          <p className="text-[13px] leading-relaxed font-medium mt-1 whitespace-pre-line">
                            <InlineTagText
                              text={String(p.checkin_note)}
                              onNavigate={navigateGuideTag}
                              info={infoCtx}
                            />
                          </p>
                        </div>
                      </div>
                    )}
                    {checkoutNoticeVisible && (p.checkout_note || p.checkout_time) && (
                      <div className="flex items-start gap-3 md:flex-1 md:min-w-0">
                        <span className="grid size-9 shrink-0 place-items-center rounded-[0.3rem] bg-warning/15 text-warning">
                          <LogOut className="size-[18px]" strokeWidth={2} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-[0.18em] font-black opacity-75 truncate whitespace-nowrap">
                            {(() => {
                              const t = p.checkout_time
                                ? String(p.checkout_time).match(/^(\d{1,2}):(\d{2})/)
                                : null;
                              const time = t
                                ? `${t[1].padStart(2, "0")}h${t[2] !== "00" ? t[2] : ""}`
                                : null;
                              return `Importante · Check-out${time ? ` até ${time}` : ""}`;
                            })()}
                          </p>
                          {p.checkout_note && (
                            <p className="text-[13px] leading-relaxed font-medium mt-1 whitespace-pre-line">
                              <InlineTagText
                                text={String(p.checkout_note)}
                                onNavigate={navigateGuideTag}
                                info={infoCtx}
                              />
                            </p>
                          )}
                          {/* O antigo botão "Já fiz o check-out ✓" saiu daqui: quem
                              avisa a saída agora é a barra laranja "Já saí do
                              Airbnb!" (mockup aprovado, 24/09/2026). */}
                          <button
                            type="button"
                            onClick={() => setCheckoutTipOpen(true)}
                            className={`mt-2 text-[12px] font-bold transition-opacity hover:opacity-80 ${theme === "dark" ? "text-orange-300" : "text-orange-700"}`}
                          >
                            Ver instruções de saída →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <section
                id="guide-actions"
                className="px-4 md:px-10 lg:px-16 mt-3.5 md:mt-5 relative z-10"
              >
                <div className="flex items-center gap-3 mb-3.5 md:mb-4">
                  <p
                    className={`shrink-0 whitespace-nowrap text-[9.5px] md:text-[10px] uppercase tracking-[0.24em] font-black ${theme === "dark" ? "text-white/76" : "text-slate-950/78"}`}
                  >
                    <span className="inline-block size-1.5 rounded-full bg-fuchsia-500 mr-2 align-middle shadow-[0_0_7px_rgba(217,70,239,0.75)]" />
                    Acessos rápidos
                  </p>
                  <span
                    className={`h-px flex-1 bg-gradient-to-r ${theme === "dark" ? "from-white/12 via-white/4" : "from-slate-900/12 via-slate-900/4"} to-transparent`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {quickCards.map((c) => {
                    const span =
                      c.variant === "hero-wide" || c.variant === "horizontal-wide"
                        ? "col-span-2"
                        : "";
                    const inner = (
                      <SectionCard
                        title={c.title}
                        desc={c.desc}
                        value={c.value}
                        hint={c.hint}

                        icon={c.icon}
                        variant={c.variant}
                        tone={c.tone}
                        badge={c.badge}
                        theme={theme}
                        imageUrl={
                          c.key === "explore" ? themeImages.explore || waterfallImg : undefined
                        }
                      />
                    );
                    return c.to?.kind === "link" ? (
                      <Link
                        key={c.key}
                        to="/g/$slug/explorar"
                        params={{ slug }}
                        className={`block h-full ${span}`}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        key={c.key}
                        data-demo-card={c.key}
                        onClick={() => {
                          if (c.to?.kind === "section") gotoSection(c.to.value);
                          else if (c.to?.kind === "dialog" && c.to.value === "locwifi")
                            setLocWifiOpen(true);
                          else if (c.to?.kind === "dialog")
                            setQuickDialog(c.to.value as "checkin" | "saida");

                        }}
                        className={`h-full w-full text-left ${span}`}
                      >
                        {inner}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Dica do dia IA + Bolha do Concierge + Pulso da cidade — camada
                  de engajamento que aparece só quando temos contexto útil. */}
              {accessRec && (
                <HomeIntelligence
                  propertyId={p.id as string}
                  slug={p.slug as string}
                  reservationCode={accessRec?.code ?? null}
                  city={(p.city as string | null) ?? null}
                  country={(p.country as string | null) ?? null}
                  lang={lang as "pt" | "en" | "es" | "fr"}
                  guestName={accessRec?.name ?? null}
                  checkinDate={accessRec?.checkinDate ?? null}
                  theme={theme}
                />
              )}

              {/* Feed "O que rola hoje" — notícias reais curadas por IA */}
              {accessRec && (
                <CityNewsFeed
                  slug={p.slug as string}
                  city={(p.city as string | null) ?? null}
                  country={(p.country as string | null) ?? null}
                  lang={lang as "pt" | "en" | "es" | "fr"}
                  theme={theme}
                />
              )}

              {faqCard && (
                <section className="px-4 md:px-10 lg:px-16 mt-3 relative z-10">
                  <button
                    type="button"
                    onClick={() => gotoSection("faq")}
                    className="w-full text-left"
                  >
                    <SectionCard
                      title={faqCard.title}
                      desc={faqCard.desc}
                      icon={faqCard.icon}
                      variant="horizontal-wide"
                      tone={faqCard.tone}
                      theme={theme}
                      footerStyle
                    />
                  </button>
                </section>
              )}

              <footer className="mt-10 px-6 text-center flex items-center justify-center gap-2.5">
                {p.brand_logo_url ? (
                  <img
                    src={p.brand_logo_url}
                    alt={p.brand_name ? `Logotipo ${p.brand_name}` : "Logotipo da hospedagem"}
                    loading="lazy"
                    className="h-5 w-auto object-contain opacity-80"
                  />
                ) : (
                  <GuideMark className="size-3.5 text-accent/70" />
                )}
                <p className="text-[10px] uppercase tracking-[0.3em] text-foreground/80 font-semibold">
                  {p.brand_name || "Seu concierge. Sua experiência."}
                </p>
              </footer>
            </motion.div>
          ) : (
            <motion.div
              key={section}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.26, ease: [0.4, 0, 0.2, 1] }}
            >
              <Tabs
                value={section}
                onValueChange={(v) => setSection(v as Section)}
                className="px-5 md:px-10 lg:px-16 pt-6 md:pt-10 lg:max-w-3xl lg:mx-auto"
              >
                <button
                  type="button"
                  onClick={() => gotoSection("home")}
                  aria-label="Voltar ao guia"
                  className="fixed left-3 md:left-6 top-1/2 -translate-y-1/2 z-30 grid place-items-center size-11 rounded-full bg-accent/15 backdrop-blur-md border border-accent/35 text-accent/85 shadow-md hover:text-accent hover:bg-accent/25 hover:scale-105 transition-all"
                >
                  <ArrowLeft className="size-5" strokeWidth={1.75} />
                </button>

                <TabsContent value="checkin" className="space-y-5">
                  <SectionTitle
                    eyebrow="Estadia"
                    title="Chegada"
                    intro="Tudo o que você precisa para chegar e se acomodar."
                  />

                  {(() => {
                    const hasHorario = !!p.checkin_time;
                    const hasChegada = !!(
                      p.address ||
                      p.maps_url ||
                      p.address_note ||
                      complementItems(p as never).length > 0 ||
                      p.checkin_instructions ||
                      (Array.isArray(p.checkin_media) && p.checkin_media.length > 0)
                    );
                    const gateMedia = Array.isArray(p.gate_media)
                      ? (p.gate_media as Array<{ url: string; type: "image" | "video" }>)
                      : [];
                    const lockMedia = Array.isArray(p.lock_media)
                      ? (p.lock_media as Array<{ url: string; type: "image" | "video" }>)
                      : [];
                    const gateCodeSet = !!((p as any).gate_code_set || p.gate_code);
                    const lockCodeSet = !!((p as any).lock_code_set || p.lock_code);
                    const hasGateExtras = !!(
                      gateCodeSet &&
                      (p.gate_instructions || p.gate_video_url || gateMedia.length > 0)
                    );
                    const hasLockExtras = !!(
                      lockCodeSet &&
                      (p.lock_instructions || p.lock_video_url || lockMedia.length > 0)
                    );
                    const hasAcesso = !!(
                      gateCodeSet ||
                      lockCodeSet ||
                      hasGateExtras ||
                      hasLockExtras
                    );
                    const hasWifi = !!p.wifi_ssid;
                    const hasRules = !!(p as Record<string, unknown>).house_rules;
                    if (!hasHorario && !hasChegada && !hasAcesso && !hasWifi && !hasRules) {
                      return (
                        <p className="text-sm text-muted-foreground">
                          Sem informações cadastradas.
                        </p>
                      );
                    }
                    const hasCoords = p.lat != null && p.lng != null;
                    // Prefer lat/lng-based search URL — reliable on any device and not blocked.
                    // Use a stored maps_url only when it's a share short link (maps.app.goo.gl / goo.gl/maps).
                    const safeStoredMapsUrl = safeHttpsHref(p.maps_url);
                    const isShortMaps =
                      typeof safeStoredMapsUrl === "string" &&
                      /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(safeStoredMapsUrl);
                    const mapsHref = hasCoords
                      ? `https://www.google.com/maps/search/?api=1&query=${p.lat}%2C${p.lng}`
                      : isShortMaps
                        ? safeStoredMapsUrl
                        : p.address
                          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`
                          : safeStoredMapsUrl;
                    // Uber Universal Link — abre o app com destino preenchido
                    const uberParams = new URLSearchParams();
                    uberParams.set("action", "setPickup");
                    uberParams.set("pickup", "my_location");
                    if (hasCoords) {
                      uberParams.set("dropoff[latitude]", String(p.lat));
                      uberParams.set("dropoff[longitude]", String(p.lng));
                    }
                    if (p.address) {
                      uberParams.set("dropoff[formatted_address]", String(p.address));
                      uberParams.set("dropoff[nickname]", String(p.address).slice(0, 60));
                    }
                    const uberUrl =
                      hasCoords || p.address
                        ? `https://m.uber.com/ul/?${uberParams.toString()}`
                        : null;
                    // 99 deep link — abre o app com destino preenchido
                    const noveNoveParams = new URLSearchParams();
                    noveNoveParams.set("deep_link_value", "open_ride_estimate");
                    if (hasCoords) {
                      noveNoveParams.set("dropoff_latitude", String(p.lat));
                      noveNoveParams.set("dropoff_longitude", String(p.lng));
                    }
                    if (p.address) {
                      noveNoveParams.set("dropoff_title", String(p.address));
                    }
                    const noveNoveUrl =
                      hasCoords || p.address
                        ? `https://99app.com/open/?${noveNoveParams.toString()}`
                        : null;

                    return (
                      <SubList>
                        {hasHorario &&
                          (() => {
                            const raw = String(p.checkin_time ?? "").trim();
                            const rawMax = String(p.checkin_time_max ?? "").trim();
                            const lower = raw.toLowerCase();
                            const fmt = (s: string) => {
                              const m = s.match(/^(\d{1,2}):(\d{2})/);
                              return m ? `${m[1].padStart(2, "0")}h${m[2]}` : s;
                            };
                            const isFlex = /flex/i.test(lower);
                            const isAgend = /agend/i.test(lower);
                            let summary: string;
                            if (isFlex) summary = "Check-In flexível";
                            else if (isAgend) summary = "Check-In sob agendamento";
                            else if (raw && rawMax) summary = `Entre ${fmt(raw)} e ${fmt(rawMax)}`;
                            else summary = `A partir de ${fmt(raw)}`;
                            return (
                              <SubItem
                                icon={<Clock className="size-[18px]" strokeWidth={1.6} />}
                                label="Horários de Check-In"
                                hint={summary}
                              >
                                {isFlex || isAgend ? (
                                  <div className="rounded-[0.3rem] border border-border/60 bg-background/40 px-4 py-3.5">
                                    <p className="text-[14px] text-foreground/80 leading-relaxed">
                                      {isFlex
                                        ? "A chegada pode ser feita em qualquer horário — combine com o anfitrião quando estiver a caminho."
                                        : "Combine seu horário de chegada diretamente com o anfitrião antes da viagem."}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="rounded-[0.3rem] border border-border/60 bg-background/40 overflow-hidden divide-y divide-border/40">
                                    <div className="flex items-center justify-between px-4 py-3">
                                      <span className="text-[13px] uppercase tracking-wide text-muted-foreground">
                                        A partir de
                                      </span>
                                      <span className="text-[15px] font-semibold tabular-nums text-foreground">
                                        {fmt(raw)}
                                      </span>
                                    </div>
                                    {rawMax && (
                                      <div className="flex items-center justify-between px-4 py-3">
                                        <span className="text-[13px] uppercase tracking-wide text-muted-foreground">
                                          Até
                                        </span>
                                        <span className="text-[15px] font-semibold tabular-nums text-foreground">
                                          {fmt(rawMax)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                                {p.checkin_note && (
                                  <div className="mt-3 rounded-[0.3rem] border border-accent/30 bg-accent/[0.06] px-4 py-3">
                                    <p className="text-[10px] uppercase tracking-[0.2em] text-accent/75 font-semibold mb-1.5">
                                      Observação
                                    </p>
                                    <p className="text-[14px] text-foreground/85 leading-relaxed whitespace-pre-line">
                                      <InlineTagText
                                        text={String(p.checkin_note)}
                                        onNavigate={navigateGuideTag}
                                        info={infoCtx}
                                      />
                                    </p>
                                  </div>
                                )}
                              </SubItem>
                            );
                          })()}

                        {hasChegada && (
                          <SubItem
                            icon={<MapPin className="size-[18px]" strokeWidth={1.6} />}
                            label="Localização"
                            hint={p.city || (p.address ? "Como chegar" : undefined)}
                          >
                            <div className="space-y-7">
                              {(() => {
                                // "Local dentro do prédio" (01/10/2026): sempre junto
                                // com as demais infos de localização, quando o
                                // anfitrião ligou "Condomínio?" e preencheu algo.
                                const items = complementItems(p as never);
                                if (items.length === 0) return null;
                                const icons = {
                                  apartment: Building2,
                                  floor: Layers,
                                  spots: Car,
                                  elevator: ArrowUpDown,
                                } as const;
                                const titles = {
                                  apartment: "Apartamento",
                                  floor: "Andar",
                                  spots: "Garagem",
                                  elevator: "Elevador",
                                } as const;
                                return (
                                  <div className="grid grid-cols-2 gap-2">
                                    {items.map((it) => {
                                      const Icon = icons[it.kind];
                                      return (
                                        <div
                                          key={it.kind}
                                          className="flex min-w-0 flex-col gap-1 rounded-[0.3rem] border border-border/60 bg-background/40 px-3 py-2.5"
                                        >
                                          <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">
                                            <Icon className="size-3 shrink-0" strokeWidth={2} />
                                            {titles[it.kind]}
                                          </span>
                                          <span className="break-words text-[14px] font-semibold text-foreground">
                                            {it.text}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()}
                              {p.address_note && (
                                <div className="space-y-3 text-[14px] leading-relaxed text-foreground/85 px-1">
                                  {String(p.address_note)
                                    .split(/\n\s*\n/)
                                    .map((para: string, i: number) => (
                                      <p key={i} className="whitespace-pre-line">
                                        <InlineTagText
                                          text={para}
                                          onNavigate={navigateGuideTag}
                                          info={infoCtx}
                                        />
                                      </p>
                                    ))}
                                </div>
                              )}
                              {(() => {
                                const garageHref = safeHttpsHref(p.garage_maps_url);
                                const hasAnyLink = !!(
                                  p.address ||
                                  p.maps_url ||
                                  garageHref ||
                                  uberUrl ||
                                  noveNoveUrl
                                );
                                if (!hasAnyLink) return null;
                                return (
                                  <div className="rounded-[0.3rem] bg-background/40 border border-border/60 overflow-hidden divide-y divide-border/40">
                                    {mapsHref && (
                                      <a
                                        href={mapsHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-3 px-3.5 py-3.5 hover:bg-card/40 active:bg-card/60 transition-colors"
                                      >
                                        <span className="size-8 rounded-[0.3rem] bg-accent/10 text-accent/75 grid place-items-center shrink-0">
                                          <MapPin className="size-[14px]" strokeWidth={1.75} />
                                        </span>
                                        <div className="flex-1 min-w-0 text-left">
                                          <p className="ds-card-title">
                                            {garageHref
                                              ? "Como chegar — Entrada principal"
                                              : "Abrir no Google Maps"}
                                          </p>
                                          {p.address && (
                                            <p className="text-[12px] text-muted-foreground truncate mt-1">
                                              {p.address}
                                            </p>
                                          )}
                                        </div>
                                        <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                                      </a>
                                    )}
                                    {garageHref && (
                                      <a
                                        href={garageHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-3 px-3.5 py-3.5 hover:bg-card/40 active:bg-card/60 transition-colors"
                                      >
                                        <span className="size-8 rounded-[0.3rem] bg-accent/10 text-accent/75 grid place-items-center shrink-0">
                                          <Car className="size-[14px]" strokeWidth={1.75} />
                                        </span>
                                        <div className="flex-1 min-w-0 text-left">
                                          <p className="ds-card-title">Como chegar — Garagem</p>
                                          <p className="text-[12px] text-muted-foreground mt-1">
                                            Entrada pelo acesso da garagem
                                          </p>
                                        </div>
                                        <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                                      </a>
                                    )}
                                    {uberUrl && (
                                      <a
                                        href={uberUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-3 px-3.5 py-3.5 hover:bg-card/40 active:bg-card/60 transition-colors"
                                      >
                                        <span className="size-8 rounded-[0.3rem] bg-foreground text-background grid place-items-center shrink-0">
                                          <Car className="size-[14px]" strokeWidth={1.75} />
                                        </span>
                                        <div className="flex-1 min-w-0 text-left">
                                          <p className="ds-card-title">Pedir Uber</p>
                                          <p className="text-[12px] text-muted-foreground mt-1">
                                            Corrida até o endereço
                                          </p>
                                        </div>
                                        <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                                      </a>
                                    )}
                                    {noveNoveUrl && (
                                      <a
                                        href={noveNoveUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-3 px-3.5 py-3.5 hover:bg-card/40 active:bg-card/60 transition-colors"
                                      >
                                        <span className="size-8 rounded-[0.3rem] bg-[#FFD400] text-black grid place-items-center shrink-0 font-bold text-[11px] tracking-tight">
                                          99
                                        </span>
                                        <div className="flex-1 min-w-0 text-left">
                                          <p className="ds-card-title">Pedir 99</p>
                                          <p className="text-[12px] text-muted-foreground mt-1">
                                            Corrida até o endereço
                                          </p>
                                        </div>
                                        <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                                      </a>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </SubItem>
                        )}

                        {(() => {
                          const hasCheckinSteps = !!(
                            p.checkin_instructions ||
                            (Array.isArray(p.checkin_media) && p.checkin_media.length > 0)
                          );
                          if (!hasCheckinSteps && !hasAcesso && !hasWifi) return null;
                          // Antes eram 3 cards separados no acordeão (Check-in, Senha de
                          // Acesso, Senha do Wi-Fi) — hóspede tinha que descobrir sozinho
                          // que "senha" ficava num card diferente do passo a passo. Agora
                          // é um card só, com abas internas: "Passo a passo" e "Senhas".
                          // O tour de primeiro acesso aponta exatamente pra esse fluxo:
                          // toque no card "Check-in" → toque na aba "Senhas".
                          const showTabs = hasCheckinSteps && (hasAcesso || hasWifi);
                          const defaultTab = hasCheckinSteps ? "passos" : "senhas";
                          const stepsContent = hasCheckinSteps && (
                            <Lockable locked={checkinLocked}>
                              <div className="space-y-4">
                                {p.checkin_instructions && (
                                  <div className="rounded-[0.3rem] border border-border/60 bg-background/40 px-4 py-4">
                                    <StepList
                                      text={expandInfoTags(
                                        String(p.checkin_instructions),
                                        p as never,
                                      )}
                                      dense
                                    />
                                  </div>
                                )}
                                {Array.isArray(p.checkin_media) && p.checkin_media.length > 0 && (
                                  <div className="grid grid-cols-2 gap-2">
                                    {(
                                      p.checkin_media as Array<{
                                        url: string;
                                        type: "image" | "video";
                                      }>
                                    ).map((m, i) => (
                                      <div
                                        key={i}
                                        className="rounded-[0.3rem] overflow-hidden border border-border bg-muted/40 aspect-square"
                                      >
                                        {m.type === "video" ? (
                                          <video
                                            src={m.url}
                                            className="size-full object-cover"
                                            controls
                                            playsInline
                                            preload="metadata"
                                          />
                                        ) : (
                                          <img
                                            src={m.url}
                                            alt={`Instruções de check-in da hospedagem${p.name ? ` ${p.name}` : ""} — foto ${i + 1}`}
                                            className="size-full object-cover"
                                            loading="lazy"
                                          />
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </Lockable>
                          );
                          const passwordsContent = (hasAcesso || hasWifi) && (
                            <div className="space-y-5">
                              {hasAcesso &&
                                (() => {
                                  const gateLabel =
                                    ((p.gate_label as string | null) || "Código do Portão").trim() ||
                                    "Código do Portão";
                                  const lockLabel =
                                    ((p.lock_label as string | null) || "Código da Porta").trim() ||
                                    "Código da Porta";
                                  return (
                                    <Lockable locked={checkinLocked}>
                                      <div className="space-y-4">
                                        {gateCodeSet && (
                                          <AccessBlock
                                            kind="gate"
                                            label={gateLabel}
                                            code={p.gate_code ?? ""}
                                            instructions={p.gate_instructions as string | null}
                                            videoUrl={p.gate_video_url as string | null}
                                            media={gateMedia}
                                            unlocked={unlocked}
                                            requestUnlock={requestUnlock}
                                            hasPin={hasAccessPin}
                                            onShown={() => markPasswordsSeen("gate")}
                                          />
                                        )}
                                        {lockCodeSet && (
                                          <AccessBlock
                                            kind="lock"
                                            label={lockLabel}
                                            code={p.lock_code ?? ""}
                                            instructions={p.lock_instructions as string | null}
                                            videoUrl={p.lock_video_url as string | null}
                                            media={lockMedia}
                                            unlocked={unlocked}
                                            requestUnlock={requestUnlock}
                                            hasPin={hasAccessPin}
                                            onShown={() => markPasswordsSeen("lock")}
                                          />
                                        )}
                                      </div>
                                    </Lockable>
                                  );
                                })()}
                              {hasWifi && (
                                <div className="rounded-[0.3rem] bg-background/50 border border-border/50 overflow-hidden divide-y divide-border/40">
                                  <div className="flex items-center gap-3 px-3.5 py-3">
                                    <div className="size-9 rounded-[0.3rem] bg-accent/10 text-accent/75 grid place-items-center shrink-0">
                                      <Wifi className="size-[18px]" strokeWidth={1.75} />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">
                                        Rede
                                      </p>
                                      <p className="text-[15px] font-semibold tracking-tight mt-0.5 break-all leading-snug">
                                        {p.wifi_ssid}
                                      </p>
                                    </div>
                                  </div>
                                  {((p as any).wifi_password_set || p.wifi_password) && (
                                    <Lockable locked={checkinLocked}>
                                      <GatedCopyCard
                                        icon={
                                          <KeyRound className="size-[18px]" strokeWidth={1.75} />
                                        }
                                        eyebrow="Senha"
                                        value={p.wifi_password ?? ""}
                                        unlocked={unlocked}
                                        requestUnlock={requestUnlock}
                                        hasPin={hasAccessPin}
                                      />
                                    </Lockable>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                          return (
                            <SubItem
                              icon={<LogIn className="size-[18px]" strokeWidth={1.6} />}
                              label="Check-in"
                              hint={
                                showTabs
                                  ? "Passo a passo e senhas de acesso"
                                  : hasCheckinSteps
                                    ? "Passo a passo da chegada"
                                    : "Senhas de acesso"
                              }
                              dataTour="checkin-card"
                            >
                              {showTabs ? (
                                <Tabs defaultValue={defaultTab}>
                                  {/* Duas opções apenas: grade de 2 colunas iguais
                                      (inline style vence o `ds-segmented`, que é
                                      pensado para barras longas e roláveis). */}
                                  <WindowTabsList className="mb-4">
                                    <TabsTrigger
                                      value="passos"
                                      className={WINDOW_TAB_TRIGGER}
                                    >
                                      Passo a passo
                                    </TabsTrigger>
                                    <TabsTrigger
                                      value="senhas"
                                      data-tour="senhas-tab"
                                      className={WINDOW_TAB_TRIGGER}
                                    >
                                      Senhas
                                    </TabsTrigger>
                                  </WindowTabsList>
                                  <TabsContent value="passos">{stepsContent}</TabsContent>
                                  <TabsContent value="senhas" data-tour="senhas-panel">
                                    {passwordsContent}
                                  </TabsContent>
                                </Tabs>
                              ) : hasCheckinSteps ? (
                                stepsContent
                              ) : (
                                <div data-tour="senhas-panel">{passwordsContent}</div>
                              )}
                            </SubItem>
                          );
                        })()}

                        {hasRules ? (
                          <SubItem
                            icon={<ListChecks className="size-[18px]" strokeWidth={1.6} />}
                            label="Proibido Neste Espaço"
                            hint="O que não é permitido durante a estadia"
                          >
                            <RulesGrid
                              text={expandInfoTags(
                                String((p as Record<string, unknown>).house_rules),
                                p as never,
                              )}
                            />
                          </SubItem>
                        ) : null}
                      </SubList>
                    );
                  })()}
                  <TaggedFaqs faqs={data.faqs} tag="chegada" />
                </TabsContent>

                <TabsContent value="saida" className="space-y-5">
                  <SectionTitle
                    eyebrow="Estadia"
                    title="Saída"
                    intro="Tudo o que você precisa para o check-out."
                  />

                  {(() => {
                    const hasHorarioOut = !!p.checkout_time;
                    const hasInstr = !!p.checkout_instructions;
                    if (!hasHorarioOut && !hasInstr) {
                      return (
                        <p className="text-sm text-muted-foreground">
                          Sem informações cadastradas.
                        </p>
                      );
                    }
                    return (
                      <SubList>
                        {hasHorarioOut &&
                          (() => {
                            const raw = String(p.checkout_time ?? "").trim();
                            const rawMin = String(p.checkout_time_min ?? "").trim();
                            const lower = raw.toLowerCase();
                            const fmt = (s: string) => {
                              const m = s.match(/^(\d{1,2}):(\d{2})/);
                              return m ? `${m[1].padStart(2, "0")}h${m[2]}` : s;
                            };
                            const isFlex = /flex/i.test(lower);
                            const isAgend = /agend/i.test(lower);
                            let summary: string;
                            if (isFlex) summary = "Check-out flexível";
                            else if (isAgend) summary = "Check-out sob agendamento";
                            else if (raw && rawMin) summary = `Entre ${fmt(rawMin)} e ${fmt(raw)}`;
                            else summary = `Até ${fmt(raw)}`;
                            return (
                              <SubItem
                                icon={<Clock className="size-[18px]" strokeWidth={1.6} />}
                                label="Horários de Check-Out"
                                hint={summary}
                              >
                                {isFlex || isAgend ? (
                                  <div className="rounded-[0.3rem] border border-border/60 bg-background/40 px-4 py-3.5">
                                    <p className="text-[14px] text-foreground/80 leading-relaxed">
                                      {isFlex
                                        ? "A saída pode ser feita em horário flexível — alinhe com o anfitrião."
                                        : "Combine seu horário de saída diretamente com o anfitrião."}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="rounded-[0.3rem] border border-border/60 bg-background/40 overflow-hidden divide-y divide-border/40">
                                    {rawMin && (
                                      <div className="flex items-center justify-between px-4 py-3">
                                        <span className="text-[13px] uppercase tracking-wide text-muted-foreground">
                                          A partir de
                                        </span>
                                        <span className="text-[15px] font-semibold tabular-nums text-foreground">
                                          {fmt(rawMin)}
                                        </span>
                                      </div>
                                    )}
                                    <div className="flex items-center justify-between px-4 py-3">
                                      <span className="text-[13px] uppercase tracking-wide text-muted-foreground">
                                        Até
                                      </span>
                                      <span className="text-[15px] font-semibold tabular-nums text-foreground">
                                        {fmt(raw)}
                                      </span>
                                    </div>
                                  </div>
                                )}
                                {p.checkout_note && (
                                  <div className="mt-3 px-1">
                                    <p className="text-[10px] uppercase tracking-[0.2em] text-accent/75 font-semibold mb-1.5">
                                      Observação
                                    </p>
                                    <p className="text-[14px] text-foreground/85 leading-relaxed whitespace-pre-line">
                                      <InlineTagText
                                        text={String(p.checkout_note)}
                                        onNavigate={navigateGuideTag}
                                        info={infoCtx}
                                      />
                                    </p>
                                  </div>
                                )}
                                {/* SELETOR DE HORÁRIO PREVISTO DE SAÍDA
                                    (pedido explícito, 24/09/2026, mockup
                                    aprovado) — só quando a janela é fixa
                                    (não flexível/sob agendamento) e o
                                    hóspede já concluiu o acesso. */}
                                {!isFlex && !isAgend && accessRec?.checkoutDate && (
                                  <div className="mt-4 border-t border-border/40 pt-4">
                                    <PredictedTimeCard
                                      kind="checkout"
                                      slug={slug}
                                      guestName={accessRec.name ?? "hóspede"}
                                      reservationCode={accessRec.code ?? null}
                                      confirmedDate={accessRec.checkoutDate ?? ""}
                                      otherConfirmedDate={accessRec.checkinDate ?? null}
                                      standardTime={raw || null}
                                      standardTimeMax={rawMin || null}
                                    />
                                  </div>
                                )}
                              </SubItem>
                            );
                          })()}

                        {hasInstr && (
                          <SubItem
                            icon={<LogOut className="size-[18px]" strokeWidth={1.6} />}
                            label="Check-out"
                            hint="Passo a passo da saída"
                          >
                            <div className="rounded-[0.3rem] border border-border/60 bg-background/40 px-4 py-4">
                              <StepList
                                text={expandInfoTags(
                                  String(p.checkout_instructions ?? ""),
                                  p as never,
                                )}
                                dense
                              />
                            </div>
                          </SubItem>
                        )}
                      </SubList>
                    );
                  })()}
                  <TaggedFaqs faqs={data.faqs} tag="saida" />
                </TabsContent>

                <TabsContent value="wifi" className="space-y-4">
                  <SectionTitle
                    eyebrow="Conexão"
                    title="Wi-Fi"
                    intro="Conecte-se à rede da casa."
                  />
                  {p.wifi_ssid ? (
                    <>
                      <CopyCard
                        icon={<Wifi className="size-5" strokeWidth={1.75} />}
                        eyebrow="Rede"
                        label="Toque para copiar"
                        value={p.wifi_ssid}
                      />
                      {p.wifi_password && (
                        <CopyCard
                          icon={<KeyRound className="size-5" strokeWidth={1.75} />}
                          eyebrow="Senha"
                          label="Toque para copiar"
                          value={p.wifi_password}
                        />
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Sem informações de Wi-Fi.</p>
                  )}
                </TabsContent>

                <TabsContent value="residencia" className="space-y-5">
                  <SectionTitle
                    title="A Residência"
                    intro="Manual e detalhes da casa — toque em um item para saber mais."
                  />
                  {houseManual.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem informações adicionais.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {houseManual.map((m: any) => (
                        <ResidenciaCard key={m.id} item={m} />
                      ))}
                    </div>
                  )}
                  <TaggedFaqs faqs={data.faqs} tag="residencia" />
                </TabsContent>

                <TabsContent value="regras" className="space-y-4">
                  <SectionTitle
                    eyebrow="Combinados"
                    title="Regras"
                    intro="Para uma boa convivência."
                  />
                  {rules.length === 0 && data.checkout.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem regras cadastradas.</p>
                  ) : (
                    <>
                      {rules.length > 0 && (
                        <Accordion type="single" collapsible className="space-y-2">
                          {rules.map((m: any) => (
                            <AccordionItem
                              key={m.id}
                              value={m.id}
                              className="border border-border rounded-[0.3rem] px-4"
                            >
                              <AccordionTrigger className="text-sm font-medium">
                                {m.title}
                              </AccordionTrigger>
                              <AccordionContent>
                                {m.description && (
                                  <p className="text-sm text-muted-foreground mb-2">
                                    {m.description}
                                  </p>
                                )}
                                {m.body && (
                                  <p className="text-sm whitespace-pre-line leading-relaxed">
                                    {m.body}
                                  </p>
                                )}
                              </AccordionContent>
                            </AccordionItem>
                          ))}
                        </Accordion>
                      )}
                      {data.checkout.length > 0 && (
                        <>
                          <div className="mt-6 mb-3 flex items-center gap-2">
                            <ListChecks className="size-4 text-muted-foreground" />
                            <h3 className="ds-eyebrow text-muted-foreground">Antes de sair</h3>
                          </div>
                          <ul className="space-y-2">
                            {data.checkout.map((c: any) => (
                              <li
                                key={c.id}
                                className="flex items-start gap-3 bg-card border border-border rounded-[0.3rem] p-3 text-sm"
                              >
                                <Check className="size-4 mt-0.5 text-accent/75 shrink-0" />
                                <span>{c.label}</span>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="faq" className="space-y-6">
                  <SectionTitle title="Dúvidas & Contatos" />
                  {data.faqs.length > 0 && (
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <HelpCircle className="size-4 text-muted-foreground" />
                        <h3 className="ds-eyebrow text-muted-foreground">Perguntas frequentes</h3>
                      </div>
                      <Accordion type="single" collapsible className="space-y-1.5">
                        {data.faqs.map((f: any, idx: number) => {
                          const anchor = `faq-${slugForTag(String(f.question ?? ""))}`;
                          return (
                            <AccordionItem
                              key={f.id}
                              id={anchor}
                              value={f.id}
                              className="border border-border/70 rounded-[0.3rem] px-3.5 bg-card/30 hover:bg-card/60 transition-colors data-[state=open]:bg-card data-[state=open]:border-accent/40 scroll-mt-24"
                            >
                              <AccordionTrigger className="text-left hover:no-underline py-2.5 gap-3">
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <span className="text-[10px] font-mono text-accent/70 tabular-nums tracking-wider shrink-0">
                                    {String(idx + 1).padStart(2, "0")}
                                  </span>
                                  <span className="ds-card-title truncate">{f.question}</span>
                                </span>
                              </AccordionTrigger>
                              <AccordionContent className="text-[13.5px] leading-relaxed whitespace-pre-line text-foreground/80 pl-6 pr-1 pb-3.5 max-w-prose">
                                <InlineTagText
                                  text={String(f.answer ?? "")}
                                  onNavigate={(k, pp) => navigateGuideTag(k, pp)}
                                  info={{
                                    snapshot: p as never,
                                    unlocked,
                                    hasAccessPin,
                                    checkinLocked,
                                    onRequestUnlock: () => requestUnlock(),
                                  }}
                                />
                              </AccordionContent>
                            </AccordionItem>
                          );
                        })}
                      </Accordion>
                    </div>
                  )}
                  {data.emergency.length > 0 && (
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <LifeBuoy className="size-4 text-muted-foreground" />
                        <h3 className="ds-eyebrow text-muted-foreground">Emergências</h3>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {data.emergency.map((e: any) => (
                          <a
                            key={e.id}
                            href={`tel:${e.number}`}
                            className="flex items-center gap-3 bg-card border border-border rounded-[0.3rem] p-3 active:scale-[0.98] transition-transform hover:border-accent/50"
                          >
                            <span className="size-10 rounded-full bg-accent/10 text-accent/75 grid place-items-center shrink-0">
                              <Phone className="size-[18px]" strokeWidth={1.75} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{e.label}</p>
                              <p className="text-[13px] text-muted-foreground font-mono tracking-wider">
                                {e.number}
                              </p>
                            </div>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  {(p.host_name || p.host_phone) && (
                    <div>
                      <div className="mb-2.5 flex items-center gap-2">
                        <UserRound className="size-3.5 text-muted-foreground" />
                        <h3 className="text-[10px] uppercase tracking-[0.2em] font-semibold text-muted-foreground">
                          Anfitrião
                        </h3>
                      </div>
                      <div className="flex items-center gap-3 rounded-[0.3rem] border border-border/70 bg-card/40 p-3">
                        <div className="size-10 rounded-full bg-accent/10 text-accent/75 grid place-items-center text-sm font-semibold shrink-0">
                          {(p.host_name as string | undefined)
                            ?.trim()
                            ?.charAt(0)
                            ?.toUpperCase() ?? <UserRound className="size-4" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          {p.host_name && <p className="ds-card-title truncate">{p.host_name}</p>}
                          {p.host_phone && (
                            <p className="text-[11.5px] text-muted-foreground font-mono tracking-wider mt-0.5 truncate">
                              {p.host_phone}
                            </p>
                          )}
                        </div>
                        {p.host_phone && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`tel:${p.host_phone}`}
                              aria-label="Ligar"
                              className="grid size-9 place-items-center rounded-full bg-foreground text-background hover:brightness-110 transition"
                            >
                              <Phone className="size-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/${toWhatsappNumber(String(p.host_phone), (p as { country?: string | null }).country ?? "BR")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="WhatsApp"
                              className="grid size-9 place-items-center rounded-full border border-border bg-background/60 hover:border-accent/50 transition"
                            >
                              <MessageCircle className="size-3.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {!p.host_name &&
                    !p.host_phone &&
                    data.emergency.length === 0 &&
                    data.faqs.length === 0 && (
                      <p className="text-sm text-muted-foreground">Sem informações de suporte.</p>
                    )}
                </TabsContent>
              </Tabs>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {mainStayBarVisible && <StayActionBarSpacer />}
      {mainStayBarVisible && stayBarKind && (
        <StayActionBar
          kind={stayBarKind}
          phase={stayBarPhase}
          theme={theme === "light" ? "light" : "dark"}
          undoMs={stayBar ? Math.max(0, stayBar.until - Date.now()) : undefined}
          locked={!!checkinLockReason}
          lockedReason={checkinLockReason ?? undefined}
          onTap={() => {
            if (checkinLockReason && hostStatus.cleaningBlocked) {
              toast.error(checkinLockReason);
              return;
            }
            void markStay(stayBarKind);
          }}
          onUndo={() => void undoStay()}
          aboveNav={guideNavItems.length > 1}
        />
      )}
      {(() => {
        const items: Array<{
          key: import("@/components/guide/BottomNav").BottomNavKey;
          label: string;
        }> = [{ key: "home", label: "Início" }];
        if (hasCheckinData && !checkoutConcluded) items.push({ key: "checkin", label: "Chegada" });
        if (hasSaidaData && !checkoutConcluded) items.push({ key: "saida", label: "Saída" });
        if (hasResidencia) items.push({ key: "residencia", label: "Residência" });
        if (hasExplore) items.push({ key: "explore", label: "Explorar" });
        if (items.length <= 1) return null;
        const active: import("@/components/guide/BottomNav").BottomNavKey =
          section === "home"
            ? "home"
            : (section as import("@/components/guide/BottomNav").BottomNavKey);
        return (
          <BottomNav
            theme={theme}
            active={active}
            items={items}
            onSelect={(k: BottomNavKey) => {
              if (k === "home") {
                setSection("home");
                window.scrollTo({ top: 0, behavior: "smooth" });
                return;
              }
              if (k === "explore") {
                window.location.href = `/g/${slug}/explorar${typeof window !== "undefined" ? window.location.search : ""}`;
                return;
              }
              gotoSection(k as Section);
            }}
          />
        );
      })()}
      {!needsGate && data.aiEnabled ? (
        <GuideAiChat
          slug={slug}
          propertyName={heroParts.title}
          guestName={accessRec?.name ?? null}
          checkinDate={accessRec?.checkinDate ?? null}
          checkoutDate={accessRec?.checkoutDate ?? null}
          suppressNudge={tourActive || pinDialog.open || locWifiOpen || checkoutTipOpen}
          bottomLift={mainStayBarVisible ? STAY_BAR_HEIGHT : 0}
        />
      ) : null}
      <PinDialog
        open={pinDialog.open}
        slug={slug}
        onOpenChange={(o) => setPinDialog((s) => ({ ...s, open: o }))}
        onSuccess={(codes) => {
          setUnlocked(true);
          if (codes) setRevealedCodes(codes);
          // Guia com código de reserva E PIN: o PIN só libera a visualização;
          // as senhas vêm com a prova da reserva (ver `revealCodes` acima).
          const reservationCode = accessRec?.code?.trim();
          if (codesNeedReservation && reservationCode && reservationCode.length >= 4) {
            revealCodes({ data: { slug, property_id: p.id, code: reservationCode } })
              .then((r) => {
                if (r?.ok) {
                  setRevealedCodes({
                    wifi_password: r.wifi_password,
                    lock_code: r.lock_code,
                    gate_code: r.gate_code,
                  });
                }
              })
              .catch(() => { /* silent — guide access code validation is best-effort */ });
          }
          const cb = pinDialog.cb;
          setPinDialog({ open: false, cb: null });
          cb?.();
        }}
      />
      <LocWifiDialog
        open={locWifiOpen}
        onOpenChange={setLocWifiOpen}
        address={(p.address as string | null) ?? null}
        addressNote={(p.address_note as string | null) ?? null}
        mapsUrl={safeHttpsHref(p.maps_url as string | null)}
        wifiSsid={(p.wifi_ssid as string | null) ?? null}
        wifiPassword={(p.wifi_password as string | null) ?? null}
        wifiPasswordSet={!!(p as any).wifi_password_set}
        unlocked={unlocked}
        onRequestUnlock={() => requestUnlock()}
      />
      {/* CONFIRMAÇÃO DE CHECK-IN FORA DO HORÁRIO (08/10/2026) — janela de
          confirmação PADRÃO do sistema (mesmo painel, título, texto e botões de
          36px das demais confirmações). NÃO = fecha e volta; SIM = confirma. */}
      <AlertDialog open={earlyCheckinOpen} onOpenChange={setEarlyCheckinOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Check-in Fora do Horário</AlertDialogTitle>
            <AlertDialogDescription>
              Seu check-in está fora do horário permitido. Confirma mesmo assim que já acessou o imóvel?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>NÃO</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setEarlyCheckinOpen(false);
                void markStay("checkin", { skipEarlyAsk: true });
              }}
            >
              SIM
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* INSTRUÇÕES DE CHECK-OUT QUE ABREM SOZINHAS (mockup aprovado,
          24/09/2026): à 00:00 do dia da saída, no fuso do imóvel, ou na 1ª
          vez que o hóspede abrir o guia depois disso — uma vez só por
          reserva. Também abre pelo link "Ver instruções de saída" da faixa. */}
      <Dialog open={checkoutTipOpen} onOpenChange={setCheckoutTipOpen}>
        <DialogContent className="max-w-[400px] gap-0 overflow-hidden rounded-[0.3rem] border-orange-400/30 p-0">
          <div className="flex items-start gap-3 px-4 pb-3 pt-[18px] pr-12">
            <span className="grid size-10 shrink-0 place-items-center rounded-[0.3rem] bg-orange-500/15 text-orange-500 dark:text-orange-400">
              <LogOut className="size-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600 dark:text-orange-300">
                Hoje é dia de check-out
              </p>
              <DialogTitle className="mt-0.5 font-display text-[20px] font-bold leading-tight tracking-tight">
                {(() => {
                  const t = p.checkout_time ? String(p.checkout_time).match(/^(\d{1,2}):(\d{2})/) : null;
                  return t
                    ? `Saída até ${t[1].padStart(2, "0")}h${t[2] !== "00" ? t[2] : ""}`
                    : "Seu último dia por aqui";
                })()}
              </DialogTitle>
              <DialogDescription className="sr-only">Instruções de saída da residência</DialogDescription>
            </div>
          </div>
          <div className="sg-elegant-scroll max-h-[45dvh] overflow-y-auto px-4 pb-2">
            {p.checkout_instructions ? (
              <>
                <p className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">
                  Antes de sair
                </p>
                <StepList
                  text={expandInfoTags(String(p.checkout_instructions), p as never)}
                  dense
                  compact
                  tone="orange"
                />
              </>
            ) : p.checkout_note ? (
              <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground/85">
                <InlineTagText
                  text={String(p.checkout_note)}
                  onNavigate={navigateGuideTag}
                  info={infoCtx}
                />
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5 px-4 pb-4 pt-3">
            {!hostStatus.checkoutDone && (
              <button
                type="button"
                onClick={() => {
                  setCheckoutTipOpen(false);
                  void markStay("checkout");
                }}
                className="flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[0.3rem] bg-gradient-to-r from-orange-400 to-orange-500 text-[15px] font-extrabold text-white shadow-[0_12px_30px_-10px_rgba(249,115,22,0.7)] transition-all active:scale-[0.99]"
              >
                <LogOut className="size-5 shrink-0" strokeWidth={2.2} />
                Já saí do Airbnb!
              </button>
            )}
            <button
              type="button"
              onClick={() => setCheckoutTipOpen(false)}
              className="h-10 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              Ver depois
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Janela rápida de Chegada/Saída — estrutura já programada; o layout
          interno definitivo será definido em seguida. Por enquanto mostra o
          resumo real e leva para a seção completa. */}
      <Dialog open={!!quickDialog} onOpenChange={(o) => !o && setQuickDialog(null)}>
        <DialogContent className="max-w-[400px] overflow-hidden rounded-[1.4rem] p-0">
          <div className="px-6 pb-6 pt-8 text-center">
            <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-accent/12 text-accent ring-1 ring-accent/25">
              {quickDialog === "saida" ? (
                <LogOut className="size-7" strokeWidth={1.9} />
              ) : (
                <KeyRound className="size-7" strokeWidth={1.9} />
              )}
            </div>
            <DialogTitle className="font-display text-[22px] font-semibold leading-[1.5] tracking-tight">
              {quickDialog === "saida" ? "Saída" : "Chegada"}
            </DialogTitle>
            <DialogDescription className="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
              {quickDialog === "saida" ? saidaDesc : checkinDesc}
            </DialogDescription>
          </div>
          <div className="px-6 pb-8">
            <button
              type="button"
              onClick={() => {
                const s = quickDialog;
                setQuickDialog(null);
                if (s) gotoSection(s);
              }}
              className="w-full rounded-xl bg-foreground py-3 text-[13.5px] font-semibold text-background transition-transform active:scale-95"
            >
              Ver tudo
            </button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
    </GuideTagCtx.Provider>
  );
}

function LocWifiDialog({
  open,
  onOpenChange,
  address,
  addressNote,
  mapsUrl,
  wifiSsid,
  wifiPassword,
  wifiPasswordSet,
  unlocked,
  onRequestUnlock,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  address: string | null;
  addressNote: string | null;
  mapsUrl: string | null;
  wifiSsid: string | null;
  wifiPassword: string | null;
  wifiPasswordSet: boolean;
  unlocked: boolean;
  onRequestUnlock: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
    } catch (err) {
      /* silent — denied clipboard access leaves text visible for manual copy */
      console.warn("[guia:clipboard]", err);
    }
  }
  const hasLoc = !!(address || mapsUrl);
  const hasWifi = !!(wifiSsid || wifiPassword || wifiPasswordSet);
  const showWifiPass = unlocked && wifiPassword;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[400px] overflow-hidden rounded-[1.4rem] p-0">
        <div className="px-6 pb-6 pt-8 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-success/15 text-success ring-1 ring-success/25">
            <Wifi className="size-7" strokeWidth={1.9} />
          </div>
          <DialogTitle className="font-display text-[22px] font-semibold leading-[1.5] tracking-tight">
            Localização & Wi-Fi
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
            Onde estamos e como se conectar.
          </DialogDescription>
        </div>
        <div className="sg-elegant-scroll max-h-[62vh] space-y-6 overflow-y-auto px-6 pb-8">
          {hasLoc && (
            <section className="rounded-2xl border border-border/50 bg-muted/25 p-5">
              {address && (
                <p className="whitespace-pre-line text-[14px] leading-relaxed text-foreground/90">
                  {address}
                </p>
              )}
              {addressNote && (
                <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-muted-foreground">
                  {addressNote}
                </p>
              )}
              <div className="mt-4 flex gap-3">
                {address && (
                  <button
                    type="button"
                    onClick={() => copy("address", address)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-foreground py-3 text-[13.5px] font-semibold text-background transition-transform active:scale-95"
                  >
                    {copied === "address" ? <Check className="size-4" strokeWidth={2.4} /> : null}
                    {copied === "address" ? "Copiado" : "Copiar"}
                  </button>
                )}
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir no Maps"
                    className={`grid place-items-center rounded-xl bg-foreground/10 px-4 text-foreground transition-transform active:scale-95 ${address ? "" : "flex-1 gap-2 py-3 text-[13.5px] font-semibold"}`}
                  >
                    <MapPin className="size-5" strokeWidth={2} />
                    {!address && <span>Abrir no Maps</span>}
                  </a>
                )}
              </div>
            </section>
          )}
          {hasWifi && (
            <section className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <Wifi className="size-4 text-muted-foreground" strokeWidth={2} />
                <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                  Wi-Fi
                </span>
              </div>
              <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/50 bg-muted/25">
                {wifiSsid && (
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Rede
                      </p>
                      <p className="truncate font-mono text-[16px] tracking-wide">{wifiSsid}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copy("ssid", wifiSsid)}
                      aria-label="Copiar rede"
                      className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/8 text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {copied === "ssid" ? (
                        <Check className="size-[18px]" />
                      ) : (
                        <Copy className="size-[18px]" />
                      )}
                    </button>
                  </div>
                )}
                {(wifiPasswordSet || wifiPassword) && (
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Senha
                      </p>
                      {showWifiPass ? (
                        <p className="truncate font-mono text-[16px] font-bold tracking-[0.14em]">
                          {wifiPassword}
                        </p>
                      ) : (
                        <p className="font-mono text-[16px] tracking-[0.3em] text-foreground/50">
                          ••••••••
                        </p>
                      )}
                    </div>
                    {showWifiPass ? (
                      <button
                        type="button"
                        onClick={() => copy("pass", wifiPassword!)}
                        aria-label="Copiar senha"
                        className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/8 text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {copied === "pass" ? (
                          <Check className="size-[18px]" />
                        ) : (
                          <Copy className="size-[18px]" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onRequestUnlock}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[12.5px] font-bold text-background hover:opacity-90"
                      >
                        <Eye className="size-3.5" strokeWidth={2.4} />
                        Ver
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}


function residenciaIcon(title: string): React.ReactNode {
  const t = title.toLowerCase();
  if (/cozinha|fog(ã|a)o|forno|micro|panela/.test(t))
    return <UtensilsCrossed className="size-5" strokeWidth={1.5} />;
  if (/geladeira|freezer/.test(t)) return <Refrigerator className="size-5" strokeWidth={1.5} />;
  if (/ar[\s-]?cond|climati|ventil|aquece/.test(t))
    return <Wind className="size-5" strokeWidth={1.5} />;
  if (/tv|televis|streaming|netflix|controle/.test(t))
    return <Tv className="size-5" strokeWidth={1.5} />;
  if (/chuveiro|banheir|toalha/.test(t)) return <ShowerHead className="size-5" strokeWidth={1.5} />;
  if (/banhei/.test(t)) return <Bath className="size-5" strokeWidth={1.5} />;
  if (/pet|cachorro|gato|animal/.test(t)) return <PawPrint className="size-5" strokeWidth={1.5} />;
  if (/lavanderia|m(á|a)quina|lavar|rouparia|secad/.test(t))
    return <WashingMachine className="size-5" strokeWidth={1.5} />;
  if (/piscina|hidro|jacuzzi|spa/.test(t)) return <Waves className="size-5" strokeWidth={1.5} />;
  if (/churras|grill|fog(ã|a)o a lenha/.test(t))
    return <Flame className="size-5" strokeWidth={1.5} />;
  if (/luz|iluminaç|l(â|a)mpada|interruptor/.test(t))
    return <Lightbulb className="size-5" strokeWidth={1.5} />;
  if (/lixo|reciclag|coleta/.test(t)) return <Trash2 className="size-5" strokeWidth={1.5} />;
  if (/cama|quarto|colch(ã|a)o|len(ç|c)ol/.test(t))
    return <BedDouble className="size-5" strokeWidth={1.5} />;
  return <Home className="size-5" strokeWidth={1.5} />;
}

function ResidenciaCard({
  item,
}: {
  item: { id: string; title: string; description?: string | null; body?: string | null };
}) {
  const [open, setOpen] = useRestorableState("g.$slug.index:ResidenciaCard:open", false, { perInstance: true });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative text-left bg-card border border-border rounded-[0.3rem] p-4 hover:border-accent/50 hover:shadow-[0_8px_24px_-12px_oklch(from_var(--accent)_l_c_h/0.5)] active:scale-[0.98] transition-all min-h-[120px] flex flex-col gap-3"
      >
        <span className="grid size-10 place-items-center rounded-[0.3rem] bg-accent/10 text-accent/75 group-hover:bg-accent/15 transition-colors">
          {residenciaIcon(item.title)}
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="font-serif text-[15px] leading-snug text-foreground line-clamp-2">
            {item.title}
          </h3>
          {item.description && (
            <p className="text-[11.5px] text-muted-foreground mt-1 line-clamp-2 leading-snug">
              {item.description}
            </p>
          )}
        </div>
        <ChevronRight className="absolute top-3 right-3 size-4 text-muted-foreground/60 group-hover:text-accent/75 transition-colors" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3 text-left">
              <span className="grid size-10 place-items-center rounded-[0.3rem] bg-accent/10 text-accent/75 shrink-0">
                {residenciaIcon(item.title)}
              </span>
              <DialogTitle className="font-serif text-xl leading-tight">{item.title}</DialogTitle>
              <DialogDescription className="sr-only">{item.description || item.title}</DialogDescription>
            </div>
          </DialogHeader>
          <div className="space-y-3 mt-1">
            {item.description && (
              <p className="text-[13.5px] text-muted-foreground leading-relaxed">
                {item.description}
              </p>
            )}
            {item.body && (
              <div className="text-[14px] leading-relaxed whitespace-pre-line text-foreground/90">
                {item.body}
              </div>
            )}
            {!item.description && !item.body && (
              <p className="text-sm text-muted-foreground">Sem detalhes adicionais.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function cleanGuideTitle(name?: string, city?: string) {
  return (
    String(name ?? "")
      .replace(/^Entrada\/Saída\s+da\s+/i, "")
      .replace(
        city
          ? new RegExp(`\\s+em\\s+${String(city).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")
          : /\s+em\s+[^,]+$/i,
        "",
      )
      .trim() || String(name ?? "Guia")
  );
}

function splitGuideHeroTitle(name?: string, tagline?: string | null) {
  const cleanName = String(name ?? "Guia").trim() || "Guia";
  const cleanTagline = String(tagline ?? "").trim();
  const proximity = cleanName.match(/\b(?:pr[oó]x\.?|perto|pr[oó]ximo(?:a)?|ao lado)\b[\s\S]*$/i);
  if (proximity?.index && proximity.index > 0) {
    const title = cleanName.slice(0, proximity.index).trim() || cleanName;
    const derivedTagline = cleanName.slice(proximity.index).trim();
    return { title, tagline: derivedTagline };
  }
  if (!cleanTagline) return { title: cleanName, tagline: null as string | null };
  const escaped = cleanTagline.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\s*${escaped}\\s*$`, "i");
  const title = cleanName.replace(re, "").trim() || cleanName;
  return { title, tagline: cleanTagline };
}

function GuideMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className} fill="none">
      <path
        d="M16 3v7.5M16 21.5V29M3 16h7.5M21.5 16H29"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M16 10.5c0 3.04-2.46 5.5-5.5 5.5 3.04 0 5.5 2.46 5.5 5.5 0-3.04 2.46-5.5 5.5-5.5-3.04 0-5.5-2.46-5.5-5.5Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeroCompact({
  name,
  tagline,
  city,
  photos: rawPhotos,
  theme,
  onToggleTheme,
  brandName,
  brandLogoUrl,
}: {
  name: string;
  tagline?: string | null;
  city?: string;
  photos: string[];
  theme: "dark" | "light";
  onToggleTheme: () => void;
  lang: string;
  onToggleLang: () => void;
  brandName?: string | null;
  brandLogoUrl?: string | null;
}) {
  const [idx, setIdx] = useState(0);
  // Foto que não carrega sai do carrossel (nunca mostra ícone quebrado).
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const photos = rawPhotos.filter((p) => !broken.has(p));
  const markBroken = (src: string) =>
    setBroken((b) => {
      if (b.has(src)) return b;
      const n = new Set(b);
      n.add(src);
      return n;
    });
  const touchStartX = useRef<number | null>(null);
  const total = photos.length;
  const hasMany = total > 1;
  const isDark = theme === "dark";

  function go(dir: number) {
    if (!hasMany) return;
    setIdx((i) => (i + dir + total) % total);
  }
  function onTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  }

  // Marca fixa do produto: ConciergeIA (mesma logomarca da landing/painel).
  // A logo específica do anfitrião fica no rodapé, não no topo.
  return (
    <section className="relative px-4 md:px-10 lg:px-16 pt-4 pb-3 md:pt-6 md:pb-5">
      <header className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <img src={conciergeLogo} alt="ConciergeIA" className="size-6 object-contain shrink-0" />
          <span
            className={`font-display font-bold text-[13.5px] tracking-tight truncate ${isDark ? "text-white" : "text-foreground"}`}
          >
            ConciergeIA
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {city && (
            <span
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[9.5px] uppercase tracking-[0.12em] font-black ${
                isDark
                  ? "border-white/10 bg-white/[0.035] text-white/88"
                  : "border-slate-900/[0.055] bg-white/44 text-slate-950/82"
              }`}
            >
              <span className="relative flex size-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
                <span className="relative inline-flex rounded-full size-1.5 bg-success" />
              </span>
              {city}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Tema claro" : "Tema escuro"}
            className={`grid size-9 place-items-center rounded-full border transition ${
              isDark
                ? "border-white/10 bg-white/[0.045] text-white/86 hover:bg-white/10"
                : "border-slate-900/[0.055] bg-white/55 text-slate-950/78 hover:bg-white/80"
            }`}
          >
            {theme === "dark" ? (
              <Sun className="size-3.5" strokeWidth={1.8} />
            ) : (
              <Moon className="size-3.5" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </header>

      <div
        className={`relative mt-4 md:mt-5 overflow-hidden rounded-[0.3rem] border ${
          isDark
            ? "border-white/8 shadow-[0_20px_58px_-28px_rgba(0,0,0,0.9)]"
            : "border-slate-900/[0.04] shadow-[0_22px_58px_-34px_rgba(49,36,96,0.32)]"
        }`}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* ALTURA DO TOPO: -35% (pedido explícito, 11/09/2026 — "encurte em 35%
            a altura da imagem do topo do guia a fim de economizar espaço").
            282 → 183 no celular, 350 → 228 no computador. A foto continua
            ambientando; o que ela deixou de fazer é empurrar para baixo da
            dobra a barra de senhas e o aviso de check-out, que é o que o
            hóspede realmente abre o guia para ver. */}
        <div className="relative h-[183px] md:h-[228px] w-full">
          {photos.map((src, i) => (
            <img
              key={`${src}-${i}`}
              src={src}
              alt=""
              onError={() => markBroken(src)}
              className={`absolute inset-0 size-full object-cover object-center transition-opacity duration-700 ${
                i === idx ? "opacity-100" : "opacity-0"
              }`}
            />
          ))}
          {photos.length === 0 && (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-violet-950 to-pink-950" />
          )}
          <div
            className={`absolute inset-0 ${
              isDark
                ? "bg-[linear-gradient(90deg,rgba(5,6,18,0.74)_0%,rgba(5,6,18,0.34)_47%,rgba(5,6,18,0.05)_100%)]"
                : "bg-[linear-gradient(90deg,rgba(255,255,255,0.42)_0%,rgba(255,255,255,0.18)_45%,rgba(255,255,255,0)_100%)]"
            }`}
          />
          <div
            className={`absolute inset-x-0 bottom-0 h-[62%] ${
              isDark
                ? "bg-[linear-gradient(0deg,rgba(5,6,18,0.82),rgba(5,6,18,0.22),transparent)]"
                : "bg-[linear-gradient(to_top,rgba(255,255,255,0.86)_0%,rgba(255,255,255,0.72)_22%,rgba(255,255,255,0.44)_50%,rgba(255,255,255,0.18)_75%,rgba(255,255,255,0)_100%)]"
            }`}
          />
          {/* pink corner blob removed for a cleaner hero */}

          <div className="absolute inset-0 flex flex-col justify-end p-5 pb-6 md:p-8">
            <h1
              className={`text-[26px] md:text-[34px] leading-[1.06] tracking-[-0.01em] max-w-[300px] md:max-w-[460px] font-black line-clamp-2 text-foreground`}
              title={tagline ? `${name} ${tagline}` : name}
            >
              {name}
              {tagline ? <span className="opacity-90"> {tagline}</span> : null}
            </h1>
            <p
              className={`relative z-10 mt-2.5 max-w-[260px] text-[12.5px] md:text-[13.5px] leading-[1.45] ${isDark ? "text-white/72" : "text-slate-950/76"}`}
            >
              Tudo o que você precisa para uma estadia incrível.
            </p>
          </div>

          {hasMany && (
            <div className="absolute bottom-3 right-3 z-10 flex gap-1.5">
              {photos.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Ir para foto ${i + 1}`}
                  className={`h-1 rounded-full transition-all ${
                    i === idx
                      ? "w-6 bg-white shadow-[0_0_8px_rgba(255,255,255,0.7)]"
                      : "w-1 bg-white/50 hover:bg-white/80"
                  }`}
                />
              ))}
            </div>
          )}

          {hasMany && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Foto anterior"
                className="hidden md:grid absolute left-3 top-1/2 -translate-y-1/2 z-10 size-8 place-items-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
              >
                <ArrowLeft className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Próxima foto"
                className="hidden md:grid absolute right-3 top-1/2 -translate-y-1/2 z-10 size-8 place-items-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md hover:bg-black/60"
              >
                <ArrowRight className="size-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// Celestial glassmorphism — each tone owns its color story
const SECTION_TONES = {
  gold: {
    border: "border-pink-500/22",
    bg: "bg-[linear-gradient(135deg,rgba(236,72,153,0.09),rgba(88,28,135,0.04)_58%,rgba(2,6,23,0.55))]",
    iconBg: "bg-pink-500/14",
    iconRing: "border-pink-400/22",
    icon: "text-pink-300",
    accent: "text-pink-200",
    glow: "shadow-pink-500/12",
  },
  blue: {
    border: "border-blue-500/16",
    bg: "bg-white/[0.035]",
    iconBg: "bg-blue-500/12",
    iconRing: "border-blue-400/20",
    icon: "text-blue-300",
    accent: "text-blue-200",
    glow: "shadow-blue-500/8",
  },
  green: {
    border: "border-success/20",
    bg: "bg-white/[0.035]",
    iconBg: "bg-success/15",
    iconRing: "border-success/30",
    icon: "text-success",
    accent: "text-success",
    glow: "shadow-success/10",
  },
  purple: {
    border: "border-violet-500/18",
    bg: "bg-white/[0.035]",
    iconBg: "bg-violet-500/14",
    iconRing: "border-violet-400/22",
    icon: "text-violet-300",
    accent: "text-violet-200",
    glow: "shadow-violet-500/8",
  },
  rose: {
    border: "border-pink-500/24",
    bg: "bg-pink-500/[0.10]",
    iconBg: "bg-pink-500/16",
    iconRing: "border-pink-400/22",
    icon: "text-pink-300",
    accent: "text-pink-200",
    glow: "shadow-pink-500/12",
  },
} as const;

function SectionCard({
  title,
  desc,
  value,
  hint,
  icon,
  variant = "compact",
  tone = "gold",
  badge,
  theme,
  imageUrl,
  footerStyle = false,
}: {
  title: string;
  desc: string;
  value?: string;
  hint?: string;
  icon: React.ReactNode;

  variant?: "hero-wide" | "compact" | "horizontal-wide";
  tone?: keyof typeof SECTION_TONES;
  badge?: string;
  theme: "dark" | "light";
  imageUrl?: string;
  footerStyle?: boolean;
}) {
  const t = SECTION_TONES[tone];
  const isDark = theme === "dark";
  const isGold = tone === "gold";

  // Light theme fallback — keeps the card readable without glass
  const lightBg = footerStyle ? "bg-pink-50/88" : isGold ? "bg-white/62" : "bg-white/45";
  const lightBorder = footerStyle ? "border-pink-100" : "border-slate-900/[0.055]";
  const lightIconBg = isGold
    ? "bg-pink-50"
    : tone === "purple"
      ? "bg-violet-50"
      : tone === "green"
        ? "bg-success/10"
        : tone === "blue"
          ? "bg-blue-50"
          : "bg-pink-50";
  const lightIcon = isGold
    ? "text-pink-600"
    : tone === "purple"
      ? "text-violet-600"
      : tone === "green"
        ? "text-success"
        : tone === "blue"
          ? "text-blue-600"
          : "text-pink-600";

  const surfaceBg = isDark ? t.bg : lightBg;
  const surfaceBorder = isDark ? t.border : lightBorder;
  const iconBgCls = isDark ? t.iconBg : lightIconBg;
  const iconRingCls = isDark ? t.iconRing : "border-transparent";
  const iconColorCls = isDark ? t.icon : lightIcon;
  const titleColor = isDark ? "text-white" : "text-foreground";
  const descColor = isDark ? "text-white/55" : "text-muted-foreground";

  if (variant === "horizontal-wide") {
    return (
      <div
        className={`relative flex min-h-[76px] items-center gap-3 overflow-hidden rounded-[0.3rem] border px-4 py-3.5 transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.99] ${surfaceBg} ${surfaceBorder} ${isDark ? `shadow-[0_16px_40px_-28px_rgba(0,0,0,0.9)] ${t.glow}` : "shadow-[0_14px_34px_-30px_rgba(31,24,74,0.32)]"}`}
      >
        {imageUrl && (
          <>
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              className="absolute inset-y-0 right-0 w-[72%] object-cover opacity-95"
              style={{
                WebkitMaskImage:
                  "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.15) 18%, rgba(0,0,0,0.55) 42%, rgba(0,0,0,0.9) 70%, #000 100%)",
                maskImage:
                  "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.15) 18%, rgba(0,0,0,0.55) 42%, rgba(0,0,0,0.9) 70%, #000 100%)",
              }}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
            <span
              className={`pointer-events-none absolute inset-y-0 right-0 w-[72%] ${
                isDark
                  ? "bg-[linear-gradient(to_right,rgba(8,8,21,0.55)_0%,rgba(8,8,21,0.28)_35%,rgba(8,8,21,0.1)_65%,rgba(8,8,21,0)_100%)]"
                  : "bg-[linear-gradient(to_right,rgba(255,255,255,0.5)_0%,rgba(255,255,255,0.22)_35%,rgba(255,255,255,0.06)_65%,rgba(255,255,255,0)_100%)]"
              }`}
            />
          </>
        )}
        {!imageUrl && isDark && (
          <span
            className={`pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full opacity-24 blur-2xl ${t.iconBg}`}
          />
        )}
        <div
          className={`relative grid size-12 shrink-0 place-items-center rounded-full border ${iconBgCls} ${iconRingCls}`}
        >
          <span className={`${iconColorCls} [&>svg]:size-5`}>{icon}</span>
        </div>
        <div className="relative flex-1 min-w-0">
          <p className={`ds-card-title ${titleColor}`}>{title}</p>
          <p className={`ds-card-desc mt-1 ${descColor}`}>{desc}</p>
        </div>
        <ChevronRight
          className={`relative size-4 shrink-0 ${isDark ? "text-white/82" : "text-slate-950/68"}`}
          strokeWidth={2}
        />
      </div>
    );
  }

  /* Variante compacta "texto em primeiro plano": ícone pequeno alinhado ao
     rótulo em caixa alta, e a informação real ocupando a largura inteira do
     cartão. Evita o título espremido/cortado ("Locali…") do layout antigo. */
  if (variant === "compact" && value) {
    return (
      <div
        className={`relative flex h-full min-h-[104px] flex-col gap-2.5 overflow-hidden rounded-[0.3rem] border p-4 transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.99] ${surfaceBg} ${surfaceBorder} ${isDark ? `shadow-[0_16px_40px_-28px_rgba(0,0,0,0.9)] ${t.glow}` : "shadow-[0_14px_34px_-30px_rgba(31,24,74,0.32)]"}`}
      >
        {isDark && (
          <span
            className={`pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-24 blur-3xl ${t.iconBg}`}
          />
        )}
        <div className="relative flex min-w-0 items-center gap-1.5">
          <span className={`${iconColorCls} [&>svg]:size-[15px] shrink-0`}>{icon}</span>
          <span
            className={`min-w-0 truncate text-[10px] font-black uppercase tracking-[0.14em] ${isDark ? "text-white/48" : "text-slate-950/52"}`}
          >
            {title}
          </span>
        </div>
        <div className="relative min-w-0">
          <p
            className={`truncate text-[min(3.4vw,12.5px)] font-bold leading-[1.3] ${titleColor}`}
          >
            {value}
          </p>
          {hint && (
            <p className={`mt-1 text-[11px] leading-[1.32] line-clamp-2 ${descColor}`}>{hint}</p>
          )}
        </div>
      </div>
    );
  }




  const isHero = variant === "hero-wide";
  const pad = isHero ? "p-5 md:p-6" : "p-4";
  const iconSize = isHero ? "size-[58px]" : "size-10";
  const iconSvg = isHero ? "[&>svg]:size-6" : "[&>svg]:size-5";
  const titleSize = isHero ? "text-[18px]" : "text-[13.5px]";
  const descSize = isHero ? "text-[12.5px]" : "text-[10.8px]";

  return (
    <div
      className={`relative overflow-hidden rounded-[0.3rem] border ${isHero ? "min-h-[132px]" : "min-h-[104px]"} ${pad} transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.99] ${surfaceBg} ${surfaceBorder} ${isDark ? `shadow-[0_16px_40px_-28px_rgba(0,0,0,0.9)] ${t.glow}` : "shadow-[0_14px_34px_-30px_rgba(31,24,74,0.32)]"}`}
    >
      {/* Interior glow */}
      {isDark && (
        <>
          <span
            className={`pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-24 blur-3xl ${t.iconBg}`}
          />
          {isGold && (
            <span className="pointer-events-none absolute inset-0 rounded-[0.3rem] bg-gradient-to-br from-pink-400/[0.08] to-transparent" />
          )}
        </>
      )}

      {/* Luggage watermark — only on the hero "Chegada" card (gold) */}
      {isHero && isGold && (
        <svg
          viewBox="0 0 120 100"
          aria-hidden="true"
          className={`pointer-events-none absolute -right-2 top-3 bottom-3 h-[calc(100%-20px)] w-auto ${isDark ? "text-pink-200/10" : "text-pink-900/7"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {/* Handles */}
          <path d="M42 22 v-6 a6 6 0 0 1 6 -6 h14 a6 6 0 0 1 6 6 v6" />
          <path d="M78 26 v-4 a4 4 0 0 1 4 -4 h8 a4 4 0 0 1 4 4 v4" />
          {/* Big suitcase */}
          <rect x="30" y="22" width="52" height="60" rx="7" />
          <line x1="56" y1="22" x2="56" y2="82" />
          <circle cx="42" cy="80" r="3" />
          <circle cx="70" cy="80" r="3" />
          {/* Small carry-on */}
          <rect x="66" y="30" width="34" height="50" rx="5" />
          <line x1="66" y1="52" x2="100" y2="52" />
        </svg>
      )}

      <div className={`relative flex items-start ${isHero ? "gap-4" : "gap-3"}`}>
        <div
          className={`grid ${iconSize} shrink-0 place-items-center rounded-full border ${iconBgCls} ${iconRingCls}`}
        >
          <span className={`${iconColorCls} ${iconSvg}`}>{icon}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className={`${titleSize} font-black leading-tight truncate ${titleColor}`}>{title}</p>
          <p className={`mt-1 ${descSize} leading-[1.32] line-clamp-2 ${descColor}`}>{desc}</p>
        </div>
      </div>

      {isHero && badge ? (
        <div className="relative -mt-1 flex justify-end">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-500 to-pink-500 px-3 py-1.5 text-[9.5px] font-black uppercase tracking-[0.08em] text-white shadow-[0_8px_22px_-10px_rgba(236,72,153,0.65)]">
            {badge}
            <ArrowRight className="size-3" strokeWidth={2.4} />
          </span>
        </div>
      ) : (
        badge && (
          <span
            className={`absolute top-3 right-3 z-10 rounded-[0.3rem] px-2 py-0.5 text-[9.5px] font-black uppercase tracking-tighter ${
              isDark
                ? "bg-warning text-warning-foreground shadow-[0_0_12px_rgba(251,191,36,0.5)]"
                : "bg-warning text-warning-foreground"
            }`}
          >
            {badge}
          </span>
        )
      )}
    </div>
  );
}

function SubList({ children }: { children: React.ReactNode }) {
  return (
    <Accordion type="single" collapsible className="space-y-3 md:space-y-3.5">
      {children}
    </Accordion>
  );
}

/** Endereço curto: mantém até o CEP, removendo país e a sigla do estado. */
function shortAddress(raw?: string | null): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const cep = s.match(/\d{5}-?\d{3}/);
  let out = s;
  if (cep) out = s.slice(0, (cep.index ?? 0) + cep[0].length);
  out = out
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^brasil$|^brazil$/i.test(p))
    .map((p) => p.replace(/\s*[-–]\s*[A-Z]{2}\b/g, "").trim())
    .filter(Boolean)
    .join(", ");
  return out.replace(/[\s,-]+$/, "");
}

/** Cabeçalho espelhado da aba "Chegada" (título, imóvel · cidade e abas). */
function OnboardingArrivalHeader({
  propertyName,
  city,
  tab,
}: {
  propertyName: string;
  city: string | null;
  tab: "steps" | "passwords";
}) {
  const subtitle = [propertyName, city].filter(Boolean).join(" · ");
  return (
    <div>
      <h2 className="text-[22px] font-bold leading-[1.14] tracking-tight text-foreground">
        Chegada
      </h2>
      {subtitle && (
        <p className="mt-0.5 text-[12.5px] text-muted-foreground [text-wrap:auto]">{subtitle}</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-[0.3rem] border border-border bg-foreground/[0.03] p-1">
        {(["steps", "passwords"] as const).map((k) => (
          <div
            key={k}
            aria-current={tab === k}
            className={cn(
              "h-[38px] grid place-items-center rounded-[0.3rem] text-[13px] font-bold transition-colors",
              tab === k
                ? "text-white bg-gradient-to-r from-brand-purple to-brand-magenta shadow-[0_8px_24px_-10px_rgba(232,45,174,0.6)]"
                : "text-muted-foreground",
            )}
          >
            {k === "steps" ? "Passo a passo" : "Senhas"}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Card de senha ainda bloqueada — cinza, sem valor, cadeado à direita. */
function OnboardingPasswordCard({
  icon,
  name,
  detail,
  value,
  ready,
  requestUnlock,
  onRevealed,
  expanded,
  onToggle,
}: {
  icon: string;
  name: string;
  detail?: string | null;
  value: string;
  ready: boolean;
  requestUnlock: (cb?: () => void) => void;
  onRevealed: () => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!expanded) setRevealed(false);
  }, [expanded]);

  function reveal() {
    if (revealed) {
      setRevealed(false);
      return;
    }
    requestUnlock(() => {
      setRevealed(true);
      onRevealed();
    });
  }

  function copy() {
    if (!revealed) {
      requestUnlock(() => {
        setRevealed(true);
        onRevealed();
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
      return;
    }
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-[0.3rem] border border-border bg-background/40 mb-2 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left"
      >
        <span className="size-8 rounded-[0.3rem] bg-secondary border border-border grid place-items-center text-[14px]">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-bold">{name}</div>
          {ready ? (
            <div className="text-[10px] text-success flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-success" /> Liberada agora
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground [text-wrap:auto]">{detail}</div>
          )}
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-180",
          )}
        />
      </button>
      {expanded && (
        <div className="px-3 pb-3">
          {detail && ready && (
            <div className="text-[10px] text-muted-foreground mb-1.5 [text-wrap:auto]">
              {detail}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 rounded-[0.3rem] border border-border bg-secondary/60 px-3 py-2">
            <span className="font-mono font-bold text-[13.5px] tracking-wider">
              {revealed ? value : "•".repeat(Math.max(5, Math.min(value.length, 9)))}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={copy}
                aria-label="Copiar"
                className="size-7 rounded-[0.3rem] bg-card border border-border grid place-items-center text-[12px]"
              >
                {copied ? "✓" : "📋"}
              </button>
              <button
                type="button"
                onClick={reveal}
                aria-label="Mostrar"
                className="size-7 rounded-[0.3rem] grid place-items-center bg-gradient-to-br from-brand-purple to-brand-magenta text-white text-[12px]"
              >
                👁
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function fmtOnbDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

function fmtOnbTime(raw: unknown): string | null {
  const m = String(raw ?? "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/**
 * Área rolável que nunca "corta" um item pela metade: a altura máxima é
 * arredondada para baixo até a borda inferior do último item COMPLETO que cabe
 * no espaço disponível (mesmo critério usado nos tooltips do painel).
 */
function WholeItemsScroll({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let raf = 0;
    const recalc = () => {
      const inner = node.firstElementChild as HTMLElement | null;
      const items = inner ? (Array.from(inner.children) as HTMLElement[]) : [];
      if (items.length === 0) return;
      const cap = Math.max(160, window.innerHeight - 330);
      const base = node.getBoundingClientRect().top - node.scrollTop;
      const bottoms = items.map((i) => i.getBoundingClientRect().bottom - base);
      const total = bottoms[bottoms.length - 1];
      if (total <= cap) {
        setMaxHeight(Math.ceil(total));
        return;
      }
      const whole = bottoms.filter((b) => b <= cap).pop() ?? bottoms[0];
      setMaxHeight(Math.ceil(whole));
    };
    raf = requestAnimationFrame(recalc);
    const ro = new ResizeObserver(() => recalc());
    ro.observe(node);
    window.addEventListener("resize", recalc);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", recalc);
    };
  }, [children]);

  return (
    <div
      ref={ref}
      className={cn("min-h-[140px] overflow-y-auto sg-always-scroll pr-1.5", className)}
      style={maxHeight ? { maxHeight } : undefined}
    >
      <div>{children}</div>
    </div>
  );
}

/**
 * Onboarding pós-formulário: substitui o antigo tour de spotlight (2 passos)
 * por um fluxo guiado de verdade — confirma a estadia, mostra o passo a
 * passo real, explica como as senhas funcionam (COM ou SEM código de
 * visualização cadastrado pelo anfitrião — nunca afirma "libera sozinha"
 * quando na verdade depende do anfitrião mandar o código), e termina
 * perguntando diretamente se o check-in foi tranquilo. O chat só aparece
 * como opção na ÚLTIMA etapa, nunca antes — o hóspede só precisa dele se
 * realmente tiver dificuldade.
 */
function PostAccessOnboarding({
  active,
  onDone: onDoneProp,
  guestName,
  propertyName,
  city,
  slug,
  reservationCode,

  checkinDate,
  checkoutDate,
  checkinTime,
  checkoutTime,
  checkinTimeRaw,
  checkinTimeMaxRaw,
  address,
  hasAccessPin,
  checkinAlreadyConfirmed,
  hasCheckinSteps,
  checkinInstructionsText,
  lockCode,
  gateCode,
  lockLabel,
  gateLabel,
  wifiPassword,
  wifiSsid,
  requestUnlock,
  markPasswordsSeen,
  theme,
  navItems,
  onBackToForm,
  actionBar,
}: {
  active: boolean;
  onDone: () => void;
  guestName: string;
  propertyName: string;
  city: string | null;
  slug: string;
  reservationCode?: string | null;

  checkinDate: string;
  checkoutDate: string;
  checkinTime?: string | null;
  checkoutTime?: string | null;
  /** Horário CRU de check-in do imóvel (não formatado) — usado só pela grade
   * do novo seletor de horário do hóspede (`PredictedTimeCard`); `checkinTime`
   * acima já vem formatado para exibição e não serve pra essa validação. */
  checkinTimeRaw?: string | null;
  checkinTimeMaxRaw?: string | null;
  address?: string | null;
  hasAccessPin: boolean;
  /** Check-in já marcado como feito (por outro hóspede da reserva ou pelo anfitrião). */
  checkinAlreadyConfirmed: boolean;
  hasCheckinSteps: boolean;
  checkinInstructionsText?: string | null;
  lockCode?: string | null;
  gateCode?: string | null;
  lockLabel?: string | null;
  gateLabel?: string | null;
  wifiPassword?: string | null;
  wifiSsid?: string | null;
  requestUnlock: (cb?: () => void) => void;
  markPasswordsSeen: (kind?: "lock" | "gate" | "wifi" | "onboarding", opts?: { force?: boolean }) => void;
  theme: "dark" | "light";
  navItems: Array<{ key: BottomNavKey; label: string }>;
  /** Volta pro formulário de identificação — só existe na 1ª etapa do
   * onboarding (Confirmação), já que é a única sem uma etapa anterior DENTRO
   * do próprio onboarding pra voltar. */
  onBackToForm: () => void;
  /** Barra "Já acessei o Airbnb!"/"Já saí do Airbnb!" já montada pela página
   * (null quando não cabe agora). Aqui ela só aparece da etapa de instruções
   * em diante — pedido explícito, 24/09/2026: "a partir do momento em que ele
   * avança até a etapa instrução, a barra deve subir". Sem instruções
   * cadastradas, a primeira etapa depois da confirmação já conta. */
  actionBar?: React.ReactNode;
}) {
  // O fluxo é montado a partir do que REALMENTE existe cadastrado: sem
  // instruções, a etapa "Passo a passo" não existe; sem nenhuma senha, a etapa
  // "Senhas" não existe. Nunca mostramos uma etapa vazia para o hóspede.
  const hasStepsStage = !!(
    hasCheckinSteps &&
    checkinInstructionsText &&
    checkinInstructionsText.trim()
  );
  const hasPasswordsStage = !!(lockCode || wifiPassword || gateCode);
  // NOVA ETAPA "horário previsto de chegada" (pedido explícito, 24/09/2026,
  // mockup aprovado "Previsão — seletor de horário do hóspede"): logo depois
  // da confirmação da estadia, antes do passo a passo/senhas — só existe
  // quando o imóvel tem um horário de check-in configurado (sem isso a
  // grade não tem janela nenhuma pra mostrar).
  const hasHorarioStage = !!checkinTimeRaw;
  const flow = useMemo(
    () =>
      [
        "intro" as const,
        ...(hasHorarioStage ? (["horario"] as const) : []),
        ...(hasStepsStage ? (["steps"] as const) : []),
        ...(hasPasswordsStage ? (["passwords"] as const) : []),
        "final" as const,
      ] as Array<"intro" | "horario" | "steps" | "passwords" | "final">,
    [hasHorarioStage, hasStepsStage, hasPasswordsStage],
  );
  /** Só citamos o que realmente existe cadastrado no guia deste imóvel. */
  const stageWording =
    hasStepsStage && hasPasswordsStage
      ? "o passo a passo e as senhas"
      : hasStepsStage
        ? "o passo a passo da chegada"
        : hasPasswordsStage
          ? "as senhas de acesso"
          : null;
  const [stepIndex, setStepIndex] = useState(0);
  const current = flow[Math.min(stepIndex, flow.length - 1)];
  const step = current === "intro" ? 0 : current === "final" ? 3 : 1;
  // Passou pela etapa de senhas = viu o resumo de acesso: registra fechadura,
  // portão e o evento consolidado "senhas:onboarding" (sem exigir o toque no 👁
  // de cada código). Dispara ao avançar da etapa e ao concluir o onboarding.
  const passwordsReachedRef = useRef(false);
  const passwordsDoneRef = useRef(false);
  const concludePasswords = () => {
    if (passwordsDoneRef.current) return;
    if (!lockCode && !gateCode) return;
    passwordsDoneRef.current = true;
    if (lockCode) markPasswordsSeen("lock", { force: true });
    if (gateCode) markPasswordsSeen("gate", { force: true });
    markPasswordsSeen("onboarding", { force: true });
  };
  const onDone = () => {
    if (passwordsReachedRef.current) concludePasswords();
    onDoneProp();
  };
  const goNext = () => {
    if (current === "passwords") concludePasswords();
    setStepIndex((i) => Math.min(i + 1, flow.length - 1));
  };
  const goBack = () => setStepIndex((i) => Math.max(i - 1, 0));
  /** Acordeão de senhas: todos recolhidos ao abrir, apenas um aberto por vez. */
  const [openPwd, setOpenPwd] = useState<string | null>(null);
  useEffect(() => {
    if (active) {
      setStepIndex(0);
      setOpenPwd(null);
      passwordsReachedRef.current = false;
      passwordsDoneRef.current = false;
    }
  }, [active]);
  useEffect(() => {
    if (active && current === "passwords") passwordsReachedRef.current = true;
  }, [active, current]);

  if (!active) return null;

  const showBar = !!actionBar && current !== "intro";
  const firstName = guestName.split(" ")[0] || guestName;

  // Antes das 8h do dia do check-in ainda não faz sentido perguntar "conseguiu
  // fazer o check-in?" — o hóspede pode nem ter chegado na cidade ainda. Nessa
  // janela, a etapa final vira só uma confirmação de que ele entendeu o
  // fluxo, sem forçar uma resposta de sucesso/dificuldade que ainda não existe.
  // A pergunta "conseguiu fazer o check-in?" só faz sentido a partir de 6h
  // antes do horário de check-in configurado — e nunca quando o check-in já
  // foi confirmado (por outro hóspede da reserva ou pelo anfitrião).
  const canAskCheckin = (() => {
    if (checkinAlreadyConfirmed) return false;
    const [y, m, d] = checkinDate.split("-").map(Number);
    if (!y || !m || !d) return false;
    const [hh, mm] = (checkinTime || "15:00").split(":").map(Number);
    const start = new Date(
      y,
      m - 1,
      d,
      Number.isFinite(hh) ? hh : 15,
      Number.isFinite(mm) ? mm : 0,
      0,
    );
    return Date.now() >= start.getTime() - 6 * 60 * 60 * 1000;
  })();

  function openDifficultyChat() {
    openGuideChat({ prompt: "Estou com dificuldade no check-in." });
    onDone();
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-background overflow-y-auto"
      role="region"
      aria-label="Onboarding de chegada"
    >
      <div
        className={cn(
          "mx-auto w-full max-w-[490px] md:max-w-[520px] px-5",
          step === 3
            ? cn(
                "flex flex-col justify-center py-6",
                showBar ? "min-h-[calc(100dvh-178px)]" : "min-h-[calc(100dvh-86px)]",
              )
            : "pt-6",
        )}
      >
        <div
          className={cn(
            step === 0
              ? ""
              : "rounded-[0.3rem] border border-brand-lilac/25 bg-card/95 backdrop-blur-2xl shadow-[0_28px_70px_-18px_rgba(0,0,0,0.65),0_0_60px_-20px_rgba(232,45,174,0.3)] p-5",
          )}
        >
          {current !== "intro" && current !== "final" && (
            <div className="mb-3 flex items-center gap-1.5">
              {flow.slice(0, -1).map((k, i) => (
                <span
                  key={k}
                  className={cn(
                    "h-1 rounded-full transition-all",
                    i === stepIndex
                      ? "w-6 bg-gradient-to-r from-brand-purple to-brand-magenta"
                      : "w-3 bg-brand-lilac/25",
                  )}
                />
              ))}
              <span className="ml-auto text-[9.5px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Passo {stepIndex + 1}/{flow.length - 1}
              </span>
            </div>
          )}

          {/* Passo 1: confirmação da estadia */}
          {current === "intro" && (
            <>
              <h2 className="text-[22px] font-bold leading-[1.14] tracking-tight text-foreground mb-1">
                Tudo certo, {firstName}!
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground mb-4 [text-wrap:auto]">
                Confere os dados e veja onde vai estar sua senha.
              </p>

              {/* Infos da reserva (restaurado, 28/09/2026): as datas saíram do
                  formulário e ficam aqui. Linha sem dado não aparece. */}
              {(() => {
                const rows = [
                  checkinDate && {
                    k: "Check-in",
                    v: `${fmtOnbDate(checkinDate)}${checkinTime ? ` a partir das ${checkinTime}` : ""}`,
                  },
                  checkoutDate && {
                    k: "Check-out",
                    v: `${fmtOnbDate(checkoutDate)}${checkoutTime ? ` até ${checkoutTime}` : ""}`,
                  },
                  shortAddress(address) && { k: "Endereço", v: shortAddress(address) as string },
                ].filter(Boolean) as { k: string; v: string }[];
                if (!rows.length) return null;
                return (
                  <div className="rounded-[0.3rem] border border-border bg-foreground/[0.03] px-3.5 mb-3">
                    {rows.map((r, i) => (
                      <div
                        key={r.k}
                        className={cn(
                          "flex items-center justify-between gap-3 py-2.5",
                          i < rows.length - 1 && "border-b border-border",
                        )}
                      >
                        <p className="text-[12.5px] text-muted-foreground shrink-0">{r.k}</p>
                        <p className="text-[12.5px] font-bold text-foreground text-right [text-wrap:auto]">
                          {r.v}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div
                className={cn(
                  "rounded-[0.3rem] border border-brand-lilac/35 bg-brand-lilac/[0.08] p-3.5 flex items-start gap-2.5",
                  !stageWording && "hidden",
                )}
              >
                <span aria-hidden className="text-[16px] leading-none mt-0.5">
                  🔑
                </span>
                <p className="flex-1 text-[12.5px] leading-[1.5] text-foreground/90 [text-wrap:auto]">
                  Tudo que você precisa para entrar fica na aba{" "}
                  <b className="font-bold text-foreground">Chegada</b>
                  {stageWording
                    ? `: ${stageWording}, liberados automaticamente no horário do seu check-in.`
                    : "."}
                </p>
              </div>

              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={onBackToForm}
                  className="h-[42px] px-4 rounded-[0.3rem] border-0 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="flex-1 h-[42px] rounded-[0.3rem] text-white font-semibold text-[13px] bg-gradient-to-r from-brand-purple to-brand-magenta shadow-[0_10px_30px_-8px_rgba(232,45,174,0.55)] hover:brightness-110 transition-all"
                >
                  Está tudo certo →
                </button>
              </div>
            </>
          )}

          {/* Passo (novo, 24/09/2026): horário previsto de chegada — data +
              horário na MESMA tela (pedido explícito), skippável (nunca
              trava o fluxo: quem não sabe ainda o horário só segue adiante). */}
          {current === "horario" && (
            <>
              <h2 className="text-[19px] font-bold leading-[1.15] tracking-tight text-foreground mb-1">
                Que horas você chega?
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground mb-4 [text-wrap:auto]">
                Isso ajuda a equipe a te receber melhor. Você pode ajustar depois, a qualquer
                momento.
              </p>

              <PredictedTimeCard
                kind="checkin"
                slug={slug}
                guestName={guestName}
                reservationCode={reservationCode}
                confirmedDate={checkinDate}
                otherConfirmedDate={checkoutDate || null}
                standardTime={checkinTimeRaw ?? null}
                standardTimeMax={checkinTimeMaxRaw ?? null}
                onSaved={goNext}
              />

              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={goBack}
                  className="h-[42px] px-4 rounded-[0.3rem] border-0 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="flex-1 h-[42px] rounded-[0.3rem] border border-border text-[12.5px] font-semibold text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                >
                  Pular por agora →
                </button>
              </div>
            </>
          )}

          {/* Passo 2: passo a passo real da chegada */}
          {current === "steps" && (
            <>
              <OnboardingArrivalHeader propertyName={propertyName} city={city} tab="steps" />

              <WholeItemsScroll className="mt-3 mb-4">
                <StepList text={checkinInstructionsText!} dense compact />
              </WholeItemsScroll>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  className="h-[42px] px-4 rounded-[0.3rem] border-0 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="flex-1 h-[42px] rounded-[0.3rem] text-white font-semibold text-[13px] bg-gradient-to-r from-brand-purple to-brand-magenta shadow-[0_10px_30px_-8px_rgba(232,45,174,0.55)] hover:brightness-110 transition-all"
                >
                  Entendi →
                </button>
              </div>
            </>
          )}

          {/* Passo 3: senhas de acesso — cards expansivos, um por vez */}
          {current === "passwords" && (
            <>
              <OnboardingArrivalHeader propertyName={propertyName} city={city} tab="passwords" />

              <div className="mt-3">
                {lockCode && (
                  <OnboardingPasswordCard
                    icon="🔒"
                    name={(lockLabel || "").trim() || "Código da Porta"}
                    value={lockCode}
                    ready
                    requestUnlock={requestUnlock}
                    onRevealed={() => markPasswordsSeen("lock")}
                    expanded={openPwd === "lock"}
                    onToggle={() => setOpenPwd((k) => (k === "lock" ? null : "lock"))}
                  />
                )}
                {wifiPassword && (
                  <OnboardingPasswordCard
                    icon="📶"
                    name="Wi-Fi"
                    detail={wifiSsid ? `Rede: ${wifiSsid}` : null}
                    value={wifiPassword}
                    ready
                    requestUnlock={requestUnlock}
                    onRevealed={() => markPasswordsSeen("wifi")}
                    expanded={openPwd === "wifi"}
                    onToggle={() => setOpenPwd((k) => (k === "wifi" ? null : "wifi"))}
                  />
                )}
                {/* O portão era exibido aqui como OnboardingLockedCard — um
                    cartão SEM caminho de revelação nenhum, com o aviso fixo
                    "Libera junto com a fechadura, às {checkin}". Resultado: a
                    senha do portão nunca ficava disponível nesta etapa, em
                    nenhum horário, e o aviso ainda prometia uma liberação que
                    o componente não sabia fazer. Pior em imóvel sem fechadura
                    cadastrada (ex.: Studio 105), onde a mensagem apontava para
                    uma fechadura inexistente. Agora ele é um cartão igual aos
                    outros dois — mesma revelação por 👁, mesmo requestUnlock,
                    mesma janela de senhas do resto do guia. */}
                {gateCode && (
                  <OnboardingPasswordCard
                    icon="🚪"
                    name={(gateLabel || "").trim() || "Código do Portão"}
                    value={gateCode}
                    ready
                    requestUnlock={requestUnlock}
                    onRevealed={() => markPasswordsSeen("gate")}
                    expanded={openPwd === "gate"}
                    onToggle={() => setOpenPwd((k) => (k === "gate" ? null : "gate"))}
                  />
                )}
              </div>

              {/* Antes eram 4 parágrafos explicando janela de liberação,
                  código de visualização e regra do portão — informação demais
                  para uma etapa que o hóspede só quer atravessar. Ficou uma
                  frase: o que fazer (tocar no 👁) e até quando as senhas
                  valem. */}
              <div className="rounded-[0.3rem] border border-brand-lilac/25 bg-brand-lilac/10 p-3 flex items-start gap-2.5 mt-1 mb-4">
                <span className="text-[14px] leading-none mt-0.5">🔐</span>
                <p className="flex-1 text-[12.5px] leading-[1.5] text-foreground/85 [text-wrap:auto]">
                  {hasAccessPin ? (
                    <>
                      Toque em 👁 e informe o{" "}
                      <b className="text-foreground">código de visualização</b> do anfitrião — as
                      senhas valem até o check-out
                      {checkoutTime ? (
                        <>
                          {" "}
                          (às <b className="text-foreground">{checkoutTime}</b>)
                        </>
                      ) : null}
                      .
                    </>
                  ) : (
                    <>
                      Toque em 👁 para revelar cada senha — elas ficam ocultas até você pedir e valem
                      até o check-out
                      {checkoutTime ? (
                        <>
                          {" "}
                          (às <b className="text-foreground">{checkoutTime}</b>)
                        </>
                      ) : null}
                      .
                    </>
                  )}
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  className="h-[42px] px-4 rounded-[0.3rem] border-0 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="flex-1 h-[42px] rounded-[0.3rem] text-white font-semibold text-[13px] bg-gradient-to-r from-brand-purple to-brand-magenta shadow-[0_10px_30px_-8px_rgba(232,45,174,0.55)] hover:brightness-110 transition-all"
                >
                  Perfeito →
                </button>
              </div>
            </>
          )}

          {/* Passo 4: encerramento — pergunta direta, chat só aqui, por último */}
          {current === "final" && (
            <div className="text-center">
              <div className="mx-auto mb-4 size-13 rounded-full bg-success/15 border-2 border-success grid place-items-center text-[22px]">
                ✓
              </div>
              <DialogTitleFallback className="mb-1.5 text-[19px]">
                Tudo pronto, {firstName}!
              </DialogTitleFallback>
              <p className="text-[12.5px] leading-relaxed text-muted-foreground mb-5 max-w-[300px] mx-auto [text-wrap:auto]">
                {!canAskCheckin
                  ? stageWording
                    ? `Você já sabe onde encontrar ${stageWording} quando chegar a hora.`
                    : "Seu acesso ao guia digital está liberado."
                  : stageWording
                    ? `Você já sabe onde encontrar ${stageWording}. Conseguiu fazer o check-in sem problema?`
                    : "Conseguiu fazer o check-in sem problema?"}
              </p>

              <div className="space-y-2">
                {!canAskCheckin ? (
                  <button
                    type="button"
                    onClick={onDone}
                    className="w-full h-[44px] rounded-[0.3rem] text-white font-semibold text-[13px] bg-gradient-to-r from-emerald-400 to-emerald-500 shadow-[0_10px_30px_-8px_rgba(16,185,129,0.55)] hover:brightness-110 transition-all"
                  >
                    Acessar o Guia Digital
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent("guide-checkin-done"));
                        onDone();
                      }}
                      className="w-full h-[44px] rounded-[0.3rem] text-white font-semibold text-[13px] bg-gradient-to-r from-emerald-400 to-emerald-500 shadow-[0_10px_30px_-8px_rgba(16,185,129,0.55)] hover:brightness-110 transition-all"
                    >
                      Consegui fazer o check-in! 🎉
                    </button>

                    <button
                      type="button"
                      onClick={openDifficultyChat}
                      className="w-full h-[44px] rounded-[0.3rem] border border-border text-foreground/85 font-semibold text-[12.5px]"
                    >
                      Estou com dificuldade no check-in
                    </button>
                  </>
                )}
                <div className="flex items-center justify-center pt-0.5">
                  <button
                    type="button"
                    onClick={goBack}
                    className="h-[38px] px-4 rounded-[0.3rem] border-0 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    ← Voltar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {showBar && <StayActionBarSpacer />}
      {showBar && actionBar}
      <BottomNav
        theme={theme}
        active="checkin"
        items={navItems}
        onSelect={() => {}}
        lockedTo="checkin"
      />
    </div>
  );
}

function DialogTitleFallback({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      className={cn(
        "font-serif text-[22px] leading-[1.15] tracking-tight text-foreground",
        className,
      )}
    >
      {children}
    </h2>
  );
}

function StepList({
  text,
  dense = false,
  compact = false,
  tone = "accent",
}: {
  text: string;
  dense?: boolean;
  compact?: boolean;
  /** "orange" = instruções de SAÍDA (mesma cor da barra "Já saí do Airbnb!"). */
  tone?: "accent" | "orange";
}) {
  const tagCtx = useContext(GuideTagCtx);
  const steps = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => s.replace(/^\s*(?:\d+[.)\-º°]\s*|[-•·*]\s*)/, "").trim())
    .filter((s) => s.length > 0);
  if (steps.length === 0) return null;
  const badge = compact ? "size-7 text-[11px]" : "size-9 text-[13px]";
  const lineLeft = compact ? "left-[14px]" : "left-[18px]";
  const gap = compact ? "gap-3" : "gap-4";
  const labelCls = compact
    ? "text-[9px] tracking-[0.2em] mb-0.5"
    : "text-[10px] tracking-[0.22em] mb-1";
  const textCls = compact ? "text-[13px] leading-[1.55]" : "text-[14.5px] leading-[1.6]";
  return (
    <ol
      className={`relative ${dense ? "space-y-5" : "space-y-6"} ${compact ? "space-y-3.5" : ""} pl-2`}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute ${lineLeft} ${compact ? "top-4 bottom-4" : "top-5 bottom-5"} w-px ${tone === "orange" ? "bg-orange-400/30" : "bg-accent/25"}`}
      />
      {steps.map((step, i) => (
        <li key={i} className={`relative flex items-start ${gap}`}>
          <span
            aria-hidden
            className={`relative z-10 mt-0.5 shrink-0 grid place-items-center ${badge} rounded-full border bg-card font-semibold tabular-nums leading-none shadow-sm ${tone === "orange" ? "border-orange-400/40 text-orange-500 dark:text-orange-300" : "border-accent/35 text-accent"}`}
          >
            {i + 1}
          </span>
          <div className="flex-1 min-w-0 pt-1">
            <p
              className={`${labelCls} font-semibold uppercase ${tone === "orange" ? "text-orange-500/80 dark:text-orange-300/80" : "text-accent/80"}`}
            >
              Passo {i + 1}
            </p>
            <p className={`${textCls} text-foreground/90`}>
              <InlineTagText
                text={step}
                {...(tagCtx.onNavigate ? { onNavigate: tagCtx.onNavigate } : {})}
                {...(tagCtx.info ? { info: tagCtx.info } : {})}
              />
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

type RuleCategory = {
  key: string;
  label: string;
  icon: React.ReactNode;
  tone: string; // tailwind classes for icon bg/border
  patterns: RegExp[];
};

const RULE_CATEGORIES: RuleCategory[] = [
  {
    key: "silencio",
    label: "Silêncio e vizinhos",
    icon: <Moon className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 ring-indigo-200/60 dark:ring-indigo-400/20",
    patterns: [
      /sil[êe]ncio/i,
      /barulh/i,
      /vizinh/i,
      /som\b/i,
      /m[úu]sica/i,
      /festa/i,
      /22h|23h|noite/i,
    ],
  },
  {
    key: "substancias",
    label: "Substâncias",
    icon: <Flame className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-destructive/10 text-destructive ring-destructive/20",
    patterns: [/fumar|cigarr|tabac|vape|narguil/i, /[áa]lcool|bebid/i, /drog|entorpec/i],
  },
  {
    key: "animais",
    label: "Animais",
    icon: <PawPrint className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-warning/10 text-warning ring-warning/20",
    patterns: [/pet|animal|animais|c[ãa]o|gato/i],
  },
  {
    key: "limpeza",
    label: "Limpeza e cuidado",
    icon: <Trash2 className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-success/10 text-success ring-success/20",
    patterns: [/lixo|residu|sujei|limpe/i, /toalha|len[çc]ol|cama/i, /dano|estragar|quebrar/i],
  },
  {
    key: "seguranca",
    label: "Segurança",
    icon: <ShowerHead className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-200/60 dark:ring-sky-400/20",
    patterns: [
      /chave|fechadura|porta|port[ãa]o|janela|tranc/i,
      /seguran[çc]a|inc[êe]ndio|fogo/i,
      /piscina|crian[çc]a/i,
    ],
  },
  {
    key: "visitas",
    label: "Visitas e ocupação",
    icon: <UserRound className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-violet-50 dark:bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-200/60 dark:ring-violet-400/20",
    patterns: [/visit|convidad|h[óo]sped/i, /evento|festa|reuni/i, /sublocar|alug/i],
  },
];

function categorizeRule(rule: string): RuleCategory {
  for (const cat of RULE_CATEGORIES) {
    if (cat.patterns.some((re) => re.test(rule))) return cat;
  }
  return {
    key: "outros",
    label: "Outras combinações",
    icon: <ListChecks className="size-[14px]" strokeWidth={1.9} />,
    tone: "bg-neutral-100 dark:bg-white/5 text-neutral-700 dark:text-white/80 ring-neutral-200/60 dark:ring-white/10",
    patterns: [],
  };
}

function RulesGrid({ text }: { text: string }) {
  const rules = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.replace(/^\s*(?:\d+[.)\-º°]\s*|[-•·*]\s*)/, "").trim())
    .filter(Boolean);
  if (rules.length === 0) return null;

  const groups = new Map<string, { cat: RuleCategory; items: string[] }>();
  for (const r of rules) {
    const cat = categorizeRule(r);
    const slot = groups.get(cat.key) ?? { cat, items: [] };
    slot.items.push(r);
    groups.set(cat.key, slot);
  }

  return (
    <Accordion type="single" collapsible className="space-y-2.5">
      {Array.from(groups.values()).map(({ cat, items }) => (
        <AccordionItem
          key={cat.key}
          value={cat.key}
          className="border border-border/60 rounded-[0.3rem] overflow-hidden bg-card/50 data-[state=open]:border-accent/40 transition-colors"
        >
          <AccordionTrigger className="px-4 py-3 hover:no-underline [&>svg]:hidden">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-[0.3rem] ring-1 ${cat.tone}`}
              >
                {cat.icon}
              </span>
              <h4 className="flex-1 min-w-0 truncate text-[12px] font-semibold uppercase tracking-[0.18em] text-foreground/85 text-left">
                {cat.label}
              </h4>
              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                {items.length}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200" />
            </div>
          </AccordionTrigger>
          <AccordionContent className="px-4 pb-4 pt-0">
            <ul className="space-y-2.5">
              {items.map((item, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span
                    className={`mt-2 grid size-1.5 shrink-0 rounded-full ${cat.tone.split(" ").find((c) => c.startsWith("text-")) ?? "text-accent"} bg-current`}
                  />
                  <span className="text-[14.5px] leading-[1.6] text-foreground/90">{item}</span>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function SubItem({
  icon,
  label,
  hint,
  children,
  dataTour,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  children: React.ReactNode;
  dataTour?: string;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  return (
    <AccordionItem
      value={id}
      data-tour={dataTour}
      className="border border-border/25 rounded-[0.3rem] overflow-hidden bg-card/60 backdrop-blur-sm data-[state=open]:border-transparent data-[state=open]:shadow-none transition-all"
    >
      <AccordionTrigger className="min-w-0 px-5 py-4 md:py-5 hover:no-underline items-center [&>svg]:self-center">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <span className="grid size-11 shrink-0 place-items-center rounded-[0.3rem] bg-accent/10 text-accent/75 ring-1 ring-accent/15">
            {icon}
          </span>
          <div className="flex min-h-11 flex-1 min-w-0 flex-col justify-center text-left">
            <p className="text-[15.5px] leading-tight font-semibold text-foreground tracking-tight">
              {label}
            </p>
            {hint && <p className="text-[12.5px] text-muted-foreground mt-1 truncate">{hint}</p>}
          </div>
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-5 pb-5 pt-1">{children}</AccordionContent>
    </AccordionItem>
  );
}

function AccessBlock({
  kind,
  label,
  code,
  instructions,
  videoUrl,
  media,
  unlocked,
  requestUnlock,
  hasPin,
  onShown,
}: {
  kind: "gate" | "lock";
  label?: string;
  code: string;
  instructions?: string | null;
  videoUrl?: string | null;
  media: Array<{ url: string; type: "image" | "video" }>;
  unlocked: boolean;
  requestUnlock: (cb?: () => void) => void;
  hasPin: boolean;
  onShown?: (kind: "lock" | "gate") => void;
}) {
  const [open, setOpen] = useRestorableState("g.$slug.index:AccessBlock:open", false, { perInstance: true });
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const Icon = kind === "gate" ? KeyRound : Lock;
  const resolvedLabel = label?.trim() || (kind === "gate" ? "Código do Portão" : "Código da Porta");

  const hasMore = !!(instructions || videoUrl || media.length > 0);
  const showing = !hasPin || (unlocked && revealed);
  const masked = "•".repeat(Math.max(4, Math.min(code.length, 10)));
  useEffect(() => {
    if (showing && code) onShown?.(kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, code, kind]);

  function handleEye(e: React.MouseEvent) {
    e.stopPropagation();
    if (showing) {
      if (hasPin) setRevealed(false);
      return;
    }
    requestUnlock(() => setRevealed(true));
  }

  function copyCode(e: React.MouseEvent) {
    e.stopPropagation();
    const doCopy = () => {
      navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success(`${resolvedLabel} copiado`);
      setTimeout(() => setCopied(false), 1500);
    };
    if (!showing) {
      requestUnlock(() => {
        setRevealed(true);
        doCopy();
      });
    } else {
      doCopy();
    }
  }

  return (
    <div className="rounded-[0.3rem] border border-border/60 bg-background/40 overflow-hidden">
      <div
        onClick={() => hasMore && setOpen((o) => !o)}
        {...(hasMore
          ? {
              role: "button",
              tabIndex: 0,
              "aria-expanded": open,
              "aria-label": open ? `Ocultar instruções de ${resolvedLabel}` : `Ver instruções de ${resolvedLabel}`,
              onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpen((o) => !o);
                }
              },
            }
          : {})}
        className={`flex items-center gap-3 px-4 py-3.5 ${hasMore ? "cursor-pointer select-none hover:bg-card/30 active:bg-card/50 transition-colors" : ""}`}
      >
        <div className="grid size-8 shrink-0 place-items-center rounded-[0.3rem] bg-accent/10 text-accent/75">
          <Icon className="size-[14px]" strokeWidth={1.75} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
            {resolvedLabel}
          </p>
          <p
            className={`font-mono text-[15px] font-semibold tracking-[0.08em] mt-0.5 truncate ${showing ? "text-foreground" : "text-foreground/60"}`}
          >
            {showing ? code : masked}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasPin && (
            <button
              type="button"
              onClick={handleEye}
              aria-label={showing ? `Ocultar ${resolvedLabel}` : `Visualizar ${resolvedLabel}`}
              className="grid size-8 place-items-center rounded-full bg-foreground text-background hover:opacity-90 transition-all"
            >
              {showing ? (
                <EyeOff className="size-3.5" strokeWidth={2} />
              ) : (
                <Eye className="size-3.5" strokeWidth={2} />
              )}
            </button>
          )}
        </div>
        {hasMore && (
          <ChevronDown
            className={`size-4 text-muted-foreground shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            strokeWidth={2}
          />
        )}
      </div>

      {hasMore && open && (
        <div className="px-4 pb-4 pt-1 space-y-5">
          {instructions && (
            <div className="rounded-[0.3rem] border border-border/60 bg-background/40 px-4 py-4">
              <StepList text={instructions} dense />
            </div>
          )}

          {videoUrl && (
            <a
              href={videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 group"
            >
              <PlayCircle className="size-[18px] text-accent/75 shrink-0" strokeWidth={1.75} />
              <span className="text-[14px] font-medium text-foreground flex-1 group-hover:text-accent/75 transition-colors">
                Assistir tutorial em vídeo
              </span>
              <ExternalLink className="size-3.5 text-muted-foreground" />
            </a>
          )}

          {media.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              {media.map((m, i) => (
                <div
                  key={i}
                  className="rounded-[0.3rem] overflow-hidden border border-border/50 bg-muted/40 aspect-square"
                >
                  {m.type === "video" ? (
                    <video
                      src={m.url}
                      className="size-full object-cover"
                      controls
                      playsInline
                      preload="metadata"
                    />
                  ) : (
                    <img
                      src={m.url}
                      alt={`${resolvedLabel} — foto ilustrativa ${i + 1}`}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CopyCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          .writeText(value)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          })
          .catch(() => { /* silent — clipboard write may be blocked by browser permissions */ });
      }}
      className="shrink-0 inline-flex items-center gap-1.5 rounded-[0.3rem] border border-border/70 bg-background/60 px-3 py-2 text-[13px] font-medium text-foreground hover:bg-foreground/[0.04] active:bg-foreground/[0.06] transition-colors"
    >
      {copied ? <Check className="size-3.5 text-accent" /> : null}
      <span>{copied ? "Copiado" : "Copiar"}</span>
    </button>
  );
}

function SectionTitle({ title, intro }: { eyebrow?: string; title: string; intro?: string }) {
  return (
    <div className="pt-2 pb-1">
      <h2 className="font-serif text-[1.9rem] leading-[1.1] tracking-tight">{title}</h2>
      {intro && (
        <p className="text-[13px] text-muted-foreground mt-2 leading-relaxed max-w-[36ch]">
          {intro}
        </p>
      )}
    </div>
  );
}

function TaggedFaqs({
  faqs,
  tag,
}: {
  faqs: any[];
  tag: "chegada" | "saida" | "residencia" | "explore";
}) {
  const filtered = (faqs ?? []).filter((f) => Array.isArray(f?.tags) && f.tags.includes(tag));
  if (filtered.length === 0) return null;
  return (
    <div className="pt-2">
      <div className="mb-3 flex items-center gap-2">
        <HelpCircle className="size-4 text-muted-foreground" />
        <h3 className="ds-eyebrow text-muted-foreground">Perguntas frequentes</h3>
      </div>
      <Accordion type="single" collapsible className="space-y-1.5">
        {filtered.map((f: any, idx: number) => (
          <AccordionItem
            key={f.id}
            value={f.id}
            className="border border-border/70 rounded-[0.3rem] px-3.5 bg-card/30 hover:bg-card/60 transition-colors data-[state=open]:bg-card data-[state=open]:border-accent/40"
          >
            <AccordionTrigger className="text-left hover:no-underline py-2.5 gap-3">
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="text-[10px] font-mono text-accent/70 tabular-nums tracking-wider shrink-0">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="ds-card-title truncate">{f.question}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="text-[13.5px] leading-relaxed whitespace-pre-line text-foreground/80 pl-6 pr-1 pb-3.5 max-w-prose">
              {f.answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}

function InfoTile({ label, value, border }: { label: string; value: string; border?: boolean }) {
  return (
    <div className={`px-4 py-3 ${border ? "border-l border-border/40" : ""}`}>
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">
        {label}
      </p>
      <p className="text-[14px] mt-1 font-medium leading-snug text-foreground/95">{value}</p>
    </div>
  );
}

function TimeRow({
  kind,
  label,
  from,
  to,
  fallbackPrefix,
}: {
  kind: "in" | "out";
  label: string;
  from?: string;
  to?: string;
  fallbackPrefix: string;
}) {
  const Icon = kind === "in" ? LogIn : LogOut;
  const hasRange = !!from && !!to;
  const single = from || to || "";
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5">
      <div className="size-9 rounded-full bg-foreground/5 flex items-center justify-center shrink-0">
        <Icon className="size-[16px] text-foreground/70" strokeWidth={1.7} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground font-semibold">
          {label}
        </p>
        {hasRange ? (
          <div className="mt-0.5 flex items-baseline gap-1.5 text-[15px] font-medium text-foreground/95 leading-snug">
            <span className="tabular-nums">{from}</span>
            <ArrowRight className="size-3 text-muted-foreground/70 self-center" strokeWidth={2} />
            <span className="tabular-nums">{to}</span>
          </div>
        ) : (
          <p className="mt-0.5 text-[15px] font-medium text-foreground/95 leading-snug">
            <span className="text-muted-foreground/80 font-normal">{fallbackPrefix} </span>
            <span className="tabular-nums">{single}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function CopyCard({
  icon,
  eyebrow,
  label,
  value,
  flat,
}: {
  icon?: React.ReactNode;
  eyebrow?: string;
  label: string;
  value: string;
  flat?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard.writeText(value);
    setCopied(true);
    toast.success("Copiado!");
    setTimeout(() => setCopied(false), 1800);
  }
  if (flat) {
    return (
      <button
        type="button"
        onClick={copy}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-card/40 active:bg-card/60 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          {icon && (
            <div className="size-9 rounded-[0.3rem] bg-accent/10 text-accent/75 grid place-items-center shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            {eyebrow && (
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">
                {eyebrow}
              </p>
            )}
            <p className="text-[15px] font-semibold tracking-tight mt-0.5 break-all leading-snug">
              {value}
            </p>
          </div>
        </div>
        <div className="size-8 rounded-full bg-secondary grid place-items-center shrink-0">
          {copied ? <Check className="size-3.5 text-accent" /> : null}
        </div>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="w-full bg-card border border-border rounded-[0.3rem] p-5 flex items-center justify-between gap-4 active:scale-[0.99] transition-transform hover:border-accent/40"
    >
      <div className="flex items-center gap-4 min-w-0">
        {icon && (
          <div className="size-12 rounded-[0.3rem] bg-gradient-to-br from-accent/12 to-accent/5 text-accent/75 grid place-items-center shrink-0">
            {icon}
          </div>
        )}
        <div className="min-w-0 text-left">
          {eyebrow && (
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground font-semibold">
              {eyebrow}
            </p>
          )}
          <p className="text-lg sm:text-xl font-semibold tracking-tight mt-0.5 break-all leading-snug">
            {value}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
        </div>
      </div>
      <div className="size-9 rounded-full bg-secondary grid place-items-center shrink-0">
        {copied ? <Check className="size-4 text-accent" /> : null}
      </div>
    </button>
  );
}

function GatedCopyCard({
  icon,
  eyebrow,
  value,
  unlocked,
  requestUnlock,
  hasPin,
}: {
  icon?: React.ReactNode;
  eyebrow?: string;
  value: string;
  unlocked: boolean;
  requestUnlock: (cb?: () => void) => void;
  hasPin: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const showing = !hasPin || (unlocked && revealed);
  const masked = "•".repeat(Math.max(6, Math.min(value.length, 12)));
  function copy() {
    const doCopy = () => {
      navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copiado!");
      setTimeout(() => setCopied(false), 1500);
    };
    if (!showing)
      requestUnlock(() => {
        setRevealed(true);
        doCopy();
      });
    else doCopy();
  }
  function eye() {
    if (showing) {
      if (hasPin) setRevealed(false);
      return;
    }
    requestUnlock(() => setRevealed(true));
  }
  return (
    <div className="w-full flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div className="size-9 rounded-[0.3rem] bg-accent/10 text-accent/75 grid place-items-center shrink-0">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-semibold">
              {eyebrow}
            </p>
          )}
          <p
            className={`text-[15px] font-semibold tracking-tight mt-0.5 break-all leading-snug ${showing ? "" : "text-foreground/60"}`}
          >
            {showing ? value : masked}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={copy}
          aria-label="Copiar"
          className="size-8 rounded-full bg-secondary grid place-items-center"
        >
          {copied ? <Check className="size-3.5 text-accent" /> : null}
        </button>
        {hasPin && (
          <button
            type="button"
            onClick={eye}
            aria-label={showing ? "Ocultar" : "Visualizar"}
            className="size-8 rounded-full bg-foreground text-background grid place-items-center"
          >
            {showing ? (
              <EyeOff className="size-3.5" strokeWidth={2} />
            ) : (
              <Eye className="size-3.5" strokeWidth={2} />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function CodesTrigger({
  theme,
  timeZone,
  open,
  onToggle,
  checkinTime,
  checkinDate,
}: {
  theme: "dark" | "light";
  timeZone: string;
  open: boolean;
  onToggle: () => void;
  checkinTime: string | null;
  checkinDate?: string | null;
}) {
  // Só aparece quando o CheckinCountdown não está visível (fora da janela ativa),
  // para não duplicar. Reproduz a lógica do CheckinCountdown de forma leve.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;
  const m = checkinTime ? String(checkinTime).match(/^(\d{1,2}):(\d{2})/) : null;
  if (m) {
    // Sempre no fuso do imóvel, nunca no do aparelho do hóspede.
    const dp = (checkinDate ?? todayInTZ(timeZone, now)).split("-").map(Number);
    const target =
      dp.length === 3 && !dp.some(Number.isNaN)
        ? zonedTimeToUtc(dp[0], dp[1], dp[2], Number(m[1]), Number(m[2]), timeZone)
        : now;
    const diffMs = target.getTime() - now.getTime();
    const inCountdown = diffMs > 0;
    const inLiberated = diffMs < 0 && Math.abs(diffMs) < 3 * 60 * 60 * 1000;
    if (inCountdown || inLiberated) return null; // CheckinCountdown já cobre
  }
  const isLight = theme === "light";
  return (
    <div className="mx-4 md:mx-10 lg:mx-16 mb-3 relative z-10">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`block w-full text-left rounded-[0.3rem] border backdrop-blur-xl px-4 py-3 transition ${
          isLight
            ? "border-border bg-card/70 hover:bg-card/90"
            : "border-white/10 bg-white/[0.04] hover:bg-white/[0.07]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <p
            className={`text-[12px] font-medium inline-flex items-center gap-1.5 ${isLight ? "text-foreground/80" : "text-white/85"}`}
          >
            <KeyRound className="size-3.5 text-warning" strokeWidth={2} />
            {open ? "Ocultar senhas de acesso" : "Ver senhas de acesso"}
          </p>
          <ChevronDown
            className={`size-4 shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""} ${isLight ? "text-foreground/60" : "text-white/70"}`}
            strokeWidth={2.2}
          />
        </div>
      </button>
    </div>
  );
}

function WifiStrip({
  ssid,
  password,
  passwordSet,
  theme,
  unlocked,
  requestUnlock,
  checkinLocked,
  hasAccessRec,
  gateEnabled,
  onMissingCodes,
}: {
  ssid?: string | null;
  password?: string | null;
  passwordSet?: boolean;
  theme: "dark" | "light";
  unlocked: boolean;
  requestUnlock: (cb?: () => void) => void;
  checkinLocked: boolean;
  hasAccessRec: boolean;
  gateEnabled: boolean;
  onMissingCodes?: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const isLight = theme === "light";

  const hasPwd = !!password || !!passwordSet;
  const showing = unlocked && revealed && !!password;
  const masked = "•".repeat(12);

  function gateOk() {
    if (!hasPwd) return false;
    if (gateEnabled && !hasAccessRec) {
      toast.error("Informe seus dados de check-in para liberar a senha do Wi-Fi.");
      return false;
    }
    if (checkinLocked) {
      toast.error(
        "A senha do Wi-Fi fica disponível a partir de 24h antes do horário do check-in e até o horário do check-out. Fora dessa janela, fale com o time pelo chat do guia.",
        { duration: 9000 },
      );
      return false;
    }
    // A senha existe no imóvel mas ainda não chegou ao aparelho: em vez de
    // mostrar um campo vazio e mudo, tentamos liberar de novo.
    if (!password && onMissingCodes) {
      onMissingCodes();
      return false;
    }
    return true;
  }

  function handleEyeClick() {
    if (showing) {
      setRevealed(false);
      return;
    }
    if (!gateOk()) return;
    requestUnlock(() => setRevealed(true));
  }

  function copyPwd() {
    if (!gateOk()) return;
    requestUnlock(() => {
      setRevealed(true);
      if (password) {
        navigator.clipboard.writeText(password);
        setCopied(true);
        toast.success("Senha copiada");
        setTimeout(() => setCopied(false), 1500);
      }
    });
  }

  return (
    <div
      className={`wifi-shimmer relative overflow-hidden rounded-[0.8rem] border px-3.5 py-3 ${isLight ? "border-border bg-card shadow-[0_4px_18px_-8px_rgba(0,0,0,0.10)]" : "border-warning/20 bg-[linear-gradient(135deg,oklch(0.20_0.04_55/0.9)_0%,oklch(0.15_0.03_50/0.9)_60%,oklch(0.12_0.02_45/0.92)_100%)]"}`}
    >
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-lg ${isLight ? "bg-accent/10 text-accent/70" : "bg-warning/10 text-warning"}`}
          >
            <Wifi className="size-[15px]" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p
              className={`truncate text-[9.5px] font-semibold uppercase tracking-[0.14em] ${isLight ? "text-accent/60" : "text-warning/70"}`}
            >
              {ssid || "Rede da casa"}
            </p>
            <p
              className={`mt-0.5 truncate font-mono text-[14px] font-semibold tracking-[0.1em] ${showing ? "text-foreground" : "text-foreground/55"}`}
            >
              {hasPwd ? (showing ? password : masked) : "—"}
            </p>
          </div>
        </div>
        {hasPwd && (
          <button
            type="button"
            onClick={showing ? copyPwd : handleEyeClick}
            aria-label={showing ? "Copiar senha do Wi-Fi" : "Ver senha do Wi-Fi"}
            className={`grid size-5 shrink-0 place-items-center rounded-md transition-colors ${isLight ? "text-foreground/60 hover:text-foreground" : "text-slate-100/85 hover:text-white"}`}
          >
            {showing ? (
              copied ? (
                <Check className="size-[17px]" strokeWidth={2} />
              ) : (
                <Copy className="size-[17px]" strokeWidth={2} />
              )
            ) : (
              <Eye className="size-[17px]" strokeWidth={2} />
            )}
          </button>
        )}

      </div>
    </div>
  );

}


function AccessCodesStrip({
  gateCode,
  lockCode,
  gateCodeSet,
  lockCodeSet,
  gateLabel,
  lockLabel,
  unlocked,
  requestUnlock,
  checkinLocked,
  hasAccessRec,
  gateEnabled,
  theme,
  gateInstructions,
  lockInstructions,
  gateVideoUrl,
  lockVideoUrl,
  gateMedia,
  lockMedia,
  onShown,
  onMissingCodes,
}: {
  gateCode: string | null;
  lockCode: string | null;
  gateCodeSet?: boolean;
  lockCodeSet?: boolean;
  gateLabel: string;
  lockLabel: string;
  unlocked: boolean;
  requestUnlock: (cb?: () => void) => void;
  checkinLocked: boolean;
  hasAccessRec: boolean;
  gateEnabled: boolean;
  theme: "dark" | "light";
  gateInstructions?: string | null;
  lockInstructions?: string | null;
  gateVideoUrl?: string | null;
  lockVideoUrl?: string | null;
  gateMedia?: Array<{ url: string; type: "image" | "video" }>;
  lockMedia?: Array<{ url: string; type: "image" | "video" }>;
  onShown?: (kind: "lock" | "gate") => void;
  onMissingCodes?: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [instrOpen, setInstrOpen] = useRestorableState("g.$slug.index:AccessCodesStrip:instrOpen", false, { perInstance: true });
  const isLight = theme === "light";
  const gLabel = (gateLabel || "").trim() || "Código do Portão";
  const lLabel = (lockLabel || "").trim() || "Código da Porta";
  const hasGate = !!gateCode || !!gateCodeSet;
  const hasLock = !!lockCode || !!lockCodeSet;
  const showing = unlocked && revealed && (!!gateCode || !!lockCode);
  useEffect(() => {
    if (!showing) return;
    if (lockCode) onShown?.("lock");
    if (gateCode) onShown?.("gate");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, lockCode, gateCode]);
  const gateInstr = (gateInstructions || "").trim();
  const lockInstr = (lockInstructions || "").trim();
  const gateVid = (gateVideoUrl || "").trim();
  const lockVid = (lockVideoUrl || "").trim();
  const gateMed = (gateMedia || []).filter((m) => m && m.url);
  const lockMed = (lockMedia || []).filter((m) => m && m.url);
  const hasGateBlock = !!(gateInstr || gateVid || gateMed.length);
  const hasLockBlock = !!(lockInstr || lockVid || lockMed.length);
  const hasInstructions = hasGateBlock || hasLockBlock;

  function gateOk() {
    if (gateEnabled && !hasAccessRec) {
      toast.error("Informe seus dados de check-in para liberar os códigos.");
      return false;
    }
    if (checkinLocked) {
      toast.error(
        "Os códigos de acesso ficam disponíveis a partir de 24h antes do horário do check-in e até o horário do check-out. Fora dessa janela, fale com o time pelo chat do guia.",
        { duration: 9000 },
      );
      return false;
    }
    // Códigos existem no imóvel mas ainda não chegaram: tenta liberar de novo
    // em vez de revelar campos vazios.
    if (!gateCode && !lockCode && onMissingCodes) {
      onMissingCodes();
      return false;
    }
    return true;
  }

  function handleEyeClick() {
    if (showing) {
      setRevealed(false);
      return;
    }
    if (!gateOk()) return;
    requestUnlock(() => setRevealed(true));
  }

  const hint =
    hasGate && hasLock ? `${gLabel} e ${lLabel.toLowerCase()}` : hasGate ? gLabel : lLabel;

  const labelCls = `min-w-0 flex-1 truncate text-[9.5px] font-semibold uppercase tracking-[0.14em] ${isLight ? "text-accent/60" : "text-warning/70"}`;
  const codeCls = "mt-0.5 block truncate font-mono text-[14px] font-semibold tracking-[0.14em]";
  const helpBtn = hasInstructions ? (
    <button
      type="button"
      onClick={() => setInstrOpen(true)}
      aria-label="Ver instruções de acesso"
      className={`grid size-5 shrink-0 place-items-center rounded-full transition-colors ${isLight ? "text-accent/60 hover:text-accent" : "text-warning/70 hover:text-warning"}`}
    >
      <HelpCircle className="size-[15px]" strokeWidth={1.9} />
    </button>
  ) : null;

  return (
    <div
      className={`wifi-shimmer relative overflow-hidden rounded-[0.8rem] border px-3.5 py-3 ${isLight ? "border-border bg-card shadow-[0_4px_18px_-8px_rgba(0,0,0,0.10)]" : "border-warning/20 bg-[linear-gradient(135deg,oklch(0.20_0.04_55/0.9)_0%,oklch(0.15_0.03_50/0.9)_60%,oklch(0.12_0.02_45/0.92)_100%)]"}`}
    >
      <div className="relative flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-lg ${isLight ? "bg-accent/10 text-accent/70" : "bg-warning/10 text-warning"}`}
          >
            <KeyRound className="size-[15px]" strokeWidth={1.9} />
          </span>

          <div className="min-w-0 flex-1">
            {hasGate && (
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={labelCls}>{gLabel}</span>
                  {!showing && helpBtn}
                </div>
                <span
                  className={`${codeCls} ${showing && gateCode ? "text-foreground" : "text-foreground/55"}`}
                >
                  {showing && gateCode ? gateCode : "•".repeat(6)}
                </span>
              </div>
            )}
            {hasGate && hasLock && <div className="mt-2 border-t border-foreground/5 pt-2" />}
            {hasLock && (
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={labelCls}>{lLabel}</span>
                  {!showing && !hasGate && helpBtn}
                </div>
                <span
                  className={`${codeCls} ${showing && lockCode ? "text-foreground" : "text-foreground/55"}`}
                >
                  {showing && lockCode ? lockCode : "•".repeat(6)}
                </span>
              </div>
            )}
          </div>
        </div>

        {showing ? (
          hasInstructions ? (
            <button
              type="button"
              onClick={() => setInstrOpen(true)}
              aria-label="Ver instruções de acesso"
              className={`grid size-5 shrink-0 place-items-center rounded-md transition-colors ${isLight ? "text-accent/60 hover:text-accent" : "text-warning/70 hover:text-warning"}`}

            >
              <HelpCircle className="size-[17px]" strokeWidth={1.9} />
            </button>
          ) : null
        ) : (
          <button
            type="button"
            onClick={handleEyeClick}
            aria-label="Ver senhas de acesso"
            className={`grid size-5 shrink-0 place-items-center rounded-md transition-colors ${isLight ? "text-foreground/60 hover:text-foreground" : "text-slate-100/85 hover:text-white"}`}
          >
            <Eye className="size-[17px]" strokeWidth={2} />
          </button>
        )}

      </div>


      {hasInstructions && (
        <Dialog open={instrOpen} onOpenChange={setInstrOpen}>
          <DialogContent className="max-w-[380px] p-0 overflow-hidden rounded-[0.3rem]">
            <div className="border-b border-border/25 px-5 pb-4 pt-5 pr-14">
              <div className="flex items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-[0.3rem] bg-accent/12 text-accent">
                  <KeyRound className="size-[18px]" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 text-left">
                  <DialogTitle className="font-display text-[17px] font-bold leading-[1.5] tracking-normal">
                    Como acessar a residência
                  </DialogTitle>
                  <DialogDescription className="text-[11.5px] text-muted-foreground leading-[1.5]">
                    {hasGateBlock && hasLockBlock
                      ? `Orientações para ${gLabel.toLowerCase()} e ${lLabel.toLowerCase()}.`
                      : `Orientações para ${(hasGateBlock ? gLabel : lLabel).toLowerCase()}.`}
                  </DialogDescription>
                </div>
              </div>
            </div>
            <div className="px-5 py-4 max-h-[60vh] overflow-y-auto sg-elegant-scroll space-y-5">
              {hasGateBlock && (
                <AccessInstructionsSection
                  label={gLabel}
                  instr={gateInstr}
                  videoUrl={gateVid}
                  media={gateMed}
                />
              )}
              {hasGateBlock && hasLockBlock && <div className="h-px bg-border/50" />}
              {hasLockBlock && (
                <AccessInstructionsSection
                  label={lLabel}
                  instr={lockInstr}
                  videoUrl={lockVid}
                  media={lockMed}
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function CheckoutNoticeStrip({
  note,
  checkoutTime,
  theme,
}: {
  note: string | null;
  checkoutTime: string | null;
  theme: "dark" | "light";
}) {
  const isLight = theme === "light";
  const fmt = (s: string) => {
    const m = s.match(/^(\d{1,2}):(\d{2})/);
    return m ? `${m[1].padStart(2, "0")}h${m[2] !== "00" ? m[2] : ""}` : s;
  };
  const summary = checkoutTime
    ? `Check-out hoje até ${fmt(String(checkoutTime))}`
    : "Hoje é o seu dia de check-out";
  return (
    <div
      className={`relative overflow-hidden rounded-[0.3rem] border ${isLight ? "border-border bg-card shadow-[0_4px_18px_-8px_rgba(0,0,0,0.10)]" : "border-warning/30 bg-[linear-gradient(135deg,oklch(0.22_0.05_55/0.95)_0%,oklch(0.16_0.04_50/0.92)_60%,oklch(0.12_0.03_45/0.95)_100%)] shadow-[0_14px_40px_-18px_oklch(from_var(--accent)_l_c_h/0.55)]"}`}
    >
      <div
        className={`pointer-events-none absolute inset-0 ${isLight ? "opacity-[0.04]" : "opacity-[0.07]"} [background-image:radial-gradient(oklch(var(--accent))_1px,transparent_1px)] [background-size:14px_14px]`}
      />
      <div
        className={`pointer-events-none absolute -top-12 -right-12 size-40 rounded-full ${isLight ? "bg-accent/15" : "bg-accent/25"} blur-3xl`}
      />
      <div className="relative flex items-start gap-4 px-5 py-3.5 md:px-6 md:py-4">
        <span
          className={`relative grid size-12 shrink-0 place-items-center rounded-[0.3rem] ring-1 ${isLight ? "bg-accent/15 text-accent/80 ring-accent/20" : "bg-accent/10 text-accent/75 ring-accent/15"}`}
        >
          <LogOut className="relative size-[20px]" strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-[0.32em] text-accent/75 font-semibold">
            Aviso de check-out
          </p>
          <p className="text-[14px] text-foreground/90 font-semibold mt-1 leading-snug">
            {summary}
          </p>
          {note && (
            <p className="text-[13px] text-foreground/80 leading-relaxed whitespace-pre-line mt-1.5">
              {note}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function PinDialog({
  open,
  onOpenChange,
  slug,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  slug: string;
  onSuccess: (codes?: {
    wifi_password?: string | null;
    lock_code?: string | null;
    gate_code?: string | null;
  }) => void;
}) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitFn = useServerFn(submitAccessPin);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await submitFn({ data: { slug, pin: value.trim() } });
      if (res?.ok) {
        setValue("");
        onSuccess({
          wifi_password: res.wifi_password,
          lock_code: res.lock_code,
          gate_code: res.gate_code,
        });
      } else if ((res as any)?.reason === "window_closed") {
        toast.error(
          "Este código ainda não está liberado ou a estadia já foi encerrada. Confira com o anfitrião.",
        );
      } else {
        toast.error("Senha incorreta. Confira com o anfitrião.");
      }
    } catch {
      toast.error("Não foi possível validar a senha. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setValue("");
        onOpenChange(o);
      }}
    >
      <DialogContent
        className={cn(
          "max-w-[380px] p-0 gap-0 overflow-hidden border-white/10",
          "rounded-[0.3rem]",
          "bg-[color-mix(in_oklab,hsl(var(--background))_78%,transparent)]",
          "backdrop-blur-2xl backdrop-saturate-150",
          "shadow-[0_28px_70px_-18px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.05)_inset]",
        )}
      >
        <div className="px-6 pt-6 pb-2">
          <div className="mx-auto mb-4 grid size-11 place-items-center rounded-[0.3rem] bg-primary/12 ring-1 ring-primary/25 text-primary">
            <KeyRound className="size-[18px]" strokeWidth={2} />
          </div>
          <DialogHeader className="text-center space-y-1.5">
            <DialogTitle className="font-serif text-[20px] leading-tight tracking-tight">
              Código de Visualização
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-muted-foreground leading-relaxed px-2">
              Digite o código de visualização enviado pelo anfitrião para obter as senhas de acesso
              do imóvel.
            </DialogDescription>
          </DialogHeader>
        </div>
        <form onSubmit={submit} className="px-6 pb-6 pt-3 space-y-3">
          <label htmlFor="guide-access-pin" className="sr-only">
            Senha de acesso da hospedagem
          </label>
          <Input
            id="guide-access-pin"
            aria-label="Senha de acesso da hospedagem"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="••••••"
            autoFocus
            type="password"
            maxLength={32}
            className={cn(
              "h-[52px] rounded-[0.3rem] text-center text-[18px] tracking-[0.3em] font-semibold",
              "bg-white/[0.04] border-white/10 focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:border-primary/50",
            )}
          />
          <Button
            type="submit"
            disabled={submitting || !value.trim()}
            className={cn(
              "w-full h-[48px] rounded-full text-[14px] font-semibold",
              "bg-gradient-to-b from-primary to-[color-mix(in_oklab,hsl(var(--primary))_86%,#000)]",
              "text-primary-foreground",
              "shadow-[0_10px_28px_-8px_color-mix(in_oklab,hsl(var(--primary))_50%,transparent),0_1px_0_0_rgba(255,255,255,0.25)_inset]",
              "transition-all duration-200 hover:translate-y-[-1px]",
              "disabled:opacity-70 disabled:cursor-not-allowed",
            )}
          >
            {submitting ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                Validando…
              </span>
            ) : (
              "Liberar informações"
            )}
          </Button>
          <p className="text-[10.5px] text-center text-muted-foreground/80 pt-1">
            <Lock className="inline size-3 mr-1 -mt-0.5 text-primary/60" />
            Compartilhada apenas com hóspedes autorizados.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccessInstructionsSection({
  label,
  instr,
  videoUrl,
  media,
}: {
  label: string;
  instr: string;
  videoUrl: string;
  media: Array<{ url: string; type: "image" | "video" }>;
}) {
  const [preview, setPreview] = useRestorableState<{ url: string; type: "image" | "video" } | null>("g.$slug.index:AccessInstructionsSection:preview", null, { perInstance: true });
  function ytEmbed(u: string): string | null {
    const m = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
    return m ? `https://www.youtube.com/embed/${m[1]}` : null;
  }
  function vimeoEmbed(u: string): string | null {
    const m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    return m ? `https://player.vimeo.com/video/${m[1]}` : null;
  }
  const embed = videoUrl ? ytEmbed(videoUrl) || vimeoEmbed(videoUrl) : null;
  const isDirectVideo = videoUrl && /\.(mp4|webm|mov)(\?|$)/i.test(videoUrl);
  return (
    <section>
      <div className="flex items-center gap-2 mb-2.5">
        <span className="grid place-items-center size-8 rounded-[0.3rem] bg-accent/12 text-accent">
          <KeyRound className="size-3.5" strokeWidth={2} />
        </span>
        <h3 className="min-w-0 text-[13.5px] font-semibold leading-[1.5] tracking-normal">{label}</h3>
      </div>
      {instr && <StepList text={instr} dense compact />}
      {videoUrl && (
        <div className="mt-3 overflow-hidden rounded-[0.3rem] border border-border/40 bg-muted/30 aspect-video">
          {embed ? (
            <iframe
              src={embed}
              className="size-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : isDirectVideo ? (
            <video
              src={videoUrl}
              controls
              controlsList="nodownload"
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
              className="size-full object-cover"
            />
          ) : (
            <button
              type="button"
              onClick={() => window.open(videoUrl, "_blank", "noopener,noreferrer")}
              className="grid size-full place-items-center text-[12px] text-accent underline"
            >
              Abrir vídeo tutorial
            </button>
          )}
        </div>
      )}
      {media.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {media.map((m, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPreview(m)}
              onContextMenu={(e) => e.preventDefault()}
              className="block overflow-hidden rounded-[0.3rem] border border-border/40 bg-muted/30 aspect-square cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-accent/40"
              aria-label="Ampliar mídia"
            >
              {m.type === "video" ? (
                <video
                  src={m.url}
                  className="size-full object-cover pointer-events-none"
                  muted
                  playsInline
                />
              ) : (
                <img
                  src={m.url}
                  alt=""
                  className="size-full object-cover pointer-events-none select-none"
                  loading="lazy"
                  draggable={false}
                />
              )}
            </button>
          ))}
        </div>
      )}
      <Dialog
        open={!!preview}
        onOpenChange={(o) => {
          if (!o) setPreview(null);
        }}
      >
        <DialogContent
          className="max-w-[92vw] sm:max-w-[640px] p-0 overflow-hidden rounded-[0.3rem] bg-black/95 border-white/10"
          onContextMenu={(e) => e.preventDefault()}
        >
          <DialogTitle className="sr-only">Visualização da mídia</DialogTitle>
          <DialogDescription className="sr-only">Visualização ampliada da foto ou vídeo</DialogDescription>
          {preview && (
            <div className="relative w-full max-h-[80vh] grid place-items-center select-none">
              {preview.type === "video" ? (
                <video
                  src={preview.url}
                  controls
                  controlsList="nodownload noremoteplayback"
                  disablePictureInPicture
                  onContextMenu={(e) => e.preventDefault()}
                  className="max-h-[80vh] w-auto max-w-full"
                />
              ) : (
                <img
                  src={preview.url}
                  alt=""
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="max-h-[80vh] w-auto max-w-full object-contain select-none pointer-events-none"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
