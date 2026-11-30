// Estrutura reduzida das páginas oficiais em markdown, como conferidas em 29/11/2026. Os modelos "example-*" são
// fictícios (só exercitam a vizinhança); as linhas do Gemini 3.8 Flash, do Gemini Embedding 2 e do GPT-6 Astra
// reproduzem as tabelas oficiais.
import type { PriceVersion } from "../catalog";

const row = (label: string, free: string, paid: string) =>
  `  * ${label}\n  * ${free}\n  * ${paid}\n`;
const table = (rows: string[]) =>
  `  {% table %}\n${["  * Feature\n  * Free Tier\n  * Paid Tier, per 1M tokens in USD\n", ...rows].join("\n  ---\n\n")}  {% /table %}\n`;
const tab = (title: string, rows: string[]) =>
  `  {% tab title="${title}" %}\n${table(rows)}\n  {% /tab %}\n`;
const dated = (a: string, b: string) =>
  `$${a} through December 31, 2026.   \n  $${b} starting January 1, 2027.`;
const storage =
  "$0.50 / 1,000,000 tokens per hour (storage price) through December 31, 2026.   \n  $1.00 / 1,000,000 tokens per hour (storage price) starting January 1, 2027.";

export interface FlashPrices {
  input: string;
  output: string;
  cache: string;
}
export const FLASH_DATED: FlashPrices = {
  input: dated("0.75", "1.50"),
  output: dated("3.75", "7.50"),
  cache: `${dated("0.075", "0.15")}   \n  ${storage}`,
};

export function googleMarkdown(
  flash: FlashPrices = FLASH_DATED,
  opts: { embedding?: string; flashTabs?: string[]; paidHeader?: boolean } = {},
): string {
  const std = (free: string, p: FlashPrices) => [
    row("Input price", free, p.input),
    row("Output price (including thinking tokens)", free, p.output),
    row("Context caching price", free, p.cache),
    row(
      "Grounding with Google Search{% sup %}*{% /sup %}",
      "Not available",
      "5,000 free search requests per month,\n  then $14 per 1,000 requests.",
    ),
    row("Used to improve our products", "[Yes](/docs/terms)", "[No](/docs/terms)"),
  ];
  const tabs = (opts.flashTabs ?? ["Standard", "Flex"]).map((t) =>
    t === "Standard"
      ? tab(t, std("Free of charge", flash))
      : tab(
          t,
          std("Not available", {
            input: dated("0.375", "0.75"),
            output: dated("1.875", "3.75"),
            cache: dated("0.0375", "0.075"),
          }),
        ),
  );
  let md = `> ## AI Agent Context\n> - Full documentation index: https://aistudio.google.com/llms.txt\n\n# Gemini Developer API pricing\n\n`;
  md += `## Example Model A  {% id="example-model-a" %}\n\n{% tabs %}\n${tab("Standard", [row("Input price", "Not available", "$99"), row("Output price (including thinking tokens)", "Not available", "$999")])}{% /tabs %}\n\n`;
  md += `## Gemini 3.8 Flash  {% id="gemini-3.8-flash" %}\n\n{% two-column-layout %}\n  *[\`gemini-3.8-flash\`](/docs/models/gemini-3.8-flash)*\n{% /two-column-layout %}\n\n{% hr /%}\n\n{% tabs %}\n${tabs.join("\n")}{% /tabs %}\n\n`;
  md += `## Gemini 3.8 Flash TTS  {% id="gemini-3.8-flash-tts" %}\n\n{% tabs %}\n${tab("Standard", [row("Input price", "Not available", "$77")])}{% /tabs %}\n\n`;
  md += `## Gemini Embedding 2  {% id="gemini-embedding-2" %}\n\n{% tabs %}\n${tab("Standard", [row("Text input price", "Free of charge", opts.embedding ?? "$0.20"), row("Image input price", "Free of charge", "$0.45 ($0.00012 per image)")])}\n${tab("Batch", [row("Text input price", "Not available", "$0.10")])}{% /tabs %}\n\n`;
  md += `## Pricing for tools\n\nTexto sem tabela de modelo.\n`;
  return opts.paidHeader === false
    ? md.replaceAll("Paid Tier, per 1M tokens in USD", "Paid Tier, per 1K tokens in USD")
    : md;
}

export function openAiMarkdown(
  prices: {
    input?: string;
    cached?: string;
    writes?: string;
    output?: string;
    unit?: string;
    modelId?: string;
  } = {},
): string {
  const unit = prices.unit ?? "1M tokens";
  return [
    "# GPT-6 Astra",
    "",
    `Model ID: \`${prices.modelId ?? "gpt-6-astra"}\``,
    "",
    "## Model details",
    "",
    "## Pricing",
    "",
    "### Text tokens",
    "",
    "| Metric | Price | Unit |",
    "| --- | ---: | --- |",
    `| Input | ${prices.input ?? "$10"} | ${unit} |`,
    `| Cached input | ${prices.cached ?? "$1"} | ${unit} |`,
    `| Cache writes | ${prices.writes ?? "$12.5"} | ${unit} |`,
    `| Output | ${prices.output ?? "$50"} | ${unit} |`,
    "",
    "- Nota sem tabela.",
    "",
    "## Endpoints",
    "",
    "| Metric | Price | Unit |",
    "| --- | ---: | --- |",
    "| Input | $1 | 1M tokens |",
    "",
    "## Snapshots",
    "",
    "- `gpt-6-astra`",
    "",
  ].join("\n");
}

const q = (s: string | null) => (s === null ? "null" : `'${s.replace(/'/g, "''")}'`);

/** Bloco de carga inicial da migration, gerado das versões embarcadas (a migration tem de conter exatamente isto). */
export function seedSqlRows(versions: readonly PriceVersion[]): string {
  return versions
    .map(
      (v) =>
        `  (${[q(v.key), q(v.billingProvider), q(v.upstreamProvider), q(v.modelId), q(v.upstreamModelId), q(v.modality), q(v.rateCategory), q(v.unit), q(v.currency), v.price, q(v.validFrom), q(v.validTo), q(v.sourceUrl), q(v.sourceCheckedAt), q(v.basis), q(v.status), q(v.catalogVersion), q(v.origin), q(v.note)].join(", ")})`,
    )
    .join(",\n");
}
