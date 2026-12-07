import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useEffect } from "react";
import { ChevronLeft, Menu } from "lucide-react";
import conciergeLogo from "@/assets/concierge-logo.png";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

/** Data dourada das páginas ("Domingo, 22 de novembro"), a mesma do `PageShell`/`DialogDateRow`. */
export function hojeExtenso(): string {
  return new Date()
    .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" })
    .replace(/^\w/, (c) => c.toUpperCase());
}

/** Evento que o layout do painel escuta para abrir o menu lateral do celular. */
export const ABRIR_MENU_EVENT = "sg:abrir-menu";

const VOLTAR_CLASS =
  "inline-flex h-[26px] shrink-0 cursor-pointer items-center gap-0.5 rounded-[8px] bg-[color-mix(in_oklab,var(--foreground)_9%,transparent)] pl-1.5 pr-2.5 text-[12px] font-bold text-foreground/80 transition-colors hover:bg-[color-mix(in_oklab,var(--foreground)_16%,transparent)] hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Corte do celular: o mesmo `md` (768px) do `.sg-tela-cheia` e do `useIsMobile()`. */
const CELULAR = "(max-width: 767.98px)";

/**
 * TOPO DA JANELA DE TELA CHEIA NO CELULAR (mockup "TelaCheia-01/02" opção A, aprovado em 22/11/2026: "sempre
 * o botão voltar, e exatamente nessa posição"). Repete o cabeçalho do sistema (menu, marca e tema) e, logo
 * abaixo, a data dourada com o "‹ Voltar" à direita — o título e o subtítulo da própria janela vêm em seguida,
 * no tamanho do título de página (ver `.sg-tela-cheia` em styles.css). Só aparece abaixo de 768px (`md`), o mesmo
 * corte do `.sg-tela-cheia` e do `useIsMobile()`: de 768px para cima a janela é modal flutuante, sem este topo.
 * "‹ Voltar" volta uma camada (`onBack`) ou fecha a janela. O menu fecha a janela e abre o menu lateral.
 */
/**
 * UMA PÁGINA NUNCA FICA SOBRE OUTRA (regra de 05/12/2026). Enquanto uma tela cheia está montada, o `<html>` ganha
 * `data-tela-cheia` (contador, para telas cheias aninhadas) e, no celular, o CSS esconde a página de baixo
 * (`[data-app-shell]`) e trava a rolagem do documento: arrastar a tela para baixo não revela mais o painel.
 * Só conta abaixo de 768px (`md`): em tablet e computador a janela é flutuante e o atributo não deve existir.
 */
function useTelaCheiaAberta() {
  useEffect(() => {
    // Sem `matchMedia` (ambiente de teste) mantém o comportamento antigo.
    if (typeof window === "undefined") return;
    if (typeof window.matchMedia === "function" && !window.matchMedia(CELULAR).matches) return;
    const html = document.documentElement;
    const n = Number(html.dataset.telaCheia ?? "0") + 1;
    html.dataset.telaCheia = String(n);
    return () => {
      const left = Number(html.dataset.telaCheia ?? "1") - 1;
      if (left > 0) html.dataset.telaCheia = String(left);
      else delete html.dataset.telaCheia;
    };
  }, []);
}

/** Para telas de página inteira que não usam o `TelaCheiaTop` (ex.: troca obrigatória de senha). */
export function TelaCheiaAberta() {
  useTelaCheiaAberta();
  return null;
}

export function TelaCheiaTop({
  onBack,
  onClose,
  compact = false,
  hideDate = false,
}: {
  onBack?: () => void;
  /**
   * Janela de tela cheia que NÃO é um Dialog do Radix (ex.: central de atendimento do botão flutuante, 04/12/2026):
   * o menu e o "‹ Voltar" fecham por aqui em vez do `DialogPrimitive.Close`.
   */
  onClose?: () => void;
  /** Teclado aberto: só a linha da data com o "‹ Voltar" (a barra do sistema sai para sobrar espaço à conversa). */
  compact?: boolean;
  /**
   * Tela de UM imóvel com capa (regra global de 02/12/2026, `PropertyCover`): a data e o "‹ Voltar" são desenhados
   * SOBRE a foto pela própria tela, então aqui fica só a barra do sistema.
   */
  hideDate?: boolean;
}) {
  useTelaCheiaAberta();
  const voltar = (
    <>
      <ChevronLeft className="size-[15px]" strokeWidth={2.4} />
      Voltar
    </>
  );
  return (
    <div data-tela-cheia-top className="shrink-0 bg-background md:hidden">
      <div className={cn("flex h-[60px] items-center justify-between border-b border-border px-3", compact && "hidden")}>
        {onClose ? (
          <button
            type="button"
            className="grid size-11 place-items-center rounded-xl text-foreground transition-colors hover:bg-secondary/60"
            aria-label="Abrir menu"
            onClick={() => {
              onClose();
              window.setTimeout(() => window.dispatchEvent(new Event(ABRIR_MENU_EVENT)), 0);
            }}
          >
            <Menu className="size-5" />
          </button>
        ) : (
          <DialogPrimitive.Close
            className="grid size-11 place-items-center rounded-xl text-foreground transition-colors hover:bg-secondary/60"
            aria-label="Abrir menu"
            onClick={() => window.setTimeout(() => window.dispatchEvent(new Event(ABRIR_MENU_EVENT)), 0)}
          >
            <Menu className="size-5" />
          </DialogPrimitive.Close>
        )}
        <span className="inline-flex items-center gap-2.5">
          <img src={conciergeLogo} alt="" className="size-9 shrink-0 rounded-lg object-contain" />
          <span className="font-display text-[18px] font-bold leading-none tracking-[-0.01em]">ConciergeIA</span>
        </span>
        <ThemeToggle />
      </div>
      {/* Data no MESMO lugar da página (20px abaixo da barra, 14px da lateral, linha de 12,6px); o "‹ Voltar"
          flutua à direita, centrado na linha da data, sem empurrar o título (6px abaixo, como na página). */}
      <div className={cn("relative px-[14px]", compact ? "pt-2" : "pt-5", hideDate && "hidden")}>
        <p className="ds-eyebrow ds-data truncate pr-24 text-[10.5px] tracking-[0.2em]">{hojeExtenso()}</p>
        {onBack || onClose ? (
          <button type="button" data-window-back onClick={onBack ?? onClose} className={cn(VOLTAR_CLASS, "absolute right-[14px] z-10", compact ? "top-0" : "top-[13px]")}>
            {voltar}
          </button>
        ) : (
          <DialogPrimitive.Close data-window-close className={cn(VOLTAR_CLASS, "absolute right-[14px] top-[13px] z-10")}>
            {voltar}
          </DialogPrimitive.Close>
        )}
      </div>
    </div>
  );
}
