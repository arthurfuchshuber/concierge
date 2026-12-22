import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { listReservationAlterations, resolveReservationAlteration } from "@/lib/reservation-alteration.functions";

const br = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

/** Pedido de alteração feito no Airbnb: a equipe aceita ou recusa daqui (Fase 59). A IA nunca responde por ela. */
export function AlterationRequestCard({ reservationId, conversationId }: { reservationId: string; conversationId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listReservationAlterations);
  const resolveFn = useServerFn(resolveReservationAlteration);
  const [ask, confirmDialog] = useConfirmDialog();
  const key = ["reservation-alterations", reservationId];
  const q = useQuery({ queryKey: key, queryFn: () => listFn({ data: { reservationId } }), retry: false, staleTime: 30_000, refetchInterval: 60_000 });
  const resolve = useMutation({
    mutationFn: (v: { requestId: string; decision: "accept" | "decline" }) => resolveFn({ data: { reservationId, ...v } }),
    onSuccess: (r) => toast.success(r.decision === "accept" ? "Alteração aceita. As datas mudam aqui assim que o Airbnb confirmar." : "Alteração recusada."),
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível responder ao pedido. Tente novamente.")),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["handoff-conv", conversationId] });
      void qc.invalidateQueries({ queryKey: ["handoff-list"] });
    },
  });
  const requests = q.data?.requests ?? [];
  if (!requests.length) return null;
  const now = q.data?.current;
  return (
    <>
      {requests.map((r) => {
        const period = `${br(r.checkin)} a ${br(r.checkout)}`;
        const answer = async (decision: "accept" | "decline") => {
          const ok = await ask(
            decision === "accept"
              ? { title: "Aceitar a alteração?", description: `A reserva passa para ${period}. Antes de aceitar, confira a sua política de cancelamento para esta reserva.`, confirmLabel: "Aceitar" }
              : { title: "Recusar a alteração?", description: "A reserva continua com as datas atuais e o hóspede é avisado pelo Airbnb.", confirmLabel: "Recusar", destructive: true },
          );
          if (ok) resolve.mutate({ requestId: r.requestId, decision });
        };
        return (
          <section key={r.requestId} aria-label="Pedido de alteração da reserva" className="grid w-full max-w-[420px] min-w-0 gap-3 self-center rounded-[14px] border border-border bg-card p-3.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <div className="min-w-0 text-[12.5px] leading-[1.5]">
                <p className="font-semibold">Pedido de alteração da reserva</p>
                <p>Novo período: {period}{r.guests ? ` · ${r.guests} ${r.guests === 1 ? "hóspede" : "hóspedes"}` : ""}</p>
                {now ? <p className="text-muted-foreground">Hoje: {br(now.checkin)} a {br(now.checkout)}</p> : null}
              </div>
            </div>
            <div className="flex gap-2 [&>button]:flex-1">
              <Button type="button" variant="outline" size="sm" disabled={resolve.isPending} onClick={() => void answer("decline")}>Recusar</Button>
              <Button type="button" size="sm" disabled={resolve.isPending} onClick={() => void answer("accept")}>
                {resolve.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                Aceitar
              </Button>
            </div>
          </section>
        );
      })}
      {confirmDialog}
    </>
  );
}
