// M7.5.8 — mutantes da releitura quando a IA falha (o teste precisa FALHAR em cada um).
// Uso: node tools/m758-mutantes.mjs [R-05]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const D = "src/lib/guest-ai-incidents/detector.server.ts";
const C = "src/lib/guest-ai-incidents/contracts.ts";
const A = "src/lib/channex-messages.server.ts";
const G = "src/lib/guide-turn.server.ts";
const MUTANTS = [
  ["R-01 relê mesmo sem a vez", D, "const outcome: DetectorOutcome = claimed", "const outcome: DetectorOutcome = claimed || true"],
  ["R-02 relê com ocorrência já aberta pela mesma fala", D, "if (input.replyFailed && alreadyOpened(open))", "if (false)"],
  ["R-03 duplica a que abriu enquanto corria", D, "if (alreadyOpened(openNow))", "if (false)"],
  ["R-04 abre com fala mais nova que chegou enquanto corria", D, "if (superseded(rawNow))", "if (false)"],
  ["R-11 relê quando já há fala mais nova", D, "if (input.replyFailed && superseded(raw))", "if (false)"],
  ["R-05 releitura faz mais que abrir grave", D, 'if (input.replyFailed && !(action.action === "open" && action.severity === "grave"))', "if (false)"],
  ["R-06 o leitor não sabe que a IA falhou", D, "...(input.replyFailed ? { replyFailed: true } : {}),\n    });", "});"],
  ["R-07 instrução da releitura igual à primeira", C, "i.replyFailed ? system.replace(BEFORE_REPLY, REPLY_FAILED) : system", "system"],
  ["R-08 Airbnb relê turno superado", A, "if (!barrier.abort) {\n        const { rereadAfterReplyFailure }", "{\n        const { rereadAfterReplyFailure }"],
  ["R-09 Airbnb não relê", A, "await rereadAfterReplyFailure(admin,", "void (admin,"],
  ["R-10 guia não relê", G, "await rereadAfterReplyFailure(supabaseAdmin,", "void (supabaseAdmin,"],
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
    dead = spawnSync("npx", ["vitest", "run", "src/lib/guest-ai-incidents/__tests__/incidents.test.ts", "src/lib/guest-ai-incidents/__tests__/m7517-resposta-canais.test.ts"], { stdio: "ignore" }).status !== 0;
  } finally {
    writeFileSync(file, src);
  }
  if (!dead) alive++;
  console.log(dead ? "morto " : "VIVO  ", name);
}
process.exit(alive ? 1 : 0);
