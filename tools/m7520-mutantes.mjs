// M7.5.20 (P1 mínima) — executor de mutantes do validador (o teste precisa FALHAR em cada mutante).
// Uso: node tools/m7520-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CAL = "src/lib/guest-ai/calendar-occupancy.ts";
const COM = "src/lib/guest-ai/validation/commitment-text.ts";
const TEST = "src/lib/guest-ai/__tests__/m7520-validador-minimo.test.ts";
const MUTANTS = [
  ["M11 radical amplo volta (alternativa vira alteração)", COM, "alter(?!nativ)\\w*", "alter\\w*"],
  ["M11b alterar deixa de ser reconhecido", COM, "const CHANGE = /\\b(alter(?!nativ)\\w*|", "const CHANGE = /\\b(alterxx|"],
  ["M26 isenta qualquer verbo de reserva, subordinado ou não", CAL, "    if (!SUBORDINATE_GERUND.test(word) && !SUBORDINATE_BEFORE.test(before)) return false;\n", ""],
  ["M27 qualquer texto antes do verbo conta como subordinada (imperativo passa)", CAL, "const SUBORDINATE_BEFORE = /\\b(ao|se|quando|caso|assim que)\\s+(\\w+\\s+){0,2}$/;", "const SUBORDINATE_BEFORE = /./;"],
  ["M28 aceita qualquer data (não só as da hóspede)", CAL, "if (!date || !guestDates.has(date)) return false;", "if (!date) return false;"],
  ["M29 ignora o compromisso na mesma oração", CAL, "  if (COMMITMENT_IN_CLAUSE.test(clause)) return false;\n", ""],
  ["M33 remove EXIT_BEFORE", CAL, "const night = EXIT_BEFORE.test(before) ? addDays(date, -1) : date;", "const night = date;"],
  ["M34 remove a isenção (volta ao léxico antigo)", CAL, "if (isGuestDateExplanation(clause, occ.today, new Set((occ.mentionedDates ?? []).map((d) => d.date)))) continue;", ""],
  ["M35 gerúndio deixa de contar como subordinado", CAL, "const SUBORDINATE_GERUND = /^(reservando|selecionando|marcando|escolhendo)$/;", "const SUBORDINATE_GERUND = /^$/;"],
  ["M32 dias soltos de enumeração/intervalo não são conferidos", CAL, "    if (!date || !guestDates.has(date)) return false;\n    any = true;\n  }\n  return any;", "    any = true;\n  }\n  return any;"],
  ["M36 isenção ignora que a oração tem DENIES/ocupação (colisão some sem calendário)", CAL, "  if (!occ || !reply) return [];", "  if (!occ || !reply) return [];\n  if (occ.occupiedRanges.length > 0) return [];"],
];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) { console.log(`${name}: TRECHO NÃO ENCONTRADO`); survived++; continue; }
  writeFileSync(file, orig.replace(from, to));
  try {
    const r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8", timeout: 120000 });
    const killed = r.status !== 0;
    if (!killed) survived++;
    console.log(`${name}: ${killed ? "MORTO" : "SOBREVIVEU"}`);
  } finally { writeFileSync(file, orig); }
}
console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
