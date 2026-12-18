import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useImpersonation } from "@/hooks/useImpersonation";
import { listActivityOperatorsFn } from "@/lib/activity.functions";

/**
 * ABAS DA EQUIPE (Fase 51, 18/12/2026): "Equipe & Permissões" | "Atividade da Equipe", em linha única (ds-segmented).
 * Só aparecem para quem pode auditar a equipe (titular, co-titular ou administrador). Para os demais a página de
 * Equipe continua exatamente como antes, sem abas.
 */
export function EquipeTabs({ current }: { current: "equipe" | "atividade" }) {
  const navigate = useNavigate();
  const operatorsFn = useServerFn(listActivityOperatorsFn);
  const { impersonation } = useImpersonation();
  const acctId = impersonation?.userId ?? null;
  const allowed = useQuery({
    queryKey: ["activity-operators", acctId],
    queryFn: () => operatorsFn({ data: { accountOwnerId: acctId } }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  if (current === "equipe" && !allowed.isSuccess) return null;
  return (
    <Tabs
      value={current}
      onValueChange={(v) => navigate({ to: v === "atividade" ? "/admin/equipe/atividade" : "/admin/equipe" })}
      className="mb-4"
    >
      <TabsList>
        <TabsTrigger value="equipe">Equipe & Permissões</TabsTrigger>
        <TabsTrigger value="atividade">Atividade da Equipe</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
