// M7.5.94 (pergunta esquecida): cada condição da leitura, do teto e da barreira tem um mutante que o teste precisa matar.
// Uso: node tools/m7594-esquecida-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const F = "src/lib/forgotten-question.server.ts";
const S = "src/lib/post-pause-sweep.server.ts";
const B = "src/lib/guest-ai/send-barrier.ts";
const C = "src/lib/channex-messages.server.ts";
const CO = "src/lib/guest-ai/slot.server.ts";
const TESTS = [
  "src/lib/guest-ai/__tests__/slot-autonomous.test.ts",
  "src/lib/__tests__/forgotten-question-canal.test.ts",
  "src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts",
  "src/lib/__tests__/forgotten-question.test.ts",
  "src/lib/__tests__/post-pause-sweep.test.ts",
];
const M = [
  [
    F,
    "lê com o hóspede por último",
    "if (!last || !isHuman(last.m)) return null;",
    "if (!last) return null;",
  ],
  [F, "lê durante a espera", "waited < cfg.graceMs || ", ""],
  [F, "lê conversa velha", " || waited > cfg.maxAgeMs", ""],
  [F, "ignora a resposta da IA", "rows.slice(answered + 1)", "rows"],
  [F, "programada conta como fala", '.filter((r) => r.m.sender_type !== "system")', ""],
  [F, "teto de leituras", "reads < FORGOTTEN_MONTHLY.reads && ", ""],
  [F, "teto de respostas", " && turns < FORGOTTEN_MONTHLY.turns", ""],
  [F, "não confere o teto", "!withinMonthlyCap(spent as MonthEvent[])", "false"],
  [
    F,
    "lê de novo o que já leu",
    "(spent as Array<{ id: string }>).some((e) => e.id === readId)",
    "false",
  ],
  [F, "gasto desconhecido passa", 'if (error || !Array.isArray(spent)) return "none";', ""],
  [F, "conta meses passados", '    .gte("created_at", `${month}-01T00:00:00.000Z`)\n', ""],
  [
    F,
    "trecho inventado",
    "guestTexts.some((t) => sentenceContaining(t, quote) !== null) ? true : null",
    "true",
  ],
  [
    F,
    "dúvida vira não",
    'if (o["forgotten"] === false) return false;',
    'if (o["forgotten"] !== true) return false;',
  ],
  [F, "códigos vão à leitura", '.replace(DIGITS, "[código]").slice(0, 800)', ".slice(0, 800)"],
  [F, "anúncio desligado", "(l) => l.airbnb_ai_enabled === true,", "() => true,"],
  [F, "sem desligar", 'if (!forgottenEnabled(deps.env ?? process.env)) return "none";', ""],
  [F, "turno sem a reserva", "          afterTeam,\n", ""],
  [F, "reserva de outra mensagem", '      .eq("entity_id", p.messageId)\n', ""],
  [F, "reserva de outra conversa", '      .eq("conversation_id", p.conversationId)\n', ""],
  [F, "reserva vencida", " && age <= CHECK_VALID_MS", ""],
  [F, "sem cartões pendentes", "[msgs, cases, cards].some(", "[msgs, cases].some("],
  [
    F,
    "fuso presumido",
    'propertyTimeZoneOrNull(p["city"], p["country"])',
    '(propertyTimeZoneOrNull(p["city"], p["country"]) ?? "America/Sao_Paulo")',
  ],
  [F, "reserva no futuro", "age >= -CLOCK_SKEW_MS && ", ""],
  [F, "sem folga de relógio", "age >= -CLOCK_SKEW_MS", "age >= 0"],
  [F, "entrada registrada ignorada", 'x.kind === kind && x.status === "done"', "false"],
  [C, "aviso de espera sai", "if (teamRepliesUntil && ai?.complete !== true)", "if (false)"],
  [
    C,
    "vale para todo turno",
    "if (teamRepliesUntil && ai?.complete !== true)",
    "if (ai?.complete !== true)",
  ],
  [C, "gera sem a reserva", 'if (p.afterTeam && !teamRepliesUntil) return "done";', ""],
  [
    CO,
    "promessa passa por completa",
    "!inParallel && res.promisesReturn === false &&",
    "!inParallel &&",
  ],
  [S, "sem limite de leituras", "if (reads >= FORGOTTEN_PER_RUN) break;", ""],
  [
    S,
    "leitura gasta vaga da retomada",
    "          quiet.push({ c, list });",
    "          quiet.push({ c, list });\n          res.skipped++;",
  ],
  [S, "reserva sem o limite da equipe", "{ team_until: origin.teamUntil }", "{}"],
  [B, "fala nova da equipe não barra", " <= teamUntil)", " <= Infinity)"],
  [B, "fala conhecida barra", ' && !(Date.parse(r.created_at ?? "") <= teamUntil)', ""],
  [
    C,
    "reserva se perde no disparo",
    "    ...(p.afterTeam ? { afterTeam: p.afterTeam } : {}),\n",
    "",
  ],
  [
    C,
    "reserva sem formato",
    "if (afterTeam !== null && !UUID_RE.test(afterTeam)) return null;",
    "",
  ],
];
let alive = 0;
for (const [file, name, from, to] of M) {
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) {
    console.log("TRECHO AUSENTE OU REPETIDO", name);
    alive++;
    continue;
  }
  writeFileSync(
    file,
    src.replace(from, () => to),
  );
  const r = spawnSync("npx", ["vitest", "run", "--maxWorkers=2", ...TESTS], { encoding: "utf8" });
  writeFileSync(file, src);
  if (r.status === 0) alive++;
  console.log(r.status === 0 ? "VIVO " : "morto", name);
}
console.log(`${M.length - alive}/${M.length} mortos`);
process.exit(alive ? 1 : 0);
