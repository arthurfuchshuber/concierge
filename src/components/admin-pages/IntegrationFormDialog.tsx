import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchSelect } from "@/components/onboarding/fields";
import { listStakeholders } from "@/lib/stakeholders.functions";

/**
 * Janela de ação externa (Fase 59, 22/12/2026): contrato, cobrança, pagamento e cancelamentos usam a mesma casca.
 * Enquanto o pedido está em andamento a janela não fecha, para ninguém repetir a ação sem ver a resposta.
 */
export function IntegrationFormDialog({
  open,
  onClose,
  title,
  description,
  submitLabel,
  onSubmit,
  pending,
  disabled,
  destructive,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  submitLabel: string;
  onSubmit: () => void;
  pending: boolean;
  disabled?: boolean;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-w-md gap-3">
        <DialogHeader>
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">{children}</div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Voltar
          </Button>
          <Button type="button" variant={destructive ? "destructive" : "default"} onClick={onSubmit} disabled={pending || disabled}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type PartyKind = "owner" | "provider";
export type Party = { id: string; name: string; doc: string | null; email: string | null; phone: string | null; cep: string | null };

/** Proprietários e prestadores da conta de quem age. */
export function useParties(kind: PartyKind | null, enabled: boolean) {
  const listFn = useServerFn(listStakeholders);
  return useQuery({
    queryKey: ["stakeholders", kind, "integration-form"],
    queryFn: async () =>
      ((await listFn({ data: { kind: kind! } })).rows as unknown as Array<Record<string, unknown>>).map((p): Party => {
        const text = (k: string) => (typeof p[k] === "string" && p[k] ? (p[k] as string) : null);
        return { id: String(p["id"]), name: text("name") ?? "Sem nome", doc: text("doc"), email: text("email"), phone: text("phone"), cep: text("cep") };
      }),
    enabled: enabled && !!kind,
    retry: false,
  });
}

export const PARTY_LABEL: Record<PartyKind, string> = { owner: "Proprietário", provider: "Prestador de serviço" };

/** Escolha do cadastro com busca. */
export function PartySelect({ kind, value, onChange, parties, loading, failed }: { kind: PartyKind; value: string; onChange: (p: Party) => void; parties: Party[]; loading: boolean; failed: boolean }) {
  return (
    <SearchSelect
      name={kind === "owner" ? "Nome do proprietário" : "Nome do prestador"}
      value={value}
      onChange={(id) => {
        const p = parties.find((x) => x.id === id);
        if (p) onChange(p);
      }}
      options={parties.map((p) => ({ value: p.id, label: p.name, hint: p.email }))}
      searchHint="Buscar por nome ou e-mail"
      emptyText={loading ? "Carregando…" : failed ? "Não foi possível carregar os cadastros." : "Nada encontrado"}
    />
  );
}
