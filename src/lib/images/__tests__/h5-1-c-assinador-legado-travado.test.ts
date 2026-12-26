import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// H5.1-c (decisão arquitetural B, 23/12/2026, parecer do GPT): as mídias de acesso (checkin_media, gate_media, lock_media) e o logo da
// marca (brand_logo_url) continuam na assinatura legada `signPropertyImages` (storage.server.ts), como EXCEÇÃO contida e documentada.
// LIMITAÇÃO REGISTRADA: o detector é lexical (texto sem comentários), não uma análise sintática (AST); formas montadas por concatenação de strings
// não seriam vistas. Evoluir para AST fica para etapa posterior.
// Este teste trava a exceção: nenhum leitor novo pode usar o assinador legado sem alterar, de propósito, a lista abaixo e o contrato.

/** Leitores autorizados do assinador legado: arquivo, finalidade e quantas vezes cada forma aparece. */
const ALLOWLIST: Record<string, { finalidade: string; importacoes: number; chamadas: number }> = {
  "src/lib/guide.functions.ts": { finalidade: "guia público do hóspede: mídias de acesso e logo, via signGuideAccessMedia", importacoes: 1, chamadas: 1 },
  "src/lib/properties.functions.ts": { finalidade: "editor da equipe: mídias de acesso e logo, via presentLegacyEditorFields", importacoes: 1, chamadas: 1 },
  "src/lib/property-access.functions.ts": { finalidade: "botão de acesso da equipe e API v1: mídias de acesso, via signGuideAccessMedia (prazo de 15 min)", importacoes: 1, chamadas: 1 },
};
const DEFINIDOR = "src/lib/storage.server.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const s = statSync(p);
    if (s.isDirectory()) {
      if (n === "__tests__" || n === "node_modules" || n === "generated") continue;
      walk(p, out);
    } else if (/\.(ts|tsx|mts|cts|js|jsx|mjs)$/.test(n) && !/\.test\./.test(n)) out.push(p);
  }
  return out;
}

// Tira comentários de linha e de bloco (sem mexer em textos entre aspas que contenham //, como URLs).
export function semComentarios(src: string): string {
  let out = "";
  let i = 0;
  let q: string | null = null;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (q) {
      out += c;
      if (c === "\\") { out += d ?? ""; i += 2; continue; }
      if (c === q) q = null;
      i++;
    } else if (c === '"' || c === "'" || c === "`") {
      q = c; out += c; i++;
    } else if (c === "/" && d === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && d === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
    } else { out += c; i++; }
  }
  return out;
}

const SPECIFIER = /["'`][^"'`\n]*storage\.server["'`]/g;
const IDENT = /\bsignPropertyImages\b/g;
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

type Achado = { arquivo: string; importacoes: number; identificadores: number };
export function inspecionar(arquivos: Array<{ arquivo: string; texto: string }>): Achado[] {
  return arquivos
    .filter((a) => a.arquivo !== DEFINIDOR)
    .map((a) => {
      const t = semComentarios(a.texto);
      return { arquivo: a.arquivo, importacoes: count(t, SPECIFIER), identificadores: count(t, IDENT) };
    })
    .filter((a) => a.importacoes > 0 || a.identificadores > 0);
}
export function violacoes(achados: Achado[]): string[] {
  const v: string[] = [];
  for (const a of achados) {
    const ok = ALLOWLIST[a.arquivo];
    if (!ok) { v.push(`${a.arquivo}: usa o assinador legado e não está na lista`); continue; }
    if (a.importacoes !== ok.importacoes) v.push(`${a.arquivo}: ${a.importacoes} importações (esperado ${ok.importacoes})`);
    // identificadores = 1 na importação + chamadas
    if (a.identificadores !== ok.importacoes + ok.chamadas) v.push(`${a.arquivo}: ${a.identificadores} usos do nome (esperado ${ok.importacoes + ok.chamadas})`);
  }
  for (const f of Object.keys(ALLOWLIST)) if (!achados.some((a) => a.arquivo === f)) v.push(`${f}: está na lista mas não usa mais (atualize a lista e o contrato)`);
  return v;
}

const real = walk("src").map((arquivo) => ({ arquivo, texto: readFileSync(arquivo, "utf8") }));

describe("H5.1-c: o assinador legado fica numa lista fechada", () => {
  it("só os dois leitores autorizados usam storage.server / signPropertyImages, na quantidade esperada", () => {
    expect(violacoes(inspecionar(real))).toEqual([]);
  });

  it("o assinador só é exportado pelo arquivo definidor, e nenhum outro arquivo o reexporta", () => {
    const def = semComentarios(readFileSync(DEFINIDOR, "utf8"));
    expect(def).toMatch(/export async function signPropertyImages/);
    for (const a of real) {
      if (a.arquivo === DEFINIDOR) continue;
      const t = semComentarios(a.texto);
      expect(/export\s*(\*|\{[^}]*\})\s*from\s*["'`][^"'`]*storage\.server/.test(t), a.arquivo).toBe(false);
      expect(/export\s+(const|function|async function)\s+signPropertyImages/.test(t), a.arquivo).toBe(false);
    }
  });

  it("os dois leitores usam o assinador só com lista fechada e prefixos de dono e membros", () => {
    const guia = semComentarios(readFileSync("src/lib/guide.functions.ts", "utf8"));
    expect(guia).toMatch(/signGuideAccessMedia\(withCovers, \{\s*sign: \(v, o\) => signPropertyImages\(supabaseAdmin, v, o\)/);
    expect(guia).toContain("allowedOwnerPrefixes: [(prop as any).owner_id as string, ...memberOwners].filter(Boolean)");
    const ed = semComentarios(readFileSync("src/lib/properties.functions.ts", "utf8"));
    expect(ed).toMatch(/presentLegacyEditorFields\(legacy, \{[\s\S]*?sign: \(v\) => signPropertyImages\(context\.supabase, v, \{ ttlSeconds: TEAM_TTL_SECONDS, allowedOwnerPrefixes: prefixes \}\)/);
  });

  it("o editor entrega ao assinador só as quatro mídias (lista do código = lista documentada) e fecha o resto sem assinar", () => {
    const ed = readFileSync("src/lib/images/editor-images.server.ts", "utf8");
    const m = /export const LEGACY_EDITOR_FIELDS = \[([\s\S]*?)\] as const/.exec(ed);
    expect(m && [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1])).toEqual(["checkin_media", "gate_media", "lock_media", "brand_logo_url"]);
    const fn = /export function legacyEditorFields[\s\S]*?\n}\n/.exec(semComentarios(ed))![0];
    expect(fn).toContain("for (const k of LEGACY_EDITOR_FIELDS)");
    expect(fn).not.toContain("Object.entries");
    const props = semComentarios(readFileSync("src/lib/properties.functions.ts", "utf8"));
    expect(props).toMatch(/presentLegacyEditorFields\(otherEditorFields\(row\), \{[\s\S]*?sign: async \(v\) => v,/);
  });

  it("a lista fechada de campos legados do guia continua exatamente a documentada", () => {
    const g = readFileSync("src/lib/images/guide-images.server.ts", "utf8");
    const m = /GUIDE_LEGACY_SIGNED_FIELDS = \[([\s\S]*?)\] as const/.exec(g);
    expect(m && [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1])).toEqual(["checkin_media", "gate_media", "lock_media", "brand_logo_url"]);
  });

  describe("o detector pega as formas de escapar", () => {
    const base = (extra: string) => [{ arquivo: "src/lib/novo.server.ts", texto: extra }];
    it.each([
      ["importação estática", 'import { signPropertyImages } from "@/lib/storage.server";'],
      ["importação com alias", 'import { signPropertyImages as s } from "@/lib/storage.server";'],
      ["importação de namespace", 'import * as st from "@/lib/storage.server"; st.signPropertyImages(a,b);'],
      ["import dinâmico", 'const m = await import("@/lib/storage.server");'],
      ["import dinâmico relativo", 'await import("../storage.server")'],
      ["require", 'const m = require("./storage.server");'],
      ["reexportação", 'export { signPropertyImages } from "./storage.server";'],
      ["só o nome, sem importar", "const f = signPropertyImages;"],
    ])("%s fora da lista falha", (_n, texto) => {
      expect(violacoes(inspecionar(base(texto))).some((x) => x.includes("novo.server.ts"))).toBe(true);
    });
    it("comentário que cita o nome não conta", () => {
      expect(inspecionar(base("// signPropertyImages em comentário\n/* storage.server */ const a = 1;"))).toEqual([]);
    });
    it("texto com // dentro de aspas não esconde o resto da linha", () => {
      const a = inspecionar(base('const u = "https://x.test/a"; import("@/lib/storage.server");'));
      expect(a).toHaveLength(1);
    });
    it("leitor autorizado que ganha uma segunda chamada falha", () => {
      const texto = real.find((r) => r.arquivo === "src/lib/guide.functions.ts")!.texto + "\nsignPropertyImages(a, b);";
      const lista = real.map((r) => (r.arquivo === "src/lib/guide.functions.ts" ? { ...r, texto } : r));
      expect(violacoes(inspecionar(lista)).length).toBeGreaterThan(0);
    });
    it("leitor autorizado que deixa de usar obriga a atualizar a lista", () => {
      const lista = real.map((r) => (r.arquivo === "src/lib/guide.functions.ts" ? { ...r, texto: "export {};" } : r));
      expect(violacoes(inspecionar(lista)).some((x) => x.includes("não usa mais"))).toBe(true);
    });
  });
});
