// M7.5.19 (P0a) — executor de mutantes dos guardas de decisão (oráculo: o teste precisa FALHAR em cada mutante).
// Os mutantes do código substituído pela M7.5.30 estão em tools/m7530-mutantes.mjs.
// Uso: node tools/m7519-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";

const S = "src/lib/guest-ai-decision.server.ts";
const D = "src/lib/guest-ai-decision.ts";
const L = "src/lib/guest-ai/slot.server.ts";
const TEST = "src/lib/__tests__/m7519-p0a-guards.test.ts";
const MUTANTS = [
  ["M-E plano B ignora opts.inquiry", L, "const requests = opts.inquiry ? [] : requestsFromBurst(burst);", "const requests = requestsFromBurst(burst);"],
  ["M-G plano B não declara a origem (guarda só no turno principal)", L, "      origin: \"fallback_lexical\" as const,\n", ""],
  ["M-K outro escritor chama a RPC sem passar pelos guardas", { create: "src/lib/zz-m7519-escritor.ts", content: "export const x = 'guest_ai_decision_open';\n" }],
];
let survived = 0;
for (const m of MUTANTS) {
  const name = m[0];
  let restore;
  if (typeof m[1] === "object") {
    writeFileSync(m[1].create, m[1].content);
    restore = () => unlinkSync(m[1].create);
  } else {
    const [, file, from, to] = m;
    const orig = readFileSync(file, "utf8");
    if (!orig.includes(from)) { console.log(`${name}: TRECHO NÃO ENCONTRADO`); survived++; continue; }
    writeFileSync(file, orig.replace(from, to));
    restore = () => writeFileSync(file, orig);
  }
  try {
    const r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8", timeout: 120000 });
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${name}: ${killed ? "MORTO" : "SOBREVIVEU"}`);
  } finally { restore(); }
}
console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
