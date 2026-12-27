// M7.5.87: cada garantia da pergunta à equipe tem um mutante que os testes precisam matar.
// Uso: node tools/m7587-mutantes.mjs [parte do nome]
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const T = "src/lib/guest-ai/policy/team-topic.ts";
const C = "src/lib/guest-ai/turn-chain.ts";
const S = "src/lib/guest-ai/slot.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const D = "src/lib/guest-ai-decision.server.ts";
const H = "src/lib/handoff-alert.ts";
const TESTS = [
  "src/lib/guest-ai/__tests__/m7524-assunto-com-equipe.test.ts",
  "src/lib/__tests__/m7554-decisao-da-equipe.test.ts",
  "src/lib/__tests__/m71-handoff-alert.test.ts",
];
const M = [
  [T, "sem trecho", "    withdrawalQuoted &&\n", ""],
  [T, "outro assunto", "    related &&\n    onlyPending &&\n    owned.length", "    onlyPending &&\n    owned.length"],
  [T, "pessoa conduzindo", "    onlyPending &&\n    owned.length", "    owned.length"],
  [T, "duas decisões", "    owned.length === 1 &&\n", ""],
  [T, "cancelamento e comercial", "    rigidKinds.length === 0 &&\n", ""],
  [T, "pedido ainda declarado", "    !sameKind &&\n    asksKind", "    asksKind"],
  [T, "mesma pergunta de novo", " &&\n    asksKind !== owned[0]!.decisionKind\n", "\n"],
  [C, "trecho não conferido", "return quotedInCurrentTurn(history.entries, null, currentGuestBatch(history.entries).map((e) => e.ref), d.requestWithdrawn.quote);", "return true;"],
  [G, "pergunta sem retorno", ' && !outcome.situation.intents.some((i) => i === "informational_query" || i === "operational_request")', ""],
  [S, "fala por cima da equipe", '=== "team_first")', '=== "nunca")'],
  [S, "resto da desistência some", "[res.withdrawnRest, card", "[null, card"],
  [S, "resto da pergunta some", "card !== null ? res.teamDecision?.rest : null", "null"],
  [S, "outro motivo some", "`${alongside}${OPEN_PROBLEM_SEPARATOR}${decisionReason}`", "decisionReason"],
  [S, "nota não avisa", "if (inParallel && res.pendingNote === true) notify =", "if (false) notify ="],
  [D, "conversa assumida", 'if (conv.status === "assigned") return "team_first";', ""],
  [D, "cartão tocado", 'if (row.status !== "pending") return "team_first";', "", 'if ((r as { result?: string } | null)?.result !== "expired") return "team_first";', ""],
  [D, "assume durante a retirada", 'if (now?.status === "assigned") result = "team_first";', ""],
  [D, "responsável antigo cala a IA", '.select("status").eq("id", p.conversationId)', '.select("status, assigned_to").eq("id", p.conversationId)', 'if (now?.status === "assigned") result', 'if (now?.status === "assigned" || now?.assigned_to) result'],
  [D, "outra conversa", '.eq("id", p.decisionId).eq("conversation_id", p.conversationId)', '.eq("id", p.decisionId)'],
  [D, "equipe sem a pergunta", '${(row.question_text ?? "").replace(/\\*\\*/g, "").trim()}', ""],
  [H, "tempo apaga", "reason: joinOpenProblems([...added, ...waiting]),", "reason: joinOpenProblems(added),"],
  [H, "semelhança apaga", "const reason = joinOpenProblems([...added, ...waiting]);", "const reason = joinOpenProblems([...added, ...waiting.filter((w) => !isSameProblem(w, reasonNow))]);"],
  [H, "cartão esconde", "[...kept.filter((s) => !isCard(s)), ...kept.filter(isCard)]", "kept"],
  [H, "tamanho apaga", "if (whole.length <= MAX_HANDOFF_REASON_CHARS) return whole;", "if (whole.length > 0) return whole.slice(0, MAX_HANDOFF_REASON_CHARS);"],
  [H, "devolvida ressuscita motivo", 'prev?.status === "needs_human" ? splitOpenProblems(prev.handoff_reason) : []', "splitOpenProblems(prev?.handoff_reason)"],
  [H, "gravação sem condição", "q = v === null ? q.is(col, null) : q.eq(col, v);\n      }\n      const { data, error } = await q.select(\"id\");\n      if (error) return \"failed\";", "void v;\n      }\n      const { data, error } = await q.select(\"id\");\n      if (error) return \"failed\";"],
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
