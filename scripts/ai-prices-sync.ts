// CONSULTA DIÁRIA AOS PREÇOS OFICIAIS DE IA. Roda no GitHub Actions (`.github/workflows/ai-price-catalog.yml`), sem
// nenhuma credencial de produção e sem acesso ao banco: lê as páginas oficiais em markdown, compara com o catálogo do
// código e, havendo diferença, ESCREVE NO REPOSITÓRIO as versões novas (linhas em `price-catalog.ts` + uma migration
// que só acrescenta). Quem valida é a revisão do pull request; quem aplica a migration é o titular, no Lovable.
//
//   npx tsx scripts/ai-prices-sync.ts            confere e relata (não escreve nada)
//   npx tsx scripts/ai-prices-sync.ts --write    confere e escreve a proposta no diretório de trabalho
//
// Saída: 0 = tudo conferido (com ou sem proposta); 1 = exige atenção (fonte ilegível, divergência ou preço que vence
// em menos de 30 dias sem sucessor). Leitura que falha nunca altera o catálogo.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PRICE_CATALOG,
  PRICE_CATALOG_VERSION,
  canonicalIso,
  catalogProblems,
  resolveModelRates,
  type PriceVersion,
} from "../src/lib/ai-pricing/catalog";
import {
  PRICE_SOURCES,
  additionsMigrationSql,
  catalogEntryLine,
  observeTarget,
  planTarget,
  type PriceSource,
} from "../src/lib/ai-pricing/sync";

const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SELF), "..");
const CATALOG_PATH = "src/lib/ai-pricing/price-catalog.ts";
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 20_000;
/** Aviso antecipado: preço que deixa de valer dentro deste prazo sem versão seguinte no catálogo. */
const CLIFF_DAYS = 30;

export interface SourceReport {
  source: string;
  url: string;
  ok: boolean;
  detail: string;
  sha256: string | null;
  targets: {
    model: string;
    ok: boolean;
    confirmed: number;
    additions: PriceVersion[];
    divergences: string[];
    detail: string;
  }[];
}

async function fetchSource(
  source: PriceSource,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; text: string; sha256: string } | { ok: false; detail: string }> {
  try {
    const res = await fetchImpl(source.url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "text/markdown, text/plain" },
    });
    const host = new URL(res.url || source.url).hostname;
    if (!source.allowedHosts.includes(host))
      return { ok: false, detail: `domínio fora da lista oficial: ${host}` };
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    const type = res.headers.get("content-type") ?? "";
    if (!/markdown|text\/plain/.test(type))
      return { ok: false, detail: `tipo de conteúdo inesperado: ${type.slice(0, 60)}` };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES)
      return { ok: false, detail: `tamanho fora do esperado: ${buf.byteLength} bytes` };
    const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", buf)).toString("hex");
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(buf), sha256 };
  } catch (e) {
    return { ok: false, detail: `falha de leitura: ${e instanceof Error ? e.name : "erro"}` };
  }
}

/** Próxima versão do catálogo: data de hoje (UTC) + sequência do dia. */
export function nextCatalogVersion(current: string, nowMs: number): string {
  const today = canonicalIso(nowMs).slice(0, 10);
  const [date, seq] = current.split(".");
  return date === today ? `${today}.${Number(seq) + 1}` : `${today}.1`;
}

/** Preços que deixam de valer em até `CLIFF_DAYS` sem versão seguinte (a chamada seria recusada por falta de preço). */
export function priceCliffs(catalog: readonly PriceVersion[], nowMs: number): string[] {
  const out: string[] = [];
  const later = nowMs + CLIFF_DAYS * 86_400_000;
  for (const key of new Set(catalog.map((v) => `${v.route}|${v.modelId}|${v.modality}`))) {
    const [route, modelId, modality] = key.split("|") as [string, string, string];
    const now = resolveModelRates(catalog, { route, modelId, modality, at: nowMs });
    const then = resolveModelRates(catalog, { route, modelId, modality, at: later });
    if (!now.ok) out.push(`${modelId}: sem preço em vigor agora (${now.reason})`);
    else if (!then.ok)
      out.push(
        `${modelId}: o preço em vigor vence em até ${CLIFF_DAYS} dias e não há versão seguinte`,
      );
    else
      for (const c of ["output", "cacheRead", "cacheWrite"] as const)
        if (now.rates[c] && !then.rates[c])
          out.push(
            `${modelId}: a tarifa "${c}" vence em até ${CLIFF_DAYS} dias sem versão seguinte`,
          );
  }
  return out;
}

export async function runPriceCheck(opts: {
  nowMs: number;
  fetchImpl?: typeof fetch;
  catalog?: readonly PriceVersion[];
  currentVersion?: string;
}) {
  const catalog = opts.catalog ?? PRICE_CATALOG;
  const version = nextCatalogVersion(opts.currentVersion ?? PRICE_CATALOG_VERSION, opts.nowMs);
  const reports: SourceReport[] = [];
  for (const source of PRICE_SOURCES) {
    const fetched = await fetchSource(source, opts.fetchImpl ?? fetch);
    if (!fetched.ok) {
      reports.push({
        source: source.id,
        url: source.url,
        ok: false,
        detail: fetched.detail,
        sha256: null,
        targets: [],
      });
      continue;
    }
    const targets = source.targets.map((target) => {
      const observed = observeTarget(source.adapter, fetched.text, target);
      if (!observed.ok)
        return {
          model: target.modelId,
          ok: false,
          confirmed: 0,
          additions: [],
          divergences: [],
          detail: `${observed.reason}: ${observed.detail}`,
        };
      const plan = planTarget(catalog, source, target, observed.rates, opts.nowMs, version);
      if (!plan.ok)
        return {
          model: target.modelId,
          ok: false,
          confirmed: 0,
          additions: [],
          divergences: [],
          detail: `${plan.reason}: ${plan.detail}`,
        };
      return {
        model: target.modelId,
        ok: true,
        confirmed: plan.confirmed.length,
        additions: plan.additions,
        divergences: plan.divergences,
        detail: "",
      };
    });
    reports.push({
      source: source.id,
      url: source.url,
      ok: true,
      detail: "",
      sha256: fetched.sha256,
      targets,
    });
  }
  const additions = reports.flatMap((r) => r.targets.flatMap((t) => t.additions));
  const problems = [
    ...reports.filter((r) => !r.ok).map((r) => `${r.source}: ${r.detail}`),
    ...reports.flatMap((r) => r.targets.filter((t) => !t.ok).map((t) => `${t.model}: ${t.detail}`)),
    ...reports.flatMap((r) => r.targets.flatMap((t) => t.divergences)),
    ...catalogProblems([...catalog, ...additions]),
    ...priceCliffs([...catalog, ...additions], opts.nowMs),
  ];
  return { version, reports, additions, problems };
}

export function renderSummary(r: Awaited<ReturnType<typeof runPriceCheck>>, nowMs: number): string {
  const lines = [`## Catálogo de preços de IA: consulta de ${canonicalIso(nowMs)}`, ""];
  for (const s of r.reports) {
    lines.push(
      `- **${s.source}** (${s.url}): ${s.ok ? `lida (sha256 ${s.sha256!.slice(0, 12)}…)` : `NÃO LIDA: ${s.detail}`}`,
    );
    for (const t of s.targets)
      lines.push(
        `  - ${t.model}: ${t.ok ? `${t.confirmed} tarifa(s) confirmada(s), ${t.additions.length} versão(ões) nova(s)` : `leitura recusada (${t.detail})`}`,
      );
  }
  if (r.additions.length) {
    lines.push(
      "",
      `### Versões novas propostas (catálogo ${r.version})`,
      "",
      "| Modelo | Categoria | Preço (US$/1M) | Vale de | Vale até | Revisão |",
      "| --- | --- | ---: | --- | --- | ---: |",
    );
    for (const v of r.additions)
      lines.push(
        `| ${v.modelId} | ${v.rateCategory} | ${v.price} | ${v.validFrom} | ${v.validTo ?? "em aberto"} | ${v.revision} |`,
      );
  } else if (r.reports.every((s) => s.ok && s.targets.every((t) => t.ok)))
    lines.push("", "Nenhuma diferença em relação ao catálogo.");
  else
    lines.push(
      "",
      "Nem tudo pôde ser lido: o que não foi lido não foi comparado, e o catálogo fica como está.",
    );
  if (r.problems.length)
    lines.push("", "### Exige atenção", "", ...r.problems.map((p) => `- ${p}`));
  return `${lines.join("\n")}\n`;
}

/** Escreve a proposta: linhas novas no catálogo do código, versão do catálogo e a migration que só acrescenta. */
export function writeProposal(
  additions: readonly PriceVersion[],
  version: string,
  nowMs: number,
  root: string = ROOT,
): string[] {
  const catalogFile = resolve(root, CATALOG_PATH);
  const src = readFileSync(catalogFile, "utf8");
  if (
    !src.includes("  // catalog:end") ||
    !/export const PRICE_CATALOG_VERSION = "[^"]+"; \/\/ catalog:version/.test(src)
  )
    throw new Error("price-catalog.ts fora do formato esperado");
  const next = src
    .replace(
      /export const PRICE_CATALOG_VERSION = "[^"]+"; \/\/ catalog:version/,
      `export const PRICE_CATALOG_VERSION = "${version}"; // catalog:version`,
    )
    .replace("  // catalog:end", `${additions.map(catalogEntryLine).join("\n")}\n  // catalog:end`);
  writeFileSync(catalogFile, next);
  const stamp = canonicalIso(nowMs).replace(/[-:TZ]/g, "");
  const migration = `supabase/migrations/${stamp}_ai_price_catalog_${version.replace(/[^0-9]/g, "_")}.sql`;
  writeFileSync(resolve(root, migration), additionsMigrationSql(additions, version));
  return [CATALOG_PATH, migration];
}

async function main() {
  const write = process.argv.includes("--write");
  const nowMs = Date.now();
  const result = await runPriceCheck({ nowMs });
  const summary = renderSummary(result, nowMs);
  process.stdout.write(summary);
  if (process.env["GITHUB_STEP_SUMMARY"])
    appendFileSync(process.env["GITHUB_STEP_SUMMARY"], summary);
  const files =
    write && result.additions.length ? writeProposal(result.additions, result.version, nowMs) : [];
  if (files.length)
    process.stdout.write(`\nProposta escrita em:\n${files.map((f) => `- ${f}`).join("\n")}\n`);
  if (process.env["GITHUB_OUTPUT"])
    appendFileSync(
      process.env["GITHUB_OUTPUT"],
      `changed=${files.length > 0}\nattention=${result.problems.length > 0}\nversion=${result.version}\n`,
    );
  writeFileSync(resolve(ROOT, ".ai-prices-summary.md"), summary);
  process.exitCode = result.problems.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) void main();
