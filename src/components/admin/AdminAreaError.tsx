import { Link, isNotFound, isRedirect, useRouter } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { originalError } from "@/components/ui/error-boundary";

/**
 * FALHA DE UMA ÁREA DO PAINEL (08/12/2026, Fase 2 de resiliência). Aparece no lugar do conteúdo da página, com o
 * menu, a barra superior, o contexto de conta e as filas em segundo plano (`StageOutboxRunner`,
 * `SituationOutboxRunner`, `LiveSync`) intactos — ver o limite em volta do `<Outlet />` de `admin.tsx`.
 */
export function AdminAreaError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const router = useRouter();
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">
      <div
        role="alert"
        data-admin-area-error
        className="w-full max-w-md rounded-2xl border border-border/60 bg-card p-8 text-center text-card-foreground shadow-sm"
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-muted">
          <AlertTriangle className="h-5 w-5 text-muted-foreground" aria-hidden />
        </div>
        <h2 className="mt-4 font-display text-lg">Não foi possível carregar esta área</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {friendlyErrorMessage(error, "Ocorreu um erro inesperado ao abrir esta página.")}
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => {
              void router.invalidate();
              onRetry();
            }}
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
          >
            Tentar novamente
          </button>
          <Link to="/admin/dashboard" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            Ir para o Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Erros do roteador (`notFound`, `redirect`) seguem para o tratamento próprio; o resto fica na área. */
export function adminAreaShouldCatch(error: Error): boolean {
  const o = originalError(error);
  return !isNotFound(o) && !isRedirect(o);
}
