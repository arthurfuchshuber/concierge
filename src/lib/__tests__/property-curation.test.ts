import { describe, expect, it } from "vitest";
import { curationPropertyPatch, curationSectionAllowed } from "@/lib/property-curation";

describe("curadoria não regrava o Dossiê", () => {
  it("envia apenas os links de curadoria, nunca dados de um snapshot antigo", () => {
    expect(curationPropertyPatch({ marketplace_links: [], address: "endereço antigo", checkin_time: "14:00", wifi_password: "old", house_rules: "regra antiga" })).toEqual({ marketplace_links: [] });
  });
  for (const section of ["manual", "emergency", "faqs", "checkout"]) {
    it(`${section} não pode ser regravado pela curadoria`, () => {
      expect(curationSectionAllowed(section)).toBe(false);
    });
  }
  it("mantém a gravação das recomendações", () => {
    expect(curationSectionAllowed("recommendations")).toBe(true);
  });
});