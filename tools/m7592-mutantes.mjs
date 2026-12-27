// M7.5.92: cada garantia do assunto encerrado no meio do turno tem um mutante que os testes precisam matar.
// Uso: node tools/m7592-mutantes.mjs [parte do nome]
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const T = "src/lib/guest-ai/policy/team-topic.ts";
const C = "src/lib/guest-ai/turn-chain.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const P = "src/lib/guest-ai/system-prompt.ts";
const S = "src/lib/guest-ai-incidents/store.server.ts";
const TESTS = ["src/lib/guest-ai/__tests__/m7592-assunto-encerrado.test.ts", "src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts"];
const M = [
  [T, "confere também a pergunta com botões", '.filter((c) => c.source === "incident").map', ".map"],
  [T, "confere ocorrência que não é da equipe", 'return teamOwnedCases(cases).filter((c) => c.source', 'return cases.filter((c) => c.source'],
  [T, "encerrar uma libera todas", "closed.has(c.id) ? { ...c", "true ? { ...c"],
  [T, "mensagem atribuída ao caso que sobrou", "if (!left.some((c) => c.topic !== null)) return left;", "return left;"],
  [C, "cadeia não relê", "const withTeam = deps.loadClosedIncidents && !paused", "const withTeam = false as boolean"],
  [S, "conta a que está aberta", '.filter((r) => r?.status === "resolved")', ""],
  [S, "erro vira encerrada", "if (error || !Array.isArray(data)) return null;\n    return new Map(data.filter", "if (error || !Array.isArray(data)) return new Map(ids.map((x) => [x, \"ia\" as const]));\n    return new Map(data.filter"],
  [S, "leitura lenta segura a resposta", "await Promise.race([read, late])", "await read"],
  [G, "outra coisa da equipe aberta", " || withTeamNow.some((c) => !closed.has(c))", ""],
  [G, "urgência alta relida", ' || s.humanAction.urgency === "high"', ""],
  [G, "outro assunto relido", 'return d.caseRelation === "related" && ', "return "],
  [G, "pedido formal relido", "!d.formalChangeRequests?.length && ", ""],
  [G, "pergunta à equipe relida", "!d.teamDecision && ", ""],
  [G, "dano na foto relido", " && !diagnosisNeedsTeam(d.visualDiagnosis ?? null)", ""],
  [G, "relê sem fim", "if (closedNote || generator.telemetry()", "if (generator.telemetry()"],
  [G, "não relê na última hora", "    await rereadIfClosed();\n    const before", "    const before"],
  [G, "não relê o encaminhamento calado", 'if (outcome.kind === "human_action") await rereadIfClosed();', ""],
  [G, "fato some no acerto seguinte", "const seen: string[] = closedNote ? [closedNote] : [];", "const seen: string[] = [];"],
  [G, "ordem de calar volta", " && !(closedNote && heldByTeamTopic(outcome))", ""],
  [G, "recusa perde o encaminhamento", "({ outcome, generator } = before);", ""],
  [G, "fio solto na produção", "      loadClosedIncidents: ports.loadClosedIncidents,\n", ""],
  [G, "sem rastro", "...(closedNote ? [closedNote] : []),", ""],
  [P, "sem o fato", "if (closed) {", "if (false) {"],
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
