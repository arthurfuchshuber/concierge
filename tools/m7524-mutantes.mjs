// M7.5.24 · etapa 1 — mutantes da trava por assunto (oráculo: os testes precisam FALHAR em cada mutante).
// Uso: node tools/m7524-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const P = "src/lib/guest-ai/policy/team-topic.ts";
const S = "src/lib/guest-ai-incidents/store.server.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const V = "src/lib/guest-ai/validation/output-validator.ts";
const TESTS = [
  "src/lib/guest-ai/__tests__/m7524-assunto-com-equipe.test.ts",
  "src/lib/guest-ai-incidents/__tests__/m7524-posse-da-equipe.test.ts",
];
const MUTANTS = [
  ["M-A mesmo tipo de pedido deixa de contar", P, "if (!related && !rigid)", "if (!related)"],
  [
    "M-B relação deixa de contar",
    P,
    'const related = d.caseRelation === "related";',
    "const related = false;",
  ],
  ["M-C todo caso vira posse da equipe", P, "c.teamOwned === true && c.topic", "c.topic"],
  [
    "M-D emergência perde a regra própria",
    P,
    'if (sig.intents.includes("emergency")) return as("free");\n',
    "",
  ],
  ["M-E frase curta repetida", P, " &&\n    !owned.some((c) => c.ackUsed === true)", ""],
  ["M-F frase curta sem aviso à equipe", P, "    d.handoff.needed &&\n", ""],
  [
    "M-G frase curta aceita outro compromisso",
    P,
    'kinds.every((k) => k === "team_relay")',
    'kinds.some((k) => k === "team_relay")',
  ],
  ["M-H frase curta sem limite", P, "d.reply.trim().length <= TEAM_TOPIC_ACK_MAX_CHARS", "true"],
  [
    "M-I relação ausente vira livre",
    G,
    "if (teamTopic && isTeamTopicHold(",
    "if (false && isTeamTopicHold(",
  ],
  [
    "M-J segunda decisão do mesmo assunto",
    G,
    ".filter((k) => !outcome.situation.teamTopic?.protectedKinds.includes(k))",
    ".filter(() => true)",
  ],
  ["M-K validador ignora a trava", V, 'if (input.teamTopic?.state === "blocked")', "if (false)"],
  [
    "M-L uso da frase não fica registrado",
    G,
    "teamAck && teamTopic ? teamTopicAckCode(teamTopic.caseIds) : null",
    "null",
  ],
  ["M-M decisão assumida é esquecida", S, 'r["decided_option_id"] === "assume" &&', "false &&"],
  ["M-N encerramento não termina o caso", S, ">= at(r)));", ">= Infinity));"],
  ["M-O encerramento antigo termina o caso", S, "?? -Infinity) >= at(r)", "?? -Infinity) > 0"],
  ["M-P decisão anterior termina o caso", S, " && at(o) > at(r)", ""],
  ["M-Q decisão de outro tipo termina o caso", S, 'o["kind"] === r["kind"] && ', ""],
  [
    "M-R nota interna conta como fala",
    S,
    '        .eq("is_internal_note", false)\n        .gte(',
    "        .gte(",
  ],
  ["M-S fala antiga prova posse da ocorrência", S, ' && ms(m["created_at"]) > ms(x.openedAt)', ""],
  [
    "M-T transferência de outra coisa prova posse",
    S,
    ' && t["intents"].includes("problem_report")',
    "",
  ],
  [
    "M-U nova fala da equipe não libera a frase",
    S,
    'turns.filter((t) => ms(t["created_at"]) > lastTeamMs)',
    "turns",
  ],
  [
    "M-V horário assumido é devolvido à IA",
    S,
    '  late_checkout: "pedido de saída tardia que a equipe está conduzindo com o hóspede",\n',
    "",
  ],
  [
    "M-W concessão genérica vira mesmo tipo",
    P,
    '  late_checkout: ["late_checkout"],',
    '  operational_concession: ["other_conditions"],\n  late_checkout: ["late_checkout"],',
  ],
  [
    "M-X transferência em qualquer mensagem prova posse",
    S,
    't["trigger_message_id"] === x.openedMessageId',
    "true",
  ],
  [
    "M-Y qualquer atendimento em curso prova posse",
    S,
    'String(c["handoff_reason"] ?? "").includes(incidentHandoffReason(x.summary))',
    "true",
  ],
  [
    "M-Z preço volta a ser exceção comercial",
    P,
    '["commercial_exception"]',
    '["commercial_exception", "price"]',
  ],
  ["M-AA falha de leitura fica muda", S, "available = false;", ""],
  [
    "M-AB uso da frase vale para todos os casos",
    S,
    "teamTopicAckCode([caseId])",
    "acks.find((a) => String(a).startsWith(TEAM_TOPIC_ACK_CODE))",
  ],
  ["M-AC fala em outro canal prova posse", S, 'm["conversation_id"] === c["id"] && ', ""],
  [
    "M-AD troca de hóspede volta a ser rígida",
    P,
    '  "commercial_exception",\n]);',
    '  "commercial_exception",\n  "guest_substitution",\n]);',
  ],
  ["M-AE valor deixa de ser rígido", P, '  "commercial_exception",\n]);', "]);"],
  [
    "M-AF contradição nunca volta para a IA",
    P,
    'sameKind && !reviewed ? "confirm" : "free"',
    '"free"',
  ],
  ["M-AG conclusão da IA não prevalece", P, "sameKind && !reviewed ?", "sameKind ?"],
  [
    "M-AH pedido confirmado como outro não abre decisão",
    P,
    "otherTopic && reviewed ? rigidKinds : allKinds",
    "allKinds",
  ],
  [
    "M-AI contradição tardia não chega à próxima tentativa",
    G,
    'nextReason?.includes("team_topic_")',
    "false",
  ],
  ["M-AJ mesmo motivo em outro canal prova posse", S, 'c["id"] === x.conversationId &&', ""],
  ["M-AK conversa de origem não é lida", S, '{ conversationId: r["conversation_id"] }', "{}"],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`${name}: TRECHO NÃO ENCONTRADO`);
    survived++;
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
  const dead = r.status !== 0 && /Tests\s+\d+ failed/.test(r.stdout);
  if (!dead) survived++;
  console.log(`${name}: ${dead ? "morto" : "SOBREVIVEU"}`);
}
console.log(survived ? `${survived} sobrevivente(s)` : "todos mortos");
process.exit(survived ? 1 : 0);
