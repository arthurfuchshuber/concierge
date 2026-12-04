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
import { readFileSync, existsSync } from "node:fs";

describe("tela de curadoria (/admin/properties/:id) não envia cadastro (04/12/2026)", () => {
  const route = readFileSync("src/routes/_authenticated/admin.properties.$id.tsx", "utf8");
  const server = readFileSync("src/lib/properties.functions.ts", "utf8");
  it("todo salvamento da tela é curationOnly e manda só `curation` (links) + recomendações", () => {
    const payloads = route.split("const payload = {").slice(1).map((p) => p.slice(0, p.indexOf("};")));
    expect(payloads.length).toBeGreaterThanOrEqual(2);
    for (const p of payloads) {
      expect(p).toMatch(/curationOnly: true/);
      expect(p).toMatch(/curation: \{\s*(\/\/[^\n]*\n\s*)*marketplace_links/);
      expect(p).not.toMatch(/\bproperty: \{/);
      expect(p).not.toMatch(/wifi_password|lock_code|gate_code|checkin_time|address:|house_rules/);
      expect(p).not.toMatch(/\b(manual|emergency|faqs|checkout):/);
    }
  });
  it("servidor: curationOnly grava só o patch de curadoria e pula validações cadastrais", () => {
    expect(server).toMatch(/curation \? curationPropertyPatch\(\{ marketplace_links: marketplaceLinks \}\) : propertyData/);
    expect(server).toMatch(/if \(!curation && !data\.property\) throw/);
    expect(server).toMatch(/\(!curation \|\| curationSectionAllowed\(k\)\)/);
  });
  it("superfícies legadas removidas", () => {
    for (const f of [
      "src/components/admin/PropertyTypeSelect.tsx",
      "src/components/admin/PropertyDetailsEditor.tsx",
      "src/lib/property-details.functions.ts",
      "src/lib/property-types.functions.ts",
      "src/lib/property-types.server.ts",
    ])
      expect(existsSync(f), f).toBe(false);
    expect(route).not.toMatch(/usePrefetchPropertyDetails|PropertyDetailsEditor/);
  });
});
