// M7.5.38 — mutantes da leitura em silêncio (o teste precisa FALHAR em cada um).
// Uso: node tools/m7538-mutantes.mjs [M-05]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const R = "src/lib/guest-silent-facts.ts";
const S = "src/lib/guest-silent-facts.server.ts";
const D = "src/lib/dashboard.functions.ts";
const A = "src/lib/guest-ai-ops-apply.server.ts";
const C = "src/lib/channex-messages.server.ts";
const G = "src/routes/api/public/guide-chat.ts";
const X = "src/lib/guest-ai/ops/executor.server.ts";
const TESTS = ["m7538-leitura-em-silencio", "m7523-guia-equipe-entra-durante-geracao", "guest-ai-ops-apply"].map((t) => `src/lib/__tests__/${t}.test.ts`);
const MUTANTS = [
  ["M-01 lê sem pausa da equipe", R, "if (!c || !isPausedNow(", "if (!c || false && !isPausedNow("],
  ["M-02 trata anúncio desligado como pausa", C, "if (listing.airbnb_ai_enabled && aiPaused)", "if (aiPaused)"],
  ["M-03 usa UTC no lugar do fuso do imóvel", R, "localDate(p.now, p.timezone!)", 'localDate(p.now, "UTC")'],
  ["M-04 ignora card de entrada já baixado", R, "arrivalDay && !cardBlock(state.cards.checkin, p.now)", "arrivalDay"],
  ["M-05 ignora reserva inativa", R, "if (!state.cards || reservationBlock(", "if (!state.cards || false && reservationBlock("],
  ["M-06 esquece a madrugada", R, "|| (isMadrugada(hm) &&", "|| (false &&"],
  ["M-07 tira a condição do UPDATE", D, '.eq("status", "pending")\n        .is("done_at", null)\n', ""],
  ["M-08 corrida no INSERT vira baixa", D, 'if (ins.error.code === "23505") return false;', 'if (ins.error.code === "23505") return true;'],
  ["M-09 a IA volta a escrever sem condição", A, '{ origin: "ai", onlyIfPending: true }', '{ origin: "ai" }'],
  ["M-10 grava depois de mensagem nova", S, 'if (newer !== "none") return', "if (false) return"],
  ["M-11 não reconfere pausa e card antes de gravar", S, "if (!silentKinds(fresh,", "if (false && !silentKinds(fresh,"],
  ["M-12 passa do teto", S, 'if (claim !== "claimed") return', "if (false) return"],
  ["M-13 não registra o teto", S, "  await claimSystemEvent(db, { ...event(limitId", "  void ({ ...event(limitId"],
  ["M-14 falha da contagem vira leitura", S, 'if (!taken) return "unavailable";', 'if (!taken) return "claimed";'],
  ["M-15 recusa ocupa a chave da ação", S, 'if (verdict) return await done("refused", verdict);', ""],
  ["M-16 deixa outras ações passarem", S, "only: [ACTIONS[kind]],", "only: undefined,"],
  ["M-17 grava depois do prazo", S, 'if (signal.aborted) return await done("failed", "reader_deadline");', ""],
  ["M-18 mensagem superada chama o modelo", S, 'if ((await ports.newerGuestMessage(turn, signal)) === "newer") return "newer_message";', ""],
  ["M-19 marco fora do dia passa", S, 'if (!kind) return await done("refused", "milestone_not_expected_today");', 'if (!kind) return await done("applied", null);'],
  ["M-20 o guia não lê", G, "await readGuestFactsInSilence(", "void ("],
  ["M-21 entrega repetida baixa duas vezes", X, 'if (claimed === "exists") {', "if (false) {"],
  ["M-23 histórico sem a mensagem passa por atual", S, "if (!sinceMessageId || !currentGuestBatch(", "if (false && !currentGuestBatch("],
  ["M-24 usa a última fala do histórico", R, "guest.findIndex((e) => e.messageId === triggerId)", "guest.length - 1"],
  ["M-22 perde a fala anterior da rajada", R, "while (i > 0 &&", "while (false && i > 0 &&"],
];

const only = process.argv[2];
let alive = 0;
for (const [name, file, from, to] of MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  const src = readFileSync(file, "utf8");
  if (src.split(from).length !== 2) throw new Error(`${name}: trecho não é único em ${file}`);
  let dead;
  try {
    writeFileSync(file, src.replace(from, () => to));
    dead = spawnSync("npx", ["vitest", "run", "--bail=1", ...TESTS], { stdio: "ignore" }).status !== 0;
  } finally {
    writeFileSync(file, src);
  }
  if (!dead) alive++;
  console.log(dead ? "morto " : "VIVO  ", name);
}
process.exit(alive ? 1 : 0);
