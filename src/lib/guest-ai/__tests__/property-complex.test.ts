import { describe, expect, it } from "vitest";
import { addressKey } from "@/lib/guest-ai/property-complex";
import { parseStreet, sameStreet, streetNameTokens } from "@/lib/address-street";

/**
 * Endereço do complexo (03/12/2026): o mesmo prédio precisa gerar a MESMA chave, qualquer que seja a pontuação do
 * cadastro (travessão, meia-risca, hífen isolado, barra, quebra de linha), o complemento ou o CEP.
 */
describe("addressKey normaliza a pontuação do cadastro", () => {
  const base = addressKey("Rua das Hortênsias, 120", "Foz do Iguaçu");
  it("vírgula é a referência", () => {
    expect(base).toBe("hortensias|120|foz do iguacu");
  });
  it.each([
    ["travessão", "Rua das Hortênsias, 120 — Centro"],
    ["travessão sem vírgula", "Rua das Hortênsias 120 — Centro, Foz do Iguaçu - Paraná"],
    ["meia-risca", "Rua das Hortênsias, 120 – Centro"],
    ["hífen isolado", "Rua das Hortênsias, 120 - Centro"],
    ["barra", "Rua das Hortênsias, 120 / Centro"],
    ["quebra de linha", "Rua das Hortênsias, 120\nCentro"],
    ["nº", "R. das Hortensias, nº 120"],
    ["complemento", "Rua das Hortênsias, 120, Casa 2"],
    ["CEP", "Rua das Hortênsias, 120, CEP 85851-000"],
  ])("%s ⇒ mesma chave", (_, addr) => {
    expect(addressKey(addr, "Foz do Iguaçu")).toBe(base);
  });
  it("número diferente ou rua diferente ⇒ outra chave", () => {
    expect(addressKey("Rua das Hortênsias, 122", "Foz do Iguaçu")).not.toBe(base);
    expect(addressKey("Rua das Rosas, 120", "Foz do Iguaçu")).not.toBe(base);
  });
  it("sem número ou sem cidade ⇒ sem chave", () => {
    expect(addressKey("Rua das Hortênsias", "Foz do Iguaçu")).toBeNull();
    expect(addressKey("Rua das Hortênsias, 120", "")).toBeNull();
  });
});

describe("parseStreet / sameStreet", () => {
  it("caso Ataláia: complemento e CEP fora, CEP guardado à parte", () => {
    expect(parseStreet("Rua Ataláia, 312, Studio, CEP 85855-715")).toEqual({
      street: "Rua Ataláia",
      number: "312",
      cep: "85855-715",
    });
  });
  it("número depois do complemento não é número predial", () => {
    expect(parseStreet("Rua Ataláia, Apto 12")).toBeNull();
  });
  it("nome da via sem tipo nem conectivo", () => {
    expect(streetNameTokens("Avenida das Cataratas")).toEqual(["cataratas"]);
  });
  it("Jorge Sanwais não é Ataláia; acento e tipo não importam", () => {
    expect(sameStreet("Rua Ataláia", "Rua Jorge Sanwais")).toBe(false);
    expect(sameStreet("Rua Ataláia", "R. Atalaia")).toBe(true);
    expect(sameStreet("Rua Ataláia", null)).toBe(false);
  });
});
