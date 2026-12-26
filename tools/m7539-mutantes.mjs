// M7.5.39 — mutantes da entrada com qualquer assunto (A e B) e da segunda leitura (C) (o teste precisa FALHAR em cada um).
// Uso: node tools/m7539-mutantes.mjs [M-02]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const V = "src/lib/guest-ai/validation/output-validator.ts";
const P = "src/lib/guest-ai/ops/policy.ts";
const R = "src/lib/guest-ai/system-prompt.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const F = "src/lib/guest-silent-facts.ts";
const S = "src/lib/guest-silent-facts.server.ts";
const TESTS = [
  "src/lib/__tests__/m7539-segunda-leitura.test.ts",
  ...["m7539-entrada-qualquer-assunto", "m7535-marco-em-rajada", "b21-decision-v2"].map((t) => `src/lib/guest-ai/__tests__/${t}.test.ts`),
];
const MUTANTS = [
  ["M-01 a entrada volta a exigir a intenção", V, 'if (m.kind === "checkout_confirmed" && !sig.intents.includes("departure_confirmation"))', 'if (!sig.intents.includes(m.kind === "checkout_confirmed" ? "departure_confirmation" : "arrival_confirmation"))'],
  ["M-02 a saída deixa de exigir a intenção", V, 'if (m.kind === "checkout_confirmed" && !sig.intents.includes("departure_confirmation"))', "if (false)"],
  ["M-03 aceita trecho que não está na mensagem", P, "const sentence = sentenceContaining(e.text, quote);", "const sentence = sentenceContaining(e.text, quote) ?? e.text;"],
  ["M-04 baixa antes da estadia começar", P, 'if (!early) return fail("not_in_stay");', ""],
  ["M-05 o roteiro volta a prender o marco ao acolhimento", R, "sem condicionar a declaração do marco a esse gesto", "e só então declare o marco"],
  ["M-06 o roteiro deixa de ressalvar etapa pendente", R, " ou se existe alguma etapa de acesso pendente", ""],
  ["M-07 relê com a resposta já trazendo a entrada", G, "        !decided.hospitalityMilestone &&\n        (!dropped", "        (!dropped"],
  // O filtro de marco repetido, fora de fase ou sem estadia não tem mutante: hoje a fase, a data e a ausência de marcos
  // anteriores conhecidos já impedem esses casos no turno (defesa a mais, equivalente).
  ["M-09 relê fora do dia da entrada", G, "isEntryDay(new Date(now()), opsTimezone, opsTimezone && opsCheckInAt ? localDate(opsCheckInAt, opsTimezone) : null)", "true"],
  ["M-10 relê antes da estadia", G, '        opsPhase === "in_stay" &&\n        !decided', "        !decided"],
  ["M-11 grava o motivo antes e ocupa a chave da baixa", G, "noAdvanceReason = null; // o motivo final", "// o motivo final"],
  ["M-12 a resposta espera a segunda leitura", G, "void Promise.resolve(reread(", "await Promise.resolve(reread("],
  ["M-13 a segunda leitura serve para a saída", F, "if (!afterReply && !!checkoutDate", "if (!!checkoutDate"],
  ["M-14 a segunda leitura exige pausa", F, "if (!afterReply && !isPausedNow(", "if (!isPausedNow("],
  ["M-15 a segunda leitura vale antes da estadia", F, '(afterReply && p.phase !== "in_stay")', "false"],
  ["M-16 código interno vira motivo do card", S, "code === null || OWN_CODES.has(code) ?", "code === null ?"],
  ["M-17 cria linha de auditoria repetida", S, 'if (outcome === "applied" || !i.code) return outcome;', 'if (outcome === "applied") return outcome;'],
  ["M-18 perde o motivo da mensagem nova", S, 'if (outcome === "newer_message") code = "reader_newer_message";', ""],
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
