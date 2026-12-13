import * as React from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Regra do titular (13/12/2026, sistema inteiro): NÃO existe ícone de copiar. Quem quer copiar
 * uma informação clica direto em cima dela; o sistema copia e avisa "Copiado".
 */
export async function copyText(value: string, label = "Copiado"): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(label);
    return true;
  } catch {
    toast.error("Não foi possível copiar");
    return false;
  }
}

export function CopyValue({
  value,
  label = "Copiado",
  className,
  onCopied,
  children,
}: {
  value: string;
  label?: string;
  className?: string;
  onCopied?: () => void;
  children: React.ReactNode;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      title="Clique para copiar"
      aria-label={`Copiar: ${value}`}
      className={cn("min-w-0 cursor-copy", className)}
      onClick={(e) => {
        e.stopPropagation();
        void copyText(value, label).then((ok) => ok && onCopied?.());
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          void copyText(value, label).then((ok) => ok && onCopied?.());
        }
      }}
    >
      {children}
    </span>
  );
}
