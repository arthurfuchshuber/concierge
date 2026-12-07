import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useAreaAccess } from "@/lib/permissions/useAreaAccess";
import { ROUTE_PERMISSION_LIST } from "@/lib/permissions/routeAreas";
import { FIRST_PAGE_FALLBACK, firstAllowedPage } from "@/lib/permissions/firstPage";

export const Route = createFileRoute("/_authenticated/admin/")({
  // Título neutro enquanto as permissões carregam, antes de ir à primeira página do menu.
  head: () => ({
    meta: [
      { title: "Carregando painel… | ConciergeIA" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminEntry,
});

/**
 * Porta de entrada do painel: manda o usuário para a PRIMEIRA página do menu
 * à qual ele realmente tem acesso, na ordem do menu lateral (ver `firstPage.ts`). Sem acesso a nada, cai no dashboard e o próprio
 * layout mostra o bloqueio.
 */
function AdminEntry() {
  const navigate = useNavigate();
  const access = useAreaAccess(ROUTE_PERMISSION_LIST);

  useEffect(() => {
    if (!access.ready) return;
    const first = firstAllowedPage(access.can) ?? FIRST_PAGE_FALLBACK;
    navigate({ to: first as "/admin/dashboard", replace: true });
  }, [access.ready]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
      <Loader2 className="size-5 animate-spin" />
    </div>
  );
}
