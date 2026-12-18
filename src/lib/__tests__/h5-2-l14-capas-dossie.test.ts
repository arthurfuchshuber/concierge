import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** H5.2 Onda 1b-1 (L14): leitura do Dossiê sem foto; cabeçalho usa o resolvedor. */
const fn = readFileSync("src/lib/playbook.functions.ts", "utf8");
const ui = readFileSync("src/components/playbook/PlaybookPage.tsx", "utf8");
const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");

describe("L14 getPlaybook sem foto", () => {
  it("O-LEI-1 nenhuma leitura de hero_image_url/gallery_images", () => {
    expect(fn).not.toMatch(/hero_image_url|gallery_images/);
  });
  it("O-LEI-2 retorno sem coverUrls", () => {
    expect(fn).not.toMatch(/coverUrls/);
  });
  it("O-LEI-3 demais partes do retorno seguem", () => {
    expect(fn).toMatch(/amenityCategories:/);
    expect(fn).toMatch(/owner: o \?/);
  });
  it("O-UI-1 um único hook de capas com o id do imóvel; sem consulta direta no navegador", () => {
    expect([...ui.matchAll(/usePropertyCoverSets\(/g)].length).toBe(1);
    expect(ui).toMatch(/usePropertyCoverSets\(useMemo\(\(\) => \[propertyId\], \[propertyId\]\)\)/);
    expect(ui).not.toMatch(/query\.data\?\.coverUrls|hero_image_url|gallery_images/);
  });
  it("O-UI-2 PropertyCover recebe as fotos resolvidas e descarta vazio", () => {
    expect(ui).toMatch(/urls=\{coverUrls\}/);
    expect(ui).toMatch(/\.map\(\(c\) => c\.url\)\.filter\(\(u\) => u\.trim\(\)\.length > 0\)/);
  });
  it("O-DOC getPlaybook documentado sem foto", () => {
    expect(doc).toMatch(/getPlaybook[^\n]*sem foto/i);
  });
});
