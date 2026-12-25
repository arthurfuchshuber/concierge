// M7.5.24 · etapa 4 — mutantes do problema transferido (algum teste precisa FALHAR em cada um).
// Uso: node tools/m7524e4-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const P = "src/lib/guest-ai-incidents/problem-transfer.server.ts";
const K = "src/lib/guest-ai-incidents/closure.server.ts";
const B = "src/lib/guest-ai/context/builder.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const C = "src/lib/channex-messages.server.ts";
const E = "src/lib/audit/events.server.ts";
const U = "src/lib/guide-turn.server.ts";
const MUTANTS = [
  [
    "D-01 leitura ligada por padrão",
    P,
    "PROBLEM_CASES_READ: boolean = false",
    "PROBLEM_CASES_READ: boolean = true",
  ],
  [
    "D-02 id aleatório a cada gravação",
    P,
    "`${PROBLEM_TRANSFERRED_EVENT}:${messageId}`",
    "`${Math.random()}:${messageId}`",
  ],
  [
    "D-03 repetição conta como falha",
    E,
    'if (event.id && error?.code === "23505") return true;',
    "",
  ],
  [
    "D-04 registra sem transferência comprovada",
    P,
    'if (p.persistence !== "gravado" && p.persistence !== "assumido_sem_gravar") return false;',
    "",
  ],
  [
    "D-05 categoria que a limpeza apaga",
    P,
    'eventCategory: "CONVERSATION"',
    'eventCategory: "SERVER_CALL"',
  ],
  [
    "D-06 encerramento anterior ao problema conta",
    P,
    "(closed.get(p.conversationId) ?? -Infinity) >= ms(p.openedAt)",
    "(closed.get(p.conversationId) ?? -Infinity) > 0",
  ],
  ["D-07 conclusão ignorada", P, "!done.has(p.id) && ", ""],
  [
    "D-08 ocorrência concluída não leva o problema",
    P,
    "if (same.length) {",
    'if (same.some((i) => i["status"] === "open")) {',
  ],
  [
    "D-09 ocorrência concluída conta como provada",
    P,
    'if (i["status"] === "open") proven',
    "proven",
  ],
  [
    "D-10 rajada passa por cima da resposta",
    P,
    'if (m["role"] !== "user") break;',
    'if (m["role"] !== "user") continue;',
  ],
  ["D-11 rajada ignorada", P, 'ids.add(String(m["id"]));', ""],
  [
    "D-12 item ligado que não existe some com o relato",
    P,
    "?? -Infinity) >= ms(p.openedAt);",
    "?? Infinity) >= ms(p.openedAt);",
  ],
  [
    "D-13 tempo do item ligado ignorado",
    P,
    "(linkedEnd.get(p.related) ?? -Infinity) >= ms(p.openedAt)",
    "linkedEnd.has(p.related)",
  ],
  [
    "D-24 conclusão do item ligado ignorada",
    P,
    'done.get(String(o["id"])) ?? Infinity',
    "Infinity",
  ],
  [
    "D-30 encerramento antigo termina o item ligado",
    P,
    "at >= ms(since) ? at : Infinity",
    "at || Infinity",
  ],
  [
    "D-31 limite passa por completo",
    P,
    'if (events.length >= EVENTS_MAX) failed.add("problemas");',
    "",
  ],
  [
    "D-27 ocorrência de outra mensagem da rajada apaga o problema",
    P,
    'incidents.filter((i) => i["opened_message_id"] === p.origin)',
    "incidents",
  ],
  [
    "D-14 decisão de horário esconde o problema",
    P,
    ' && !OTHER_TOPIC_DECISIONS.has(String(d["kind"]))',
    "",
  ],
  [
    "D-15 decisão cancelada esconde o problema",
    P,
    'const active = ["pending", "decided"]',
    'const active = ["pending", "decided", "cancelled"]',
  ],
  [
    "D-16 falha de leitura passa por completa",
    P,
    "return { cases, provenIncidentIds: proven, available: failed.size === 0 };",
    "return { cases, provenIncidentIds: proven, available: true };",
  ],
  ["D-17 falha do encerramento não avisa", P, 'failed.add("encerramento")', "undefined"],
  [
    "D-18 lista incompleta passa por completa",
    K,
    "if (problems && !problems.available) return null;",
    "",
  ],
  ["D-19 conclui sem conseguir ler", K, 'if (!problems.available) return "failed";', ""],
  [
    "D-20 conclui de novo o que já terminou",
    K,
    'if (!problems.cases.some((p) => p.id === input.id)) return "already";',
    "",
  ],
  [
    "D-21 problema sem posse da equipe",
    B,
    'source: "problem", topic: p.topic, status: "open", teamOwned: true',
    'source: "problem", topic: p.topic, status: "open"',
  ],
  ["D-22 transfere sem problema declarado", G, ' || !s.intents.includes("problem_report")', ""],
  [
    "D-23 assunto já aberto e sem dono vira problema novo",
    G,
    'if (s.existingCase === "related" && !s.relatedCaseId) return null;',
    "",
  ],
  [
    "D-25 turno superado registra",
    C,
    "ai?.problemTransfer && !barrier.abort",
    "ai?.problemTransfer",
  ],
  [
    "D-26 texto do hóspede vai para a trilha",
    P,
    "origin_message_id: p.messageId,",
    "origin_message_id: p.messageId,\n        resumo: p.conversationId,",
  ],
  [
    "D-28 guia registra com estado incerto",
    U,
    'if (barrier === "unknown")\n    await notifyGuideHandoff(supabaseAdmin, turn, UNKNOWN_STATE_REASON, "normal");\n  else if (handoff) {',
    "if (handoff) {",
  ],
  ["D-29 guia não registra", U, "if (ai?.problemTransfer) {", "if (false) {"],
];
const TESTS = [
  "m7524-problema-transferido",
  "m7524-assunto-com-equipe",
  "m7524-equipe-escreve",
  "m7523-guia-equipe",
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
    const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8", timeout: 120000 });
    if (r.status === 0) survived++;
    console.log(`${name}: ${r.status !== 0 ? "morto" : "SOBREVIVEU"}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(survived ? `${survived} vivos` : `${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
