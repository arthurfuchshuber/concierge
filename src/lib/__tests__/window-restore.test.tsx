// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";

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

// FASE 48.2 (13/12/2026): sair pela tela de bloqueio congela as janelas para a volta depois da entrada.
describe("useRestorableState — congelamento na reautenticação (Fase 48.2)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });
  afterEach(() => cleanup());

  function setSessionUser(id: string) {
    window.localStorage.setItem("sb-test-auth-token", JSON.stringify({ user: { id } }));
  }

  it("congelado: desmontar NÃO apaga `ci-janelas` e a remontagem reidrata a janela", async () => {
    let mod = await loadFresh();
    function Win() {
      const [open, setOpen] = mod.useRestorableState("proprietario:detalhe", false);
      const [step, setStep] = mod.useRestorableState("proprietario:etapa", 1);
      return (
        <button onClick={() => (setOpen(true), setStep(3))}>
          {String(open)}|{step}
        </button>
      );
    }
    const r = render(<Win />);
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    const before = window.sessionStorage.getItem("ci-janelas");
    expect(before).not.toBeNull();

    mod.freezeWindowRestoreForReauth("u-1");
    expect(window.sessionStorage.getItem("ci-reauthing")).toBe("1");
    r.unmount(); // a página sai para /auth (navegação no próprio app: a desmontagem roda)
    expect(window.sessionStorage.getItem("ci-janelas")).toBe(before);

    // Volta da entrada: carregamento completo na mesma aba, mesma pessoa.
    setSessionUser("u-1");
    mod = await loadFresh();
    expect(mod.consumeReauthFreeze()).toBe(true);
    expect(window.sessionStorage.getItem("ci-reauthing")).toBeNull();
    render(<Win />);
    await flush();
    expect(screen.getByRole("button").textContent).toBe("true|3");
  });

  it("sem congelamento a desmontagem continua apagando (navegação normal não reabre nada)", async () => {
    const mod = await loadFresh();
    function Win() {
      const [, setOpen] = mod.useRestorableState("y", false);
      useEffect(() => setOpen(true), [setOpen]);
      return null;
    }
    const r = render(<Win />);
    await flush();
    mod.freezeWindowRestoreForReauth("u-1");
    expect(mod.consumeReauthFreeze()).toBe(true);
    expect(mod.consumeReauthFreeze()).toBe(false);
    r.unmount();
    expect(window.sessionStorage.getItem("ci-janelas")).toBeNull();
  });

  it("outra pessoa entrando na mesma aba não herda as janelas congeladas", async () => {
    let mod = await loadFresh();
    function Win() {
      const [open, setOpen] = mod.useRestorableState("custo-total", false);
      return <button onClick={() => setOpen(true)}>{String(open)}</button>;
    }
    const r = render(<Win />);
    await flush();
    act(() => screen.getByRole("button").click());
    await flush();
    mod.freezeWindowRestoreForReauth("u-1");
    r.unmount();
    expect(window.sessionStorage.getItem("ci-janelas")).not.toBeNull();

    setSessionUser("u-2");
    mod = await loadFresh();
    expect(window.sessionStorage.getItem("ci-janelas")).toBeNull();
    expect(window.sessionStorage.getItem("ci-reauthing")).toBeNull();
    render(<Win />);
    await flush();
    expect(screen.getByRole("button").textContent).toBe("false");
  });
});

describe("Fase 48.2 — tela de bloqueio, entrada e abertura preservam a tela exata", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

  it("a saída pela tela de bloqueio congela as janelas e leva o endereço completo em `next`", () => {
    const guard = src("src/components/auth/SessionLockOverlay.tsx");
    expect(guard).toContain("freezeWindowRestoreForReauth(");
    expect(guard).toContain("window.location.pathname + window.location.search + window.location.hash");
    expect(guard.indexOf("freezeWindowRestoreForReauth(userIdRef.current)")).toBeLessThan(
      guard.indexOf("await endSessionWithin(supabase.auth.signOut())"), // Fase 48.4: signOut com prazo
    );
    expect(src("src/routes/_authenticated/admin.tsx")).toContain('navigate({ to: "/auth", replace: true, search: { next } })');
  });

  it("a entrada respeita rota interna do painel sem `?` e a abertura não força a primeira página", () => {
    const auth = src("src/routes/auth.tsx");
    expect(auth).toContain("isInternalAdminNext");
    expect(auth).toContain("const deepNext = isInternalAdminNext ? next :");
    const root = src("src/routes/__root.tsx");
    expect(root).toContain("consumeReauthFreeze()");
    expect(root).toContain("if (jaAberto || voltaDeReauth) return;");
  });
});
