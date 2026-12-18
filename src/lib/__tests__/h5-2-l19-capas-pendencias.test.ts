import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/dashboard/CleaningPendencies.tsx", "utf8");

describe("H5.2 Onda 1K: L19 CleaningPendencies com foto pelo servidor", () => {
  it("O-LEI-1 o arquivo não lê hero_image_url/gallery_images nem faz .from(\"properties\")", () => {
    expect(src).not.toMatch(/hero_image_url|gallery_images/);
    expect(src).not.toContain('.from("properties")');
    expect(src).not.toContain('"property-covers"');
  });
  it("O-UI-1 um só usePropertyCoverSets, com o id da linha", () => {
    expect([...src.matchAll(/usePropertyCoverSets\(/g)].length).toBe(1);
    expect(src).toContain("usePropertyCoverSets(useMemo(() => [row.propertyId], [row.propertyId]))");
  });
  it("O-UI-2 os três consumidores recebem o mesmo array, só do próprio imóvel e sem URL vazia", () => {
    expect(src).toContain("coverSets.get(row.propertyId) ?? []");
    expect(src).toContain(".filter((u) => u.trim().length > 0)");
    expect([...src.matchAll(/urls=\{coverUrls\}|covers=\{coverUrls\}/g)].length).toBe(3);
  });
  it("a mídia dos registros segue com link de 15 min (fora desta onda)", () => {
    expect(src).toContain("const MEDIA_LINK_TTL_S = 15 * 60;");
  });
});
