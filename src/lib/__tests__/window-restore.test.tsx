// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";

async function loadFresh() {
  vi.resetModules();
  return import("@/lib/window-restore");
}

function flush() {
  return act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("useRestorableState — recarregar volta à última janela aberta", () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => cleanup());

  it("guarda a janela aberta e reabre após recarregar (novo carregamento do módulo)", async () => {
    let mod = await loadFresh();
    function Win() {
      const [open, setOpen] = mod.useRestorableState("custo-total", false);
      return <button onClick={() => setOpen(true)}>{open ? "aberta" : "fechada"}</button>;
    }
    render(<Win />);
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    expect(screen.getByRole("button").textContent).toBe("aberta");
    // "Recarregar": a página some sem rodar a desmontagem do React e o módulo é carregado de novo.
    document.body.innerHTML = "";
    mod = await loadFresh();
    render(<Win />);
    await flush();
    expect(screen.getByRole("button").textContent).toBe("aberta");
  });

  it("fechar a janela apaga o registro", async () => {
    const mod = await loadFresh();
    function Win() {
      const [open, setOpen] = mod.useRestorableState("x", false);
      return <button onClick={() => setOpen(!open)}>{String(open)}</button>;
    }
    render(<Win />);
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    expect(window.sessionStorage.getItem("ci-janelas")).toBeNull();
  });

  it("sair da página (desmontar) não deixa a janela para reabrir depois", async () => {
    const mod = await loadFresh();
    function Win() {
      const [, setOpen] = mod.useRestorableState("y", false);
      useEffect(() => setOpen(true), [setOpen]);
      return null;
    }
    const r = render(<Win />);
    await flush();
    expect(window.sessionStorage.getItem("ci-janelas")).not.toBeNull();
    r.unmount();
    expect(window.sessionStorage.getItem("ci-janelas")).toBeNull();
  });

  it("o mesmo componente em escopos diferentes não se confunde", async () => {
    let mod = await loadFresh();
    function Card({ label }: { label: string }) {
      const [open, setOpen] = mod.useRestorableState("card:1", false);
      return <button data-testid={label} onClick={() => setOpen(true)}>{String(open)}</button>;
    }
    const tree = () => (
      <>
        <Card label="kanban" />
        <mod.RestoreScope name="kpi:checkins">
          <Card label="janela" />
        </mod.RestoreScope>
      </>
    );
    render(tree());
    await flush();
    act(() => screen.getByTestId("janela").click());
    await flush();
    document.body.innerHTML = "";
    mod = await loadFresh();
    render(tree());
    await flush();
    expect(screen.getByTestId("janela").textContent).toBe("true");
    expect(screen.getByTestId("kanban").textContent).toBe("false");
  });

  it("o valor restaurado vence o efeito de montagem que zera a tela", async () => {
    let mod = await loadFresh();
    function Win() {
      const [open, setOpen] = mod.useRestorableState("w", false);
      const [card, setCard] = mod.useRestorableState<string | null>("w:card", null);
      useEffect(() => {
        if (!open) setCard(null);
      }, [open, setCard]);
      return (
        <button onClick={() => (setOpen(true), setCard("c9"))}>
          {String(open)}|{card ?? "-"}
        </button>
      );
    }
    render(<Win />);
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    document.body.innerHTML = "";
    mod = await loadFresh();
    render(<Win />);
    await flush();
    expect(screen.getByRole("button").textContent).toBe("true|c9");
  });

  it("valor que não sobrevive ao JSON (função, Set) nunca é guardado", async () => {
    const mod = await loadFresh();
    function Win() {
      const [, setV] = mod.useRestorableState<unknown>("z", null);
      useEffect(() => setV({ fn: () => 1 }), [setV]);
      return null;
    }
    render(<Win />);
    await flush();
    expect(window.sessionStorage.getItem("ci-janelas")).toBeNull();
  });
});
