import * as React from "react";
import { AlertTriangle, Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Regra do titular (13/12/2026, sistema inteiro): campo que chega sozinho do Airbnb e não se edita aqui
 * ganha, ao lado do título, uma bolinha verde com check ("Sincronizado com o Airbnb", sem horário) quando
 * veio preenchido, ou um triângulo amarelo quando veio em branco. Ao clicar, abre um balãozinho.
 */
export function SyncedDot({ empty = false, className }: { empty?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), 3500);
    return () => window.clearTimeout(t);
  }, [open]);
  const text = empty ? "O Airbnb não enviou esta informação." : "Sincronizado com o Airbnb";
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <button
        type="button"
        aria-label={text}
        title={text}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn(
          "inline-grid size-3 place-items-center",
          empty ? "text-warning" : "rounded-full bg-[var(--color-ds-ok)] text-white",
        )}
      >
        {empty ? <AlertTriangle className="size-3.5 fill-current [&>*]:stroke-white" /> : <Check className="size-2" strokeWidth={3.6} />}
      </button>
      {open ? (
        <span
          role="status"
          className="absolute -left-10 top-[calc(100%+8px)] z-50 w-max max-w-[200px] rounded-[10px] bg-card px-3 py-2 text-[12px] font-semibold normal-case leading-[1.4] tracking-normal text-foreground shadow-[0_12px_28px_-8px_rgba(0,0,0,0.3),0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)]"
        >
          <span aria-hidden className="absolute -top-[5px] left-[41px] size-2.5 rotate-45 bg-card shadow-[-1px_-1px_0_0_color-mix(in_oklab,var(--foreground)_12%,transparent)]" />
          {text}
        </span>
      ) : null}
    </span>
  );
}
