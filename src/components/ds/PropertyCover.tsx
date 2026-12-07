import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { CoverImage } from "@/components/ui/cover-image";
import { hojeExtenso } from "@/components/ui/tela-cheia-top";
import { cn } from "@/lib/utils";

/**
 * CABEÇALHO DE CAPA DO IMÓVEL (regra global, 02/12/2026 — 100% do SaaS: toda tela/janela de UM imóvel).
 * Mockup de referência: "Instruções de Checkout" (celular).
 *
 *  · Foto do imóvel de ponta a ponta, centralizada, com cores originais e desfoque LEVE; degradê embaixo
 *    fundindo na cor do fundo.
 *  · Celular (tela cheia, `TELA_CHEIA_CLASS` + `sg-hero-top` na janela): a data dourada e o "‹ Voltar" ficam
 *    SOBRE a foto, nos mesmos lugares da página; logo abaixo o eyebrow do contexto, o título do imóvel em
 *    branco/negrito (1 linha, reticências) e o subtítulo curto (ex.: nome do proprietário).
 *  · Computador: a mesma capa no topo da janela, com o "X" de canto em véu escuro (`cover` no DialogContent).
 *
 * Uso dentro de uma janela: `<DialogContent cover className={cn(..., "sg-hero-top", TELA_CHEIA_CLASS)}>`.
 * Uso numa página (fora de janela): `asPage` troca o título da janela por `<h1>` e o Voltar por `onBack`.
 */
export function PropertyCover({
  urls,
  eyebrow,
  title,
  sub,
  asPage,
  onBack,
  className,
}: {
  urls: Array<string | null | undefined>;
  /** Contexto acima do título (ex.: "Instruções de Checkout"). Sem ele, só título + subtítulo (mockup "Ver Informações"). */
  eyebrow?: string;
  title: string;
  sub?: ReactNode;
  /** Fora de janela (página): título em `<h1>`. Com `onBack`, o "‹ Voltar" chama ele em vez de fechar a janela. */
  asPage?: boolean;
  onBack?: () => void;
  className?: string;
}) {
  const voltarCls =
    "absolute right-[14px] top-[13px] z-[1] inline-flex h-[26px] items-center gap-0.5 rounded-[8px] bg-black/35 pl-1.5 pr-2.5 text-[12px] font-bold text-white/90 backdrop-blur-[6px] transition-colors hover:bg-black/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const titleCls =
    "relative z-[1] mt-[5.5px] block truncate font-display text-[20px] font-bold leading-[28px] text-white [text-shadow:0_1px_3px_rgba(0,0,0,.45)] lg:mt-1 lg:text-[17px] lg:leading-[24px]";
  return (
    <div
      data-property-cover
      className={cn(
        "relative flex h-[196px] shrink-0 flex-col justify-end overflow-hidden bg-secondary/60 px-[14px] pb-[30px] [--cover-fade:var(--background)] lg:h-[176px] lg:px-5 lg:pb-7",
        !asPage && "lg:[--cover-fade:var(--panel)]",
        className,
      )}
    >
      {/* Foto: centralizada, cores originais, desfoque leve (só o suficiente para as letras). */}
      <div aria-hidden className="absolute inset-0 origin-center scale-[1.03] [filter:blur(1.5px)]">
        <CoverImage urls={urls} empty={false} />
      </div>
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg,rgba(20,14,8,.50) 0%,rgba(20,14,8,.10) 32%,rgba(20,14,8,.08) 50%,rgba(20,14,8,.55) 80%,var(--cover-fade) 100%)",
        }}
      />
      {/* Celular: a data e o "‹ Voltar" sobre a foto. Numa página o Voltar aparece em todos os tamanhos. */}
      <p
        className={cn(
          "absolute left-[14px] right-24 top-5 z-[1] truncate text-[10.5px] font-bold uppercase leading-[13px] tracking-[0.2em] text-[#ecd9a6]",
          !asPage && "lg:hidden",
        )}
      >
        {hojeExtenso()}
      </p>
      {asPage ? (
        onBack ? (
          <button type="button" onClick={onBack} className={voltarCls}>
            <ChevronLeft className="size-[15px]" strokeWidth={2.4} />
            Voltar
          </button>
        ) : null
      ) : onBack ? (
        /* Janela com subtelas (ex.: detalhe dentro de Pendências): o Voltar volta um nível, não fecha. */
        <button type="button" onClick={onBack} className={cn(voltarCls, "lg:hidden")}>
          <ChevronLeft className="size-[15px]" strokeWidth={2.4} />
          Voltar
        </button>
      ) : (
        <DialogClose className={cn(voltarCls, "lg:hidden")}>
          <ChevronLeft className="size-[15px]" strokeWidth={2.4} />
          Voltar
        </DialogClose>
      )}
      {eyebrow ? (
        <div className="relative z-[1] text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/85 [text-shadow:0_1px_2px_rgba(0,0,0,.4)]">
          {eyebrow}
        </div>
      ) : null}
      {asPage ? (
        <h1 className={titleCls} title={title}>
          {title}
        </h1>
      ) : (
        <DialogTitle className={titleCls} title={title}>
          {title}
        </DialogTitle>
      )}
      {sub ? (
        <div className="relative z-[1] mt-1.5 truncate text-[14px] font-medium leading-[19.5px] text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,.4)] lg:mt-0.5 lg:text-[12.5px] lg:leading-[18px]">
          {sub}
        </div>
      ) : null}
    </div>
  );
}

/**
 * RODAPÉ DE JANELA (regra de 02/12/2026): botões com a MESMA largura (meio a meio quando forem 2; largura
 * total quando for 1), 40px de altura e a mesma fonte; o secundário com contorno e o principal com degradê.
 */
export const WINDOW_FOOT_ROW =
  "sg-foot-row flex shrink-0 gap-2.5 border-t border-[color-mix(in_oklab,var(--foreground)_7%,transparent)] bg-background px-[14px] pb-[14px] pt-3 lg:bg-transparent lg:px-4 lg:pb-4";
export const FOOT_BTN_SECONDARY =
  "inline-flex h-10 min-w-0 flex-1 basis-0 cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-[color-mix(in_oklab,var(--foreground)_14%,transparent)] bg-card px-3 text-[14px] font-semibold text-foreground transition-colors hover:bg-foreground/[0.04] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";
export const FOOT_BTN_PRIMARY =
  "inline-flex h-10 min-w-0 flex-1 basis-0 cursor-pointer items-center justify-center gap-2 rounded-[12px] border-0 bg-gradient-to-r from-brand-purple to-brand-magenta px-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-95 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0";

/** Selo "🔒 Do Airbnb" dos dados que chegam pela conexão com o Airbnb (só se editam no anúncio). */
export function FromAirbnbTag() {
  return (
    <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-foreground/[0.06] px-2 text-[11px] font-semibold text-muted-foreground">
      <svg aria-hidden viewBox="0 0 24 24" className="size-[11px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
      Do Airbnb
    </span>
  );
}
