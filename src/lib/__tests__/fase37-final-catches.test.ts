import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fase 37: últimos catches residuais dos serviços operacionais no formato canônico `/* silent — <reason> */`.
const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const CATCHES: Array<[string, string]> = [
  ["src/lib/inline-field-follow.ts", "input element does not support selection range"],
  ["src/lib/regional-suggest.server.ts", "regional situation suggestion is non-blocking best effort"],
  ["src/lib/regional-suggest.server.ts", "regional situation usage recording is non-blocking best effort"],
  ["src/lib/host-milestone/standby.server.ts", "another lock holds the property; remains on standby until next release"],
];
const FILES = [...new Set(CATCHES.map(([f]) => f))];

describe("Fase 37 — catches residuais canônicos", () => {
  it.each(CATCHES)("%s: /* silent — %s */ abre o catch", (file, reason) => {
    const re = new RegExp(`catch(?:\\s*\\([^)]*\\))?\\s*\\{\\s*/\\* silent — ${esc(reason)} \\*/`, "g");
    expect(src(file).match(re)?.length ?? 0).toBe(1);
  });

  it.each(FILES)("%s: nenhum catch vazio ou com comentário legado", (file) => {
    const s = src(file);
    const bad: string[] = [];
    for (const m of s.matchAll(/catch(?:\s*\([^)]*\))?\s*\{/g)) {
      if (s[m.index! - 1] === ".") continue;
      const rest = s.slice(m.index! + m[0].length).trimStart();
      if (rest.startsWith("/* silent —")) continue;
      if (rest.startsWith("}") || rest.startsWith("//") || rest.startsWith("/*")) {
        bad.push(`${s.slice(0, m.index).split("\n").length}: ${rest.split("\n")[0].slice(0, 60)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("os comentários legados não voltaram", () => {
    expect(src("src/lib/inline-field-follow.ts")).not.toContain("/* tipo sem seleção */");
    expect(src("src/lib/regional-suggest.server.ts")).not.toContain("/* melhor esforço */");
    expect(src("src/lib/host-milestone/standby.server.ts")).not.toContain("// outra trava ainda segura o imóvel");
  });
});
