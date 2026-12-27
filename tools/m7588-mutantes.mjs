// M7.5.88: cada condição da retomada da resposta escrita e não gravada tem um mutante que o teste precisa matar.
// Uso: node tools/m7588-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const D = "src/lib/dead-turn-resume.server.ts";
const T = "src/lib/guide-turn.server.ts";
const R = "src/lib/guest-turn-records.server.ts";
const B = "src/lib/background.server.ts";
const S = "src/lib/guest-ai/slot.server.ts";
const TESTS = [
  "src/lib/__tests__/m7568-turno-morto.test.ts",
  "src/lib/__tests__/m7523-guia-equipe-entra-durante-geracao.test.ts",
  "src/lib/__tests__/turn-g1.test.ts",
  "src/lib/guest-ai/__tests__/slot-autonomous.test.ts",
];
const M = [
  [D, "calada de propósito é retomada", '  g.outcome_code !== "no_question_ack" &&\n', ""],
  [D, "qualquer desfecho é resposta", '  g.outcome_kind === "reply" &&\n', ""],
  [D, "substituída é retomada", '  g.state === "available" &&\n', ""],
  [D, "sem texto", "  !!g.suggested_text?.trim() &&\n", ""],
  [D, "fim desconhecido", " &&\n  ms(g.generation_finished_at) !== null", ""],
  [D, "sem identificador", "  if (newest && written(newest) && !newest.id) return null;\n", ""],
  [
    D,
    "conta do começo da geração",
    "(written(g) ? ms(g.generation_finished_at)! : at(g))",
    "at(g)",
  ],
  [D, "vale no Airbnb", "recoverWritten: !airbnb && !explained", "recoverWritten: !explained"],
  [
    D,
    "ignora o motivo registrado",
    "recoverWritten: !airbnb && !explained",
    "recoverWritten: !airbnb",
  ],
  [
    D,
    "motivos ilegíveis",
    "        if (notSent && (notSent.error || !Array.isArray(notSent.data))) continue;\n",
    "",
  ],
  [D, "gravação que falhou conta como explicada", ' && e.metadata?.reason !== "failed"', ""],
  [D, "o original que perdeu cala o aviso", 'e.metadata?.reason !== "duplicate"', "true"],
  [D, "retoma sem ficar com a gravação", '=== "inserted";\n        };', '!== "nunca";\n        };'],
  [
    D,
    "erro na reserva vale como posse",
    '=== "inserted";\n        };',
    '!== "exists";\n        };',
  ],
  [
    D,
    "reserva a gravação sem a vez",
    "if (!mine || !undelivered) return mine;",
    "if (!undelivered) return mine;",
  ],
  [
    D,
    "motivo do aviso trocado",
    "reason: undelivered ? UNDELIVERED_REASON : DEAD_TURN_REASON",
    "reason: DEAD_TURN_REASON",
  ],
  [T, "o original não reserva", ') === "exists"\n  ) {', ') === "nunca"\n  ) {'],
  [T, "erro na reserva cala o guia", ') === "exists"\n  ) {', ') !== "inserted"\n  ) {'],
  [
    T,
    "descarte sem registro",
    '    await records.recordReplyNotSent(supabaseAdmin, originOf(turn), ai, "duplicate");\n',
    "",
  ],
  [
    R,
    "chave por mensagem",
    "eventIdOf(GUIDE_DELIVERY_EVENT, origin.turnId)",
    "eventIdOf(GUIDE_DELIVERY_EVENT, String(origin.messageId))",
  ],
  [B, "turno solto", "  if (backgroundAvailable()) void runInBackground(() => work);\n", ""],
  [B, "segura a resposta sem waitUntil", "if (backgroundAvailable()) void run", "void run"],
  [S, "slot sem a geração", "if (turnId) turnView.turnId = turnId;", ""],
  [S, "slot muda o Airbnb", ' && req.surface === "guide_chat" ? { ...reply', " ? { ...reply"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (orig.split(from).length !== 2) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(
    file,
    orig.replace(from, () => to),
  );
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
