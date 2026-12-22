import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Loader2, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { SearchSelect } from "@/components/onboarding/fields";
import { Button } from "@/components/ui/button";
import { getCalendarMirror, startCalendarMirror, stopCalendarMirror } from "@/lib/google-calendar.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";

export const MIRROR_KEY = ["gcal-mirror"] as const;

/** Aba "Operação" (Fase 59): envia check-ins, check-outs e limpezas dos próximos 7 dias para a agenda escolhida. */
export function CalendarMirrorCard({ onReconnect, reconnecting }: { onReconnect: () => void; reconnecting: boolean }) {
  const qc = useQueryClient();
  const getFn = useServerFn(getCalendarMirror);
  const startFn = useServerFn(startCalendarMirror);
  const stopFn = useServerFn(stopCalendarMirror);
  const [ask, confirmDialog] = useConfirmDialog();
  const [chosen, setChosen] = useState("");
  const q = useQuery({ queryKey: MIRROR_KEY, queryFn: () => getFn(), retry: false });
  const m = q.data;
  useEffect(() => {
    if (!m) return;
    setChosen((c) => c || m.calendarId || m.calendars.find((x) => x.primary)?.id || "");
  }, [m]);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: MIRROR_KEY });
    void qc.invalidateQueries({ queryKey: ["gcal-events"] });
  };
  const start = useMutation({
    mutationFn: () => startFn({ data: { calendarId: chosen } }),
    onSuccess: (r) => toast.success(r.sent ? `Agenda atualizada com ${r.sent} ${r.sent === 1 ? "evento" : "eventos"}.` : "A agenda já está em dia."),
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível atualizar a agenda. Tente novamente.")),
    onSettled: refresh,
  });
  const stop = useMutation({
    mutationFn: () => stopFn({ data: {} }),
    onSuccess: () => toast.success("Envio desligado e eventos retirados da agenda."),
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível desligar agora. Tente novamente.")),
    onSettled: refresh,
  });
  if (q.isLoading) return <p className="py-6 text-center text-[12px] text-muted-foreground">Carregando…</p>;
  if (q.isError) return <p className="py-6 text-center text-[12px] text-destructive">{friendlyErrorMessage(q.error)}</p>;
  if (!m) return null;
  const mustReconnect = m.state === "reconnect" || m.calendars.length === 0;
  const busy = start.isPending || stop.isPending;
  const changing = m.active && !!m.calendarId && chosen !== m.calendarId;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 pb-1">
      <p className="text-[12px] leading-[1.5] text-muted-foreground">Check-ins, check-outs e limpezas dos próximos 7 dias entram na sua agenda com o nome e o telefone do hóspede e o link da reserva.</p>
      {mustReconnect ? (
        <>
          <p role="alert" className="text-[12px] leading-[1.5] text-warning">
            O Google ainda não liberou a criação de eventos nesta conta. Conecte de novo e aceite a permissão da agenda.
          </p>
          <Button type="button" onClick={onReconnect} disabled={reconnecting}>
            {reconnecting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Conectar de novo
          </Button>
        </>
      ) : (
        <>
          <SearchSelect icon={CalendarDays} name="Agenda que recebe os eventos" value={chosen} onChange={setChosen} options={m.calendars.map((c) => ({ value: c.id, label: c.name, hint: c.primary ? "Principal" : null }))} disabled={busy} />
          {m.active ? (
            <p className="text-[11.5px] text-muted-foreground">
              {m.state === "error" ? "A última atualização falhou. Vamos tentar de novo sozinhos." : m.lastRunAt ? `Atualizada em ${new Date(m.lastRunAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}` : "Envio ligado."}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row [&>button]:flex-1">
            {m.active ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (await ask({ title: "Desligar o envio?", description: "Os eventos que o sistema criou saem da sua agenda. Os seus eventos continuam lá.", confirmLabel: "Desligar", destructive: true })) stop.mutate();
                }}
              >
                {stop.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Unplug className="size-4" aria-hidden />}
                Desligar
              </Button>
            ) : null}
            <Button type="button" disabled={busy || !chosen} onClick={() => start.mutate()}>
              {start.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
              {!m.active ? "Ligar envio" : changing ? "Trocar agenda" : "Atualizar agora"}
            </Button>
          </div>
        </>
      )}
      {confirmDialog}
    </div>
  );
}
