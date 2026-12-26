// M7.5.73: cada trava do registro de ocorrência tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DET = "src/lib/guest-ai-incidents/detector.server.ts";
const SLOT = "src/lib/guest-ai/slot.server.ts";
const TEST = "src/lib/guest-ai-incidents/__tests__/m7573-so-registra-o-que-nao-resolve.test.ts";
const M = [
  [SLOT, "leitor sem o desfecho", ", reply: turnView.verdict }", " }"],
  [SLOT, "transferência sem problema conta", "reply?.handoff && turnView.problemHandedOff", "reply?.handoff"],
  [SLOT, "problema sem transferência conta", "res.handoffNeeded === true && res.problemReported === true", "res.problemReported === true || res.handoffNeeded === true"],
  [SLOT, "falha vira condução", '? { kind: "failed" }', '? { kind: "conducting" }'],
  [SLOT, "urgência perdida", 'urgent: reply.handoffUrgency === "high"', "urgent: true"],
  [DET, "abre com a IA conduzindo", 'if (reply && reply.kind !== "transferred")', "if (false)"],
  [DET, "reabre sem esperar", 'action.action === "reopen" || (', "("],
  [DET, "risco espera", 'action.needsPerson !== "risk" && action.needsPerson !== "not_yet")', 'action.needsPerson !== "not_yet")'],
  [DET, "falha não reabre a grave", 'reply.kind === "failed" && reopened?.severity', "false && reopened?.severity"],
  [DET, "falha reabre a normal", '&& reopened?.severity === "grave"', "&& !!reopened"],
  [DET, "aviso repetido", 'reply?.kind !== "transferred" || (severity', "true || (severity"],
  [DET, "grave sem urgência", '(severity === "grave" && !reply.urgent)', "false"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, orig.replace(from, () => to));
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
