import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "@tanstack/react-router";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { adminAreaShouldCatch } from "@/components/admin/AdminAreaError";
import * as React from "react";

let quebrar = true;
function Bomba({ msg = "Gráfico sem dados" }: { msg?: string }) {
  if (quebrar) throw new Error(msg);
  return <p>bloco ok</p>;
}

let erro: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  quebrar = true;
  erro = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => erro.mockRestore());

describe("ErrorBoundary", () => {
  it("isola a falha: o resto da página continua e o bloco mostra o aviso padrão", () => {
    render(
      <div>
        <p>casca intacta</p>
        <ErrorBoundary name="DashboardCharts">
          <Bomba />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByText("casca intacta")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar este bloco");
    expect(screen.getByText("Gráfico sem dados")).toBeTruthy();
    expect(erro).toHaveBeenCalledWith("[ErrorBoundary:DashboardCharts]", expect.any(Error));
  });

  it("'Recarregar' remonta o bloco e chama onReset", () => {
    const onReset = vi.fn();
    render(
      <ErrorBoundary name="X" onReset={onReset}>
        <Bomba />
      </ErrorBoundary>,
    );
    quebrar = false;
    fireEvent.click(screen.getByText("Recarregar"));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByText("bloco ok")).toBeTruthy();
  });

  it("fallback customizado: nó fixo ou função com (erro, reset)", () => {
    const { unmount } = render(
      <ErrorBoundary fallback={<p>fixo</p>}>
        <Bomba />
      </ErrorBoundary>,
    );
    expect(screen.getByText("fixo")).toBeTruthy();
    unmount();
    render(
      <ErrorBoundary fallback={(e, reset) => <button onClick={reset}>{`falhou: ${e.message}`}</button>}>
        <Bomba msg="boom" />
      </ErrorBoundary>,
    );
    quebrar = false;
    fireEvent.click(screen.getByText("falhou: boom"));
    expect(screen.getByText("bloco ok")).toBeTruthy();
  });

  it("resetKeys: mudar a chave (outra página) tenta de novo sozinho", () => {
    const { rerender } = render(
      <ErrorBoundary resetKeys={["/admin/financeiro"]}>
        <Bomba />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    quebrar = false;
    rerender(
      <ErrorBoundary resetKeys={["/admin/dashboard"]}>
        <Bomba />
      </ErrorBoundary>,
    );
    expect(screen.getByText("bloco ok")).toBeTruthy();
  });

  it("shouldCatch: notFound do roteador sobe para o limite de cima, intacto", () => {
    const nf = notFound();
    function LancaNotFound(): React.ReactNode {
      throw nf;
    }
    let pegoEmCima: unknown = null;
    class Externo extends React.Component<{ children: React.ReactNode }, { e: unknown }> {
      state = { e: null as unknown };
      static getDerivedStateFromError(e: unknown) {
        return { e };
      }
      render() {
        if (this.state.e) {
          pegoEmCima = this.state.e;
          return <p>externo</p>;
        }
        return this.props.children;
      }
    }
    act(() => {
      render(
        <Externo>
          <ErrorBoundary name="AdminArea" shouldCatch={adminAreaShouldCatch}>
            <LancaNotFound />
          </ErrorBoundary>
        </Externo>,
      );
    });
    expect(screen.getByText("externo")).toBeTruthy();
    expect(pegoEmCima).toBe(nf);
  });

  it("adminAreaShouldCatch segura erro comum", () => {
    expect(adminAreaShouldCatch(new Error("x"))).toBe(true);
  });
});
