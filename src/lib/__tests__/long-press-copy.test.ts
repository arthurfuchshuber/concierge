import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import {
  LONG_PRESS_COPY_MS,
  LONG_PRESS_HIGHLIGHT_CLASS,
  LONG_PRESS_HIGHLIGHT_MS,
  longPressCopyClass,
  useLongPressCopy,
  useLongPressCopyGroup,
} from "@/lib/use-long-press-copy";

type Ev = Record<string, unknown>;
function pointer(extra: Ev = {}) {
  const el = document.createElement("div");
  return {
    pointerType: "touch",
    button: 0,
    clientX: 100,
    clientY: 100,
    target: el,
    currentTarget: el,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...extra,
  } as never;
}

let writeText: ReturnType<typeof vi.fn>;
let vibrate: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  writeText = vi.fn().mockResolvedValue(undefined);
  vibrate = vi.fn();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
  toastMock.success.mockClear();
  toastMock.error.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("useLongPressCopy", () => {
  it("dispara aos 400 ms: copia o texto inteiro, vibra, acende e avisa", async () => {
    const onCopy = vi.fn();
    const { result } = renderHook(() =>
      useLongPressCopy({
        textToCopy: "Mensagem inteira\ncom duas linhas",
        label: "Mensagem copiada",
        onCopy,
      }),
    );
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS - 1));
    expect(writeText).not.toHaveBeenCalled();
    expect(result.current.isCopiedHighlight).toBe(false);

    act(() => vi.advanceTimersByTime(1));
    await flush();
    expect(writeText).toHaveBeenCalledWith("Mensagem inteira\ncom duas linhas");
    expect(vibrate).toHaveBeenCalledWith(35);
    expect(result.current.isCopiedHighlight).toBe(true);
    expect(result.current.isSelected).toBe(true);
    expect(result.current.className).toContain("ring-primary/50");
    expect(toastMock.success).toHaveBeenCalledWith("Mensagem copiada", { duration: 1500 });
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it("usa 'Copiado' quando não há rótulo", async () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(toastMock.success).toHaveBeenCalledWith("Copiado", { duration: 1500 });
  });

  it("cancela com movimento acima de 8 px (rolagem nunca copia)", () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => result.current.handlers.onPointerMove(pointer({ clientX: 106, clientY: 106 }))); // ~8,49 px
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS * 2));
    expect(writeText).not.toHaveBeenCalled();
    expect(result.current.isCopiedHighlight).toBe(false);
  });

  it("tolera tremida de até 8 px", async () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => result.current.handlers.onPointerMove(pointer({ clientX: 105, clientY: 105 }))); // ~7,07 px
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(writeText).toHaveBeenCalledWith("abc");
  });

  it.each(["onPointerUp", "onPointerLeave", "onPointerCancel"] as const)(
    "cancela em %s antes do tempo",
    (h) => {
      const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
      act(() => result.current.handlers.onPointerDown(pointer()));
      act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS - 50));
      act(() => result.current.handlers[h](pointer()));
      act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
      expect(writeText).not.toHaveBeenCalled();
      expect(vibrate).not.toHaveBeenCalled();
    },
  );

  it("o destaque expira em 1.200 ms", async () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(result.current.isCopiedHighlight).toBe(true);
    act(() => vi.advanceTimersByTime(LONG_PRESS_HIGHLIGHT_MS - 1));
    expect(result.current.isCopiedHighlight).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.isCopiedHighlight).toBe(false);
  });

  it("o destaque some no próximo toque em qualquer lugar", async () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(result.current.isCopiedHighlight).toBe(true);
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(result.current.isCopiedHighlight).toBe(false);
  });

  it("botão direito/do meio do mouse não arma o toque longo", () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer({ pointerType: "mouse", button: 2 })));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    expect(writeText).not.toHaveBeenCalled();
  });

  it("engole o menu nativo enquanto armado e o clique que vem depois do disparo", async () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    const ctx = pointer();
    act(() => result.current.handlers.onContextMenu(ctx));
    expect(
      (ctx as unknown as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault,
    ).toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    act(() => result.current.handlers.onPointerUp(pointer()));
    const click = pointer() as unknown as {
      preventDefault: ReturnType<typeof vi.fn>;
      stopPropagation: ReturnType<typeof vi.fn>;
    };
    act(() => result.current.handlers.onClickCapture(click as never));
    expect(click.stopPropagation).toHaveBeenCalled();
    // só o primeiro clique é engolido
    const click2 = pointer() as unknown as { stopPropagation: ReturnType<typeof vi.fn> };
    act(() => result.current.handlers.onClickCapture(click2 as never));
    expect(click2.stopPropagation).not.toHaveBeenCalled();
  });

  it("menu do botão direito sem toque longo segue para o chamador", () => {
    const onContextMenu = vi.fn();
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc", onContextMenu }));
    const ctx = pointer();
    act(() => result.current.handlers.onContextMenu(ctx));
    expect(onContextMenu).toHaveBeenCalledTimes(1);
  });

  it("toque nascido num botão interno não arma (a menos que o chamador peça)", () => {
    const parent = document.createElement("div");
    const btn = document.createElement("button");
    parent.appendChild(btn);
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() =>
      result.current.handlers.onPointerDown(pointer({ target: btn, currentTarget: parent })),
    );
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    expect(writeText).not.toHaveBeenCalled();

    const { result: r2 } = renderHook(() =>
      useLongPressCopy({ textToCopy: "abc", ignoreInteractiveChildren: false }),
    );
    act(() => r2.current.handlers.onPointerDown(pointer({ target: btn, currentTarget: parent })));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    expect(writeText).toHaveBeenCalledWith("abc");
  });

  it("Safari: cópia recusada no temporizador é refeita ao soltar o dedo", async () => {
    writeText.mockRejectedValueOnce(new Error("NotAllowedError")).mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc", label: "Copiado" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(toastMock.success).not.toHaveBeenCalled();
    act(() => result.current.handlers.onPointerUp(pointer()));
    await flush();
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(toastMock.success).toHaveBeenCalledWith("Copiado", { duration: 1500 });
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("falha nas duas tentativas avisa em português simples", async () => {
    writeText.mockRejectedValue(new Error("NotAllowedError"));
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc" }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    act(() => result.current.handlers.onPointerUp(pointer()));
    await flush();
    expect(toastMock.error).toHaveBeenCalledWith("Não foi possível copiar");
  });

  it("texto vazio não copia nem avisa, mas chama onLongPress", async () => {
    const onLongPress = vi.fn();
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "  ", onLongPress }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(writeText).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("disabled não arma", () => {
    const { result } = renderHook(() => useLongPressCopy({ textToCopy: "abc", disabled: true }));
    act(() => result.current.handlers.onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe("useLongPressCopyGroup", () => {
  it("só um item aceso por vez e trigger copia sem toque longo", async () => {
    const { result } = renderHook(() => useLongPressCopyGroup());
    act(() => result.current.bind("a", { textToCopy: "A" }).onPointerDown(pointer()));
    act(() => vi.advanceTimersByTime(LONG_PRESS_COPY_MS));
    await flush();
    expect(result.current.isHighlighted("a")).toBe(true);
    expect(result.current.isHighlighted("b")).toBe(false);

    act(() => result.current.trigger("b", { textToCopy: "B", label: "Mensagem copiada" }));
    await flush();
    expect(result.current.isHighlighted("a")).toBe(false);
    expect(result.current.isHighlighted("b")).toBe(true);
    expect(writeText).toHaveBeenLastCalledWith("B");
  });
});

describe("classes e regras de estilo", () => {
  it("usa só tokens semânticos no destaque", () => {
    expect(LONG_PRESS_HIGHLIGHT_CLASS).toBe("ring-2 ring-primary/50 bg-primary/10 shadow-sm");
    expect(longPressCopyClass(false)).not.toContain("ring-");
    expect(longPressCopyClass(true, "onPrimary")).not.toContain("bg-primary/10");
    const src = readFileSync(path.resolve(__dirname, "../use-long-press-copy.ts"), "utf8");
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("seleção nativa sai só em telas de toque (mouse continua selecionando)", () => {
    const css = readFileSync(path.resolve(__dirname, "../../styles.css"), "utf8");
    const block = css.slice(css.indexOf("@media (pointer: coarse) {\n  .sg-press-copy"));
    expect(block).toContain("-webkit-touch-callout: none");
    expect(block).toContain("user-select: none");
  });

  it("aplicado no Assistente, no Atendimento, no CopyValue e nos cards da Operação", () => {
    const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");
    expect(read("components/assistant/AssistantPanel.tsx")).toContain("useLongPressCopy(");
    const conv = read("components/handoff/ConversationView.tsx");
    expect(conv).toContain("useLongPressCopyGroup()");
    expect(conv).toMatch(/if \(allowed\.edit \|\| allowed\.delete\) setActionMsg\(m\)/);
    expect(read("components/ds/CopyValue.tsx")).toContain("useLongPressCopy(");
    const ops = read("components/dashboard/OperationWorkspace.tsx");
    expect(ops).toContain('label: "Código da reserva copiado"');
    expect(ops).toContain('label: "Telefone copiado"');
  });
});
