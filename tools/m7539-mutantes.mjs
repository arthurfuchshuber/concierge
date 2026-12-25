// M7.5.39 (A e B) — mutantes da entrada com qualquer assunto (o teste precisa FALHAR em cada um).
// Uso: node tools/m7539-mutantes.mjs [M-02]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const V = "src/lib/guest-ai/validation/output-validator.ts";
const P = "src/lib/guest-ai/ops/policy.ts";
const R = "src/lib/guest-ai/system-prompt.ts";
const TESTS = ["m7539-entrada-qualquer-assunto", "m7535-marco-em-rajada", "b21-decision-v2"].map((t) => `src/lib/guest-ai/__tests__/${t}.test.ts`);
const MUTANTS = [
  ["M-01 a entrada volta a exigir a intenção", V, 'if (m.kind === "checkout_confirmed" && !sig.intents.includes("departure_confirmation"))', 'if (!sig.intents.includes(m.kind === "checkout_confirmed" ? "departure_confirmation" : "arrival_confirmation"))'],
  ["M-02 a saída deixa de exigir a intenção", V, 'if (m.kind === "checkout_confirmed" && !sig.intents.includes("departure_confirmation"))', "if (false)"],
  ["M-03 aceita trecho que não está na mensagem", P, "const sentence = sentenceContaining(e.text, quote);", "const sentence = sentenceContaining(e.text, quote) ?? e.text;"],
  ["M-04 baixa antes da estadia começar", P, 'if (!early) return fail("not_in_stay");', ""],
  ["M-05 o roteiro volta a prender o marco ao acolhimento", R, "sem condicionar a declaração do marco a esse gesto", "e só então declare o marco"],
  ["M-06 o roteiro deixa de ressalvar etapa pendente", R, " ou se existe alguma etapa de acesso pendente", ""],
];

const only = process.argv[2];
let alive = 0;
for (const [name, file, from, to] of MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) throw new Error(`${name}: trecho não é único em ${file}`);
  let dead;
  try {
    writeFileSync(file, src.replace(from, () => to));
    dead = spawnSync("npx", ["vitest", "run", "--bail=1", ...TESTS], { stdio: "ignore" }).status !== 0;
  } finally {
    writeFileSync(file, src);
  }
  if (!dead) alive++;
  console.log(dead ? "morto " : "VIVO  ", name);
}
process.exit(alive ? 1 : 0);
