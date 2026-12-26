/**
 * M7.5.53 (titular, 26/12/2026): nada na estrutura das IAs decide por palavra. Este teste impede que uma lista de palavras
 * nova entre, ou uma antiga cresça, sem passar pelo inventário `src/lib/guest-ai/inventario-palavras.json`.
 *
 * Falhou? Antes de registrar, pergunte: esta lista JULGA o que o hóspede ou a IA quis dizer? Então ela não entra: a
 * decisão é da IA, com o fato conferido em código. Só entram senha, dinheiro, permissão, isolamento e formato.
 * Classes: `fica` (segurança, fato, formato), `muda` (pede releitura ou troca por fato), `sai` (com data ou dono).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import inventory from "@/lib/guest-ai/inventario-palavras.json";

const ROOT = join(process.cwd(), "src/lib");
const SCOPE =
  /^(guest-ai|assistant|ai-core|guest-memory|guest-turn|guest-silent|chat|atendimento|credential-resume|host-milestone|handoff)/;
/** Um termo só não é lista: é formato, marcador ou nome de campo. Crescendo para dois, entra no inventário. */
const MIN_WORDS = 2;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : files(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
}

const words = (s: string) => (s.replace(/\\[a-zA-Z]/g, " ").match(/\p{L}{3,}/gu) ?? []).length;

/** Vocabulário por constante: expressões regulares e listas de termos em linguagem natural. */
export function wordLists(source: string): Map<string, number> {
  const sf = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, true);
  const out = new Map<string, number>();
  const owner = (n: ts.Node): string => {
    for (let p = n.parent; p; p = p.parent) {
      if (
        (ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p)) &&
        p.name &&
        (ts.isFunctionDeclaration(p) || p.parent.parent.parent === sf)
      )
        return p.name.getText(sf);
    }
    return "-";
  };
  const add = (n: ts.Node, count: number) =>
    count > 0 && out.set(owner(n), (out.get(owner(n)) ?? 0) + count);
  const strings = (n: ts.Node): string => {
    if (ts.isStringLiteralLike(n)) return `${n.text} `;
    if (ts.isTemplateExpression(n))
      return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ");
    let acc = "";
    ts.forEachChild(n, (c) => void (acc += strings(c)));
    return acc;
  };
  const visit = (n: ts.Node): void => {
    if (n.kind === ts.SyntaxKind.RegularExpressionLiteral) return void add(n, words(n.getText(sf)));
    if (ts.isNewExpression(n) && n.expression.getText(sf) === "RegExp")
      return void add(n, words(strings(n)));
    if (
      ts.isArrayLiteralExpression(n) &&
      n.elements.length >= 2 &&
      n.elements.every(ts.isStringLiteralLike)
    ) {
      const el = n.elements as unknown as ts.StringLiteral[];
      if (el.filter((e) => e.text.length <= 60 && / |[à-ú]|\\w/.test(e.text)).length >= 2)
        return void add(n, words(el.map((e) => e.text).join(" ")));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return new Map([...out].filter(([, n]) => n >= MIN_WORDS));
}

function current(): Record<string, number> {
  const all: Record<string, number> = {};
  for (const f of files(ROOT)) {
    const rel = f.slice(ROOT.length + 1);
    if (!SCOPE.test(rel)) continue;
    for (const [name, n] of wordLists(readFileSync(f, "utf8"))) all[`${rel}#${name}`] = n;
  }
  return all;
}

type Entry = { palavras: number; destino: string; motivo: string };
const known = inventory as Record<string, Entry>;

/** Listas novas ou maiores do que o registrado. */
function outside(
  now: Record<string, number>,
  registered: Record<string, Pick<Entry, "palavras">>,
): string[] {
  return Object.entries(now)
    .filter(([k, n]) => !registered[k] || n > registered[k]!.palavras)
    .map(([k, n]) => `${k}: ${registered[k]?.palavras ?? 0} -> ${n}`);
}

describe("inventário das listas de palavras das IAs", () => {
  const now = current();
  it("nenhuma lista nova, e nenhuma antiga cresceu", () => {
    expect(outside(now, known)).toEqual([]);
    expect(
      outside(
        { nova: 2, igual: 3, maior: 4, menor: 1 },
        { igual: { palavras: 3 }, maior: { palavras: 3 }, menor: { palavras: 3 } },
      ),
    ).toEqual(["nova: 0 -> 2", "maior: 3 -> 4"]);
  });
  it("o que saiu do código sai do inventário", () => {
    expect(Object.keys(known).filter((k) => !(k in now))).toEqual([]);
  });
  it("todo registro tem destino e motivo", () => {
    for (const [k, e] of Object.entries(known)) {
      expect(["fica", "muda", "sai"], k).toContain(e.destino);
      expect(e.motivo.length, k).toBeGreaterThan(8);
    }
  });
  it("o varredor enxerga regex, RegExp montada e lista de termos, e ignora formato", () => {
    const seen = wordLists(`
      const A = /\\b(quero|preciso|gostaria|poderia)\\b/;
      const B = new RegExp(["quero", "preciso", "gostaria"].join("|") + "poderia");
      const C = ["bom dia", "boa tarde", "boa noite", "oi"];
      const D = /^\\d{4}-\\d{2}$/;
      const E = ["low", "high", "none", "auto"];
    `);
    expect([...seen.keys()]).toEqual(["A", "B", "C"]);
  });
});
