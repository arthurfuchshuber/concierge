// M7.1-OPS-01 · etapa 2a — mutantes do leitor de reserva independente (o teste precisa FALHAR em cada um).
// Uso: node tools/m71ops01-mutantes.mjs [O-03]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const G = "src/lib/guest-ai/turn/generate.server.ts";
const R = "src/lib/guest-ai/turn/ops-extractor.server.ts";
const H = "src/lib/guest-ai/data/history.server.ts";
const N = "src/lib/guest-ai/data/newer-guest-message.server.ts";
const P = "src/lib/guest-ai/ops/policy.ts";
const X = "src/lib/guest-ai/ops/executor.server.ts";
const MUTANTS = [
  [
    "O-01 sinal da geração compartilhado",
    G,
    "signal: readerController.signal,\n        });\n        const signals",
    "signal: controller.signal,\n        });\n        const signals",
  ],
  [
    "O-02 prazo descontado da geração",
    G,
    "remainingMs: () => Math.max(0, budgetMs - (now() - readerStarted)),",
    "remainingMs,",
  ],
  [
    "O-03 sem piso",
    R,
    "export const OPS_EXTRACTOR_MIN_MS = 1_500;",
    "export const OPS_EXTRACTOR_MIN_MS = 1;",
  ],
  [
    "O-04 turno curto lê além do prazo da requisição",
    G,
    "LONG_TURN.fallbackMs - OPS_READER_TAIL_MS : AUTONOMOUS_DEADLINE_MS;",
    "LONG_TURN.fallbackMs - OPS_READER_TAIL_MS : LONG_TURN.fallbackMs;",
  ],
  [
    "O-05 sem folga antes da contingência",
    G,
    "LONG_TURN.fallbackMs - OPS_READER_TAIL_MS :",
    "LONG_TURN.fallbackMs :",
  ],
  [
    "O-06 leitor sem prazo próprio",
    G,
    "schedule(() => readerController.abort(), budgetMs)",
    "schedule(() => undefined, budgetMs)",
  ],
  [
    "O-07 não confere mensagem nova antes de ler",
    G,
    "if (await guestWroteAfter(null)) {",
    "if (false) {",
  ],
  [
    "O-08 leitura antiga grava por cima da correção",
    G,
    "else if (await guestWroteAfter(lastRead)) {",
    "else if (false) {",
  ],
  [
    "O-09 conferência incerta descarta o fato",
    G,
    'return newerMessage === "newer";',
    'return newerMessage !== "none";',
  ],
  [
    "O-10 falha de gravação vira 'sem sinal'",
    G,
    'if (status === "error" && hasOpsSignal(signals)) noAdvanceReason = "reader_write_failed";',
    "",
  ],
  [
    "O-11 evidência literal não conferida",
    P,
    "    if (sentence !== null) {\n      return { code: kind ?",
    "    if (true) {\n      return { code: kind && sentence ?",
  ],
  ["O-12 reprocesso grava de novo", X, 'if (claimed === "exists") {', "if (false) {"],
  [
    "O-13 conferência final compara com a mensagem do turno",
    G,
    "else if (await guestWroteAfter(lastRead))",
    "else if (await guestWroteAfter(null))",
  ],
  [
    "O-14 fala de outra pessoa tira a primeira do turno",
    G,
    "const sinceMessageId = lastRead ? turn.messageId : null;",
    "const sinceMessageId = null;",
  ],
  ["O-15 lê o histórico antigo sem a correção", G, "readHistory = fresh;", ""],
  [
    "O-16 releitura falha e lê às cegas",
    G,
    "if (!fresh || !last || last.messageId === turn.messageId) {",
    "if (false) {",
  ],
  [
    "O-17 releitura para na mensagem do turno",
    H,
    "latestGuest?.id ?? turn.messageId",
    "turn.messageId",
  ],
  ["O-18 conferência ignora a última lida", N, "deps.after ?? {", "{"],
  [
    "O-19 política ignora o conjunto",
    P,
    "currentGuestBatch(input.history, input.sinceMessageId)",
    "currentGuestBatch(input.history)",
  ],
];
const TESTS = ["src/lib/guest-ai/__tests__/m71-ops01-leitor-independente.test.ts"];

const only = process.argv[2];
let alive = 0;
for (const [name, file, from, to] of MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  const original = readFileSync(file, "utf8");
  if (original.split(from).length !== 2) {
    console.log(`✗ ${name}: trecho não encontrado uma única vez`);
    alive += 1;
    continue;
  }
  writeFileSync(
    file,
    original.replace(from, () => to),
  );
  try {
    const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8" });
    const killed = r.status !== 0;
    if (!killed) alive += 1;
    console.log(`${killed ? "✓ morto " : "✗ VIVO  "} ${name}`);
  } finally {
    writeFileSync(file, original);
  }
}
console.log(alive ? `${alive} mutante(s) vivo(s)` : "todos mortos");
process.exit(alive ? 1 : 0);
