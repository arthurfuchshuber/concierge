import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** H5.2 Onda 1, PR 1F-b (L9): o leitor da jornada da reserva deixa de carregar referências de foto. Testes de fonte por trecho. */
const read = (p: string) =>
  readFileSync(p, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
const fn = read("src/lib/reservation-journey.functions.ts");
const ui = read("src/components/dashboard/ReservationJourneyDialog.tsx");
const apiDoc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");

function between(src: string, from: string, to: string) {
  const a = src.indexOf(from);
  expect(a, from).toBeGreaterThanOrEqual(0);
  const b = src.indexOf(to, a + from.length);
  expect(b, to).toBeGreaterThan(a);
  return src.slice(a, b);
}
const reader = fn.slice(fn.indexOf("export const runGetReservationJourney"));

describe("O-LEI: getReservationJourney não carrega foto", () => {
  it("O-LEI-1 o select de properties não pede hero_image_url nem gallery_images e nada devolve propertyCoverUrls", () => {
    expect(between(reader, '.from("properties")', ".eq(")).toMatch(
      /"id, name, owner_id, owner_contact_id"/,
    );
    expect(fn).not.toMatch(/hero_image_url|gallery_images|propertyCoverUrls/);
  });
  it("O-LEI-1b devolve propertyId (id do imóvel da reserva, não referência) e os demais campos seguem", () => {
    expect(fn).toMatch(/propertyId: string;/);
    expect(reader).toMatch(/base = \{[\s\S]*?propertyId,/);
    for (const f of ["guestName:", "propertyName:", "ownerName,", "ownerPhone,", "payoutAmount,", "recordsCount,"])
      expect(reader, f).toContain(f);
  });
  it("O-LEI-2 a leitura segue com a sessão da pessoa (RLS), nunca com chave de serviço", () => {
    expect(reader).not.toMatch(/supabaseAdmin/);
    expect(reader).toMatch(/const db = context\.supabase/);
  });
  it("O-LEI-3 a doc da API não promete mais a foto no leitor", () => {
    expect(apiDoc).toMatch(/getReservationJourney[^\n]*propertyId[^\n]*getPropertyCovers[^\n]*properties:read/);
  });
});

describe("O-UI: a janela pede as fotos à consulta própria", () => {
  it("O-UI-1 ids só do imóvel da reserva e só com a janela aberta", () => {
    expect(ui).toMatch(
      /usePropertyCoverSets\(useMemo\(\(\) => \(open && data\?\.propertyId \? \[data\.propertyId\] : \[\]\)/,
    );
  });
  it("O-UI-2 PropertyCover recebe o conjunto (principal + reservas) e nada mais usa propertyCoverUrls", () => {
    expect(ui).toMatch(/urls=\{coverUrls\}/);
    expect(ui).not.toMatch(/propertyCoverUrls/);
  });
  it("O-UI-3 as fotos só alimentam o cabeçalho: nenhum outro uso de covers/coverUrls na janela", () => {
    expect([...ui.matchAll(/coverUrls/g)].length).toBe(2); // a declaração e o PropertyCover
  });
});
