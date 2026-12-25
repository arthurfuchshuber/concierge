// M7.5.35 — mutantes do marco em rajada (o teste precisa FALHAR em cada um).
// Uso: node tools/m7535-mutantes.mjs [M-05]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const V = "src/lib/guest-ai/validation/output-validator.ts";
const P = "src/lib/guest-ai/ops/policy.ts";
const C = "src/lib/guest-ai/turn-chain.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const S = "src/lib/guest-ai/validation/semantic-validator.ts";
const X = "src/lib/guest-ai/ops/executor.server.ts";
const TESTS = ["m7535-marco-em-rajada", "b21-decision-v2", "b23-silence", "ops-policy", "ops-executor"].map((t) => `src/lib/guest-ai/__tests__/${t}.test.ts`);
const MUTANTS = [
  ["M-01 volta a exigir a última mensagem", V, "input.history ? currentGuestEvidence", "false ? currentGuestEvidence"],
  ["M-02 aceita fala já respondida", P, 'code: current.length === 0 ? "evidence_not_current" : null', "code: null"],
  ["M-03 aceita trecho que não está na mensagem", P, "const sentence = sentenceContaining(e.text, quote);", "const sentence = sentenceContaining(e.text, quote) ?? e.text;"],
  ["M-04 aceita fala da equipe", P, 'cited.some((e) => !e || e.speaker !== "guest")', "cited.some((e) => !e)"],
  ["M-05 tira a conferência da fase", S, "else if (!MILESTONE_PHASES[m.kind].includes(ctx.guest.phase))", "else if (false)"],
  ["M-06 o marco sem prova cala a resposta", C, "&& onlyMilestoneRecordBlocked(structural.blocks)", "&& false"],
  ["M-07 perdoa outro bloqueio junto", V, "blocks.length > 0 && blocks.every(", "blocks.length > 0 && blocks.some("],
  ["M-08 responde mas mantém o marco sem prova", C, "return { ...decision, hospitalityMilestone: null,", "return { ...decision,"],
  ["M-09 esconde o motivo no registro da cadeia", C, "blocks: [...blocks],\n        code:", "blocks: [],\n        code:"],
  ["M-10 esconde o motivo na auditoria do card", G, 'dropped?.code ?? "response_no_signal"', '"response_no_signal"'],
  ["M-11 esconde o motivo no rastro da geração", G, "...(dropped ? [`marco_retirado", "...(false && dropped ? [`marco_retirado"],
  ["M-12 leitor de reserva contorna o descarte", G, "      if (!opsEvaluated && opsReadPhase) noAdvanceReason = dropped", "      if (dropped) await runReaderFallback();\n      if (!opsEvaluated && opsReadPhase) noAdvanceReason = dropped"],
  ["M-14 marco fora de fase cala a resposta", C, "&& onlyMilestoneSemanticBlocked(semantic.blocks)", "&& false"],
  ["M-15 segue sem revalidar", C, "decision = withoutMilestone(semantic.blocks);\n        semantic = timeIt(\"semantic_validation\", () => checkSemantics(decision, ctx));", "decision = withoutMilestone(semantic.blocks);\n        semantic = { ...semantic, verdict: \"pass\", blocks: [] };"],
  ["M-16 perdoa outro bloqueio semântico junto", S, "blocks.length > 0 && blocks.every(", "blocks.length > 0 && blocks.some("],
  ["M-13 baixa duas vezes a mesma fala", X, 'if (claimed === "exists") {', "if (false) {"],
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
