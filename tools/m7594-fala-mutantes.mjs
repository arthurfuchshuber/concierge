// M7.5.94 (volta da IA): cada condição da resposta apoiada na fala da equipe tem um mutante que o teste precisa matar.
// Uso: node tools/m7594-fala-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const P = "src/lib/guest-ai/policy/team-topic.ts";
const D = "src/lib/guest-ai/orchestrator/decision.ts";
const TESTS = [
  "src/lib/guest-ai/__tests__/m7594-fala-da-equipe.test.ts",
  "src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts",
];
const M = [
  [
    P,
    "vários casos",
    "open.length === 1 && open[0]!.teamOwned === true && open[0]!.source",
    "open.length > 0 && open[0]!.teamOwned === true && open[0]!.source",
  ],
  [P, "vale para decisão", ' && open[0]!.source !== "decision"', ""],
  [P, "trecho de qualquer um", 'e.speaker === "team" && sentenceContaining', "sentenceContaining"],
  [
    P,
    "trecho inexistente",
    "if (opened < 0 || said < opened) return null;",
    "if (opened < 0) return null;",
  ],
  [P, "abertura desconhecida", "if (opened < 0 || said < opened)", "if (said < opened)"],
  [P, "fala posterior ignorada", "return later && !laterIsOther ? null", "return false ? null"],
  [P, "fala posterior sempre trava", "return later && !laterIsOther ? null", "return later ? null"],
  [
    P,
    "pedido formal passa",
    "    sig.formalChangeRequests.length === 0 &&\n    !d.teamDecision &&\n    d.cred",
    "    !d.teamDecision &&\n    d.cred",
  ],
  [
    P,
    "pergunta nova passa",
    "    !d.teamDecision &&\n    d.credentialIntent",
    "    d.credentialIntent",
  ],
  [
    P,
    "credencial passa",
    '    d.credentialIntent === "none" &&\n    d.commitments.length === 0',
    "    d.commitments.length === 0",
  ],
  [P, "compromisso passa", " &&\n    d.commitments.length === 0", ""],
  [P, "andamento vale como resposta (M7.5.101)", "!d.teamStatus?.answers", "!d.teamStatus"],
  [D, "resposta sem declaração (M7.5.101)", 'o["answers"] === true', "true"],
  [D, "dúvida vira certeza", 'o["laterIsOther"] === true', 'Boolean(o["laterIsOther"])'],
  [
    D,
    "trecho vazio",
    "if (!quote || quote.length > DECISION_LIMITS.quoteMaxChars) return null;\n  return { quote, laterIsOther",
    "return { quote, laterIsOther",
  ],
];
let alive = 0;
for (const [file, name, from, to] of M) {
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) {
    console.log("TRECHO AUSENTE OU REPETIDO", name);
    alive++;
    continue;
  }
  writeFileSync(
    file,
    src.replace(from, () => to),
  );
  const r = spawnSync("npx", ["vitest", "run", "--maxWorkers=2", ...TESTS], { encoding: "utf8" });
  writeFileSync(file, src);
  if (r.status === 0) alive++;
  console.log(r.status === 0 ? "VIVO " : "morto", name);
}
console.log(`${M.length - alive}/${M.length} mortos`);
process.exit(alive ? 1 : 0);
