// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UField } from "@/components/admin-pages/profile-fields";

afterEach(cleanup);

describe("UField: rótulo associado ao campo (fase 12)", () => {
  it("o texto do rótulo nomeia o input, mesmo com o botão de informação", () => {
    render(
      <UField label="Nome" required info="Como aparece para o hóspede.">
        <input />
      </UField>,
    );
    const input = screen.getByLabelText(/Nome/);
    expect(input.tagName).toBe("INPUT");
    expect(screen.getByRole("button", { name: "Mais informações" })).toBeTruthy();
  });

  it("clicar no texto do rótulo ativa o campo, não o botão de informação", () => {
    let inputClicks = 0;
    render(
      <UField label="Cidade" info="Dica">
        <input onClick={() => inputClicks++} />
      </UField>,
    );
    fireEvent.click(screen.getByText("Cidade"));
    expect(inputClicks).toBe(1);
    expect(screen.getByRole("button", { name: "Mais informações" }).getAttribute("aria-expanded")).toBe("false");
  });
});
