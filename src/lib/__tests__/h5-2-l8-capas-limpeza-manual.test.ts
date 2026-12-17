import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * H5.2 Onda 1, PR 1E (L8): o leitor das opções de limpeza/serviço manual deixa de carregar a foto e o quadrante
 * pede as capas à consulta própria. Testes de fonte por trecho (leitor e tela não são executáveis isoladamente).
 */
const read = (p: string) =>
  readFileSync(p, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const fn = read("src/lib/manual-cleaning.functions.ts");
const ui = read("src/components/dashboard/ManualCleaningButton.tsx");
const apiDoc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");

function between(src: string, from: string, to: string) {
  const a = src.indexOf(from);
  expect(a, from).toBeGreaterThanOrEqual(0);
  const b = src.indexOf(to, a + from.length);
  expect(b, to).toBeGreaterThan(a);
  return src.slice(a, b);
}
const reader = between(fn, "export const runGetManualCleaningOptions", "export const ");
const propSelect = between(reader, '.from("properties")', ".in(");

describe("O-LEI: getManualCleaningOptions não carrega foto", () => {
  it("O-LEI-1 o select de properties não pede hero_image_url; nada devolve photoUrl nem referência de foto", () => {
    expect(propSelect).not.toMatch(/hero_image_url/);
    expect(fn).not.toMatch(/hero_image_url|photoUrl/);
  });
  it("O-LEI-2 os campos operacionais seguem no select e no retorno", () => {
    expect(propSelect).toMatch(
      /"id, name, owner_contact_id, cleaning_price_normal_cents, cleaning_price_full_cents, city, address, maps_url, garage_maps_url"/,
    );
    for (const f of [
      "ownerName:",
      "ownerPhone:",
      "ownerPhoneCountry:",
      "city: p.city",
      "address: p.address",
      "mapsUrl: p.maps_url",
      "garageMapsUrl: p.garage_maps_url",
      "normalCents: p.cleaning_price_normal_cents",
      "fullCents: p.cleaning_price_full_cents",
      "defaultProviderId:",
    ])
      expect(reader, f).toContain(f);
    expect(reader).toMatch(/if \(!allowed\) return empty/);
    expect(reader).toMatch(/if \(propIds\.length === 0\) return \{ \.\.\.empty, canCreate: true \}/);
  });
  it("O-LEI-2b a lista de imóveis é lida com a sessão da pessoa (RLS), nunca com chave de serviço", () => {
    expect(reader).not.toMatch(/supabaseAdmin/);
    expect(reader).toMatch(/const sb = context\.supabase/);
    expect(reader).toMatch(/accessiblePropertyIds\(sb as never/);
  });
  it("O-LEI-3 a API v1 usa a mesma rotina e a doc manda buscar a foto em getPropertyCovers", () => {
    expect(apiDoc).toMatch(/getManualCleaningOptions[^\n]*getPropertyCovers[^\n]*properties:read/);
  });
});

describe("O-UI: o quadrante pede as capas dos imóveis listados", () => {
  it("O-UI-1 ids só dos imóveis da lista, sem repetição, e SÓ com o quadrante aberto", () => {
    expect(ui).toMatch(
      /usePropertyCovers\(useMemo\(\(\) => \(open \? coverIdsOf\(properties\) : \[\]\), \[open, properties\]\)\)/,
    );
  });
  it("O-UI-2 os dois cartões usam a capa do imóvel; sem capa é null", () => {
    expect(ui).toMatch(/photoUrl=\{p \? \(covers\.get\(p\.id\)\?\.url \?\? null\) : null\}/);
    expect(ui).toMatch(/photoUrl=\{covers\.get\(p\.id\)\?\.url \?\? null\}/);
    expect([...ui.matchAll(/covers\.get\(/g)].length).toBe(2);
    expect(ui).not.toMatch(/\.photoUrl/);
  });
  it("O-UI-3 as capas só alimentam as fotos: criar limpeza/serviço não lê nada de covers", () => {
    const outside = ui.replace(/covers\.get\([^)]*\)\?\.url/g, "");
    expect(outside.match(/covers/g)?.length).toBe(1); // só a declaração
  });
});
