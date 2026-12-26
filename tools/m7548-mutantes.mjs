// M7.5.48 e M7.5.49: cada trava tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const TEXT = "src/lib/guest-ai/validation/commitment-text.ts";
const CHAIN = "src/lib/guest-ai/turn-chain.ts";
const TURN = "src/lib/guest-ai/turn/generate.server.ts";
const PROMPT = "src/lib/guest-ai/system-prompt.ts";
const SWEEP = "src/lib/post-pause-sweep.server.ts";
const T48 = "src/lib/guest-ai/__tests__/m7548-trava-de-conducao.test.ts";
const T49 = "src/lib/__tests__/m7549-humano-vencido.test.ts";
const M = [
  [TEXT, T48, "autoridade entra na lista", '  "text_denies_portfolio",\n  "text_sac_jargon",', '  "text_calendar_collision",\n  "text_denies_portfolio",\n  "text_sac_jargon",'],
  [TEXT, T48, "um de condução basta", "blocks.every((b) => CONDUCT_SET.has(b))", "blocks.some((b) => CONDUCT_SET.has(b))"],
  [CHAIN, T48, "condução recusa também na releitura", "conductOnly && input.conductAsWarning !== true", "conductOnly"],
  [CHAIN, T48, "condução passa sem releitura", "conductOnly && input.conductAsWarning !== true", "false"],
  [CHAIN, T48, "sem reserva", "        conductReserve: o,\n", ""],
  [TURN, T48, "releitura que falha perde a reserva", "if (conductReserve && rereadFailed(next))", "if (false)"],
  [TURN, T48, "reserva sai com mensagem mais nova", "outcome = superseded ? next : conductReserve;", "outcome = conductReserve;"],
  [TURN, T48, "erro técnico não conta como falha", 'if (o.kind === "technical_error") return true;', ""],
  [TURN, T48, "só recusa corrigível conta como falha", 'return o.kind === "refused" && !REREAD_CHANGED_SITUATION.has(o.code);', "return retryReason(o) !== null;"],
  [TURN, T48, "situação que mudou não derruba a reserva", 'return o.kind === "refused" && !REREAD_CHANGED_SITUATION.has(o.code);', 'return o.kind === "refused";'],
  [TURN, T48, "sem tempo perde a reserva", 'if (outcome.kind === "refused" && conductReserve &&', 'if (false && outcome.kind === "refused" && conductReserve &&'],
  [TURN, T48, "releitura sem tolerância", "stayClaims, conductAsWarning: true },\n        fresh(),", "stayClaims },\n        fresh(),"],
  [TURN, T48, "custo da releitura perdido", "spentInTurnUsd + lastTelemetry.costUsd", "g.costUsd"],
  [TURN, T48, "aviso fora do rastro", "outcome.audit.checks.conductWarnings?.length ?", "false ?"],
  [PROMPT, T48, "licença para autoridade", ".some(isConductBlock)", ".some(() => true)"],
  [SWEEP, T49, "solta com a última fala do hóspede", "if (!last || isGuest(last.m) ||", "if (!last ||"],
  [SWEEP, T49, "ignora decisão pendente", " || i.pendingDecisions > 0) return false;", ") return false;"],
  [SWEEP, T49, "ignora ocorrência", "lastHuman !== null && lastHuman > opened", "true"],
  [SWEEP, T49, "ocorrência sem data solta", "return opened !== null && ", "return opened === null || "],
  [SWEEP, T49, "leitura de decisão com falha", " || decisions.error || !Array.isArray(decisions.data)", ""],
  [SWEEP, T49, "grava por cima de mensagem nova", '        q = same(q, "last_message_at", c.last_message_at);\n', ""],
  [SWEEP, T49, "grava por cima de pausa nova", '        q = same(q, "paused_until", c.paused_until);\n', ""],
  [SWEEP, T49, "grava por cima de quem assumiu", '.eq("id", c.id).eq("status", "assigned").is("assigned_to", null);\n        q = same', '.eq("id", c.id).eq("status", "assigned");\n        q = same'],
  [SWEEP, T49, "grava por cima da transferência", '.eq("id", c.id).eq("status", "assigned").is("assigned_to", null);\n        q = same', '.eq("id", c.id).is("assigned_to", null);\n        q = same'],
];
let killed = 0;
for (const [file, test, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) { console.log(`INVÁLIDO ${name}`); continue; }
  writeFileSync(file, orig.replace(from, () => to));
  let r;
  try { r = spawnSync("npx", ["vitest", "run", test], { encoding: "utf8" }); } finally { writeFileSync(file, orig); }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
