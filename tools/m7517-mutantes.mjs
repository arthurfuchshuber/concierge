// M7.5.17 · etapa A — mutantes de "Concluir Chamado" (o teste precisa FALHAR em cada um).
// Uso: node tools/m7517-mutantes.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const K = "src/lib/guest-ai-incidents/closure.server.ts";
const S = "src/lib/guest-ai-incidents/store.server.ts";
const E = "src/lib/audit/events.server.ts";
const MUTANTS = [
  ["A-01 fecha como se fosse a IA", K, 'input.id, "human"', 'input.id, "ai"'],
  ["A-02 conclui ocorrência fora da conversa", K, 'if (!open) return "already";', ""],
  [
    "A-12 conclui decisão que não está aberta",
    K,
    'd.id === input.id)) return "already";',
    "d.id === input.id)) void 0;",
  ],
  [
    "A-13 procura só na lista limitada",
    S,
    '.eq("id", id).eq("status", "open").eq("property_id", scope.propertyId);\n    const { data, error } = await (scope.reservationId\n      ? q.or(`conversation_id.eq.${scope.id},reservation_id.eq.${scope.reservationId}`)\n      : q.eq("conversation_id", scope.id)\n    ).maybeSingle();',
    '.eq("property_id", scope.propertyId).eq("status", "open").limit(20);\n    const { data: rows, error } = await q;\n    const data = rows?.find((r: { id: string }) => r.id === id);',
  ],
  [
    "A-14 conclui sem ler as conclusões",
    K,
    "if (!decisions.available || decisions.closuresUnread) return",
    "if (!decisions.available) return",
  ],
  [
    "A-15 lista sem ler as conclusões",
    K,
    " || decisions.closuresUnread) return null;",
    ") return null;",
  ],
  ["A-16 falha ao conferir vira já concluído", K, 'if (open === null) return "failed";', ""],
  [
    "A-17 falha das conclusões derruba a trava do turno",
    S,
    "available: true, ...(closuresUnread",
    "available: !closuresUnread, ...(closuresUnread",
  ],
  ["A-03 decisão sem evento conta como concluída", K, 'saved || input.kind === "incident"', "true"],
  [
    "A-04 lista incompleta passa por completa",
    K,
    "!incidents || !decisions.available",
    "!incidents",
  ],
  ["A-05 pendente aparece como assumida", K, '.filter((d) => d.status === "assumed")', ""],
  ["A-06 falha de leitura vira lista vazia", S, "? null : data.map(view)", "? [] : data.map(view)"],
  ["A-07 evento de outro tipo conclui", S, '.eq("event_type", CASE_CONCLUDED_EVENT)', ""],
  ["A-08 evento de ocorrência conclui decisão", S, '.eq("entity_type", CASE_ENTITY.decision)', ""],
  [
    "A-09 a assumida posterior some junto",
    S,
    "?? -Infinity) >= at(r)));\n    }\n    const out",
    "?? -Infinity) > 0));\n    }\n    const out",
  ],
  [
    "A-10 a anterior do mesmo tipo reaparece",
    S,
    "?? -Infinity) >= at(r)));\n    }\n    const out",
    "?? -Infinity) === at(r)));\n    }\n    const out",
  ],
  ["A-11 erro do cliente não é percebido", E, "return !error;", "return true;"],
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
    const r = spawnSync(
      "npx",
      ["vitest", "run", "src/lib/guest-ai-incidents/__tests__/m7517-concluir.test.ts"],
      { encoding: "utf8", timeout: 120000 },
    );
    if (r.status === 0) survived++;
    console.log(`${name}: ${r.status !== 0 ? "morto" : "SOBREVIVEU"}`);
  } finally {
    writeFileSync(file, orig);
  }
}
console.log(survived ? `${survived} vivos` : `${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
