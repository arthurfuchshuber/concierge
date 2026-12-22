import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ban, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { HintArea } from "@/components/onboarding/fields";
import { ActionSquare, StatusTag, type StatusTone } from "@/components/admin-pages/integration-window";
import { IntegrationFormDialog } from "@/components/admin-pages/IntegrationFormDialog";
import { cancelNfse, fiscalOverview } from "@/lib/fiscal/fiscal.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";

export const FISCAL_NOTES_KEY = ["fiscal-notes"] as const;
export const NOTE_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  authorized: { label: "Autorizada", tone: "ok" },
  cancel_requested: { label: "Cancelando", tone: "warn" },
  cancelled: { label: "Cancelada", tone: "bad" },
  rejected: { label: "Recusada", tone: "bad" },
};
const MIN = 15;
const MAX = 255;
const brDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Aba "Notas" (Fase 59): notas emitidas e "Cancelar NFS-e" com justificativa, só para o titular. */
export function FiscalNotesTab({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(fiscalOverview);
  const cancelFn = useServerFn(cancelNfse);
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const [why, setWhy] = useState("");
  const q = useQuery({
    queryKey: [...FISCAL_NOTES_KEY, companyId],
    queryFn: () => listFn({ data: {} }),
    retry: false,
    // Só enquanto há cancelamento em confirmação: a resposta da prefeitura chega depois.
    refetchInterval: (s) => (s.state.data?.enabled && s.state.data.documents.some((d) => d.status === "cancel_requested") ? 30_000 : false),
  });
  const cancel = useMutation({
    mutationFn: () => cancelFn({ data: { documentId: target!.id, justification: why } }),
    onSuccess: (r) => {
      if (r.state === "cancelled") toast.success(r.message);
      else if (r.state === "refused") toast.error(r.message);
      else toast(r.message);
      setTarget(null);
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível cancelar a nota. Tente novamente.")),
    onSettled: () => qc.invalidateQueries({ queryKey: FISCAL_NOTES_KEY }),
  });
  const size = why.trim().length;
  if (q.isLoading) return <div className="grid place-items-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError) return <p className="py-6 text-center text-[12px] text-destructive">Não foi possível carregar as notas. Tente novamente.</p>;
  const notes = (q.data?.enabled ? q.data.documents : []).filter((d) => d.companyId === companyId && d.direction === "issued");
  if (!notes.length) return <p className="py-6 text-center text-[12px] text-muted-foreground">Nenhuma nota emitida ainda.</p>;
  return (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
        {notes.map((d, i) => {
          const st = NOTE_STATUS[d.status] ?? { label: "Em processamento", tone: "warn" as const };
          const label = d.protocol ? `Nota ${d.protocol}` : "Nota de serviço";
          return (
            <div key={d.id} data-clip-row className={`flex min-w-0 items-center gap-2 py-2.5 ${i ? "border-t border-[var(--panel-div)]" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-semibold">{label}</p>
                <p className="truncate text-[11.5px] text-muted-foreground">
                  {d.canceledAt ? `Cancelada em ${brDay(d.canceledAt)}${d.cancellationProtocol ? ` · Protocolo ${d.cancellationProtocol}` : ""}` : `Emitida em ${brDay(d.authorizedAt ?? d.createdAt)}`}
                </p>
                {d.status === "cancelled" && d.cancellationJustification ? <p className="line-clamp-2 text-[11.5px] text-muted-foreground">Motivo: {d.cancellationJustification}</p> : null}
              </div>
              <StatusTag tone={st.tone}>{st.label}</StatusTag>
              {d.status === "authorized" ? (
                <ActionSquare label="Cancelar NFS-e" onClick={() => { setWhy(""); setTarget({ id: d.id, label }); }}>
                  <Ban />
                </ActionSquare>
              ) : null}
            </div>
          );
        })}
      </div>
      <IntegrationFormDialog
        open={!!target}
        onClose={() => setTarget(null)}
        title="Cancelar NFS-e"
        description={`${target?.label ?? "A nota"} perde a validade na prefeitura. Não dá para desfazer, e cada município tem o próprio prazo.`}
        submitLabel="Cancelar nota"
        destructive
        pending={cancel.isPending}
        disabled={size < MIN || size > MAX}
        onSubmit={() => cancel.mutate()}
      >
        <HintArea name="Justificativa" hint="Justificativa (mínimo de 15 caracteres)" value={why} onChange={setWhy} maxLength={MAX} counter={`${size} de ${MAX}${size < MIN ? ` · mínimo ${MIN}` : ""}`} />
      </IntegrationFormDialog>
    </>
  );
}
