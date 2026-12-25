// M7.5.30 — mutantes do julgamento de pedidos de exceção (o teste precisa FALHAR em cada um).
// Uso: node tools/m7530-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const S = "src/lib/guest-ai-decision.server.ts";
const D = "src/lib/guest-ai-decision.ts";
const L = "src/lib/guest-ai/slot.server.ts";
const TESTS = [
  "src/lib/__tests__/m7530-pedido-da-ia.test.ts",
  "src/lib/__tests__/m7519-p0a-guards.test.ts",
  "src/lib/guest-ai/__tests__/slot-autonomous.test.ts",
  "src/lib/guest-ai/__tests__/deterministic-fallback.test.ts",
];
const MUTANTS = [
  [
    "M-03 dois pedidos viram só o primeiro",
    S,
    "const both = declaresBothStayRequests(input.formalChangeRequests);",
    "const both = false;",
  ],
  [
    "M-04 sem reserva abre cartão de estadia",
    S,
    "if (stay && !conv.reservation_id) {",
    "if (false) {",
  ],
  [
    "M-05 guarda de reserva atinge qualquer tipo",
    S,
    "if (stay && !conv.reservation_id) {",
    "if (!conv.reservation_id) {",
  ],
  ["M-06 horário dentro do oficial não impede", S, "if (fact.withinOfficial) {", "if (false) {"],
  [
    "M-07 já concedido não impede",
    S,
    "?.late_checkout_time) {",
    "?.late_checkout_time && false) {",
  ],
  [
    "M-08 virada no mesmo dia não impede",
    S,
    "!both && sameDayArrival === true) {",
    "!both && false) {",
  ],
  ["M-09 Pilar 4.4 deixa de valer", S, 'if (method === "autonomous") {', "if (false) {"],
  [
    "M-10 Pilar 4.4 só com o rótulo de outras condições",
    S,
    '(kind === "operational_concession" || kind === "early_checkin")) {',
    '(kind === "operational_concession")) {',
  ],
  [
    "M-11 Pilar 4.4 derruba outro pedido junto",
    S,
    "said.lateArrival && !said.late && !said.early",
    "said.lateArrival",
  ],
  [
    "M-12 acesso incerto conta como autônomo",
    S,
    'if (method === "autonomous") {',
    'if (method !== "in_person") {',
  ],
  [
    "M-13 registro perde o fato",
    S,
    'await note(null, "dentro_do_horario_oficial");',
    "await note(null, null);",
  ],
  [
    "M-14 decisão já aberta vira aberta",
    S,
    'if (r.result === "pending_exists" || r.result === "exists") {\n      await note',
    "if (false) {\n      await note",
  ],
  [
    "M-15 escolhe um entre dois horários",
    D,
    "if (w.doubt || w.times.length !== 1) return none;",
    "if (w.doubt || w.times.length < 1) return none;",
  ],
  [
    "M-16 dúvida ignorada",
    D,
    "if (w.doubt || w.times.length !== 1) return none;",
    "if (w.times.length !== 1) return none;",
  ],
  ["M-17 hora ambígua (às 2) afirmada", D, "if (t < EARLIEST_CLEAR_MINUTES) return none;", ""],
  ["M-18 limite do checkout exclusivo", D, "t > off : t < off", "t >= off : t < off"],
  ["M-19 limite do check-in exclusivo", D, "t > off : t < off", "t > off : t <= off"],
  ["M-20 flexibilidade ignorada", D, "return doubt ? none :", "return false ? none :"],
  [
    "M-21 flexibilidade de outra mensagem sempre conta",
    D,
    "const doubt = t === off ? all.some(flexible) :",
    "const doubt = true ? all.some(flexible) :",
  ],
  [
    "M-22 citar o oficial numa frase e pedir na outra derruba",
    D,
    "const doubt = t === off ? all.some(flexible) :",
    "const doubt = false ? all.some(flexible) :",
  ],
  ["M-23 faixa de horários passa por valor único", D, "RANGE_BEFORE.test(before) || ", ""],
  ["M-24 duração passa por relógio", D, "DURATION_BEFORE.test(before) || ", ""],
  ["M-25 fala longa corta o aviso de outro hóspede", D, "q.both ? 10 : 20", "40"],
  [
    "M-26 declaração ilegível vira 'sem exceção'",
    L,
    "return Array.isArray(v) && v.every(",
    "return !Array.isArray(v) || v.every(",
  ],
  [
    "M-27 tipo desconhecido é aceito",
    L,
    "Array.isArray(v) && v.every((k) => (FORMAL_CHANGE_KINDS as readonly unknown[]).includes(k))",
    "Array.isArray(v)",
  ],
  [
    "M-30 plano B perde a fala do hóspede",
    L,
    'said ? `${CONTINGENCY_REASON} Hóspede: "${said}"` : CONTINGENCY_REASON',
    "CONTINGENCY_REASON",
  ],
  [
    "M-31 plano B leva senha para o motivo",
    S,
    '.status === "safe" ? clipWords(full, 30)',
    '.status !== "" ? clipWords(full, 30)',
  ],
  [
    "M-32 plano B não registra",
    L,
    "if (deps.recordPlanB) await deps.recordPlanB(ids);",
    "if (deps.recordPlanB) void 0;",
  ],
  [
    "M-33 falha do registro impede o encaminhamento",
    L,
    "    // o registro nunca impede o encaminhamento\n",
    "    return SILENT;\n",
  ],
  [
    "M-34 falha gravada da geração fica muda",
    L,
    'if (r.state === "generation_failed") return await planB(req, deps);',
    'if (r.state === "generation_failed") return SILENT;',
  ],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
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
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${name}: ${killed ? "morto" : "SOBREVIVEU"}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(survived ? `${survived} vivos` : `${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
