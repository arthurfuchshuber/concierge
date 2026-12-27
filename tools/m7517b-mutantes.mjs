// M7.5.17 · etapa B — mutantes da proposta de encerramento (o teste precisa FALHAR em cada um).
// Uso: node tools/m7517b-mutantes.mjs [B-05]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const Q = "src/lib/guest-ai-incidents/closure-proposal.server.ts";
const T = "src/lib/guest-ai-incidents/contracts.ts";
const D = "src/lib/guest-ai-incidents/detector.server.ts";
const K = "src/lib/guest-ai-incidents/closure.server.ts";
const MUTANTS = [
  [
    "B-01 ligada por padrão",
    Q,
    "CLOSURE_PROPOSALS_ON: boolean = false",
    "CLOSURE_PROPOSALS_ON: boolean = true",
  ],
  ["B-02 fala nova não invalida", Q, "else if (!spoke(basis))", "else"],
  [
    "B-03 mesmo instante não conta como fala nova",
    Q,
    "!(Date.parse(String(last.created_at)) < Date.parse(b.at))",
    "Date.parse(String(last.created_at)) > Date.parse(b.at)",
  ],
  ["B-04 fala da equipe invalida", Q, '.eq("role", "user")', ""],
  [
    "B-05 recusa ignorada",
    Q,
    "if (refused.has(id)) declined.add(incidentId);\n      else if",
    "if",
  ],
  [
    "B-06 repetir ressuscita a recusada",
    Q,
    "`${p.incidentId}:${p.basis.messageId}`",
    "`${Math.random()}`",
  ],
  ["B-07 propõe sobre fala que já mudou", Q, "|| spoke(p.basis)", ""],
  [
    "B-08 recusa proposta antiga",
    Q,
    'if (state.pending.get(input.incidentId)?.id !== input.proposalId) return "stale";',
    "",
  ],
  [
    "B-09 recusa sem conseguir ler",
    Q,
    'if (!state) return "failed";',
    'if (!state) return "stale";',
  ],
  ["B-10 recusa não gravada conta", Q, 'saved ? "declined" : "failed"', '"declined"'],
  [
    "B-11 status ilegível conta como livre",
    Q,
    "return null;\n    return data.some",
    "return false;\n    return data.some",
  ],
  ["B-12 assumida não vira proposta", Q, 'c.status === "assigned"', "false"],
  [
    "B-13 grave não vira proposta",
    T,
    "return ctx.proposals ? { allowed: true, propose: true } : { allowed: false, reason: missing",
    'return ctx.proposals && inc.severity !== "grave" ? { allowed: true, propose: true } : { allowed: false, reason: missing',
  ],
  [
    "B-14 fala da equipe também vira proposta",
    T,
    'if (ctx.trigger === "team") return',
    'if (ctx.trigger === "team" && !ctx.proposals) return',
  ],
  ["B-15 propor aceito com a chave desligada", T, "known.proposals && known.open", "known.open"],
  [
    "B-16 instrução muda com a chave desligada",
    T,
    "i.proposals ? SYSTEM_WITH_PROPOSALS : SYSTEM",
    "SYSTEM_WITH_PROPOSALS",
  ],
  ["B-17 IA não sabe da recusa", D, "known?.declined ?? new Set<string>()", "new Set<string>()"],
  ["B-18 diz que propôs sem gravar", D, "return saved ? { status", "return true ? { status"],
  [
    "B-19 falha das propostas esconde o chamado",
    K,
    "const proposals = withProposals",
    "if (withProposals && !(await readProposals(db, ids, incidents.map((x) => x.id)))) return null;\n  const proposals = withProposals",
  ],
  ["B-20 última proposta ignorada", Q, " || seen.has(incidentId)", ""],
  [
    "B-21 status ilegível conta como assumida",
    Q,
    "return null;\n    return data.some",
    "return true;\n    return data.some",
  ],
  [
    "B-22 recusas ilegíveis ignoradas",
    D,
    "known ? await assumedByPerson(db, ids) : null",
    "await assumedByPerson(db, ids)",
  ],
  [
    "B-23 falha de leitura cala a palavra da equipe",
    T,
    '(a.action === "propose" || ctx.trigger === "guest")',
    "true",
  ],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS.filter(
  (m) => !process.argv[2] || m[0].startsWith(process.argv[2]),
)) {
  const orig = readFileSync(file, "utf8");
  if (orig.split(from).length !== 2) {
    console.log(`${name}: TRECHO NÃO É ÚNICO`);
    survived++;
    continue;
  }
  writeFileSync(
    file,
    orig.replace(from, () => to),
  );
  try {
    const r = spawnSync("npx", ["vitest", "run", "m7517-propor"], {
      encoding: "utf8",
      timeout: 120000,
    });
    if (r.status === 0) survived++;
    console.log(`${name}: ${r.status !== 0 ? "morto" : "SOBREVIVEU"}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(survived ? `${survived} vivos` : "todos mortos");
process.exit(survived ? 1 : 0);
