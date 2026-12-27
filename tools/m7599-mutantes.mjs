// M7.5.99: cada garantia das respostas cruzadas tem um mutante que os testes precisam matar.
// Uso: node tools/m7599-mutantes.mjs [parte do nome]
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const R = "src/lib/guest-ai/crossed-reply.server.ts";
const B = "src/lib/guest-ai/send-barrier.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const S = "src/lib/guest-ai/slot.server.ts";
const C = "src/lib/channex-messages.server.ts";
const D = "src/lib/guide-turn.server.ts";
const TESTS = ["src/lib/guest-ai/__tests__/m7599-respostas-cruzadas.test.ts"];
const M = [
  [R, "conta a origem que respondeu a esta mensagem", "t.trigger_message_id !== trigger.id && ", ""],
  [R, "texto pronto depois da mensagem", ' && Date.parse(t.generation_finished_at ?? "") < asked', ""],
  [R, "basta uma origem anterior", "origins.every(", "origins.some("],
  [R, "sem origem vale", "origins.length > 0 && ", ""],
  [R, "fala vazia prova", 'text !== "" && ', ""],
  [R, "não compara o texto", " && bare(t.suggested_text) === text", ""],
  [R, "origem de outra conversa", '        .eq("conversation_id", conversationId)\n        .order', "        .order"],
  [R, "erro na leitura ignorado", "said?.error || turns?.error || ", ""],
  [R, "só as gerações mais novas", ".limit(MAX_TURNS)", ".limit(20)"],
  [R, "leitura cheia vale", "if (turns.data.length >= MAX_TURNS) return none;", ""],
  [R, "vista já basta", "crossedReplyIds: crossed }", "crossedReplyIds: new Set(seen) }"],
  [R, "não exige vista", "if (evaluateSendBarrier({ ...input, crossedReplyIds: new Set(seen) }).abort) return verdict;", ""],
  [B, "barreira ignora a prova", "!i.crossedReplyIds?.has(r.id) && ", ""],
  [G, "vale a última leitura", "aiRepliesSeen ? aiRepliesSeen.filter((id) => after.includes(id)) : after", "after"],
  [G, "fio solto na geração", "aiRepliesSeen: aiRepliesSeen ?? []", "aiRepliesSeen: []"],
  [S, "fio solto na resposta", "turnView.aiRepliesSeen = res.aiRepliesSeen;", ""],
  [C, "fio solto no Airbnb", "input, ai?.aiRepliesSeen)", "input)"],
  [D, "fio solto no guia", "    aiRepliesSeen: ai?.aiRepliesSeen,\n", ""],
];
let killed = 0;
const RUN = M.filter((m) => m[1].includes(process.argv[2] ?? ""));
for (const [file, name, ...swaps] of RUN) {
  const orig = readFileSync(file, "utf8");
  let next = orig;
  let valid = true;
  for (let i = 0; i < swaps.length; i += 2) {
    if (next.split(swaps[i]).length !== 2) valid = false;
    next = next.replace(swaps[i], () => swaps[i + 1]);
  }
  if (!valid) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, next);
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  if (r.status !== 0) killed += 1;
  console.log(`${r.status !== 0 ? "morto" : "VIVO "} ${name}`);
}
console.log(`${killed}/${RUN.length} mortos`);
process.exit(killed === RUN.length ? 0 : 1);
