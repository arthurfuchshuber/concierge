import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * H5.2 Onda 1, PR 1D (L7): o leitor do calendário deixa de carregar a foto e a prévia do nome pede as capas à
 * consulta própria. Testes de fonte por trecho (o painel e o leitor não são executáveis isoladamente).
 */
const read = (p: string) =>
  readFileSync(p, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const dash = read("src/lib/dashboard.functions.ts");
const ws = read("src/components/dashboard/OperationWorkspace.tsx");

function between(src: string, from: string, to: string) {
  const a = src.indexOf(from);
  expect(a, from).toBeGreaterThanOrEqual(0);
  const b = src.indexOf(to, a + from.length);
  expect(b, to).toBeGreaterThan(a);
  return src.slice(a, b);
}
const board = between(dash, "export const runGetOccupancyBoard", "export const ");

describe("O-LEI: getOccupancyBoard não carrega foto", () => {
  it("O-LEI-1 o select de properties não pede hero_image_url e nada devolve heroImageUrl", () => {
    expect(board).not.toMatch(/hero_image_url/);
    expect(board).not.toMatch(/heroImageUrl/);
  });
  it("O-LEI-2 os campos operacionais seguem no retorno (properties e twinRows)", () => {
    expect(board).toMatch(/"id, name, city, owner_contact_id, address, maps_url, garage_maps_url"/);
    for (const f of ["ownerName:", "ownerPhone:", "providerName:", "city: p.city"])
      expect(board, f).toContain(f);
    expect(board).toMatch(
      /\.\.\.base,\s*id: `\$\{l\.property_id\}__twin__\$\{l\.twin_listing_id\}`/,
    );
    expect(board).toMatch(/twinOf: l\.property_id/);
    expect(board).toMatch(/return \{ start, days, properties, stays, freeToday, twinRows \}/);
  });
  it("O-LEI-3 conta sem imóveis continua devolvendo listas vazias", () => {
    expect(board).toMatch(
      /properties: \[\],\s*stays: \[\] as OccupancyStay\[\],\s*freeToday: \[\] as FreeProperty\[\]/,
    );
  });
});

describe("O-UI: o painel pede as capas dos imóveis exibidos", () => {
  it("O-UI-1 ids vêm só de shownProperties (exibidos), via coverIdsOf (base, sem repetição)", () => {
    expect(ws).toMatch(
      /const coverIds = useMemo\(\(\) => coverIdsOf\(shownProperties\), \[shownProperties\]\)/,
    );
    expect(ws).toMatch(/const covers = usePropertyCovers\(coverIds\)/);
  });
  it("O-UI-2 a prévia recebe a capa do imóvel base; sem capa é null (e o componente não abre)", () => {
    expect(ws).toMatch(/photo=\{covers\.get\(baseCoverId\(p\.id\)\)\?\.url \?\? null\}/);
    expect(ws).not.toMatch(/heroImageUrl/);
    const peek = between(ws, "function PropertyPhotoPeek(", "const MESES_PT");
    expect(peek).toMatch(/if \(!photo\) return <>\{children\}<\/>/);
  });
  it("O-UI-3 as capas só alimentam a prévia: nenhum outro uso de covers no painel", () => {
    expect([...ws.matchAll(/covers\.get\(/g)].length).toBe(1);
  });
  it("O-UI-5 a consulta de capas usa a chave que nunca é persistida", () => {
    const hook = read("src/hooks/usePropertyCovers.ts");
    expect(hook).toMatch(/\[PROPERTY_COVERS_KEY, userId, accountId, idsKey\]/);
    expect(read("src/routes/__root.tsx")).toMatch(/shouldDehydrateQuery: shouldPersistQuery/);
  });
});
