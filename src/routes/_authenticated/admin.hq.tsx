import { lazy, Suspense } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { checkIsAdmin } from "@/lib/admin-subs.functions";

/**
 * WORLD HQ · FASE HQ-1 (12/12/2026) — Central de Comando executiva da ConciergeIA, exclusiva da diretoria
 * (administradores do SaaS). Anfitriões e equipes nunca chegam aqui: o `beforeLoad` confere `has_role('admin')`
 * e manda qualquer outro para `/admin/dashboard`.
 *
 * ISOLAMENTO DE DESEMPENHO: a tela, o hook de tempo real e o núcleo da telemetria só são baixados quando um admin
 * abre esta rota (`React.lazy`). Nenhum outro arquivo do app importa `@/components/hq` ou `@/lib/hq/use-hq-*`
 * (o teste da fase confere), então o pacote de anfitriões e hóspedes não ganha nenhum byte do HQ. Até o portão
 * (`hq-access`) vem sob demanda: na árvore de rotas fica só o registro de `/admin/hq`, como em qualquer rota.
 */
const WorldHqPage = lazy(() => import("@/components/hq/WorldHqPage"));

export const Route = createFileRoute("/_authenticated/admin/hq")({
  beforeLoad: async () => {
    const { guardHqAccess } = await import("@/lib/hq/hq-access");
    await guardHqAccess(() => checkIsAdmin());
  },
  head: () => ({
    meta: [{ title: "World HQ | ConciergeIA" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: WorldHqRoute,
});

function WorldHqRoute() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center bg-background">
          <p className="font-display text-sm text-muted-foreground">
            Abrindo a Central de Comando…
          </p>
        </div>
      }
    >
      <WorldHqPage />
    </Suspense>
  );
}
