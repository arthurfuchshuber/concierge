import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Brush, Landmark, MessageSquare, ShieldCheck } from "lucide-react";
import type {
  HqChannel,
  HqConciergeStatus,
  HqNextRelease,
  HqTelemetryState,
} from "@/lib/hq/hq-telemetry";
import { deskGlows, type DeskGlow } from "@/lib/hq/hq-scene";

/**
 * WORLD HQ · FASE HQ-2 — as 4 mesas operacionais da cobertura, alimentadas pela telemetria real.
 *
 * Tudo o que é INFORMAÇÃO usa tokens semânticos (`bg-card`, `text-foreground`, `border-border`, `success`,
 * `warning`) e Sora (`font-display`). O que é cenário (tampo de mármore, friso de latão) é decorativo e fica
 * `aria-hidden`. ANTI-CORTE: toda caixa tem `min-w-0`, textos de uma linha cortam com reticências e nenhuma mesa
 * tem largura fixa, então nada vaza a margem direita de 360 px a 4K.
 */

const CHANNEL_LABEL: Record<HqChannel, string> = {
  airbnb: "Airbnb",
  whatsapp: "WhatsApp",
  web: "Site",
};

const GLOW_BAR: Record<DeskGlow, string> = {
  warning: "bg-warning animate-pulse",
  success: "bg-success",
  idle: "bg-muted-foreground/30",
};

const GLOW_DOT: Record<DeskGlow, string> = {
  warning: "bg-warning",
  success: "bg-success",
  idle: "bg-muted-foreground",
};

function formatRelease(r: HqNextRelease): string {
  const [, m, d] = r.date.split("-");
  return [`${d}/${m}`, r.time, r.propertyTitle].filter(Boolean).join(" · ");
}

function Dot({ glow, pulse }: { glow: DeskGlow; pulse?: boolean }) {
  return (
    <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
      {pulse ? (
        <span
          className={`absolute inline-flex h-full w-full animate-ping rounded-full ${GLOW_DOT[glow]} opacity-60`}
        />
      ) : null}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${GLOW_DOT[glow]}`} />
    </span>
  );
}

/** Uma mesa: monitor/holograma com o conteúdo e, embaixo, o tampo de mármore com friso de latão (decorativo). */
export function Desk({
  index,
  compass,
  title,
  icon,
  glow,
  alert = false,
  children,
}: {
  index: number;
  compass: string;
  title: string;
  icon: ReactNode;
  glow: DeskGlow;
  alert?: boolean;
  children: ReactNode;
}) {
  return (
    <article
      aria-label={`Mesa ${index}: ${title}`}
      data-glow={glow}
      data-alert={alert ? "true" : undefined}
      className="relative min-w-0"
    >
      <div
        className={`relative min-w-0 overflow-hidden rounded-2xl border bg-card/90 p-4 text-foreground shadow-[0_20px_40px_-24px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-5 ${
          alert ? "border-warning ring-2 ring-warning/50" : "border-border"
        }`}
      >
        {/* faixa do holograma: âmbar processando/atenção, verde respondido/em dia */}
        <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${GLOW_BAR[glow]}`} />
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground"
            aria-hidden
          >
            {icon}
          </span>
          <div className="min-w-0">
            <p className="min-w-0 break-words text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
              Mesa {index} · {compass}
            </p>
            <h2 className="font-display min-w-0 break-words text-base font-semibold">{title}</h2>
          </div>
        </div>
        <div className="mt-4 min-w-0">{children}</div>
      </div>
      {/* tampo da mesa: mármore escuro com friso de latão escovado (cenário) */}
      <div
        aria-hidden
        className="mx-3 h-3 rounded-b-xl border-x border-b border-border/60 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--foreground)_22%,var(--background)),color-mix(in_oklab,var(--foreground)_38%,var(--background)))] shadow-[inset_0_1px_0_rgba(201,166,107,0.85)]"
      />
    </article>
  );
}

const CONCIERGE_STATUS: Record<HqConciergeStatus, string> = {
  processing: "Atendendo agora",
  replied: "Respondido",
  idle: "Em espera",
};

function ConciergeDesk({ c, glow }: { c: HqTelemetryState["concierge"]; glow: DeskGlow }) {
  return (
    <Desk
      index={1}
      compass="Noroeste"
      title="Concierge Hóspede"
      icon={<MessageSquare className="h-4 w-4" />}
      glow={glow}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex min-w-0 items-center gap-2 rounded-full border border-border px-2.5 py-1 font-medium">
          <Dot glow={glow} pulse={c.status === "processing"} />
          <span className="min-w-0 break-words">{CONCIERGE_STATUS[c.status]}</span>
        </span>
        {c.lastMessage ? (
          <span className="min-w-0 break-words rounded-full bg-accent px-2.5 py-1 font-medium text-foreground">
            Canal: {CHANNEL_LABEL[c.activeChannel]}
          </span>
        ) : null}
      </div>
      {c.lastMessage ? (
        <figure className="mt-3 min-w-0">
          <blockquote className="relative rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3 text-sm leading-relaxed break-words">
            “{c.lastMessage}”
          </blockquote>
          <figcaption className="mt-1.5 min-w-0 break-words text-xs text-muted-foreground">
            {c.propertyTitle ?? "Imóvel sendo identificado…"}
          </figcaption>
        </figure>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          Nenhuma mensagem de hóspede nos últimos 15 minutos.
        </p>
      )}
    </Desk>
  );
}

function VaultDesk({ v, glow }: { v: HqTelemetryState["vaultD9"]; glow: DeskGlow }) {
  const releasing = v.status === "releasing";
  return (
    <Desk
      index={2}
      compass="Nordeste"
      title="Cofre D9 & Credenciais"
      icon={<ShieldCheck className="h-4 w-4" />}
      glow={glow}
    >
      <p className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full border border-border px-2.5 py-1 text-xs font-medium">
        <Dot glow={glow} pulse={releasing} />
        <span className="min-w-0 break-words">
          {releasing ? "Liberando senhas agora" : "Cofre vigilante · senhas protegidas"}
        </span>
      </p>
      <div className="mt-3 flex min-w-0 items-baseline gap-3">
        <span className="font-display text-4xl font-semibold tabular-nums">
          {v.credentialsUnlockedToday}
        </span>
        <span className="min-w-0 text-sm text-muted-foreground">
          estadias com senhas liberadas nas últimas 24 h
        </span>
      </div>
      <p className="mt-3 min-w-0 break-words rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground">
        {v.nextScheduledRelease
          ? `Próxima liberação: ${formatRelease(v.nextScheduledRelease)}`
          : "Nenhum check-in com senha programada."}
      </p>
    </Desk>
  );
}

function Monitor({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-background px-3 py-3 sm:px-4">
      <p className="font-display text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 min-w-0 break-words text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function DispatchDesk({ d, glow }: { d: HqTelemetryState["dispatchOperations"]; glow: DeskGlow }) {
  return (
    <Desk
      index={3}
      compass="Sudoeste"
      title="Despacho & Limpeza"
      icon={<Brush className="h-4 w-4" />}
      glow={glow}
    >
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Monitor value={d.cleaningsInProgress} label="Limpezas em andamento" />
        <Monitor value={d.completedToday} label="Finalizadas hoje" />
      </div>
    </Desk>
  );
}

function GovernanceDesk({ g, glow }: { g: HqTelemetryState["governance"]; glow: DeskGlow }) {
  return (
    <Desk
      index={4}
      compass="Sudeste"
      title="Diretoria & Governança"
      icon={<Landmark className="h-4 w-4" />}
      glow={glow}
      alert={g.hasPendingDecision}
    >
      {g.hasPendingDecision ? (
        <div className="min-w-0">
          <p className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-semibold text-foreground">
            <Dot glow="warning" pulse />
            <span className="min-w-0 break-words">
              {g.pendingCount === 1
                ? "1 decisão aguardando 1 clique"
                : `${g.pendingCount} decisões aguardando 1 clique`}
            </span>
          </p>
          {g.lastDecisionTopic ? (
            <p className="mt-3 min-w-0 break-words text-sm">
              Pedido mais recente: {g.lastDecisionTopic}
            </p>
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
    </Desk>
  );
}

/** As 4 mesas na ordem da planta: Noroeste, Nordeste (linha de cima), Sudoeste, Sudeste (linha de baixo). */
export function HqDesks({ telemetry }: { telemetry: HqTelemetryState }) {
  const glows = deskGlows(telemetry);
  return (
    <>
      <ConciergeDesk c={telemetry.concierge} glow={glows.concierge} />
      <VaultDesk v={telemetry.vaultD9} glow={glows.vault} />
      <DispatchDesk d={telemetry.dispatchOperations} glow={glows.dispatch} />
      <GovernanceDesk g={telemetry.governance} glow={glows.governance} />
    </>
  );
}
