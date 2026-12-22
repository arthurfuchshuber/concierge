import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Loader2, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/admin-pages/integration-window";
import { deadlineIso } from "@/components/admin-pages/ClicksignNewContractDialog";
import { IntegrationFormDialog } from "@/components/admin-pages/IntegrationFormDialog";
import { HintArea, HintField } from "@/components/onboarding/fields";
import { cancelClicksignDocument, getClicksignContract, resendClicksignNotification, updateClicksignDeadline } from "@/lib/clicksign-contracts.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";

const brDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const isoDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/**
 * Ações de um contrato do ClickSign dentro do leitor (Fase 59): prazo, quem falta assinar, reenviar o link e cancelar.
 * Quem não pode consultar o contrato vê só o arquivo, como antes.
 */
export function ContractActions({ docId, onCanceled }: { docId: string; onCanceled: () => void }) {
  const qc = useQueryClient();
  const getFn = useServerFn(getClicksignContract);
  const resendFn = useServerFn(resendClicksignNotification);
  const deadlineFn = useServerFn(updateClicksignDeadline);
  const cancelFn = useServerFn(cancelClicksignDocument);
  const [dialog, setDialog] = useState<"deadline" | "cancel" | null>(null);
  const [day, setDay] = useState("");
  const [reason, setReason] = useState("");
  const q = useQuery({ queryKey: ["clicksign-contract", docId], queryFn: () => getFn({ data: { id: docId } }), retry: false, staleTime: 15_000 });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["clicksign-contract", docId] });
    void qc.invalidateQueries({ queryKey: ["clicksign-docs"] });
    void qc.invalidateQueries({ queryKey: ["stakeholders"] });
    void qc.invalidateQueries({ queryKey: ["stakeholder-feed"] });
  };
  const fail = (fallback: string) => (e: unknown) => toast.error(friendlyErrorMessage(e, fallback));
  const resend = useMutation({
    mutationFn: (signerKey: string) => resendFn({ data: { id: docId, signerKey } }),
    onSuccess: (r) => toast.success(r.channel === "whatsapp" ? "Link reenviado por WhatsApp." : "Link reenviado por e-mail."),
    onError: fail("Não foi possível reenviar o link. Tente novamente."),
    onSettled: refresh,
  });
  const changeDeadline = useMutation({
    mutationFn: () => deadlineFn({ data: { id: docId, deadlineAt: deadlineIso(day) } }),
    onSuccess: () => {
      toast.success("Prazo atualizado.");
      setDialog(null);
    },
    onError: fail("Não foi possível mudar o prazo. Tente novamente."),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => cancelFn({ data: { id: docId, reason } }),
    onSuccess: () => {
      toast.success("Contrato cancelado.");
      setDialog(null);
      onCanceled();
    },
    onError: fail("Não foi possível cancelar o contrato. Tente novamente."),
    onSettled: refresh,
  });

  const c = q.data;
  if (q.isLoading)
    return (
      <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Consultando as assinaturas…
      </p>
    );
  if (!c) return null;
  return (
    <section aria-label="Situação do contrato" className="grid min-w-0 gap-2.5 rounded-[12px] border border-border bg-[var(--card-surface)] p-3">
      {c.cancellationReason ? <p className="text-[12px] text-destructive">Cancelado. Motivo: {c.cancellationReason}</p> : null}
      <ul className="grid min-w-0 gap-2">
        {c.signers.map((s) => (
          <li key={s.key} className="flex min-w-0 items-center gap-2">
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-[12.5px] font-semibold">{s.name}</span>
              <span className="truncate text-[11.5px] text-muted-foreground">{s.email}</span>
            </span>
            <StatusTag tone={s.signed ? "ok" : c.open ? "warn" : "neutral"}>{s.signed ? "Assinou" : c.open ? "Falta assinar" : "Não assinou"}</StatusTag>
            {c.open && s.canResend ? (
              <button type="button" disabled={resend.isPending} onClick={() => resend.mutate(s.key)} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] bg-[var(--action-sq-bg)] px-2 text-[11.5px] font-semibold hover:bg-primary/[0.08] disabled:opacity-50">
                {resend.isPending && resend.variables === s.key ? <Loader2 className="size-3 animate-spin" /> : <RotateCw className="size-3" />} Reenviar link
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {c.open ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-[var(--panel-div)] pt-2.5">
          <button
            type="button"
            onClick={() => {
              setDay(c.deadlineAt ? isoDay(c.deadlineAt) : "");
              setDialog("deadline");
            }}
            className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left text-[12px]"
          >
            <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="ds-editable truncate">{c.deadlineAt ? `Prazo: ${brDay(c.deadlineAt)}` : "Definir prazo"}</span>
          </button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              setReason("");
              setDialog("cancel");
            }}
          >
            Cancelar contrato
          </Button>
        </div>
      ) : null}
      <IntegrationFormDialog
        open={dialog === "deadline"}
        onClose={() => setDialog(null)}
        title="Novo Prazo"
        description="Escolha até quando o contrato pode ser assinado. O máximo é de 90 dias."
        submitLabel="Salvar prazo"
        pending={changeDeadline.isPending}
        disabled={!day}
        onSubmit={() => changeDeadline.mutate()}
      >
        <HintField type="date" name="Prazo para assinar" hint="Prazo para assinar" value={day} onChange={setDay} />
      </IntegrationFormDialog>
      <IntegrationFormDialog
        open={dialog === "cancel"}
        onClose={() => setDialog(null)}
        title="Cancelar Contrato"
        description="O contrato deixa de valer no ClickSign e ninguém mais consegue assinar. Não dá para desfazer."
        submitLabel="Cancelar contrato"
        destructive
        pending={cancel.isPending}
        disabled={reason.trim().length < 5}
        onSubmit={() => cancel.mutate()}
      >
        <HintArea name="Motivo do cancelamento" hint="Motivo do cancelamento" value={reason} onChange={setReason} maxLength={500} />
      </IntegrationFormDialog>
    </section>
  );
}
