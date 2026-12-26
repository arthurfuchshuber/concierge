// M7.5.50, etapa 1: cada trava da abertura de ocorrência tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DET = "src/lib/guest-ai-incidents/detector.server.ts";
const CON = "src/lib/guest-ai-incidents/contracts.ts";
const PROMPT = "src/lib/guest-ai/system-prompt.ts";
const TEST = "src/lib/guest-ai-incidents/__tests__/m7550-problema-e-da-ia.test.ts";
const M = [
  [DET, "not_yet abre", 'action.needsPerson === "not_yet" && !input.replyFailed', "false"],
  [DET, "not_yet vale na falha", 'action.needsPerson === "not_yet" && !input.replyFailed', 'action.needsPerson === "not_yet"'],
  [DET, "campo ausente não abre", 'if (action.needsPerson === "not_yet" &&', 'if (action.needsPerson !== "risk" && action.needsPerson !== "proven" &&'],
  [DET, "toda ocorrência urgente", 'p.severity === "grave" ? "high" : "normal"', '"high"'],
  [DET, "grave sem urgência", 'p.severity === "grave" ? "high" : "normal"', '"normal"'],
  [DET, "mexe em conversa assumida", "    keepAssigned: true,\n", ""],
  [DET, "fala nova não segura", 'm.speaker === "guest" && m.at > last.at', "false"],
  [DET, "resposta da IA segura", 'm.speaker === "guest" && m.at > last.at', "m.at > last.at"],
  [DET, "risco espera a fala nova", 'action.needsPerson !== "risk" && !input.replyFailed', "!input.replyFailed"],
  [DET, "sem rastro do que segurou", "        await logReading(db, reading);\n        return", "        return"],
  [CON, "valor inválido aceito", 'NEEDS_PERSON.find((x) => x === r["needsPerson"])', 'r["needsPerson"] as NeedsPerson'],
  [CON, "volta a condução só do acesso", "seja qual for o problema", "no acesso"],
  [PROMPT, "manda ao reparo no primeiro relato", "resolva primeiro na conversa", "encaminhe"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(
    file,
    orig.replace(from, () => to),
  );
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
