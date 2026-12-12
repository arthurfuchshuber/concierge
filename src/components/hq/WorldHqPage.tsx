import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { PageShell } from "@/components/ds/PageShell";
import {
  ACTION_BUTTON_TONE,
  ACTION_ICON_LABELED,
  ACTION_LABEL,
  ACTION_SEGMENT,
} from "@/components/dashboard/panel-chrome";
import { useHqTelemetry, type HqConnection } from "@/lib/hq/use-hq-telemetry";
import type { HqTelemetryState } from "@/lib/hq/hq-telemetry";

/**
 * WORLD HQ · Central de Comando executiva (`/admin/hq`), carregada só sob demanda pela rota.
 *
 * FASE HQ-2 (12/12/2026): cabeçalho canônico do SaaS (`PageShell`: data por extenso em `ds-eyebrow ds-data`,
 * título e as ações numa peça só — conexão em tempo real e Modo TV) e a cena da cobertura com a orla de Balneário
 * Camboriú, ela também sob demanda (`React.lazy` + `<Suspense>` com um fundo elegante enquanto monta).
 *
 * ANTI-CORTE na margem direita de 360 px a 4K: a página é `min-w-0 max-w-full overflow-x-clip`, o título quebra
 * linha em vez de sumir com reticências e as ações dividem a largura da peça no celular.
 */

const PenthouseScene = lazy(() => import("@/components/hq/PenthouseScene"));

const CONNECTION_LABEL: Record<HqConnection, { long: string; short: string }> = {
  live: { long: "Conectado em tempo real", short: "Ao vivo" },
  connecting: { long: "Conectando ao tempo real…", short: "Conectando…" },
  offline: { long: "Reconectando ao tempo real…", short: "Reconectando…" },
};

export default function WorldHqPage() {
  const { telemetry, connection, error } = useHqTelemetry();
  return <WorldHqView telemetry={telemetry} connection={connection} hasError={!!error} />;
}

/** Parte visual, sem tempo real: recebe o estado pronto (os testes das fases renderizam direto). */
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

  const live = connection === "live";
  const label = CONNECTION_LABEL[connection];

  return (
    <section
      ref={rootRef}
      aria-label="World HQ"
      className={`min-w-0 max-w-full overflow-x-clip text-foreground ${
        tvMode ? "flex h-full flex-col overflow-y-auto bg-background p-4 md:p-8" : ""
      }`}
    >
      <PageShell
        title={
          <span className="block whitespace-normal break-words">
            World HQ · Central de Inteligência Autônoma
          </span>
        }
        actions={
          <>
            <span
              role="status"
              className={`${ACTION_SEGMENT} min-w-0 text-foreground lg:w-auto lg:gap-2 lg:px-3`}
            >
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
                {live ? (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                ) : null}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${live ? "bg-success" : "bg-warning"}`}
                />
              </span>
              <span className={`truncate lg:hidden ${ACTION_LABEL}`}>{label.short}</span>
              <span className={`hidden truncate lg:inline ${ACTION_LABEL}`}>{label.long}</span>
            </span>
            <button
              type="button"
              onClick={() => void toggleTv()}
              aria-pressed={tvMode}
              className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE} min-w-0 lg:w-auto lg:gap-1.5 lg:px-3`}
            >
              {tvMode ? (
                <Minimize2 className={ACTION_ICON_LABELED} aria-hidden />
              ) : (
                <Maximize2 className={ACTION_ICON_LABELED} aria-hidden />
              )}
              <span className={`truncate ${ACTION_LABEL}`}>
                {tvMode ? "Sair do modo TV" : "Modo TV"}
              </span>
            </button>
          </>
        }
      />

      {hasError ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-foreground"
        >
          Não conseguimos atualizar os números agora. Vamos tentar de novo em instantes.
        </p>
      ) : null}

      <Suspense fallback={<SceneFallback />}>
        <PenthouseScene telemetry={telemetry} tvMode={tvMode} />
      </Suspense>
    </section>
  );
}

/** Enquanto a cena monta: a silhueta da cobertura em tons do tema, sem salto de layout. */
function SceneFallback() {
  return (
    <div
      role="status"
      className="relative mt-4 w-full min-w-0 max-w-full overflow-hidden rounded-[22px] border border-border bg-card"
    >
      <div className="h-[170px] animate-pulse bg-[linear-gradient(180deg,color-mix(in_oklab,var(--foreground)_10%,var(--card)),var(--card))] sm:h-[220px] md:h-[280px] xl:h-[340px] 2xl:h-[420px]" />
      <div className="grid gap-4 p-4 md:grid-cols-2 md:gap-6 md:p-8">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-2xl border border-border bg-background"
          />
        ))}
      </div>
      <p className="font-display absolute inset-x-0 top-1/4 text-center text-sm text-muted-foreground">
        Preparando a cobertura…
      </p>
    </div>
  );
}
