import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reader = readFileSync("src/lib/reservation-records.functions.ts", "utf8");
const ui = readFileSync("src/components/dashboard/RecordsWorkspace.tsx", "utf8");
const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");
const listFn = reader.slice(reader.indexOf("export const listAccountRecords"));

describe("H5.2 Onda 1G: L10 listAccountRecords sem URL de capa", () => {
  it("O-LEI-1/6/7 o leitor não seleciona hero_image_url nem gallery_images de properties e não devolve campos de capa", () => {
    const sel = listFn.slice(listFn.indexOf('.from("properties")'), listFn.indexOf('.in("id", usedPropIds)'));
    expect(sel).toContain('.select("id, name, owner_contact_id")');
    expect(sel).not.toMatch(/hero_image_url|gallery_images/);
    expect(listFn).not.toMatch(/propertyCoverUrl|coverUrls?\b/);
  });

  it("O-LEI-2 todo registro devolvido traz propertyId", () => {
    expect(listFn).toMatch(/propertyId: r\.property_id,/);
  });

  it("O-UI-3 a tela pede as capas num único usePropertyCoverSets na raiz, com ids únicos", () => {
    expect(ui).toMatch(/for \(const g of \[\.\.\.attentionGroups, \.\.\.calmGroups\]\) ids\.add\(g\.propertyId\)/);
    expect(ui).not.toMatch(/new Set\(records\.map\(\(r\) => r\.propertyId\)\)/);
    expect(ui).toMatch(/usePropertyCoverSets\(coverPropertyIds\)/);
    expect(ui).toMatch(/PropertyCoversContext\.Provider/);
  });

  it("P1 o imóvel do registro aberto no visualizador entra no conjunto", () => {
    expect(ui).toMatch(/if \(opened\) ids\.add\(opened\.propertyId\);/);
  });

  it("P4 a tela usa só o resolver existente (hook de capas), sem ler URL de imagem de properties nem cair em outro imóvel", () => {
    expect(ui).toMatch(/import \{ usePropertyCoverSets \} from "@\/hooks\/usePropertyCovers";/);
    expect(ui).not.toMatch(/hero_image_url|gallery_images/);
    // imóvel fora do conjunto devolve lista vazia (sem foto), nunca a de outro imóvel
    expect(ui).toMatch(/coverSets\.get\(propertyId\)\?\.map\(\(c\) => c\.url\) \?\? \[\]/);
  });

  it("O-UI-4 nenhum cartão usa mais listas de URL do registro nem pede capa por conta própria", () => {
    expect(ui).not.toMatch(/propertyCoverUrls?\b/);
    // só dois pontos chamam o hook: a raiz e a janela por categoria
    expect([...ui.matchAll(/usePropertyCoverSets\(/g)].length).toBe(2);
  });

  it("O-UI-2 Por data continua sem foto do imóvel", () => {
    expect(ui).toMatch(/showsCover: groupBy === "property"/);
    expect(ui).toMatch(/\{group\.showsCover && \(/);
  });

  it("O-API a doc da API v1 diz que a foto vem de getPropertyCovers", () => {
    const row = doc.split("\n").find((l) => l.includes("`listAccountRecords`")) ?? "";
    expect(row).toMatch(/getPropertyCovers/);
    expect(row).toMatch(/propertyCoverUrls/);
  });
});
