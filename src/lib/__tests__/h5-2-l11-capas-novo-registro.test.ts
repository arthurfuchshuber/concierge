import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reader = readFileSync("src/lib/reservation-records.functions.ts", "utf8");
const nrb = readFileSync("src/components/dashboard/NewRecordButton.tsx", "utf8");
const ssu = readFileSync("src/components/dashboard/ServiceSituationUi.tsx", "utf8");
const rr = readFileSync("src/components/dashboard/ReservationRecords.tsx", "utf8");
const sheet = readFileSync("src/components/dashboard/RecordSituationSheet.tsx", "utf8");
const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");
const fn = reader.slice(reader.indexOf("export const getNewRecordOptions"));

describe("H5.2 Onda 1H: L11 getNewRecordOptions sem URL de foto", () => {
  it("O-LEI-1 o leitor não seleciona hero_image_url de properties e não devolve photoUrl", () => {
    const sel = fn.slice(fn.indexOf('.from("properties")'), fn.indexOf('.in("id", propIds)'));
    expect(sel).toContain('.select("id, name, owner_contact_id, city, address, maps_url, garage_maps_url")');
    expect(fn).not.toMatch(/hero_image_url|photoUrl/);
  });

  it("O-LEI-2 todo imóvel devolvido traz id", () => {
    expect(fn).toMatch(/id: p\.id,/);
  });

  it("O-UI-1 NewRecordButton e ServiceSituationUi pedem as capas por UM usePropertyCovers com ids únicos e ordenados", () => {
    for (const ui of [nrb, ssu]) {
      expect([...ui.matchAll(/usePropertyCovers\(/g)].length).toBe(1);
      expect(ui).toMatch(/Array\.from\(ids\)\.sort\(\)\.join\(","\)/);
      expect(ui).not.toMatch(/\.photoUrl\b/);
      expect(ui).toMatch(/usePropertyCovers\(useMemo\(\(\) => \(coverIdsKey \? coverIdsKey\.split\(","\) : \[\]\), \[coverIdsKey\]\)\)/);
      expect(ui).toMatch(/if \(link === "reserva"\) for \(const r of shownRes\) ids\.add\(r\.propertyId\);/);
    }
  });

  it("O-UI-6 NewRecordButton só pede com o painel aberto ou com a folha aberta", () => {
    expect(nrb).toMatch(/if \(open && step === 2\) \{/);
    expect(nrb).toMatch(/if \(open\) for \(const p of multiSel\) ids\.add\(p\.id\);/);
    expect(nrb).toMatch(/if \(sheet\) for \(const id of \[sheet\.propertyId, \.\.\.sheet\.propertyIds\]\) ids\.add\(id\);/);
  });

  it("O-UI-13 a folha recebe as fotos do chamador, cada uma pelo id do próprio imóvel", () => {
    expect(nrb).toMatch(/photoUrl: photoOf\(p\.id\),/);
    expect(nrb).toMatch(/propertyPhotoUrl=\{photoOf\(sheetProperty\?\.id\)\}/);
  });

  it("P1 ServiceSituationUi: com a folha aberta o painel fecha e a lista deixa de pedir capas", () => {
    expect(ssu).toMatch(/if \(step === 2 && !sheet\) \{/);
    expect(ssu).toMatch(/open=\{!sheet\}/);
  });

  it("O-UI-3 a folha não pede foto por conta própria", () => {
    expect(sheet).not.toMatch(/usePropertyCovers|usePropertyCoverSets|getPropertyCovers/);
  });

  it("O-UI-14 exceção documentada: a folha aberta por Registros e pelo fluxo de serviço continua sem foto, como antes", () => {
    const i = rr.indexOf("<RecordSituationSheet");
    expect(rr.slice(i, i + 1500)).not.toMatch(/propertyPhotoUrl|photoUrl/);
    const j = ssu.indexOf("<RecordSituationSheet");
    expect(ssu.slice(j, j + 1500)).not.toMatch(/propertyPhotoUrl|photoUrl/);
  });

  it("O-API a doc da API v1 diz que a foto vem de getPropertyCovers", () => {
    const row = doc.split("\n").find((l) => l.includes("`getNewRecordOptions`")) ?? "";
    expect(row).toMatch(/getPropertyCovers/);
    expect(row).toMatch(/photoUrl/);
  });
});
