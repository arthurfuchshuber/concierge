import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

const MARGIN = 14;
const GAP = 10;
const WIDTH = 280;

/**
 * Balão de vidro fosco que abre ao tocar na seta de uma linha do card (titular, 18/12/2026), no lugar de expandir
 * o card para baixo. Regras do titular:
 * - fica o MAIS À DIREITA possível do botão que o abriu, pode passar da borda do card, mas NUNCA encosta na lateral
 *   da tela nem da janela em que o card está (14 px de margem, medida dentro da janela);
 * - anticorte: se a parte de baixo ficaria cortada, abre PARA CIMA;
 * - uma coluna; com mais de 5 linhas rola, com a barra de rolagem padrão do sistema colada na lateral do balão;
 * - fecha ao tocar fora, com Esc ou ao rolar a página. Um balão por vez (abrir outro fecha este).
 */
export function GlassPopover({
  open,
  onClose,
  anchorRef,
  children,
  scroll = false,
  label,
}: {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  /** true = mais de 5 linhas: a lista rola; false = mostra tudo, sem barra. */
  scroll?: boolean;
  label: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);

  const place = useCallback(() => {
    const a = anchorRef.current;
    const box = boxRef.current;
    if (!a || !box) return;
    const r = a.getBoundingClientRect();
    const vh = window.innerHeight;
    // Limite lateral = a janela (modal, painel) em que o card está; sem janela, a tela. Nunca encosta na lateral (14 px).
    const win = a.closest('[role="dialog"], [data-radix-dialog-content]') as HTMLElement | null;
    const wr = win?.getBoundingClientRect();
    const minX = Math.max(0, wr?.left ?? 0) + MARGIN;
    const maxX = Math.min(window.innerWidth, wr?.right ?? window.innerWidth) - MARGIN;
    const width = Math.min(WIDTH, maxX - minX);
    const cx = r.left + r.width / 2;
    const left = Math.max(minX, Math.min(cx - 18, maxX - width));
    const h = box.offsetHeight;
    let top = r.bottom + GAP;
    if (top + h > vh - 8) {
      const above = r.top - GAP - h;
      top = above >= 8 ? above : Math.max(8, vh - 8 - h);
    }
    setPos({ left: Math.round(left), top: Math.round(top), width });
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (open) place();
    else setPos(null);
  }, [open, place, children]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (boxRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = (e: Event) => {
      if (boxRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, onClose, anchorRef, place]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={label}
      className={`glass-tip ${scroll ? "" : "glass-tip-full"}`}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, width: pos?.width ?? WIDTH, visibility: pos ? "visible" : "hidden" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={scroll ? "glass-tip-list" : "flex flex-col gap-1.5"}>{children}</div>
    </div>,
    document.body,
  );
}
