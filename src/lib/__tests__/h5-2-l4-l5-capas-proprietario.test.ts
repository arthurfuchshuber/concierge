import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** H5.2 Onda 1b-3 (L4, L5): leitores do proprietário sem foto; telas usam o resolvedor. */
const r = (p: string) => readFileSync(p, "utf8");
const fn = r("src/lib/stakeholders.functions.ts");
const actions = r("src/components/stakeholders/property-actions.ts");
const list = r("src/components/stakeholders/OwnerPropertiesList.tsx");
const panel = r("src/components/stakeholders/OwnerPropertiesPanel.tsx");
const info = r("src/components/stakeholders/PropertyInfoDialog.tsx");
const instr = r("src/components/stakeholders/PropertyInstructionsDialog.tsx");
const helper = r("src/components/stakeholders/useCoverUrlsById.ts");

describe("L4/L5 sem foto", () => {
  it("O-LEI-1/2 nenhum hero/gallery nos leitores", () => {
    expect(fn).not.toMatch(/hero_image_url|gallery_images/);
  });
  it("O-LEI-3 o resto do retorno segue (connections, owners)", () => {
    expect(fn).toMatch(/connections,/);
    expect(fn).toMatch(/ownersById/);
  });
  it("O-LEI-4 tipos sem os campos", () => {
    expect(actions).not.toMatch(/hero_image_url|gallery_images/);
  });
});
describe("Telas", () => {
  it("nenhuma tela do proprietário lê hero/gallery", () => {
    for (const s of [list, panel, info, instr]) expect(s).not.toMatch(/hero_image_url|gallery_images/);
  });
  it("O-UI-1 helper com ids únicos e ordenados; um hook por tela", () => {
    expect(helper).toMatch(/Array\.from\(new Set\(propertyIds\.filter\(Boolean\)\)\)\.sort\(\)\.join\(","\)/);
    expect(helper).toMatch(/usePropertyCoverSets\(/);
    expect([...list.matchAll(/useCoverUrlsById\(/g)].length).toBe(1);
    expect([...panel.matchAll(/useCoverUrlsById\(/g)].length).toBe(2); // painel + janela de importação
  });
  it("O-UI-5 diálogos sem hook próprio; recebem coverUrls do pai", () => {
    for (const s of [info, instr]) {
      expect(s).not.toMatch(/usePropertyCover|useCoverUrlsById|getPropertyCovers/);
      expect(s).toMatch(/urls=\{coverUrls\}/);
    }
    expect(list).toMatch(/coverUrls=\{coverUrlsOf\(instr\?\.id\)\}/);
    expect(list).toMatch(/coverUrls=\{coverUrlsOf\(infoItem\?\.id\)\}/);
  });
  it("O-UI-4 ordem da importação: imóvel (por l.prop) e só depois a externa; decisão só por l.prop", () => {
    expect(panel).toMatch(/urls=\{listingCoverUrls\(coverUrlsOf, l\.prop\?\.id, l\.externalImageUrl\)\}/);
    expect(panel).not.toMatch(/\.(startsWith|includes|endsWith)\([^)]*(http|\.jpg|supabase|airbnb)/i);
  });
  it("editor do imóvel (admin.properties.$id) continua com hero/gallery do formulário", () => {
    expect(r("src/routes/_authenticated/admin.properties.$id.tsx")).toMatch(/gallery_images/);
  });
  it("O-DOC documentação atualizada", () => {
    const doc = r("docs/api/API-LEITURA-V1.md");
    expect(doc).toMatch(/listStakeholders[^\n]*sem foto/);
    expect(doc).toMatch(/getStakeholderDetail[^\n]*sem foto/);
  });
});
