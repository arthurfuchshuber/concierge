import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** H5.2 Onda 1b-4 (L16, L17): leitores do Airbnb sem foto do imóvel; foto externa explícita; telas usam o resolvedor. */
const r = (p: string) => readFileSync(p, "utf8");
const fn = r("src/lib/airbnb-account.functions.ts");
const flow = r("src/components/stakeholders/AirbnbAccountFlow.tsx");
const gate = r("src/components/stakeholders/SyncRequiredGate.tsx");
const banner = r("src/components/stakeholders/SyncAlertBanner.tsx");
const panel = r("src/components/stakeholders/OwnerPropertiesPanel.tsx");
const imp = r("src/components/onboarding/StepImportar.tsx");
const helper = r("src/components/stakeholders/useCoverUrlsById.ts");
const doc = r("docs/api/API-LEITURA-V1.md");

describe("L16/L17 leitores", () => {
  it("O-LEI-1 L16 sem hero/gallery e sem sobrescrever a foto externa", () => {
    expect(fn).not.toMatch(/hero_image_url|gallery_images/);
    expect(fn).not.toMatch(/\.imageUrl\b/);
  });
  it("O-LEI-2 L16 devolve externalImageUrl (cache _cover) e o resto igual", () => {
    expect(fn).toMatch(/externalImageUrl: typeof m\._cover === "string" \? m\._cover : null/);
    expect(fn).toMatch(/l\.address = p\.address \?\? null/);
    expect(fn).toMatch(/select\("id, owner_contact_id, address"\)/);
  });
  it("O-LEI-3/4 L17 sem imageUrl/imageUrls e sem hero/gallery", () => {
    expect(fn).not.toMatch(/imageUrls?\b/);
    expect(fn).toMatch(/select\("id, name, city, address, owner_contact_id"\)/);
  });
});

describe("Telas", () => {
  it("nenhuma tela lê imageUrl/imageUrls do Airbnb (restou só externalImageUrl)", () => {
    for (const s of [flow, gate, banner, panel]) expect(s).not.toMatch(/\.imageUrls?\b|\bimageUrls?:/);
    expect(imp).not.toMatch(/\bimageUrl\b/);
  });
  it("O-UI-1 um hook por tela (Flow e Gate); ids únicos e ordenados no helper", () => {
    expect([...flow.matchAll(/useCoverUrlsById\(/g)].length).toBe(1);
    expect([...gate.matchAll(/useCoverUrlsById\(/g)].length).toBe(1);
    expect(helper).toMatch(/\.sort\(\)\.join\(","\)/);
  });
  it("O-UI-2/3 discriminador só por propertyId; externa por último e só depois da resposta; nunca vai ao servidor", () => {
    expect(helper).toMatch(/if \(!propertyId\) return external;/);
    expect(helper).toMatch(/if \(!coverUrlsOf\.resolved\(propertyId\)\) return \[\];/);
    expect(helper).toMatch(/return \[\.\.\.coverUrlsOf\(propertyId\), \.\.\.external\];/);
    expect(helper).not.toMatch(/startsWith|includes\(|endsWith|new URL|hostname|\.test\(/);
    expect(flow).not.toMatch(/externalImageUrl[^\n]*coverIds|coverIds[^\n]*externalImageUrl/);
  });
  it("O-UI-1 os 4 pontos de listagem do Flow usam listingCoverUrls e os de imóveis nossos usam coverUrlsOf(p.id)", () => {
    expect([...flow.matchAll(/listingCoverUrls\(coverUrlsOf, /g)].length).toBe(4);
    expect(flow).toMatch(/thumbOf\(coverUrlsOf\(p\.id\)\)/);
    expect(gate).toMatch(/coverUrlsOf\(cur\.id\)\[0\] \?\? null/);
  });
  it("O-UI-9 pedidos de sincronização sem fotos (Flow, Gate, Banner)", () => {
    expect(flow).not.toMatch(/imageUrl/);
    expect(banner).not.toMatch(/imageUrl/);
  });
  it("StepImportar: a foto externa dos anúncios NÃO importados segue como antes", () => {
    expect([...imp.matchAll(/src=\{l\.externalImageUrl\}/g)].length).toBe(3);
  });
  it("O-DOC documentação", () => {
    expect(doc).toMatch(/listAirbnbAccountListings[^\n]*externalImageUrl/);
    expect(doc).toMatch(/listUnsyncedProperties[^\n]*Sem foto no retorno/);
  });
});
