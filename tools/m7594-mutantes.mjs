// M7.5.94: cada condição da retomada única depois da pausa tem um mutante que o teste precisa matar.
// Uso: node tools/m7594-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const P = "src/lib/post-pause-sweep.server.ts";
const D = "src/lib/dead-turn-resume.server.ts";
const R = "src/routes/api/public/cron.retomada-pausa.ts";
const TESTS = [
  "src/lib/__tests__/m7568-turno-morto.test.ts",
  "src/lib/__tests__/m7523-retomada-ao-devolver.test.ts",
  "src/lib/__tests__/public-surface-security.test.ts",
];
const M = [
  [
    P,
    "varredura não espera a reserva",
    'if (typeof attempt === "string") continue;',
    'if (attempt === "exhausted") continue;',
  ],
  [
    P,
    "outro reservou e dispara assim mesmo",
    '(await claimPauseAttempt(db, c, key, attempt, "sweep")) === "inserted"',
    '(await claimPauseAttempt(db, c, key, attempt, "sweep")) !== "failed"',
  ],
  [
    P,
    "não gravou e dispara assim mesmo",
    '(await claimPauseAttempt(db, c, key, attempt, "sweep")) === "inserted"',
    '(await claimPauseAttempt(db, c, key, attempt, "sweep")) !== "exists"',
  ],
  [P, "falha antes da reserva não conta", "if (!claimed) await claim();", ""],
  [
    P,
    "sem prazo",
    "if (!over && nowMs - since < leases[Math.min(used, leases.length - 1)]!)",
    "if (false)",
  ],
  [P, "geração encerrada não libera a vez", "if (!over && nowMs", "if (nowMs"],
  [
    P,
    "geração em curso libera a vez",
    'g.state !== "generating" && (ms(g.created_at) ?? -Infinity) >= since',
    "(ms(g.created_at) ?? -Infinity) >= since",
  ],
  [P, "geração anterior libera a vez", "(ms(g.created_at) ?? -Infinity) >= since", "true"],
  [P, "sem recuo", "2 * NO_GENERATION_MIN_MS, ", "NO_GENERATION_MIN_MS, "],
  [P, "sem limite", 'used + 1 : "exhausted"', "used + 1 : 0"],
  [
    P,
    "leitura que falha vale como livre",
    'if (error || !Array.isArray(data)) throw new Error("attempts_read_failed");',
    "if (!Array.isArray(data)) return [null, null, null];",
  ],
  [
    P,
    "chave sem o fim da pausa",
    "`${k.messageId}:${k.endsAt}:${n + 1}`",
    "`${k.messageId}:${n + 1}`",
  ],
  [
    P,
    "a equipe espera o recuo da varredura",
    "generations, nowMs, [NO_GENERATION_MIN_MS])",
    "generations, nowMs)",
  ],
  [
    P,
    "devolver ignora o turno vivo",
    'if (attempt === "wait") return false;',
    'if (attempt === "wait") return true;',
  ],
  [
    P,
    "esgotou e a ordem da equipe não vale",
    'return attempt === "exhausted" || ',
    'return attempt !== "exhausted" && ',
  ],
  [
    P,
    "não gravou e a ordem da equipe não vale",
    '"release")) !== "exists"',
    '"release")) === "inserted"',
  ],
  [
    P,
    "devolver sem conferir a reserva",
    "discardBefore: new Date(nowMs).toISOString() }, deps, claim)",
    "discardBefore: new Date(nowMs).toISOString() }, deps)",
  ],
  [D, "esgotou em silêncio", "return i.pauseAttemptsOver ? ", "return false ? "],
  [D, "avisa antes de esgotar", ' === "exhausted";', ' !== "wait";'],
  [D, "motivo trocado", "plan.pauseFailed\n", "false\n"],
  [R, "roda sem segredo", "if (!verifyCronSecret(request)) ", "if (false) "],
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
