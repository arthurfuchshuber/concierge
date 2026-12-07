// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { useConfirmDialog, type ConfirmDialogOptions } from "@/hooks/useConfirmDialog";

afterEach(() => cleanup());

let ask: ((o: ConfirmDialogOptions) => Promise<boolean>) | null = null;
function Host() {
  const [askConfirm, dialog] = useConfirmDialog();
  ask = askConfirm;
  return <>{dialog}</>;
}

const OPTS: ConfirmDialogOptions = {
  title: "Assumir atendimento?",
  description: "Esta conversa está sendo atendida por Ana. Tem certeza que deseja assumir?",
  confirmLabel: "Sim, assumir",
};

describe("useConfirmDialog — confirmação na janela padrão (sem window.confirm)", () => {
  it("abre com título, mensagem e botões; confirmar resolve true e fecha", async () => {
    render(<Host />);
    let p!: Promise<boolean>;
    act(() => {
      p = ask!(OPTS);
    });
    expect(screen.getByText("Assumir atendimento?")).toBeTruthy();
    expect(screen.getByText(/atendida por Ana/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sim, assumir" }));
    await expect(p).resolves.toBe(true);
    expect(screen.queryByText("Assumir atendimento?")).toBeNull();
  });

  it("cancelar resolve false", async () => {
    render(<Host />);
    let p!: Promise<boolean>;
    act(() => {
      p = ask!(OPTS);
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await expect(p).resolves.toBe(false);
  });

  it("um pedido novo encerra o anterior como não confirmado", async () => {
    render(<Host />);
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = ask!(OPTS);
    });
    act(() => {
      second = ask!({ ...OPTS, title: "Excluir tag?", confirmLabel: "Excluir" });
    });
    await expect(first).resolves.toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    await expect(second).resolves.toBe(true);
  });
});
