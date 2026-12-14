import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";

/**
 * CÓPIA POR TOQUE LONGO, NO ESTILO DO WHATSAPP (14/12/2026, sistema inteiro).
 *
 * Segurar o dedo (ou o botão do mouse) sobre um balão, card ou dado copiável:
 *  - aos `thresholdMs` (400 ms) o container inteiro acende ("selecionado"), o aparelho vibra de leve,
 *    o texto INTEIRO vai para a área de transferência e aparece um aviso curto;
 *  - andar mais de 8 px antes disso cancela (rolar a tela nunca copia sem querer, e arrastar com o
 *    mouse no computador continua selecionando texto normalmente);
 *  - soltar, sair de cima ou o navegador cancelar o toque também cancela;
 *  - o destaque some sozinho em 1.200 ms, ou no próximo toque/clique em qualquer lugar;
 *  - o menu nativo do toque longo (lupa, alças azuis, "Copiar/Colar") não abre: o `onContextMenu`
 *    é engolido enquanto o toque está armado ou acabou de disparar, e a classe `sg-press-copy`
 *    (styles.css) tira a seleção nativa SÓ em telas de toque.
 *
 * No iPhone, o Safari só deixa escrever na área de transferência dentro de um gesto (o soltar do
 * dedo conta, o temporizador não). Se a primeira tentativa for recusada, a cópia é refeita no
 * `pointerup`; só se ela falhar de novo aparece "Não foi possível copiar".
 *
 * Dois jeitos de usar: `useLongPressCopy` (um container) e `useLongPressCopyGroup` (listas, como os
 * balões de uma conversa, em que hooks não podem ficar dentro do `map`).
 */

export const LONG_PRESS_COPY_MS = 400;
export const LONG_PRESS_MOVE_TOLERANCE_PX = 8;
export const LONG_PRESS_HIGHLIGHT_MS = 1200;
export const LONG_PRESS_VIBRATE_MS = 35;
export const LONG_PRESS_TOAST_MS = 1500;

/** Classe base de todo container copiável por toque longo. */
export const LONG_PRESS_BASE_CLASS = "sg-press-copy transition-all duration-200";
/** Destaque de "selecionado" (tokens semânticos, nunca cor fixa). */
export const LONG_PRESS_HIGHLIGHT_CLASS = "ring-2 ring-primary/50 bg-primary/10 shadow-sm";
/** Variante para containers que já têm fundo `bg-primary` (balão do próprio usuário): só o contorno. */
export const LONG_PRESS_HIGHLIGHT_ON_PRIMARY_CLASS =
  "ring-2 ring-primary/50 ring-offset-2 ring-offset-background shadow-sm";

export function longPressCopyClass(
  active: boolean,
  variant: "default" | "onPrimary" = "default",
): string {
  if (!active) return LONG_PRESS_BASE_CLASS;
  return `${LONG_PRESS_BASE_CLASS} ${
    variant === "onPrimary" ? LONG_PRESS_HIGHLIGHT_ON_PRIMARY_CLASS : LONG_PRESS_HIGHLIGHT_CLASS
  }`;
}

const INTERACTIVE =
  "button, a, input, select, textarea, label, [role='button'], [role='checkbox'], [role='switch'], [contenteditable='true']";

export type LongPressCopyOptions = {
  /** Texto copiado inteiro de uma vez (função = lido só na hora de copiar). */
  textToCopy: string | (() => string);
  /** Aviso mostrado depois de copiar. Padrão: "Copiado". */
  label?: string;
  thresholdMs?: number;
  /** Chamado depois que a cópia deu certo. */
  onCopy?: () => void;
  /** Chamado no disparo, depois do destaque (ex.: abrir as opções da mensagem). */
  onLongPress?: () => void;
  /** Clique com o botão direito no computador quando o toque longo não estava armado. */
  onContextMenu?: (e: ReactMouseEvent<HTMLElement>) => void;
  /** Toques nascidos em botões/links internos não armam a cópia (padrão: true). */
  ignoreInteractiveChildren?: boolean;
  disabled?: boolean;
};

export type LongPressCopyHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  onContextMenu: (e: ReactMouseEvent<HTMLElement>) => void;
  onClickCapture: (e: ReactMouseEvent<HTMLElement>) => void;
};

function resolveText(t: LongPressCopyOptions["textToCopy"]): string {
  return typeof t === "function" ? t() : t;
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* silent — clipboard write refused outside a user gesture; the caller retries on pointerup */
    return false;
  }
}

function vibrate() {
  try {
    navigator.vibrate?.(LONG_PRESS_VIBRATE_MS);
  } catch {
    /* silent — vibration API may be restricted or unsupported */
  }
}

type CopyState = "idle" | "trying" | "ok" | "failed";

type Press = {
  key: string;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout> | null;
  opts: LongPressCopyOptions;
  fired: boolean;
  released: boolean;
  copy: CopyState;
  text: string;
};

/** Versão para listas: um único destaque ativo por vez, identificado por `key`. */
export function useLongPressCopyGroup() {
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const press = useRef<Press | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Chave cujo próximo `click` deve ser engolido (o soltar do dedo depois do disparo). */
  const swallowClickFor = useRef<string | null>(null);
  const mounted = useRef(true);

  const clearHighlight = useCallback(() => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = null;
    if (mounted.current) setHighlightedKey(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
      if (press.current?.timer) clearTimeout(press.current.timer);
      press.current = null;
    };
  }, []);

  // O destaque some no próximo toque/clique em QUALQUER lugar da tela.
  useEffect(() => {
    if (highlightedKey === null) return;
    const onAnyPointerDown = () => clearHighlight();
    document.addEventListener("pointerdown", onAnyPointerDown, true);
    return () => document.removeEventListener("pointerdown", onAnyPointerDown, true);
  }, [highlightedKey, clearHighlight]);

  const finishCopy = useCallback((p: Press, ok: boolean) => {
    p.copy = ok ? "ok" : "failed";
    if (ok) {
      toast.success(p.opts.label ?? "Copiado", { duration: LONG_PRESS_TOAST_MS });
      p.opts.onCopy?.();
    }
  }, []);

  /** Dispara o efeito completo: destaque, vibração, cópia, aviso e `onLongPress`. */
  const fire = useCallback(
    (key: string, opts: LongPressCopyOptions, p?: Press) => {
      const current: Press =
        p ??
        ({
          key,
          x: 0,
          y: 0,
          timer: null,
          opts,
          fired: true,
          released: true,
          copy: "idle",
          text: "",
        } satisfies Press);
      current.fired = true;
      swallowClickFor.current = key;
      vibrate();
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
      setHighlightedKey(key);
      highlightTimer.current = setTimeout(() => {
        highlightTimer.current = null;
        if (mounted.current) setHighlightedKey((k) => (k === key ? null : k));
      }, LONG_PRESS_HIGHLIGHT_MS);

      const text = resolveText(opts.textToCopy);
      current.text = text;
      if (text.trim()) {
        current.copy = "trying";
        void writeClipboard(text).then((ok) => {
          if (ok) return finishCopy(current, true);
          // Recusado fora do gesto: se o dedo já saiu, tenta de novo agora (ainda dentro da ativação
          // do soltar); senão o `pointerup` refaz.
          if (current.released) {
            void writeClipboard(text).then((again) => {
              finishCopy(current, again);
              if (!again) toast.error("Não foi possível copiar");
            });
          } else {
            current.copy = "failed";
          }
        });
      }
      opts.onLongPress?.();
    },
    [finishCopy],
  );

  const cancelTimer = useCallback(() => {
    const p = press.current;
    if (p?.timer) clearTimeout(p.timer);
    if (p) p.timer = null;
  }, []);

  const release = useCallback(
    (key: string) => {
      const p = press.current;
      if (!p || p.key !== key) return;
      cancelTimer();
      p.released = true;
      if (p.fired && p.copy === "failed") {
        // Segunda tentativa DENTRO do gesto de soltar (exigência do Safari no iPhone).
        p.copy = "trying";
        void writeClipboard(p.text).then((ok) => {
          finishCopy(p, ok);
          if (!ok) toast.error("Não foi possível copiar");
        });
      }
      press.current = null;
    },
    [cancelTimer, finishCopy],
  );

  const bind = useCallback(
    (key: string, opts: LongPressCopyOptions): LongPressCopyHandlers => ({
      onPointerDown: (e) => {
        swallowClickFor.current = null;
        if (opts.disabled) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        if (opts.ignoreInteractiveChildren !== false) {
          const el = e.target as HTMLElement | null;
          const interactive = el?.closest?.(INTERACTIVE);
          if (
            interactive &&
            interactive !== e.currentTarget &&
            e.currentTarget.contains(interactive)
          )
            return;
        }
        if (press.current?.timer) clearTimeout(press.current.timer);
        const p: Press = {
          key,
          x: e.clientX,
          y: e.clientY,
          timer: null,
          opts,
          fired: false,
          released: false,
          copy: "idle",
          text: "",
        };
        p.timer = setTimeout(() => {
          p.timer = null;
          if (press.current !== p) return;
          fire(key, opts, p);
        }, opts.thresholdMs ?? LONG_PRESS_COPY_MS);
        press.current = p;
      },
      onPointerMove: (e) => {
        const p = press.current;
        if (!p || p.key !== key || !p.timer) return;
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > LONG_PRESS_MOVE_TOLERANCE_PX) {
          cancelTimer();
          press.current = null;
        }
      },
      onPointerUp: () => release(key),
      onPointerLeave: () => release(key),
      onPointerCancel: () => release(key),
      onContextMenu: (e) => {
        const p = press.current;
        const armed = !!p && p.key === key && (!!p.timer || p.fired);
        if (armed || swallowClickFor.current === key) {
          e.preventDefault();
          return;
        }
        opts.onContextMenu?.(e);
      },
      onClickCapture: (e) => {
        if (swallowClickFor.current !== key) return;
        swallowClickFor.current = null;
        e.preventDefault();
        e.stopPropagation();
      },
    }),
    [fire, cancelTimer, release],
  );

  const isHighlighted = useCallback((key: string) => highlightedKey === key, [highlightedKey]);

  /** Dispara a cópia sem toque longo (ex.: clique com o botão direito no computador). */
  const trigger = useCallback((key: string, opts: LongPressCopyOptions) => fire(key, opts), [fire]);

  return { bind, isHighlighted, highlightedKey, trigger, clearHighlight };
}

const SINGLE_KEY = "single";

/** Um container copiável por toque longo. */
export function useLongPressCopy(opts: LongPressCopyOptions) {
  const group = useLongPressCopyGroup();
  const isCopiedHighlight = group.isHighlighted(SINGLE_KEY);
  return {
    handlers: group.bind(SINGLE_KEY, opts),
    isCopiedHighlight,
    isSelected: isCopiedHighlight,
    className: longPressCopyClass(isCopiedHighlight),
    clearHighlight: group.clearHighlight,
  };
}
