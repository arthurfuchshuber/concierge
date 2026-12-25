// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readStoredGuideTheme } from "@/lib/guide-theme";
import { StatChip } from "@/components/dashboard/RecordsWorkspace";
import { RecurrenceChip } from "@/components/dashboard/RecurrencePanels";
import { RangeDropdown } from "@/components/dashboard/OperationWorkspace";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("fase 23: tema do guia com storage restrito", () => {
  it("usa o tema salvo pelo visitante", () => {
    localStorage.setItem("guide-theme:casa", "light");
    expect(readStoredGuideTheme("casa", "dark")).toBe("light");
  });

  it("ignora valor desconhecido e volta ao tema do anfitrião", () => {
    localStorage.setItem("guide-theme:casa", "sepia");
    expect(readStoredGuideTheme("casa", "dark")).toBe("dark");
  });

  it("não estoura quando o navegador bloqueia o localStorage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    expect(() => readStoredGuideTheme("casa", "light")).not.toThrow();
    expect(readStoredGuideTheme("casa", "light")).toBe("light");
  });
});

describe("fase 23: chips e seletores com nome acessível", () => {
  it("StatChip diz o que está contando", () => {
    render(
      <>
        <StatChip tone="pending" count={3} />
        <StatChip tone="records" count={7} />
      </>,
    );
    expect(screen.getByRole("button", { name: "3 pendências" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "7 registros" })).toBeTruthy();
  });

  it("StatChip mantém o aria-label que o chamador passar", () => {
    render(<StatChip tone="records" count={2} aria-label="2 registros da reserva" />);
    expect(screen.getByRole("button", { name: "2 registros da reserva" })).toBeTruthy();
  });

  it("RecurrenceChip diz quantas recorrências", () => {
    render(<RecurrenceChip count={4} />);
    expect(screen.getByRole("button", { name: "4 recorrências" })).toBeTruthy();
  });

  it("seletor de período anuncia o período atual", () => {
    render(
      <RangeDropdown
        value="7"
        onChange={() => {}}
        options={[
          ["7", "7 dias"],
          ["30", "30 dias"],
        ]}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Filtrar por período: 7 dias" })).toBeTruthy();
  });
});
