// Estrutura reduzida das páginas oficiais em markdown, como conferidas em 29/11/2026 (Google em Markdoc) e em
// 17/12/2026 (Google em HTML, leiaute atual: é o padrão; `layout: "markdoc"` gera o antigo). Os modelos "example-*" são
// fictícios (só exercitam a vizinhança); as linhas do Gemini 3.8 Flash, do Gemini Embedding 2 e do GPT-6 Astra
// reproduzem as tabelas oficiais.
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
  opts: { embedding?: string; flashTabs?: string[]; paidHeader?: boolean; layout?: "html" | "markdoc" } = {},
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
  md += `## Gemini Helium  {% id="gemini-helium" %}\n\n{% tabs %}\n${tab("Standard", std("Free of charge", { input: "$1.50", output: "$7.50", cache: "$0.075   \n  Implicit caching only (explicit caching is not supported)." }))}{% /tabs %}\n\n`;
  md += `## Gemini Embedding 2  {% id="gemini-embedding-2" %}\n\n{% tabs %}\n${tab("Standard", [row("Text input price", "Free of charge", opts.embedding ?? "$0.20"), row("Image input price", "Free of charge", "$0.45 ($0.00012 per image)")])}\n${tab("Batch", [row("Text input price", "Not available", "$0.10")])}{% /tabs %}\n\n`;
  md += `## Pricing for tools\n\nTexto sem tabela de modelo.\n`;
  const out =
    opts.paidHeader === false ? md.replaceAll("Paid Tier, per 1M tokens in USD", "Paid Tier, per 1K tokens in USD") : md;
  return opts.layout === "markdoc" ? out : googleHtmlLayout(out);
}

/**
 * Converte a página reduzida do leiaute Markdoc para o leiaute HTML que o Google publica desde 15/12/2026:
 * `{#id}` no título, o nome da aba numa linha solta antes da tabela, e tabela HTML (a 1ª linha do corpo em `<th>`,
 * como na página real; quebras de linha da célula com dois espaços no fim).
 */
function googleHtmlLayout(md: string): string {
  const cell = (tag: "th" | "td", c: string) =>
    `<${tag}>\n\n${c.replace(/\{% sup %\}([\s\S]*?)\{% \/sup %\}/g, "<sup>$1</sup>")}\n\n</${tag}>`;
  const htmlTable = (body: string) => {
    const rows = body
      .split(/^\s*---\s*$/m)
      .map((row) => {
        const cells: string[] = [];
        for (const raw of row.split("\n")) {
          const line = raw.trim();
          if (!line) continue;
          if (line.startsWith("* ")) cells.push(line.slice(2).trim());
          else if (cells.length) cells[cells.length - 1] += `   \n${line}`;
        }
        return cells;
      })
      .filter((c) => c.length > 0);
    const [head, ...rest] = rows;
    const tr = (tag: "th" | "td", cells: string[]) => `<tr>\n${cells.map((c) => cell(tag, c)).join("\n")}\n</tr>`;
    return `<table>\n<thead>\n${tr("th", head!)}\n</thead>\n<tbody>\n${rest.map((r, i) => tr(i === 0 ? "th" : "td", r)).join("\n")}\n</tbody>\n</table>`;
  };
  return md
    .replace(/^(## .*?)\s*\{% id="([^"]+)" %\}\s*$/gm, "$1 {#$2}")
    .replace(/\{% tab title="([^"]+)" %\}\s*\{% table %\}([\s\S]*?)\{% \/table %\}\s*\{% \/tab %\}/g, (_m, t: string, b: string) => `${t}\n\n${htmlTable(b)}\n`)
    .replace(/\{% \/?(tabs|two-column-layout) %\}\n?/g, "")
    .replace(/\{% hr \/%\}\n?/g, "");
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

// Página oficial do modelo de imagem: duas tabelas (texto e imagem); só a de imagem é acompanhada.
export function openAiImageMarkdown(): string {
  return [
    "# GPT-Image-2.5 Sunburst",
    "",
    "Model ID: `gpt-image-2.5-sunburst`",
    "",
    "## Pricing",
    "",
    "### Text tokens",
    "",
    "| Metric | Price | Unit |",
    "| --- | ---: | --- |",
    "| Input | $5 | 1M tokens |",
    "| Cached input | $1.25 | 1M tokens |",
    "",
    "### Image tokens",
    "",
    "| Metric | Price | Unit |",
    "| --- | ---: | --- |",
    "| Input | $8 | 1M tokens |",
    "| Cached input | $2 | 1M tokens |",
    "| Output | $30 | 1M tokens |",
    "",
  ].join("\n");
}
