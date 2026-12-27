// A rotina de consulta que roda no GitHub Actions, de ponta a ponta, com as páginas oficiais simuladas (a estrutura
// das fixtures reproduz as páginas reais). A rede de verdade só existe no executor do GitHub.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  nextCatalogVersion,
  priceCliffs,
  renderSummary,
  runPriceCheck,
  writeProposal,
} from "../../../../scripts/ai-prices-sync";
import {
  PRICE_CATALOG,
  PRICE_CATALOG_VERSION,
  buildPriceVersion,
  catalogProblems,
} from "../catalog";
import { FLASH_DATED, googleMarkdown, openAiImageMarkdown, openAiMarkdown } from "./fixtures";

const NOW = Date.parse("2026-12-27T09:17:00Z");
const page = (body: string, over: { status?: number; type?: string; url?: string } = {}) => {
  const res = new Response(body, {
    status: over.status ?? 200,
    headers: { "content-type": over.type ?? "text/markdown; charset=utf-8" },
  });
  if (over.url) Object.defineProperty(res, "url", { value: over.url });
  return res;
};
const web = (google: Response | Error, openai: Response | Error = page(openAiMarkdown())) =>
  (async (url: string) => {
    const r = String(url).includes("aistudio.google.com")
      ? google
      : String(url).includes("gpt-image")
        ? page(openAiImageMarkdown())
        : openai;
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
const RAISED = {
  ...FLASH_DATED,
  input: "$0.90 through December 31, 2026.   \n  $1.50 starting January 1, 2027.",
};

describe("rotina de consulta aos preços oficiais", () => {
  it("fontes iguais ao catálogo: nada a propor, nada a relatar", async () => {
    const r = await runPriceCheck({ nowMs: NOW, fetchImpl: web(page(googleMarkdown())) });
    expect(r.additions).toEqual([]);
    expect(r.problems).toEqual([]);
    expect(
      r.reports.map((s) => [s.ok, s.sha256?.length, s.targets.map((t) => t.confirmed)]),
    ).toEqual([
      [true, 64, [6, 3, 1]],
      [true, 64, [4]],
      [true, 64, [3]],
    ]);
    expect(renderSummary(r, NOW)).toContain("Nenhuma diferença em relação ao catálogo.");
  });

  it("preço novo: proposta com fonte e data, versão seguinte do catálogo, sem duplicar ao rodar de novo", async () => {
    const r = await runPriceCheck({ nowMs: NOW, fetchImpl: web(page(googleMarkdown(RAISED))) });
    expect(r.problems).toEqual([]);
    expect(r.version).toBe("2026-12-27.1");
    expect(r.additions).toHaveLength(1);
    expect(r.additions[0]).toMatchObject({
      modelId: "google/gemini-3.8-flash",
      rateCategory: "input",
      price: "0.9",
      validFrom: "2026-12-27T09:17:00Z",
      sourceCheckedAt: "2026-12-27T09:17:00Z",
      origin: "sync",
      catalogVersion: "2026-12-27.1",
    });
    expect(renderSummary(r, NOW)).toContain(
      "| google/gemini-3.8-flash | input | 0.9 | 2026-12-27T09:17:00Z | 2027-01-01T00:00:00Z | 1 |",
    );
    const again = await runPriceCheck({
      nowMs: NOW + 86_400_000,
      fetchImpl: web(page(googleMarkdown(RAISED))),
      catalog: [...PRICE_CATALOG, ...r.additions],
      currentVersion: r.version,
    });
    expect(again.additions).toEqual([]);
    expect(nextCatalogVersion("2026-12-27.1", NOW)).toBe("2026-12-27.2");
    expect(nextCatalogVersion(PRICE_CATALOG_VERSION, NOW)).toBe("2026-12-27.1");
  });

  it("fonte ilegível, fora do ar, em outro domínio ou em outro formato: nada é proposto para ela e a execução pede atenção", async () => {
    for (const bad of [
      page("", { status: 503 }),
      page("<html>", { type: "text/html" }),
      page(googleMarkdown(), { url: "https://exemplo.com/pricing.md" }),
      new Error("ENOTFOUND"),
      page(googleMarkdown(FLASH_DATED, { paidHeader: false })),
      page("# sem tabela"),
    ]) {
      const r = await runPriceCheck({ nowMs: NOW, fetchImpl: web(bad) });
      expect(r.additions).toEqual([]);
      expect(r.problems.length).toBeGreaterThan(0);
      expect(renderSummary(r, NOW)).toContain("o catálogo fica como está");
      // a outra fonte continua sendo conferida normalmente
      expect(r.reports[1]).toMatchObject({ ok: true, targets: [{ ok: true, confirmed: 4 }] });
    }
  });

  it("avisa com antecedência quando um preço vence sem sucessor (a chamada seria recusada por falta de preço)", () => {
    expect(priceCliffs(PRICE_CATALOG, NOW)).toEqual([]);
    const semSucessor = PRICE_CATALOG.filter((v) => !v.validFrom.startsWith("2027"));
    expect(priceCliffs(semSucessor, NOW)).toEqual([
      expect.stringContaining("google/gemini-3.8-flash"),
    ]);
    // só o Flash: em novembro o Helium ainda não tinha preço no catálogo
    const soFlash = semSucessor.filter((v) => v.modelId === "google/gemini-3.8-flash");
    expect(priceCliffs(soFlash, Date.parse("2026-11-30T00:00:00Z"))).toEqual([]); // ainda a mais de 30 dias
  });

  it("escreve a proposta: linhas novas no catálogo (sem tocar as existentes), versão nova e migration que só acrescenta", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "ai-prices-"));
    try {
      mkdirSync(path.join(root, "src/lib/ai-pricing"), { recursive: true });
      mkdirSync(path.join(root, "supabase/migrations"), { recursive: true });
      const original = path.resolve(process.cwd(), "src/lib/ai-pricing/price-catalog.ts");
      cpSync(original, path.join(root, "src/lib/ai-pricing/price-catalog.ts"));
      const r = await runPriceCheck({ nowMs: NOW, fetchImpl: web(page(googleMarkdown(RAISED))) });
      const files = writeProposal(r.additions, r.version, NOW, root);
      expect(files).toEqual([
        "src/lib/ai-pricing/price-catalog.ts",
        "supabase/migrations/20261227091700_ai_price_catalog_2026_12_27_1.sql",
      ]);
      const before = readFileSync(original, "utf8");
      const after = readFileSync(path.join(root, files[0]!), "utf8");
      expect(after).toContain(
        'export const PRICE_CATALOG_VERSION = "2026-12-27.1"; // catalog:version',
      );
      const entries = (src: string) =>
        src
          .slice(src.indexOf("// catalog:begin"), src.indexOf("// catalog:end"))
          .split("\n")
          .filter((l) => l.trim().startsWith("{"));
      expect(entries(after).slice(0, entries(before).length)).toEqual(entries(before)); // histórico intacto, byte a byte
      const all = entries(after).map((l) =>
        buildPriceVersion(JSON.parse(l.trim().replace(/,$/, "")))!,
      );
      expect(all).toHaveLength(PRICE_CATALOG.length + 1);
      expect(catalogProblems(all)).toEqual([]);
      expect(readdirSync(path.join(root, "supabase/migrations"))).toEqual([
        "20261227091700_ai_price_catalog_2026_12_27_1.sql",
      ]);
      const sql = readFileSync(path.join(root, files[1]!), "utf8");
      expect(sql).toContain("-- catalog:begin");
      expect(sql).toContain("|input|2026-12-27T09:17:00Z|r1'");
      expect(sql.trim().endsWith("commit;")).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
