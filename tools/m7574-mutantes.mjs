// M7.5.74: cada trava do registro de ocorrência tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DET = "src/lib/guest-ai-incidents/detector.server.ts";
const SLOT = "src/lib/guest-ai/slot.server.ts";
const DEAD = "src/lib/dead-turn-resume.server.ts";
const TEST = "src/lib/guest-ai-incidents/__tests__/m7574-so-registra-o-que-nao-resolve.test.ts";
const M = [
  [SLOT, "leitor sem o desfecho", ", reply: turnView.verdict }", " }"],
  [SLOT, "transferência sem a IA declarar", 'outcome === "transferred" && reply?.handoff', "reply?.handoff"],
  [SLOT, "problema sem transferência conta", "res.handoffNeeded === true && res.problemReported === true", "res.problemReported === true || res.handoffNeeded === true"],
  [SLOT, "nasce como condução", ', outcome: "failed" }', ', outcome: "conducting" }'],
  [SLOT, "falha vira condução", 'outcome === "failed" ? "failed"', 'outcome === "failed" ? "conducting"'],
  [SLOT, "exceção guarda o que a IA avaliou", 'turnView.outcome = "failed";', ""],
  [SLOT, "pessoa atendendo conta como falha", "if (human === true) return followedByOther(SILENT)", "if (human === true) return SILENT"],
  [SLOT, "exceção sem marca de falha", "return replyFailed(AUTONOMOUS_HANDOFF_REASON", "return toHandoff(\"\", AUTONOMOUS_HANDOFF_REASON"],
  [SLOT, "quem atende incerto sem marca", 'return replyFailed("Não foi possível confirmar', 'return toHandoff("", "Não foi possível confirmar'],
  [SLOT, "urgência perdida", 'urgent: reply.handoffUrgency === "high"', "urgent: true"],
  [DEAD, "segunda morte sem releitura", "await rereadAfterReplyFailure(", "void ("],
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
