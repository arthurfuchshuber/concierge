import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** H5.2 Onda 1b-2 (L12, L13, L18): leitores do onboarding sem URL de foto; telas usam o resolvedor. */
const r = (p: string) => readFileSync(p, "utf8");
const server = r("src/lib/onboarding.server.ts");
const fns = r("src/lib/onboarding.functions.ts");
const full = r("src/lib/channex-full-connect.server.ts");
const cfg = r("src/components/onboarding/StepConfigurar.tsx");
const imp = r("src/components/onboarding/StepImportar.tsx");
const gate = r("src/components/stakeholders/FullConnectGate.tsx");
const doc = r("docs/api/API-LEITURA-V1.md");

describe("L12 loadSetupItems", () => {
  it("O-LEI-1 sem hero/gallery e sem imageUrl", () => {
    expect(server).not.toMatch(/hero_image_url|gallery_images|imageUrl/);
  });
});
describe("L13 getAccessSetup", () => {
  it("O-LEI-2 sem imageUrl; só o booleano hasOwnHero (regra atual: só foto principal própria)", () => {
    expect(fns).not.toMatch(/imageUrl|gallery_images/);
    expect(fns).toMatch(/hasOwnHero: !!s\(p\.hero_image_url\)/);
  });
});
describe("L18 getPendingFullConnections", () => {
  it("O-LEI-3 sem hero/gallery e sem imageUrl", () => {
    expect(full).not.toMatch(/hero_image_url|gallery_images|imageUrl/);
    expect(full).toMatch(/select\("id, owner_contact_id, address"\)/);
  });
});
describe("Telas", () => {
  it("O-UI-1 StepConfigurar: nenhum item.imageUrl; miniaturas pelo hook com ids únicos ordenados", () => {
    expect(cfg).not.toMatch(/\.imageUrl/);
    expect(cfg).toMatch(/Array\.from\(new Set\(ids\.filter\(Boolean\)\)\)\.sort\(\)\.join\(","\)/);
    expect(cfg).toMatch(/usePropertyCovers\(/);
    expect(cfg).toMatch(/coverUrl=\{d\.hasOwnHero \? \(accessThumbs\.get\(d\.id\) \?\? null\) : null\}/);
  });
  it("O-UI-1 FullConnectGate e pendentes do StepImportar usam o hook; sem imageUrl dos pendentes", () => {
    expect(gate).not.toMatch(/\.imageUrl/);
    expect(gate).toMatch(/usePropertyCovers\(/);
    expect([...imp.matchAll(/pendingThumb\(p\.propertyId\)/g)].length).toBe(3);
    expect(imp).not.toMatch(/src=\{p\.imageUrl\}/);
  });
  it("StepImportar: a foto externa do inventário (Listing.externalImageUrl) permanece", () => {
    expect(imp).toMatch(/src=\{l\.externalImageUrl\}/);
  });
  it("O-DOC documentação atualizada", () => {
    expect(doc).toMatch(/getAccessSetup[^\n]*hasOwnHero/);
    expect(doc).toMatch(/listSetupItems[^\n]*Sem foto no retorno/);
  });
});
