import * as React from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import { friendlyErrorMessage } from "@/lib/friendly-error";

/**
 * ISOLAMENTO DE FALHAS DE RENDERIZAÇÃO (08/12/2026, Fase 2 de resiliência).
 *
 * Sem isto, um gráfico ou widget que quebra no render derruba a página inteira (sobe até o erro da raiz). Envolva
 * blocos independentes: a falha fica dentro do bloco, com um aviso compacto e "Recarregar".
 *
 * `resetKeys`: quando qualquer valor muda (ex.: o caminho da página), o bloco tenta de novo sozinho. Sem isso, uma
 * falha numa tela continuaria aparecendo depois de navegar para outra.
 */
export type ErrorBoundaryFallback = React.ReactNode | ((error: Error, reset: () => void) => React.ReactNode);

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: ErrorBoundaryFallback;
  /** Identificador do bloco no log (ex.: "DashboardCharts"). */
  name?: string;
  onReset?: () => void;
  resetKeys?: readonly unknown[];
  /**
   * Erros que este bloco NÃO deve segurar (ex.: `notFound`/`redirect` do roteador, que têm tratamento próprio mais
   * acima). Devolvendo `false`, o erro é relançado para o limite de cima.
   */
  shouldCatch?: (error: Error) => boolean;
}

interface State {
  error: Error | null;
}

function asError(e: unknown): Error {
  if (e instanceof Error) return e;
  // Objetos lançados pelo roteador (notFound/redirect) não são Error: preserva o original para relançar.
  if (e && typeof e === "object") return Object.assign(new Error("Erro não padrão"), { cause: e, original: e });
  return new Error(typeof e === "string" ? e : "Erro desconhecido");
}

/** O valor realmente lançado (para relançar objetos do roteador intactos). */
export function originalError(e: Error): unknown {
  return (e as Error & { original?: unknown }).original ?? e;
}

function keysChanged(a: readonly unknown[] = [], b: readonly unknown[] = []): boolean {
  return a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: asError(error) };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    const name = this.props.name ?? "anonimo";
    console.error(`[ErrorBoundary:${name}]`, error);
    try {
      reportLovableError(error, { boundary: `error_boundary:${name}`, componentStack: info.componentStack ?? undefined });
    } catch {
      /* silent — telemetry reporting failure must not break error boundary fallback */
    }
  }

  componentDidUpdate(prev: ErrorBoundaryProps): void {
    if (this.state.error && keysChanged(prev.resetKeys, this.props.resetKeys)) this.reset();
  }

  reset = (): void => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.shouldCatch && !this.props.shouldCatch(error)) throw originalError(error);
    const { fallback } = this.props;
    if (typeof fallback === "function") return fallback(error, this.reset);
    if (fallback !== undefined) return fallback;
    return <ErrorBlockFallback error={error} onRetry={this.reset} />;
  }
}

/** Aviso compacto padrão de um bloco que falhou. */
export function ErrorBlockFallback({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const detalhe = friendlyErrorMessage(error, "Erro inesperado ao montar este bloco.");
  return (
    <div
      role="alert"
      data-error-boundary
      className="flex items-start gap-3 rounded-xl border border-border/60 bg-card p-4 text-card-foreground"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Não foi possível carregar este bloco</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{detalhe}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden />
          Recarregar
        </button>
      ) : null}
    </div>
  );
}
