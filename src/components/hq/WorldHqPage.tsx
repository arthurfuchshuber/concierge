import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Brush, Landmark, Maximize2, MessageSquare, Minimize2, ShieldCheck } from "lucide-react";
import { useHqTelemetry, type HqConnection } from "@/lib/hq/use-hq-telemetry";
import type {
  HqChannel,
  HqConciergeStatus,
  HqNextRelease,
  HqTelemetryState,
} from "@/lib/hq/hq-telemetry";

/**
 * WORLD HQ · FASE HQ-1 — Central de Comando executiva (`/admin/hq`), carregada só sob demanda pela rota.
 *
 * Diorama 2.5D: as 4 estações operacionais num piso em perspectiva (computador) e empilhadas no celular, na
 * ordem Noroeste → Nordeste → Sudoeste → Sudeste. Só tokens semânticos (`bg-card`, `text-foreground`,
 * `border-border`, `success`/`warning`), tipografia Sora (`font-display`) e regra ANTI-CORTE na margem direita:
 * nada encolhe para fora da tela, textos longos cortam com reticências e o piso inclinado nunca passa da largura.
 */

const CHANNEL_LABEL: Record<HqChannel, string> = {
  airbnb: "Airbnb",
  whatsapp: "WhatsApp",
  web: "Site",
};

const CONNECTION_LABEL: Record<HqConnection, string> = {
  live: "Conectado em tempo real",
  connecting: "Conectando ao tempo real…",
  offline: "Reconectando… os dados seguem atualizando a cada 30 s",
};

function formatRelease(r: HqNextRelease): string {
  const [, m, d] = r.date.split("-");
  return [`${d}/${m}`, r.time, r.propertyTitle].filter(Boolean).join(" · ");
}

export default function WorldHqPage() {
  const { telemetry, connection, error } = useHqTelemetry();
  return <WorldHqView telemetry={telemetry} connection={connection} hasError={!!error} />;
}

/** Parte visual, sem tempo real: recebe o estado pronto (o teste da fase renderiza direto). */
export function WorldHqView({
  telemetry,
  connection,
  hasError,
}: {
  telemetry: HqTelemetryState;
  connection: HqConnection;
  hasError: boolean;
}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [tvMode, setTvMode] = useState(false);

  useEffect(() => {
    const onChange = () =>
      setTvMode(typeof document !== "undefined" && document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleTv = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch {
      /* silent — browser refused fullscreen (iframe policy or unsupported device); the page keeps working */
    }
  }, []);

  return (
    <section
      ref={rootRef}
      aria-label="World HQ"
      className={`min-w-0 max-w-full overflow-x-clip text-foreground ${tvMode ? "h-full overflow-y-auto bg-background p-6 md:p-10" : ""}`}
    >
      <header className="flex min-w-0 flex-col gap-4 pr-1 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-[10.5px] uppercase tracking-[0.2em] text-muted-foreground">
            ConciergeIA · Matriz
          </p>
          <h1 className="font-display truncate text-xl font-semibold md:text-2xl">
            World HQ · Central de Inteligência Autônoma
          </h1>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 md:shrink-0">
          <ConnectionPill connection={connection} />
          <button
            type="button"
            onClick={() => void toggleTv()}
            aria-pressed={tvMode}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-accent"
          >
            {tvMode ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden />
            )}
            {tvMode ? "Sair do modo TV" : "Modo TV"}
          </button>
        </div>
      </header>

      {hasError ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-foreground"
        >
          Não conseguimos atualizar os números agora. Vamos tentar de novo em instantes.
        </p>
      ) : null}

      <Diorama telemetry={telemetry} />
    </section>
  );
}

function ConnectionPill({ connection }: { connection: HqConnection }) {
  const live = connection === "live";
  return (
    <span
      role="status"
      className={`inline-flex min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
        live
          ? "border-success/40 bg-success/10 text-foreground"
          : "border-warning/40 bg-warning/10 text-foreground"
      }`}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
        {live ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
        ) : null}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${live ? "bg-success" : "bg-warning"}`}
        />
      </span>
      <span className="truncate">{CONNECTION_LABEL[connection]}</span>
    </span>
  );
}

/** Piso isométrico: grade fina em perspectiva atrás das 4 estações (só no computador). */
function Diorama({ telemetry }: { telemetry: HqTelemetryState }) {
  return (
    <div className="relative mt-6 min-w-0 md:[perspective:1800px]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-4 -bottom-2 top-8 hidden rounded-[2rem] border border-border/60 bg-[linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] bg-[size:36px_36px] opacity-40 md:block md:[transform:rotateX(55deg)] md:origin-bottom"
      />
      <div className="relative grid min-w-0 gap-4 md:grid-cols-2 md:gap-6 md:origin-top md:[transform:rotateX(6deg)]">
        <ConciergeStation c={telemetry.concierge} />
        <VaultStation v={telemetry.vaultD9} />
        <DispatchStation d={telemetry.dispatchOperations} />
        <GovernanceStation g={telemetry.governance} />
      </div>
    </div>
  );
}

function Station({
  index,
  compass,
  title,
  icon,
  tone = "neutral",
  children,
}: {
  index: number;
  compass: string;
  title: string;
  icon: ReactNode;
  tone?: "neutral" | "alert";
  children: ReactNode;
}) {
  return (
    <article
      aria-label={`Estação ${index}: ${title}`}
      className={`relative min-w-0 overflow-hidden rounded-2xl border bg-card p-5 shadow-[0_14px_0_-8px_var(--border),0_24px_40px_-24px_rgba(0,0,0,0.35)] transition-colors ${
        tone === "alert" ? "border-warning ring-2 ring-warning/40" : "border-border"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
          aria-hidden
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
            Estação {index} · {compass}
          </p>
          <h2 className="font-display truncate text-base font-semibold">{title}</h2>
        </div>
      </div>
      <div className="mt-4 min-w-0">{children}</div>
    </article>
  );
}

const CONCIERGE_STATUS: Record<HqConciergeStatus, { label: string; dot: string; pulse: boolean }> =
  {
    processing: { label: "Atendendo agora", dot: "bg-warning", pulse: true },
    replied: { label: "Respondido", dot: "bg-success", pulse: false },
    idle: { label: "Em espera", dot: "bg-muted-foreground", pulse: false },
  };

function ConciergeStation({ c }: { c: HqTelemetryState["concierge"] }) {
  const s = CONCIERGE_STATUS[c.status];
  return (
    <Station
      index={1}
      compass="Noroeste"
      title="Concierge Hóspede"
      icon={<MessageSquare className="h-4 w-4" />}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-2 rounded-full border border-border px-2.5 py-1 font-medium">
          <span className="relative flex h-2 w-2" aria-hidden>
            {s.pulse ? (
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full ${s.dot} opacity-60`}
              />
            ) : null}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${s.dot}`} />
          </span>
          {s.label}
        </span>
        {c.lastMessage ? (
          <span className="rounded-full bg-accent px-2.5 py-1 font-medium text-foreground">
            Canal: {CHANNEL_LABEL[c.activeChannel]}
          </span>
        ) : null}
      </div>
      {c.lastMessage ? (
        <figure className="mt-3 min-w-0">
          <blockquote className="relative rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3 text-sm leading-relaxed break-words">
            “{c.lastMessage}”
          </blockquote>
          <figcaption className="mt-1.5 truncate text-xs text-muted-foreground">
            {c.propertyTitle ?? "Imóvel sendo identificado…"}
          </figcaption>
        </figure>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          Nenhuma mensagem de hóspede nos últimos 15 minutos.
        </p>
      )}
    </Station>
  );
}

function VaultStation({ v }: { v: HqTelemetryState["vaultD9"] }) {
  const releasing = v.status === "releasing";
  return (
    <Station
      index={2}
      compass="Nordeste"
      title="Cofre D9 & Credenciais"
      icon={<ShieldCheck className="h-4 w-4" />}
    >
      <p className="inline-flex items-center gap-2 rounded-full border border-border px-2.5 py-1 text-xs font-medium">
        <span
          className={`h-2 w-2 rounded-full ${releasing ? "bg-warning animate-pulse" : "bg-success"}`}
          aria-hidden
        />
        {releasing ? "Liberando senhas agora" : "Cofre vigilante · senhas protegidas"}
      </p>
      <div className="mt-3 flex min-w-0 items-baseline gap-3">
        <span className="font-display text-4xl font-semibold tabular-nums">
          {v.credentialsUnlockedToday}
        </span>
        <span className="min-w-0 text-sm text-muted-foreground">
          estadias com senhas liberadas nas últimas 24 h
        </span>
      </div>
      <p className="mt-3 truncate text-xs text-muted-foreground">
        {v.nextScheduledRelease
          ? `Próxima liberação: ${formatRelease(v.nextScheduledRelease)}`
          : "Nenhum check-in com senha programada."}
      </p>
    </Station>
  );
}

function Counter({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-background px-4 py-3">
      <p className="font-display text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function DispatchStation({ d }: { d: HqTelemetryState["dispatchOperations"] }) {
  return (
    <Station
      index={3}
      compass="Sudoeste"
      title="Despacho & Limpeza"
      icon={<Brush className="h-4 w-4" />}
    >
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Counter value={d.cleaningsInProgress} label="Limpezas em andamento" />
        <Counter value={d.completedToday} label="Finalizadas hoje" />
      </div>
    </Station>
  );
}

function GovernanceStation({ g }: { g: HqTelemetryState["governance"] }) {
  return (
    <Station
      index={4}
      compass="Sudeste"
      title="Diretoria & Governança"
      icon={<Landmark className="h-4 w-4" />}
      tone={g.hasPendingDecision ? "alert" : "neutral"}
    >
      {g.hasPendingDecision ? (
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-semibold text-foreground">
            <span className="h-2 w-2 animate-pulse rounded-full bg-warning" aria-hidden />
            {g.pendingCount === 1
              ? "1 decisão aguardando 1 clique"
              : `${g.pendingCount} decisões aguardando 1 clique`}
          </p>
          {g.lastDecisionTopic ? (
            <p className="mt-3 truncate text-sm">Pedido mais recente: {g.lastDecisionTopic}</p>
          ) : null}
          {g.lastDecisionConversationId ? (
            <Link
              to="/admin/atendimento"
              search={{ conv: g.lastDecisionConversationId }}
              className="mt-3 inline-flex items-center rounded-full bg-warning px-4 py-1.5 text-xs font-semibold text-warning-foreground transition hover:bg-warning/90"
            >
              Abrir decisão
            </Link>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhuma decisão pendente. A IA segue no comando.
        </p>
      )}
    </Station>
  );
}
