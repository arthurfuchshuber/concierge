// M7.5.17 · etapa C — mutantes da resposta pendente que sai da fila (o teste precisa FALHAR em cada um).
// Uso: node tools/m7517c-mutantes.mjs [C-05]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const P = "src/lib/guest-ai-incidents/pending-reply.server.ts";
const C = "src/lib/guest-ai/turn-chain.ts";
const S = "src/lib/guest-ai/slot.server.ts";
const D = "src/lib/guest-ai/orchestrator/decision.ts";
const A = "src/lib/channex-messages.server.ts";
const G = "src/lib/guide-turn.server.ts";
const R = "src/lib/guest-turn-records.server.ts";
const H = "src/lib/handoff-alert.ts";
const Y = "src/lib/guest-ai/system-prompt.ts";
const MUTANTS = [
  [
    "C-01 falha dentro de chamado existente vira item",
    P,
    "if (!handoff_at || !onlyContingency(handoff_reason)) return false;",
    "if (!handoff_at) return false;",
  ],
  [
    "C-02 corrente não conferida ao registrar",
    P,
    "if (!(await readChain(db as GuestAiDb, p.conversationId, handoff_at))) return false;",
    "",
  ],
  [
    "C-03 evento de outra fila serve",
    P,
    'if (!ids.length && !sameInstant(meta["handoff_at"], handoffAt)) return null;',
    "",
  ],
  [
    "C-04 corrente sem começo serve",
    P,
    "  return null;\n}\n\n/** Registra",
    "  return ids;\n}\n\n/** Registra",
  ],
  ["C-05 sem gravação confirmada registra", P, 'plan.persistence !== "gravado" || ', ""],
  ["C-06 motivo gravado não conferido", P, "if (!onlyContingency(plan.reason)) return false;", ""],
  ["C-07 conversa com responsável", P, " || c.assigned_to", ""],
  ["C-08 urgência alta", P, 'c.handoff_urgency !== "normal" || ', ""],
  ["C-09 motivo atual não conferido", P, " || !onlyContingency(c.handoff_reason)", ""],
  [
    "C-10 ocorrência aberta ignorada",
    P,
    "if (!incidents || incidents.length) return null;",
    "if (!incidents) return null;",
  ],
  [
    "C-11 ocorrências ilegíveis ignoradas",
    P,
    "if (!incidents || incidents.length) return null;",
    "if (incidents?.length) return null;",
  ],
  ["C-12 decisão ignorada", P, " || decisions.cases.length", ""],
  ["C-13 decisões ilegíveis ignoradas", P, "!decisions.available || ", ""],
  ["C-14 problema transferido ignorado", P, " || problems.cases.length", ""],
  [
    "C-15 baixa sem reler o conjunto",
    P,
    " || now.messageIds.join() !== p.pending.messageIds.join()",
    "",
  ],
  ["C-16 baixa sem conferir a fila", P, "!sameInstant(now.handoffAt, p.pending.handoffAt) || ", ""],
  ["C-17 baixa sem conferir o motivo", P, " || now.reason !== p.pending.reason", ""],
  ["C-18 mensagem nova ignorada", P, "if (newer.some(spoke)) return false;", ""],
  ["C-19 mesmo instante não conta", P, '.gte("created_at"', '.gt("created_at"'],
  ["C-20 fala nossa conta como nova", P, '(m.role === "user" || isHumanSender(m))', "true"],
  [
    "C-21 mensagens ilegíveis ignoradas",
    P,
    "if (newerErr || !Array.isArray(newer)) return false;\n    // o",
    "if (!newer) return true;\n    // o",
  ],
  ["C-41 fala da equipe ignorada", P, " || isHumanSender(m)", ""],
  ["C-42 nota interna conta como fala", P, "!m.is_internal_note && ", ""],
  ["C-22 gravação sem o estado", P, '      .eq("status", "needs_human")\n', ""],
  ["C-23 gravação sem o responsável", P, '      .is("assigned_to", null)\n', ""],
  ["C-24 gravação sem a hora do chamado", P, '      .eq("handoff_at", now.handoffAt)\n', ""],
  ["C-25 gravação sem o motivo", P, '      .eq("handoff_reason", now.reason)\n', ""],
  ["C-26 gravação sem a urgência", P, '      .eq("handoff_urgency", "normal")\n', ""],
  ["C-27 basta uma atendida", C, "pendingEntries?.every(", "pendingEntries?.some("],
  [
    "C-28 consulta com a conversa assumida",
    C,
    "humanOwnership.active && !humanOwnership.assigned",
    "humanOwnership.active",
  ],
  ["C-28b consulta com a IA pausada", C, "inTeamQueue && !paused", "inTeamQueue"],
  [
    "C-29 mensagem fora do histórico ignorada",
    C,
    "if (at < 0) return null;",
    "if (at < 0) continue;",
  ],
  [
    "C-30 não inclui as anteriores da sequência",
    C,
    "for (let i = at; waiting(i); i--)",
    "for (let i = at; i === at; i--)",
  ],
  [
    "C-31 não inclui as seguintes",
    C,
    "for (let i = at + 1; waiting(i); i++) out.add(history.entries[i]!);",
    "",
  ],
  [
    "C-32 chave aceita sem item",
    D,
    '!(options.pendingReply && k === "answeredPending")',
    'k !== "answeredPending"',
  ],
  ["C-33 seção sem ids", Y, "options.pendingReplyRefs?.length ?", "options.pendingReplyRefs ?"],
  [
    "C-34 Airbnb baixa sem entrega",
    A,
    "delivered.ok && !handoffTriggered) await records.close",
    "!handoffTriggered) await records.close",
  ],
  [
    "C-35 Airbnb baixa com encaminhamento",
    A,
    "delivered.ok && !handoffTriggered) await records.close",
    "delivered.ok) await records.close",
  ],
  [
    "C-36 Airbnb registra com estado desconhecido",
    A,
    "replyPending: !unknownState",
    "replyPending: true",
  ],
  ["C-37 guia baixa com encaminhamento", G, "if (!handoff && turn.trigger)", "if (turn.trigger)"],
  [
    "C-38 registra qualquer encaminhamento",
    R,
    "ai?.replyFailed && applies.replyPending",
    "applies.replyPending",
  ],
  ["C-39 canal não recebe o estado anterior", H, ", previous: prev };", " };"],
  [
    "C-43 sem o retrato da posse, nunca consulta (defeito visto em produção)",
    C,
    'turn.conversationStatus === "needs_human";\n    if (deps.loadPendingReply',
    "false;\n    if (deps.loadPendingReply",
  ],
  [
    "C-44 sem o retrato da posse, consulta sempre",
    C,
    'turn.conversationStatus === "needs_human";\n    if (deps.loadPendingReply',
    "true;\n    if (deps.loadPendingReply",
  ],
  ["C-40 falha não marcada", S, ", replyFailed: true });", " });"],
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
    const r = spawnSync("npx", ["vitest", "run", "m7517-resposta", "m71-ops02-paridade"], {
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
