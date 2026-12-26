// M7.5.50, etapa 2: cada condição da baixa e da saída da fila tem um mutante que o teste precisa matar.
// Uso: node tools/m7550b-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const DET = "src/lib/guest-ai-incidents/detector.server.ts";
const CON = "src/lib/guest-ai-incidents/contracts.ts";
const Q = "src/lib/guest-ai-incidents/queue-release.server.ts";
const ST = "src/lib/guest-ai-incidents/store.server.ts";
const TEST = "src/lib/guest-ai-incidents/__tests__/m7550-baixa.test.ts";
const M = [
  [CON, "prova de qualquer autor", 'ctx.proof?.speaker === "guest"', "ctx.proof"],
  [CON, "prova anterior ao chamado", '!(proofAt > Date.parse(inc.openedAt ?? ""))', "!proofAt"],
  [CON, "risco ignorado", "if (e.safetyRisk)", "if (false)"],
  [CON, "risco ausente vale não", 'r["safetyRisk"] !== false', 'r["safetyRisk"] === true'],
  [CON, "pendência ignorada", 'if (e.teamAction === "pending")', "if (false)"],
  [CON, "ação ausente vale nenhuma", ': "pending",', ': "none",'],
  [CON, "grave com serviço feito fecha", 'inc.severity === "grave" && e.teamAction !== "none"', "false"],
  [CON, "grave assumida fecha", "ctx.assumed !== false", "false"],
  [CON, "posse ilegível conta como livre", "ctx.assumed !== false", "ctx.assumed"],
  [CON, "motivo não confirmado conta", 'r["queueReasonSettled"] === true', 'r["queueReasonSettled"] !== false'],
  [CON, "equipe passa a precisar de prova", 'if (ctx.trigger === "team") return { allowed: true, resolvedBy: "human" };', ""],
  [CON, "falas sem código", "[m${n + 1} · ", "["],
  [DET, "fecha por cima da fala nova", 'if (by === "ai" && (await guestSpokeAgain())) return', "if (false) return"],
  [DET, "fala nova depois da baixa", 'if (by === "ai" && (await guestSpokeAgain())) {', "if (false) {"],
  [DET, "falha ao desfazer passa em silêncio", 'if (undo !== "failed") return', "if (true) return"],
  [DET, "falha ao desfazer sem erro grave", 'i.undoFailed ? "critical"', 'false ? "critical"'],
  [ST, "desfaz a baixa de outra pessoa", '      .eq("resolved_by", "ai")\n', ""],
  [ST, "desfaz outra baixa", '      .eq("resolved_at", resolvedAt)\n', ""],
  [ST, "falha vira mantida", 'if (error || !Array.isArray(data)) return "failed";', 'if (error || !Array.isArray(data)) return "kept";'],
  [DET, "sai sem o motivo resolvido", "queue && closing?.queueReasonSettled ?", "queue ?"],
  [DET, "motivo da fila com senha", "SECRET_SCRUBBER.apply(queue.reason)", "queue.reason"],
  [DET, "baixa sem registro", 'if (by === "ai") await logClosure', "if (false) await logClosure"],
  [Q, "pedido da plataforma sai", "if (i.seen.reason.includes(PLATFORM_CHANGE_REASON)) return false;", ""],
  [Q, "ocorrências ilegíveis", "!incidents || incidents.length", "incidents?.length"],
  [Q, "outra ocorrência ignorada", "!incidents || incidents.length", "!incidents"],
  [Q, "decisões ilegíveis", "!decisions.available || ", ""],
  [Q, "decisão pendente ignorada", " || decisions.cases.length", ""],
  [Q, "problemas ilegíveis", "!problems.available || ", ""],
  [Q, "problema entregue ignorado", " || problems.cases.length", ""],
  [Q, "fala nova do hóspede ignorada", 'm.speaker === "guest" || m.speaker === "team"', 'm.speaker === "team"'],
  [Q, "fala nova da equipe ignorada", 'm.speaker === "guest" || m.speaker === "team"', 'm.speaker === "guest"'],
  [Q, "fala da IA prende na fila", '(m.speaker === "guest" || m.speaker === "team") && ', ""],
  [Q, "tira de quem assumiu", '      .eq("status", "needs_human")\n', ""],
  [Q, "tira de quem tem responsável", '      .is("assigned_to", null)\n', ""],
  [Q, "motivo novo apagado", '      .eq("handoff_reason", i.seen.reason)\n', ""],
  [Q, "fila nova apagada", '\n      .eq("handoff_at", i.seen.at)', ""],
  [Q, "urgência nova apagada", 'q.eq("handoff_urgency", i.seen.urgency)', "q"],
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
