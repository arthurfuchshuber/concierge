// M7.5.68: cada condição da retomada do turno morto tem um mutante que o teste precisa matar.
// Uso: node tools/m7568-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const D = "src/lib/dead-turn-resume.server.ts";
const S = "src/lib/post-pause-sweep.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const TESTS = [
  "src/lib/__tests__/m7568-turno-morto.test.ts",
  "src/lib/__tests__/post-pause-sweep.test.ts",
  "src/lib/__tests__/m7523-retomada-ao-devolver.test.ts",
  "src/lib/guest-ai/__tests__/m7568-marca-de-etapa.test.ts",
];
const M = [
  [D, "qualquer falha é morte", ' && g.outcome_code === "generation_timeout"', ""],
  [D, "geração com dono é retomada", "if (!i.generations.every(isDead)) return null;", ""],
  [D, "sem idade máxima", "if (i.nowMs - last.t > i.maxAgeMs + (i.resumedAt === null ? 0 : ALERT_EXTRA_MS)) return null;", ""],
  [D, "turno na fila é morto", "NO_GENERATION_MIN_MS = 330_000", "NO_GENERATION_MIN_MS = 180_000"],
  [D, "avisa com o segundo turno vivo", "i.nowMs - at(newest) >= DEAD_GENERATION_MIN_MS : i.nowMs - i.resumedAt", "true : i.nowMs - i.resumedAt"],
  [D, "avisa com a retomada na fila", "i.nowMs - i.resumedAt >= NO_GENERATION_MIN_MS", "true"],
  [D, "toma a vez da varredura pós-pausa", "if (pauseEnd !== null && i.sweepCovers && !(newest && at(newest) >= pauseEnd)) return null;", ""],
  [D, "ignora o fim da pausa", "Math.max(last.t, pauseEnd ?? 0)", "last.t"],
  [D, "IA ligada depois", "?? Infinity) <= Date.parse(messageAt)", "?? Infinity) <= Infinity"],
  [D, "hora desconhecida vale como ligada", "return earlier.length > 0;", "return true;"],
  [D, "não confere a chave", "airbnb && plan.generationAt === null && !(await aiWasOn(db, c.property_id, plan.triggerCreatedAt))", "false"],
  [D, "mexe com pausa", " || isPausedNow(c, now())", ""],
  [D, "mexe com responsável", '.is("assigned_to", null)', ""],
  [D, "mexe com a fila da equipe", '.in("status", ["ai", "assigned"])', ""],
  [D, "retoma sem reserva", "discardBefore }, deps, claim)", "discardBefore }, deps)"],
  [D, "avisa de novo", "if (seen.has(eventIdOf(DEAD_TURN_ALERTED_EVENT, messageId))) return false;", ""],
  [D, "aviso sem limite", "if (!next) return false;", ""],
  [D, "aviso não gravado conta", 'if (plan.persistence !== "gravado" && plan.persistence !== "assumido_sem_gravar") return false;', ""],
  [D, "eventos ilegíveis", " || events.error || !Array.isArray(events.data)", ""],
  [D, "gerações ilegíveis", "gens.error || !Array.isArray(gens.data) || ", ""],
  [S, "mensagem automática conta como resposta", '.filter((r) => r.m.sender_type !== "system")', ""],
  [G, "marca repetida", "stageMarked = true;", ""],
  [G, "marca some", "      markModelStage();\n", ""],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (orig.split(from).length !== 2) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, orig.replace(from, () => to));
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
