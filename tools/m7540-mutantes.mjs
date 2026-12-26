// M7.5.40 — executor de mutantes do resgate após corte e da intenção formal solta (oráculo: o teste precisa FALHAR em cada um).
// Uso: node tools/m7540-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const G = "src/lib/guest-ai/turn/generate.server.ts";
const C = "src/lib/guest-ai/turn/cut-rescue.ts";
const R = "src/lib/guest-ai/validation/reconcile.ts";
const T = "src/lib/guest-ai/turn-chain.ts";
const TEST = "src/lib/guest-ai/__tests__/m7540-parada-segunda-tentativa.test.ts";
const MUTANTS = [
  ["M1 resgate não conta o já gasto (repete no laço)", C, "if (p.alreadyUsed) return false;", ""],
  ["M2 limiar ignora o retryMinMs", C, "Math.max(p.minMs, p.retryMinMs)", "p.minMs"],
  ["M3 limiar inclusivo", C, "p.remainingMs > Math.max", "p.remainingMs >= Math.max"],
  ["M4 timeout deixa de ser corte", C, 'if (error === "timeout") return "timeout";', ""],
  ["M5 laço não marca o resgate como usado", G, "          rescueUsed = true;\n          spentInTurnUsd += generator.telemetry().costUsd;\n          generator = timings.timeoutRetryEffort", "          spentInTurnUsd += generator.telemetry().costUsd;\n          generator = timings.timeoutRetryEffort"],
  ["M6 1ª posição não marca o resgate como usado", G, "      rescueUsed = true;\n      // turno longo", "      // turno longo"],
  ["M7 resgate sem a nota corretiva", G, "          next = await runTurnChain(\n            { turn, traceId: claimed.suggestionId, batch: null, retryNote: note,", "          next = await runTurnChain(\n            { turn, traceId: claimed.suggestionId, batch: null, retryNote: null,"],
  ["M8 marca do corte some", G, "      ...cutNotes,\n", ""],
  ["M9 retirada vale com reserva desconhecida", R, "if (ctx?.noReservationKnown !== true) return", "if (false) return"],
  ["M10 retirada ignora a lista de tipos", R, "if ((d.formalChangeRequests?.length ?? 0) > 0) return { decision: d, dropped: false };", ""],
  ["M11 intenção vazia não vira informational_query", R, 'rest.length ? rest : ["informational_query"]', "rest"],
  ["M12 a cadeia sempre declara ausência de reserva", T, 'ctx.guest.phase === "inquiry" &&\n        !ctx.guest.stay &&', "true &&\n        true &&"],
  ["M14 incerteza da leitura falha não impede a retirada", T, '!ctx.guest.uncertainties.includes("reservation_state_unavailable") &&', ""],
  ["M15 qualquer incerteza com reservation bloqueia (inclui no_reservation_link)", T, '!ctx.guest.uncertainties.includes("reservation_state_unavailable") &&', '!ctx.guest.uncertainties.some((u) => /reservation/.test(String(u))) &&'],
  ["M16 o resgate pula a acumulação de notas do laço (ramo especial antigo)", G, "      // o silêncio decidido na nova tentativa vale (caso Felipe, 17/11/2026)\n      if (next.kind", "      if (cutKind && rescueUsed) { outcome = next; continue; }\n      // o silêncio decidido na nova tentativa vale (caso Felipe, 17/11/2026)\n      if (next.kind"],
  ["M17 resgate bloqueado sai como ok no rastro", G, 'retryReason(next) !== null ? "bloqueada" : "falhou"', 'retryReason(next) !== null ? "ok" : "falhou"'],
  ["M18 resposta inválida deixa de ser corte", C, '  if (error === "invalid_response") return "invalida";', ""],
  ["M19 bloqueio de segurança do provedor vira corte", C, '  if (error === "invalid_response") return "invalida";', '  if (error === "invalid_response" || error === "content_filtered") return "invalida";'],
  ["M13 retirada não é registrada no rastro", G, '...(outcome.audit.checks.formalIntentDropped ? ["intencao_formal_retirada:sem_reserva"] : []),', ""],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) { console.log(`${name}: TRECHO NÃO ENCONTRADO`); survived++; continue; }
  writeFileSync(file, orig.replace(from, to));
  try {
    const r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8", timeout: 180000 });
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${name}: ${killed ? "MORTO" : "SOBREVIVEU"}`);
  } finally { writeFileSync(file, orig); }
}
console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
