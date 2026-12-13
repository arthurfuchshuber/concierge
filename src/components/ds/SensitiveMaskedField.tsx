import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { CopyValue } from "@/components/ds/CopyValue";
import { auditPiiReveal } from "@/lib/data-protection.functions";
import { isMaskedValue, maskDocument, maskPhone, maskPixKey, maskTaxId } from "@/lib/pii-mask";

export type SensitiveKind = "phone" | "taxId" | "document" | "pix";

const MASKERS: Record<SensitiveKind, (v: string) => string | null> = {
  phone: maskPhone,
  taxId: maskTaxId,
  document: maskDocument,
  pix: maskPixKey,
};

/**
 * CAMPO COM DADO PESSOAL (Fase 48, 13/12/2026): mostra o valor mascarado por padrão. O olho revela o valor
 * inteiro só depois de gravar `pii.reveal` na auditoria (quem, qual registro, qual campo). O bloco não é
 * selecionável (`select-none`), então um Ctrl+A na lista não copia dados em massa; a cópia é individual e só
 * existe com o valor revelado. Valor que já chegou mascarado do servidor (sem permissão) não tem o que revelar.
 */
export function SensitiveMaskedField({
  value,
  kind,
  entityType,
  entityId,
  field,
  format,
  copyable = true,
  copyLabel = "Copiado",
  className = "",
}: {
  value: string | null | undefined;
  kind: SensitiveKind;
  entityType: string;
  entityId: string;
  field: string;
  /** Formatação do valor revelado (ex.: telefone com DDI). */
  format?: (v: string) => string;
  copyable?: boolean;
  copyLabel?: string;
  className?: string;
}) {
  const reveal = useServerFn(auditPiiReveal);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const raw = (value ?? "").trim();
  if (!raw) return <span className={className}>—</span>;

  const alreadyMasked = isMaskedValue(raw);
  const masked = alreadyMasked ? raw : (MASKERS[kind](raw) ?? "—");
  const full = format ? format(raw) : raw;

  async function onReveal(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (shown) {
      setShown(false);
      return;
    }
    setBusy(true);
    try {
      await reveal({ data: { entityType, entityId, field } });
      setShown(true);
    } catch {
      toast.error("Não foi possível mostrar agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span
      data-sensitive-field={field}
      className={`inline-flex min-w-0 select-none items-center gap-1 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {shown && copyable ? (
        <CopyValue value={raw} label={copyLabel} className="truncate tabular-nums">{full}</CopyValue>
      ) : (
        <span className="min-w-0 truncate tabular-nums">{shown ? full : masked}</span>
      )}
      {!alreadyMasked && (
        <button
          type="button"
          onClick={onReveal}
          disabled={busy}
          aria-label={shown ? "Ocultar dado" : "Mostrar dado completo"}
          title={shown ? "Ocultar" : "Mostrar"}
          className="inline-flex shrink-0 items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:opacity-50"
        >
          {busy ? (
            <Loader2 size={12} className="animate-spin" />
          ) : shown ? (
            <EyeOff size={12} />
          ) : (
            <Eye size={12} />
          )}
        </button>
      )}
    </span>
  );
}
