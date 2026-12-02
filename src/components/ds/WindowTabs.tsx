import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

/**
 * ABAS DE JANELA — regra do sistema inteiro (aprovada em 02/12/2026, "Proposta F" da ficha do proprietário).
 *
 * Dentro de janelas (fichas, diálogos, telas cheias abertas por cima de uma página) as abas NÃO usam a barra de
 * menu das páginas (`ds-tabs` / `ds-segmented`). Usam este modelo: trilho arredondado cinza-claro de ponta a
 * ponta, abas divididas por igual e a aba ativa como uma pílula clara com leve relevo (`ds-3d` + `bg-card`).
 * Contadores ficam numa pílula pequena ao lado do rótulo. As páginas continuam com a barra própria delas.
 *
 * Anti-corte: as abas dividem a largura quando cabem; quando não cabem, o trilho rola na horizontal (com encaixe
 * no início de cada aba), sem espremer nem cortar rótulos.
 */
export const WINDOW_TABS_TRACK =
  "flex w-full min-w-0 max-w-full gap-0.5 overflow-x-auto rounded-full bg-foreground/[0.05] p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x snap-mandatory";

export const WINDOW_TAB =
  "inline-flex h-8 min-w-max flex-1 shrink-0 snap-start cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

export const WINDOW_TAB_ON = "ds-3d bg-card font-bold text-foreground";

/** Classe para `TabsPrimitive.Trigger` (o estado ativo vem do `data-state`). */
export const WINDOW_TAB_TRIGGER = `${WINDOW_TAB} data-[state=active]:ds-3d data-[state=active]:bg-card data-[state=active]:font-bold data-[state=active]:text-foreground`;

export function WindowTabCount({ n, on }: { n: number; on?: boolean }) {
  return (
    <span
      className={cn(
        "inline-grid min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-bold leading-[17px] tabular-nums",
        on ? "bg-foreground/[0.08] text-foreground" : "bg-foreground/[0.07] text-muted-foreground",
      )}
    >
      {n}
    </span>
  );
}

export type WindowTabItem<K extends string> = {
  value: K;
  label: React.ReactNode;
  count?: number;
  disabled?: boolean;
};

/** Abas de janela controladas (sem Radix). */
export function WindowTabs<K extends string>({
  items,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  items: ReadonlyArray<WindowTabItem<K>>;
  value: K;
  onChange: (value: K) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cn(WINDOW_TABS_TRACK, className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={it.disabled}
            onClick={() => onChange(it.value)}
            className={cn(WINDOW_TAB, on && WINDOW_TAB_ON)}
          >
            {it.label}
            {it.count != null ? <WindowTabCount n={it.count} on={on} /> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Lista de abas para usar com `<Tabs>` (Radix) dentro de janelas. */
export const WindowTabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List ref={ref} className={cn(WINDOW_TABS_TRACK, className)} {...props} />
));
WindowTabsList.displayName = "WindowTabsList";

export const WindowTabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger ref={ref} className={cn(WINDOW_TAB_TRIGGER, className)} {...props} />
));
WindowTabsTrigger.displayName = "WindowTabsTrigger";
