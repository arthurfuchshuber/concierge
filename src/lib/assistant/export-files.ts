// GERADORES DE ARQUIVO DO COPILOTO (02/12/2026): .xlsx e .pdf reais, SEM dependência nova (o projeto roda em Worker:
// sem canvas, sem Buffer obrigatório). XLSX = zip sem compressão com planilhas de texto/número; PDF = texto em Helvetica
// (WinAnsi, acentos do português) com colunas alinhadas em fonte monoespaçada. Parte PURA: quem sobe o arquivo é a ferramenta.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type Cell = string | number | null;
export type Sheet = { nome: string; colunas: string[]; linhas: Cell[][] };

// CARIMBO FORENSE (Fase 48, 13/12/2026): todo arquivo exportado diz quem gerou e quando. PDF = rodapé em
// TODAS as páginas; XLSX = última linha de cada planilha + metadados do arquivo (docProps/core.xml).
export type ExportAuthor = { userName: string; userEmail: string; generatedAt: string };

export function forensicStamp(a: ExportAuthor): string {
  return `CONFIDENCIAL \u2014 Gerado por ${a.userName} (${a.userEmail}) em ${a.generatedAt}`;
}

const enc = new TextEncoder();

// CRC32 do zip
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = Uint8Array.from([
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
      ...u32(crc), ...u32(f.data.length), ...u32(f.data.length), ...u16(name.length), ...u16(0),
    ]);
    parts.push(local, name, f.data);
    central.push(
      Uint8Array.from([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
        ...u32(crc), ...u32(f.data.length), ...u32(f.data.length), ...u16(name.length), ...u16(0), ...u16(0),
        ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
      ]),
      name,
    );
    offset += local.length + name.length + f.data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = Uint8Array.from([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
    ...u32(cdSize), ...u32(offset), ...u16(0),
  ]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const b of all) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}

const xml = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const colName = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

export function safeSheetName(n: string, used: Set<string>): string {
  const base = n.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Planilha";
  let name = base;
  for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 28)} ${k}`;
  used.add(name.toLowerCase());
  return name;
}

function sheetXml(s: Sheet, stamp: string): string {
  const row = (cells: Cell[], r: number, header: boolean) =>
    `<row r="${r}">${cells
      .map((v, c) => {
        const ref = `${colName(c)}${r}`;
        if (v == null || v === "") return "";
        if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        return `<c r="${ref}"${header ? ' s="1"' : ""} t="inlineStr"><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
      })
      .join("")}</row>`;
  const data = s.linhas.slice(0, 50000);
  // Linha em branco e o carimbo de autoria logo abaixo dos dados.
  const rows = [row(s.colunas, 1, true), ...data.map((l, i) => row(l, i + 2, false)), row([stamp], data.length + 3, false)].join("");
  const widths = s.colunas
    .map((c, i) => {
      const w = Math.min(60, Math.max(10, c.length + 2, ...s.linhas.slice(0, 200).map((l) => String(l[i] ?? "").length + 2)));
      return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

export function buildXlsx(sheets: Sheet[], author: ExportAuthor): Uint8Array {
  const stamp = forensicStamp(author);
  const used = new Set<string>();
  const list = (sheets.length ? sheets : [{ nome: "Planilha", colunas: ["Sem dados"], linhas: [] }]).slice(0, 20).map((s) => ({
    ...s,
    nome: safeSheetName(s.nome, used),
  }));
  const f = (name: string, text: string) => ({ name, data: enc.encode(text) });
  return zipStore([
    f(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    ),
    f("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    f(
      "docProps/core.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>${xml(author.userEmail)}</dc:creator><cp:lastModifiedBy>${xml(author.userEmail)}</cp:lastModifiedBy><dc:description>${xml(stamp)}</dc:description><cp:keywords>CONFIDENCIAL</cp:keywords><dcterms:created xsi:type="dcterms:W3CDTF">${xml(isoOrNow(author.generatedAt))}</dcterms:created></cp:coreProperties>`,
    ),
    f(
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${xml(s.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ),
    f(
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    f(
      "xl/styles.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
    ...list.map((s, i) => f(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, stamp))),
  ]);
}

/** `dcterms:created` exige data ISO; o carimbo legível pode vir em pt-BR, então cai no instante atual. */
function isoOrNow(v: string): string {
  const t = Date.parse(v);
  return (Number.isFinite(t) ? new Date(t) : new Date()).toISOString().replace(/\.\d{3}Z$/, "Z");
}

// ─────────────────────────── PDF ───────────────────────────

export type PdfSection = { titulo?: string; texto?: string; colunas?: string[]; linhas?: Cell[][] };

// WinAnsi ≈ Latin-1 para o português; o que não cabe vira "?".
function winAnsi(s: string): string {
  let o = "";
  for (const ch of s.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if (c === 0x2019 || c === 0x2018) o += "'";
    else if (c === 0x201c || c === 0x201d) o += '"';
    else if (c === 0x2014) o += String.fromCharCode(0x97); // travessão = 0x97 no WinAnsi
    else if (c === 0x2013 || c === 0x2212) o += "-";
    else if (c === 0x2022) o += "-";
    else if (c >= 32 && c <= 255) o += ch;
    else if (c === 9 || c === 10) o += " ";
    else o += "?";
  }
  return o;
}
const pdfStr = (s: string) => winAnsi(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if ((line + " " + w).trim().length > max) {
        if (line) out.push(line);
        line = w.length > max ? w.slice(0, max) : w;
      } else line = (line + " " + w).trim();
    }
    out.push(line);
  }
  return out;
}

export function buildPdf(titulo: string, secoes: PdfSection[], geradoEm: string, author: ExportAuthor): Uint8Array {
  const W = 595;
  const H = 842;
  const M = 48;
  const pages: string[][] = [[]];
  let y = H - M;
  const put = (text: string, size: number, font: "F1" | "F2" | "F3", dy: number) => {
    if (y - dy < M) {
      pages.push([]);
      y = H - M;
    }
    y -= dy;
    pages[pages.length - 1]!.push(`BT /${font} ${size} Tf ${M} ${y.toFixed(1)} Td (${pdfStr(text)}) Tj ET`);
  };
  put(titulo, 18, "F2", 18);
  put(`Gerado em ${geradoEm}`, 9, "F1", 14);
  y -= 6;
  for (const s of secoes.slice(0, 60)) {
    if (s.titulo) {
      y -= 6;
      put(s.titulo, 13, "F2", 16);
    }
    if (s.texto) for (const l of wrap(s.texto, 95)) put(l, 10, "F1", 13);
    if (s.colunas?.length) {
      const rows = [s.colunas, ...(s.linhas ?? []).slice(0, 400).map((r) => r.map((c) => (c == null ? "" : String(c))))];
      const n = s.colunas.length;
      const budget = 92;
      const widths = s.colunas.map((_, i) => Math.min(Math.max(...rows.map((r) => String(r[i] ?? "").length), 4), Math.floor(budget / n)));
      const fmt = (r: Array<string | number | null>) => r.map((c, i) => String(c ?? "").slice(0, widths[i]).padEnd(widths[i]!)).join(" ");
      put(fmt(rows[0]!), 8.5, "F3", 12);
      for (const r of rows.slice(1)) put(fmt(r), 8.5, "F3", 11);
    }
  }
  // Rodapé forense em TODAS as páginas (abaixo da margem de conteúdo, que nunca chega a y < M).
  const footer = forensicStamp(author);
  for (const p of pages) p.push(`BT /F1 7.5 Tf ${M} 26 Td (${pdfStr(footer.length > 140 ? `${footer.slice(0, 139)}...` : footer)}) Tj ET`);
  const objs: string[] = [];
  const add = (b: string) => (objs.push(b), objs.length);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const p of pages) {
    const content = p.join("\n");
    const cId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${cId} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
