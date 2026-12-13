import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { titleCase } from "@/lib/title-case";
import { useOverlayLayer } from "@/lib/global-overlay-store";

/**
 * Regra do titular (13/12/2026, sistema inteiro): o subtítulo de todo título (tela, janela, cartão do passo a
 * passo) sai de baixo do título e vira um balão aberto por um "i" colado à DIREITA do título. O "i" tem só o
 * contorno do próprio ícone (sem círculo de fundo); a setinha do balão aponta sempre para o "i" e o balão nunca
 * encosta na lateral da janela (margem mínima de 16 px, a do cartão).
 */
export function InfoTip({ children, className, label = "Mais informações", side = "bottom", align = "center", iconClassName, contentClassName }: {
  children: React.ReactNode;
  className?: string;
  label?: string;
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  iconClassName?: string;
  contentClassName?: string;
}) {
  const [open, setOpen] = React.useState(false);
  // Toda superfície flutuante entra na central de camadas (desfoque e ordem do clique fora).
  const [, layerRef] = useOverlayLayer<HTMLDivElement>("float");
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            "relative -top-px ml-2 inline-flex size-5 shrink-0 items-center justify-center align-middle text-muted-foreground transition-colors hover:text-foreground data-[state=open]:text-accent",
            className,
          )}
        >
          <Info className={cn("size-5", iconClassName)} strokeWidth={1.8} aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={layerRef}
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={16}
          avoidCollisions
          className={cn(
            "z-[200] w-[min(300px,calc(100vw-32px))] rounded-[14px] bg-card px-3.5 py-3 text-left font-sans text-[12.5px] font-medium normal-case leading-[1.5] tracking-normal text-foreground shadow-[0_18px_40px_-8px_rgba(0,0,0,0.28),0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)] outline-none",
            contentClassName,
          )}
        >
          {children}
          <PopoverPrimitive.Arrow width={14} height={7} className="fill-card" />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * Título padrão (regra do titular, 13/12/2026): Title Case, 21 px no computador e 19 px no celular, centralizado
 * (exceto páginas com menu lateral: `align="left"`), com o subtítulo no "i".
 */
export function InfoTitle({
  title,
  info,
  as: Tag = "h1",
  align = "center",
  className,
  raw = false,
  short,
}: {
  title: string;
  /** Versão curta do título no celular (1–2 palavras; regra do titular, 13/12). */
  short?: string;
  info?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  align?: "center" | "left";
  className?: string;
  /** Não aplicar o Title Case (nomes e valores de dados). */
  raw?: boolean;
}) {
  return (
    <Tag
      className={cn(
        "font-display text-[19px] font-bold leading-[1.25] text-foreground text-balance md:text-[21px]",
        align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      {short ? (
        <>
          <span className="md:hidden">{raw ? short : titleCase(short)}</span>
          <span className="hidden md:inline">{raw ? title : titleCase(title)}</span>
        </>
      ) : raw ? (
        title
      ) : (
        titleCase(title)
      )}
      {info ? <InfoTip>{info}</InfoTip> : null}
    </Tag>
  );
}
