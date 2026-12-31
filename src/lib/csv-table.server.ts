/** Leitura de CSV e de valores em dinheiro dos arquivos baixados dos canais. */

export const normalizeHeader = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Aceita 1.250,50 (Brasil), 1,250.50 e 1250.50. O próprio CSV do Airbnb mistura os dois formatos na mesma linha. */
export function parseMoney(raw: string | null | undefined): number | null {
  const text = (raw ?? "").trim();
  if (!/\d/.test(text)) return null;
  const negative = /^\(.*\)$/.test(text) || /[-\u2212]/.test(text);
  const digits = text.replace(/[^\d.,]/g, "");
  const last = Math.max(digits.lastIndexOf(","), digits.lastIndexOf("."));
  const hasBoth = digits.includes(",") && digits.includes(".");
  const decimals = last < 0 ? 0 : digits.length - last - 1;
  const repeated = last >= 0 && digits.split(digits[last]).length > 2;
  // Um separador só, repetido ou seguido de exatamente 3 dígitos, é milhar (1.250 / 1,250).
  const isThousands = last >= 0 && !hasBoth && (repeated || decimals === 3);
  const value =
    last < 0 || isThousands
      ? Number(digits.replace(/[.,]/g, ""))
      : Number(
          `${digits.slice(0, last).replace(/[.,]/g, "") || "0"}.${digits.slice(last + 1) || "0"}`,
        );
  if (!Number.isFinite(value)) return null;
  return negative && value !== 0 ? -value : value;
}

/** Leitor de CSV com aspas, aspas duplicadas e quebra de linha dentro do campo. */
function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") field += ch;
  }
  endRow();
  return rows;
}

export function readTable(csvContent: string): {
  header: string[];
  rows: string[][];
  labels: string[];
} {
  const text = csvContent.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const count = (d: string) => firstLine.split(d).length;
  const [header = [], ...rows] = splitCsv(text, count(";") > count(",") ? ";" : ",");
  return { header: header.map(normalizeHeader), rows, labels: header.map((h) => h.trim()) };
}
