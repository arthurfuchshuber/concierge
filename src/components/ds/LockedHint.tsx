import * as React from "react";
import { cn } from "@/lib/utils";

/** Mensagem padrão de todo dado que veio do Airbnb e não pode ser editado aqui. */
export const AIRBNB_LOCKED_MESSAGE =
  "Informação recebida do Airbnb e só pode ser editada direto na plataforma.";

/**
 * Campo bloqueado para edição (regra do titular, 13/12/2026, sistema inteiro): NÃO há ícone de cadeado.
 * O bloqueio é mostrado só pela cor do campo (texto e fundo discretos) e, ao clicar/tocar nele, aparece
 * um balãozinho com o motivo. Nada de véu nem janela: é só um aviso ancorado no próprio campo.
 */
export function LockedHint({
  message = AIRBNB_LOCKED_MESSAGE,
  className,
  children,
}: {
  message?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const t = window.setTimeout(() => setOpen(false), 4000);
    document.addEventListener("pointerdown", close);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={cn("relative block min-w-0 cursor-not-allowed", className)}
      onClick={() => setOpen((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setOpen((v) => !v);
        } else if (e.key === "Escape") setOpen(false);
      }}
      role="button"
      tabIndex={0}
      aria-label={message}
    >
      {children}
      {open ? (
        <span
          role="status"
          className="absolute left-0 top-[calc(100%+8px)] z-50 w-[min(250px,100%)] rounded-[10px] bg-card px-3 py-2 text-left text-[12px] font-semibold leading-[1.4] text-foreground shadow-[0_12px_28px_-8px_rgba(0,0,0,0.3),0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)]"
        >
          <span
            aria-hidden
            className="absolute -top-[5px] left-[22px] size-[10px] rotate-45 bg-card shadow-[-1px_-1px_0_0_color-mix(in_oklab,var(--foreground)_12%,transparent)]"
          />
          {message}
        </span>
      ) : null}
    </span>
  );
}
