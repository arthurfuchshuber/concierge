import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reader = readFileSync("src/lib/property-credentials.functions.ts", "utf8");
const dlg = readFileSync("src/components/dashboard/QuickCredentialsDialog.tsx", "utf8");
const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");
const fn = reader.slice(reader.indexOf("export const getQuickCredentialsData"));

describe("H5.2 Onda 1I: L15 getQuickCredentialsData sem URL de foto", () => {
  it("O-LEI-1 o leitor não seleciona hero_image_url e não devolve coverUrl", () => {
    expect(fn).not.toMatch(/hero_image_url|coverUrl/);
    expect(reader).not.toMatch(/coverUrl/);
  });

  it("O-LEI-2 o leitor continua devolvendo só indicadores de segredo, nunca o código nem a senha", () => {
    expect(fn).toMatch(/hasLockCode/);
    expect(fn).toMatch(/hasWifiPassword/);
    const ret = fn.slice(fn.indexOf("id: String(p.id)"), fn.indexOf("const SaveInput"));
    expect(ret).not.toMatch(/lockCode\s*:|lock_code\s*:|wifiPassword\s*:|wifi_password\s*:/);
  });

  it("O-UI-1 a janela pede as capas por UM usePropertyCovers, só aberta, com ids únicos e ordenados", () => {
    expect([...dlg.matchAll(/usePropertyCovers\(/g)].length).toBe(1);
    expect(dlg).toMatch(/open \? Array\.from\(new Set\(\(q\.data \?\? \[\]\)\.map\(\(p\) => p\.id\)\)\)\.sort\(\)\.join\(","\) : ""/);
    expect(dlg).toMatch(/usePropertyCovers\(useMemo\(\(\) => \(coverIdsKey \? coverIdsKey\.split\(","\) : \[\]\), \[coverIdsKey\]\)\)/);
  });

  it("O-UI-2 cada cartão recebe a foto pelo id do próprio imóvel", () => {
    expect(dlg).toMatch(/coverUrl=\{covers\.get\(p\.id\)\?\.url \?\? null\}/);
  });

  it("O-DOC a documentação diz que a rota de acesso não traz foto", () => {
    expect(doc).toContain("`coverUrl` removido em 17/12/2026");
    expect(doc).toContain("(leitor `getQuickCredentialsData`)");
  });
});
