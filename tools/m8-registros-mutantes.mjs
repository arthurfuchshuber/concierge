// M8: cada ponto do registro de resposta não enviada e da versão do painel tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const REC = "src/lib/guest-turn-records.server.ts";
const AIR = "src/lib/channex-messages.server.ts";
const GUIDE = "src/lib/guide-turn.server.ts";
const VER = "src/lib/assistant/version-mark.server.ts";
const TRACE = "src/lib/assistant/turn-trace.ts";
const RUN = "src/lib/assistant-run.server.ts";
const TESTS = [
  "src/lib/__tests__/m71-ops02-paridade-canais.test.ts",
  "src/lib/__tests__/canal-resposta-nao-enviada.test.ts",
  "src/lib/assistant/__tests__/m8-versao-do-painel.test.ts",
  "src/lib/assistant/__tests__/m72-turn-trace.test.ts",
];

// cada chamada do registro, uma a uma
const calls = (file) =>
  [...readFileSync(file, "utf8").matchAll(/await records\.recordReplyNotSent\(/g)].map((m, i) => [
    file,
    `chamada ${i + 1} removida`,
    m.index,
  ]);
const M = [
  ...calls(AIR),
  ...calls(GUIDE),
  [
    AIR,
    "envio abandonado sem o motivo da conversa",
    'delivered.failure === "superseded" && changed',
    "false && changed",
  ],
  [REC, "registra silêncio", "if (!ai?.reply?.trim()) return;", ""],
  [
    REC,
    "falha derruba o turno",
    'console.error("[ia-turno] motivo da resposta',
    'throw e; console.error("[ia-turno] motivo da resposta',
  ],
  [REC, "sem versão", "version: version?.code ?? null", "version: null"],
  [REC, "guarda o texto", "metadata: { reason,", "metadata: { reason, texto: ai.reply,"],
  [REC, "duplicada vira falha", 'if (failure === "duplicate_suppressed") return "duplicate";', ""],
  [
    REC,
    "sem confirmação vira falha",
    'failure === "unconfirmed" ? "unconfirmed" : "failed"',
    '"failed"',
  ],
  [REC, "vazia vira falha", 'if (!failure) return "empty_text";', ""],
  [VER, "código sem o roteiro", "JSON.stringify([fixed.prompt, ", "JSON.stringify(["],
  [VER, "código sem as ferramentas", "fixed.tools, primaryModel, policy", "primaryModel, policy"],
  [VER, "código sem o modelo", "primaryModel, policy, keys]", "policy, keys]"],
  [VER, "código sem as chaves", "policy, keys]", "policy]"],
  [TRACE, "rastro sem a versão", "...(this.version ? { version: this.version } : {}),", ""],
  [
    RUN,
    "falha da versão derruba a resposta",
    "m.assistantVersion()).catch(() => null)",
    "m.assistantVersion())",
  ],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  const at = typeof from === "number" ? from : orig.indexOf(from);
  if (at < 0) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  const next =
    typeof from === "number"
      ? orig.slice(0, at) + "void (" + orig.slice(at + "await records.recordReplyNotSent(".length)
      : orig.slice(0, at) + to + orig.slice(at + from.length);
  writeFileSync(file, next);
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${file.split("/").pop()} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
