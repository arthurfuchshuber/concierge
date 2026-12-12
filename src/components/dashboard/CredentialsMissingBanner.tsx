import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useImpersonation } from "@/hooks/useImpersonation";
import { useAnyWindowOpen } from "@/lib/global-overlay-store";
import { missingCredentialsMessage } from "@/lib/property-credentials";
import { listPropertiesMissingCredentials } from "@/lib/property-credentials.functions";
import { useRestorableState } from "@/lib/window-restore";
import { QuickCredentialsDialog } from "./QuickCredentialsDialog";

/**
 * AVISO "CREDENCIAIS FALTANDO" (Fase 45, 12/12/2026): fica no topo de todas as abas do Dashboard
 * (layout `admin.dashboard.tsx`, junto do cartão de onboarding) enquanto a conta tiver imóveis ativos sem
 * código da porta, código do portão E senha do Wi-Fi. O botão abre "Credenciais rápidas" com todos eles.
 * Sem piscada: nada aparece até a consulta responder; falha de consulta = não desenha.
 * Texto em `text-foreground` sobre o fundo `bg-warning/10` (o `warning-foreground` do sistema é a cor
 * do fundo da página e sumiria nessa faixa clara).
 */
export function CredentialsMissingBanner() {
  const { impersonation } = useImpersonation();
  const ownerId = impersonation?.userId ?? null;
  const listFn = useServerFn(listPropertiesMissingCredentials);
  const q = useQuery({
    queryKey: ["credentials-missing", ownerId ?? "self"],
    queryFn: () => listFn({ data: { ownerId } }),
    staleTime: 60_000,
    retry: 1,
  });
  const [open, setOpen] = useRestorableState("credenciais-rapidas-aberta", false);
  const windowOpen = useAnyWindowOpen();
  const ids = q.data?.propertyIds ?? [];
  const n = ids.length;
  const show = q.isSuccess && n > 0 && !windowOpen;

  return (
    <>
      {show ? (
        <div className="w-full max-w-none px-3.5 pt-5 sm:px-5 lg:px-8 lg:pl-4 lg:pt-8">
          <div
            role="status"
            data-credentials-banner
            className="flex min-w-0 flex-wrap items-center gap-3 rounded-[var(--win-radius)] border border-warning/30 bg-warning/10 px-3.5 py-3 text-foreground"
          >
            <span className="grid size-[34px] shrink-0 place-items-center rounded-[var(--win-radius)] bg-warning/15 text-warning">
              <KeyRound className="size-[18px]" aria-hidden />
            </span>
            <p className="min-w-0 flex-1 basis-[220px] text-[12.5px] leading-[1.5] [overflow-wrap:anywhere] [text-wrap:pretty]">
              {missingCredentialsMessage(n)}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full shrink-0 border-warning/40 sm:w-auto"
              onClick={() => setOpen(true)}
            >
              Configurar Códigos de Acesso
            </Button>
          </div>
        </div>
      ) : null}
      <QuickCredentialsDialog open={open && n > 0} onOpenChange={setOpen} propertyIds={ids} />
    </>
  );
}
