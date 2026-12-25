// M7.5.24 · etapa 2 — mutantes do enxugamento do contexto (o teste precisa FALHAR em cada um).
// Uso: node tools/m7524e2-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const F = "src/lib/guest-ai/context-fit.ts";
const C = "src/lib/guest-ai/composer.ts";
const T = "src/lib/guest-ai/turn-chain.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const MUTANTS = [
  ["C-01 corta sempre até 40", F, "  while (low < high) {", "  high = max;\n  while (false) {"],
  [
    "C-02 corta uma a mais",
    F,
    "return done(best, high);",
    "return done(composeWithout(high + 1), high + 1);",
  ],
  ["C-03 passa do piso de 40", F, ".slice(0, -BUDGET_HISTORY_KEEP)", ".slice(0, -1)"],
  [
    "C-04 tira as mais novas",
    F,
    "removable(h, pinned).slice(0, n)",
    "removable(h, pinned).slice(-n)",
  ],
  ["C-05 não declara o corte", F, " omittedOlder: out.size,", ""],
  [
    "C-06 pula a remedição dos acessórios",
    F,
    '    if (composed.kind !== "over_budget") return done(composed);\n',
    "",
  ],
  ["C-07 recompõe por acessório ausente", F, "if (!present) continue;", ""],
  ["C-08 bloco do histórico não traz a omissão", C, "history.omittedOlder ? `", "false ? `"],
  ["C-09 cadeia não registra", T, "checks.contextFit = fit;", ""],
  ["C-10 rastro não grava", G, "...(outcome.audit.checks.contextFit ? [", "...(false ? ["],
  ["C-11 rastro só em recusa", G, "...(contextNotes.length ? {", "...(false ? {"],
  [
    "C-12 emendada sai sem precisar",
    F,
    "() => ({ ...parts, cityEvents: null })",
    "() => ({ ...parts, cityEvents: null, history: withoutLinkedStay(parts.history) })",
  ],
  ["C-13 origem do caso pode sair", F, ".filter((id) => !pinned.has(id))", ""],
  ["C-14 cadeia não protege a origem", T, "composeWith, caseOrigins)", "composeWith)"],
  [
    "C-15 rastro diz que enviou sem prompt",
    F,
    'composed.kind === "prompt" ? loaded - omitted : 0',
    "loaded - omitted",
  ],
  ["C-16 lacuna não é declarada", F, "...(kept ? { keptForCase: kept } : {})", ""],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
  const orig = readFileSync(file, "utf8");
  if (orig.split(from).length !== 2) {
    console.log(`${name}: TRECHO NÃO É ÚNICO`);
    survived++;
    continue;
  }
  writeFileSync(
    file,
    orig.replace(from, () => to),
  );
  try {
    const r = spawnSync(
      "npx",
      ["vitest", "run", "src/lib/guest-ai/__tests__/m7524-contexto-inteiro.test.ts"],
      { encoding: "utf8", timeout: 120000 },
    );
    if (r.status === 0) survived++;
    console.log(`${name}: ${r.status !== 0 ? "morto" : "SOBREVIVEU"}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(survived ? `${survived} vivos` : `${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
