// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SearchableSelect } from "../searchable-select";

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const twins = [
  { value: "", label: "Nenhum (imóvel próprio)" },
  { value: "a", label: "Casa São João" },
  { value: "b", label: "Studio 101" },
];
const open = () => fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
const visible = () =>
  screen
    .getAllByRole("option")
    .filter((o) => o.style.display !== "none")
    .map((o) => o.textContent);

describe("SearchableSelect", () => {
  it("abre com busca que ignora acentos", () => {
    render(<SearchableSelect aria-label="Gêmeo de" value="" onChange={() => {}} options={twins} />);
    expect(screen.getByRole("combobox").textContent).toBe("Nenhum (imóvel próprio)");
    open();
    fireEvent.change(screen.getByLabelText("Buscar na lista"), { target: { value: "sao" } });
    expect(visible()).toEqual(["Casa São João"]);
  });

  it("devolve vazio ao escolher a opção vazia", () => {
    const onChange = vi.fn();
    render(
      <SearchableSelect aria-label="Gêmeo de" value="a" onChange={onChange} options={twins} />,
    );
    open();
    fireEvent.keyDown(screen.getByRole("option", { name: /Nenhum/ }), { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("mantém o tipo numérico do valor", () => {
    const onChange = vi.fn();
    const options = [
      { value: 1, label: "Um" },
      { value: 2, label: "Dois" },
    ];
    render(
      <SearchableSelect aria-label="Número" value={1} onChange={onChange} options={options} />,
    );
    open();
    fireEvent.keyDown(screen.getByRole("option", { name: "Dois" }), { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("título aparece só no campo quando nada foi escolhido", () => {
    render(
      <SearchableSelect
        aria-label="Regime"
        value=""
        placeholder="Selecione…"
        onChange={() => {}}
        options={twins}
      />,
    );
    expect(screen.getByRole("combobox").textContent).toBe("Selecione…");
    open();
    expect(visible()).not.toContain("Selecione…");
  });
});
