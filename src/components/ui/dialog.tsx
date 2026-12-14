import { anyWindowOpenNow, dialogHandoffActive, guardNestedOutside, useOverlayLayer } from "@/lib/global-overlay-store";
import { useAntiClipWindow } from "@/hooks/useAntiClipWindow";
("use client");

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { CORNER_BACK_CLASS, CORNER_CLOSE_CLASS, CORNER_COVER_BACK_CLASS, CORNER_COVER_CLOSE_CLASS } from "@/components/ui/corner-close";
import { ownsScroll, splitWindowChildren, WindowBody } from "@/components/ui/window-body";
import { hojeExtenso, TelaCheiaTop } from "@/components/ui/tela-cheia-top";
import { TELA_CHEIA_QUERY } from "@/lib/tela-cheia";
import { InfoTip } from "@/components/ds/InfoTitle";

/**
 * REGRA DO TITULAR (13/12/2026, sistema inteiro): o subtítulo de TODO título de janela sai de baixo do título e vira um
 * balão aberto pelo "i" colado à direita do título. A janela (`DialogContent`) abre este contexto: a `DialogDescription`
 * se registra (continua no DOM, escondida, para leitores de tela) e o `DialogTitle` mostra o "i" com o mesmo texto.
 * Descrição já escondida (`sr-only`/`hidden`) não gera "i".
 */
const WindowInfoContext = React.createContext<{ textRef: React.MutableRefObject<string>; has: boolean; setHas: (v: boolean) => void } | null>(null);

function DescricaoNoBalao({ textRef }: { textRef: React.MutableRefObject<string> }) {
  const [txt] = React.useState(() => textRef.current);
  return <>{txt}</>;
}

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => {
  const [skipFade] = React.useState(() => anyWindowOpenNow() || dialogHandoffActive());
  return (
  <DialogPrimitive.Overlay
    ref={ref}
    data-dialog-overlay
    className={cn(
      "fixed inset-0 z-50 bg-background/70 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      // Janela trocada por outra: sem fade, o véu já está lá (evita o "pisca").
      skipFade && "data-[state=open]:!animate-none",
      className,
    )}
    {...props}
  />
  );
});
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** Janela obrigatória (sem "X"): só fecha quando a pessoa cumprir o que ela pede. */
    hideClose?: boolean;
    /**
     * JANELA "COMO PÁGINA" (regra global, 22/10/2026): no tablet e no celular (abaixo de `lg`) a
     * janela NÃO é tela cheia — fica logo abaixo do cabeçalho do sistema (60px + 20px de respiro),
     * com 10px nas laterais, sem "X": quem fecha é o "Voltar" no canto superior direito, na mesma
     * linha da data (`DialogDateRow`). No computador (lg+) segue centralizada, com o "X" de canto.
     * Janelas pequenas (confirmações, menus, passos) NÃO usam esta prop e mantêm o "X".
     */
    pageLike?: boolean;
    /** Véu desta janela (ex.: janela pequena POR CIMA de outra, que precisa deixar a de baixo visível). */
    overlayClassName?: string;
    /**
     * "VOLTAR" DE CANTO (11/11/2026, regra do sistema inteiro): quando a ação da janela é voltar (detalhe →
     * lista na MESMA janela), informe `onBack`. A aba do canto superior direito vira "‹ Voltar" no lugar do
     * "X" (o cabeçalho reserva `pr-24`). Sem `onBack`, o "X" de sempre.
     */
    onBack?: () => void;
    /** Janela com a foto do imóvel no topo: a aba do canto vira o véu escuro (ver `CORNER_COVER_*`). */
    cover?: boolean;
  }
>(({ className, children, hideClose, pageLike, overlayClassName, onBack, cover, ...props }, ref) => {
  const [layerRef, layerNodeRef] = useOverlayLayer("window", useAntiClipWindow(ref));
  // Janela de TELA CHEIA (`TELA_CHEIA_CLASS`, 22/11/2026) vence a "como página": no celular ela ocupa o
  // aparelho inteiro, então as classes de página (abaixo do cabeçalho, 10px nas laterais) não entram.
  const telaCheia = /(^|\s)sg-tela-cheia(\s|$)/.test(className ?? "");
  if (pageLike && telaCheia) pageLike = false;
  // Topo de página (barra do sistema + data + "‹ Voltar") em TODA janela de tela cheia, com ou sem foto de capa
  // (com capa, a foto vem logo abaixo e perde a aba de canto).
  const top = telaCheia ? <TelaCheiaTop onBack={onBack} /> : null;
  const wrapBody = !ownsScroll(className);
  const split = splitWindowChildren(children);
  const textRef = React.useRef("");
  const [hasInfo, setHasInfo] = React.useState(false);
  const infoCtx = React.useMemo(() => ({ textRef, has: hasInfo, setHas: setHasInfo }), [hasInfo]);
  return (
    <DialogPortal>
      <WindowInfoContext.Provider value={infoCtx}>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Content
        ref={layerNodeRef}
        data-page-like={pageLike ? "" : undefined}
        data-cover={cover ? "" : undefined}
        className={cn(
          // Teto de ~75% da altura da tela (pedido explícito, 24/09/2026),
          // ainda descontando o teclado (`--kb-inset`) e a margem de 3rem —
          // `min(...)` garante o menor dos dois. `sg-elegant-scroll`: barra de
          // rolagem fina e visível, igual aos demais tooltips/popovers.
          "fixed left-[50%] top-[50%] z-50 grid grid-cols-[minmax(0,1fr)] w-[calc(100%_-_2rem)] max-w-lg translate-x-[-50%] translate-y-[calc(-50%_-_var(--kb-inset,0px)_/_2)] gap-4 rounded-[var(--win-radius)] border border-[var(--panel-border)] bg-[var(--panel)] text-foreground p-5 sm:p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55),0_2px_8px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.05)] before:pointer-events-none before:absolute before:inset-x-8 before:top-0 before:h-px before:content-[''] before:bg-[image:var(--panel-hair)] duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 max-h-[min(90dvh,calc(100dvh_-_var(--kb-inset,0px)_-_3rem))]",
          pageLike &&
            "max-md:!left-[10px] max-md:!top-[80px] max-md:!h-[calc(100dvh_-_80px)] max-md:!max-h-none max-md:!w-[calc(100vw_-_20px)] max-md:!max-w-none max-md:!translate-x-0 max-md:!translate-y-0 max-md:!rounded-b-none max-md:!border-b-0",
          className,
          // ROLAGEM SÓ NO CONTEÚDO (08/11/2026): a casca nunca rola; quem rola é o `WindowBody`.
          wrapBody ? "flex flex-col !overflow-hidden" : "overflow-hidden",
        )}
        {...props}
        /* ESC VOLTA UMA CAMADA POR VEZ (22/11/2026): com "‹ Voltar" no canto (lista → item, passo → passo
           anterior), o Esc faz o mesmo que o Voltar em vez de fechar a janela inteira. Cada Esc fecha/volta só
           a última camada aberta. */
        onEscapeKeyDown={(e) => {
          props.onEscapeKeyDown?.(e);
          if (e.defaultPrevented || !onBack) return;
          e.preventDefault();
          onBack();
        }}
        /* Tela cheia no celular: o foco inicial vai para a própria janela, não para o botão de menu da barra
           (senão ele abre com o anel de foco). */
        onOpenAutoFocus={(e) => {
          props.onOpenAutoFocus?.(e);
          if (e.defaultPrevented || !top || !window.matchMedia?.(TELA_CHEIA_QUERY).matches) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus?.({ preventScroll: true });
        }}
        onPointerDownOutside={guardNestedOutside(layerRef, props.onPointerDownOutside)}
        onInteractOutside={guardNestedOutside(layerRef, props.onInteractOutside)}
      >
        {wrapBody ? (
          <>
            {top}
            {split.head}
            {split.body.length > 0 ? <WindowBody>{split.body}</WindowBody> : null}
            {split.foot.length > 0 ? <div data-window-foot className="contents">{split.foot}</div> : null}
          </>
        ) : (
          <>
            {top}
            {children}
          </>
        )}
        {onBack ? (
          <button type="button" data-window-back onClick={onBack} className={cover ? CORNER_COVER_BACK_CLASS : CORNER_BACK_CLASS}>
            <ChevronLeft className={cover ? "size-3.5" : "size-[15px]"} strokeWidth={cover ? 2.4 : 2.2} />
            Voltar
          </button>
        ) : hideClose ? null : (
          <DialogPrimitive.Close
            data-window-close
            // X OFICIAL INTEGRADO DE QUINA (08/11/2026): aba colada no canto superior direito, sem borda, com o
            // canto inferior esquerdo arredondado (12px) e o superior direito acompanhando o raio da janela.
            // Mora AQUI para valer em todas as janelas; o cabeçalho reserva `pr-12`. Abaixo de `lg`, em janela
            // "como página" (`pageLike`), ele também aparece (visível em 100% das telas).
            className={cover ? CORNER_COVER_CLOSE_CLASS : CORNER_CLOSE_CLASS}
          >
            <X className="size-[13px]" strokeWidth={1.8} />
            <span className="sr-only">Fechar</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
      </WindowInfoContext.Provider>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

/**
 * Linha de topo das janelas "como página" (mockup aprovado, 22/10/2026): data dourada igual à das
 * páginas (`PageShell`). O fechamento é só o "X" de canto (visível em todos os tamanhos de tela); a linha
 * reserva 40px à direita para nunca ficar embaixo dele.
 */
const DialogDateRow = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
  const hoje = hojeExtenso();
  return (
    <div data-dialog-date-row className={cn("flex min-w-0 items-center justify-between gap-3 pr-10", className)} {...props}>
      <p className="ds-eyebrow ds-data truncate text-[10.5px] leading-[22px] tracking-[0.2em]">
        {hoje}
      </p>
    </div>
  );
};
DialogDateRow.displayName = "DialogDateRow";

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("sg-win-head flex flex-col space-y-0.5 text-left pr-12", className)} {...props} />
);

DialogHeader.displayName = "DialogHeader";

/**
 * BOTÕES DO RODAPÉ DE JANELA (regra de 02/12/2026, sistema inteiro): mesma largura (meio a meio com 2, largura
 * total com 1), 40px de altura e a mesma fonte; o secundário com contorno e o principal com o degradê da marca.
 * Ação destrutiva mantém a cor dela, no mesmo tamanho.
 */
export const WINDOW_FOOT_BUTTONS =
  "[&>button]:h-10 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:basis-0 [&>button]:rounded-[12px] [&>button]:px-3 [&>button]:text-[14px] [&>button]:font-semibold [&>a]:h-10 [&>a]:min-w-0 [&>a]:flex-1 [&>a]:basis-0 [&>a]:rounded-[12px] [&>a]:text-[14px] [&>a]:font-semibold " +
  "[&>.bg-primary]:border-0 [&>.bg-primary]:bg-gradient-to-r [&>.bg-primary]:from-brand-purple [&>.bg-primary]:to-brand-magenta [&>.bg-primary]:text-white [&>.bg-primary]:shadow-none [&>.bg-primary:hover]:opacity-95 " +
  "[&>.border-input]:border-[color-mix(in_oklab,var(--foreground)_14%,transparent)] [&>.border-input]:bg-card [&>.border-input]:shadow-none";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // Rodapé que NUNCA some (celular): gruda na base da janela enquanto o corpo rola por cima.
      "sticky bottom-0 z-[4] mt-1 flex shrink-0 flex-row gap-2.5 border-t border-border/60 bg-card/60 p-4 backdrop-blur-sm",
      WINDOW_FOOT_BUTTONS,
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, children, ...props }, ref) => {
  const info = React.useContext(WindowInfoContext);
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn("sg-win-title text-lg font-semibold leading-none tracking-tight", className)}
      {...props}
    >
      {children}
      {info?.has ? (
        <InfoTip>
          <DescricaoNoBalao textRef={info.textRef} />
        </InfoTip>
      ) : null}
    </DialogPrimitive.Title>
  );
});
DialogTitle.displayName = "DialogTitle";

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => {
  const localRef = React.useRef<HTMLParagraphElement | null>(null);
  const info = React.useContext(WindowInfoContext);
  const escondida = /(^|\s)(sr-only|hidden)(\s|$)/.test(className ?? "");
  const setHas = info?.setHas;
  React.useEffect(() => {
    if (!setHas || escondida) return;
    setHas(true);
    return () => setHas(false);
  }, [setHas, escondida]);
  // O texto do balão acompanha a descrição a cada renderização (sem mexer em estado, para não gerar laço).
  React.useEffect(() => {
    if (info && !escondida) info.textRef.current = localRef.current?.textContent ?? "";
  });
  const viraBalao = !!info && !escondida;
  return (
    <DialogPrimitive.Description
      ref={(el) => {
        localRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) (ref as React.MutableRefObject<HTMLParagraphElement | null>).current = el;
      }}
      className={cn("sg-win-sub text-sm text-muted-foreground", className, viraBalao && "sr-only")}
      {...props}
    />
  );
});
DialogDescription.displayName = "DialogDescription";

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogDateRow,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
