// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LockedField, TextAreaField } from "@/components/admin-pages/fiscal-window-ui";

afterEach(() => cleanup());

describe("fase 21: campos com nome acessível", () => {
  it("LockedField expõe o rótulo como nome do campo somente leitura", () => {
    render(<LockedField label="Razão social" value="Sigma Hospedagens LTDA" />);
    const input = screen.getByRole("textbox", { name: "Razão social" });
    expect(input.getAttribute("aria-label")).toBe("Razão social");
    expect((input as HTMLInputElement).value).toBe("Sigma Hospedagens LTDA");
  });

  it("TextAreaField expõe o rótulo como nome e como placeholder", () => {
    render(<TextAreaField label="Observações" value="" onChange={() => {}} />);
    const area = screen.getByRole("textbox", { name: "Observações" });
    expect(area.tagName).toBe("TEXTAREA");
    expect(area.getAttribute("aria-label")).toBe("Observações");
    expect(area.getAttribute("placeholder")).toBe("Observações");
  });
});
