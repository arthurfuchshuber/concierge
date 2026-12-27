// M7.5.43: solta um fio de cada vez entre o recurso e o turno; o teste com a montagem real precisa perceber.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const GEN = "src/lib/guest-ai/turn/generate.server.ts";
const CTX = "src/lib/guest-ai/context/builder.server.ts";
const SLOT = "src/lib/guest-ai/slot.server.ts";
const EXEC = "src/lib/guest-ai/ops/executor.server.ts";
const WEB = "src/lib/guest-ai/tools/web-search.ts";
const RUN = "src/lib/assistant-run.server.ts";
const TOOLS = "src/lib/assistant/tools.server.ts";
const DOSSIE = "src/lib/assistant/tools-readonly.server.ts";
const GUEST = "src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts";
const PANEL = "src/lib/assistant/__tests__/m7543-montagem-real-painel.test.ts";
/** Troca o padrão de produção de `deps.<nome>` por nada, sem tirar o texto que a contagem de ligações confere. */
const off = (name, by) => [GEN, name, `deps.${name} ?? (deps.${by} ? null :`, `deps.${name} ?? (deps.${by} ? null : true ? null :`];
const M = [
  ...["recordStage", "recordTrace", "recordToolUse", "regionalUse"].map((n) => off(n, "store")),
  ...["deferredMaintenance", "entryReread", "entryAccessEvent", "accessSetup", "presenceShadow", "opsNoAdvance"].map((n) => off(n, "ops")),
  [GEN, "espera da entrada desfeita", "(async (t) => (deps.ops ? undefined :", "(async (t) => (deps.ops ? undefined : t ? undefined :"],
  [GEN, "conferência por valor cadastrado", "if (ports.loadRegisteredValueGuard && !registered)", "if (false as boolean)"],
  [EXEC, "entrada em espera da limpeza", "holdEntry: true", "holdEntry: false"],
  [WEB, "reconsulta com atualizar", "...(args.atualizar ? { fresh: true } : {})", "...{}"],
  [SLOT, "motivo da recusa da saída tardia", "decisionReason = open.reason ?? null;", ""],
  [CTX, "mesmo local", 'samePlace.status === "available" ? samePlace.place : null', "null"],
  [CTX, "situação do imóvel", "...(propertyLiveState ? { propertyLiveState } : {})", "...{}"],
  [CTX, "cuidado da casa", "    careFacts,\n", "    careFacts: null,\n"],
  [CTX, "instrução de entrada", "...(entryInstruction ? { entryInstruction } : {})", "...{}"],
  [SLOT, "aviso da pergunta com botões", "await (deps.notifyDecision ??", "await ((async () => undefined) ?? deps.notifyDecision ??"],
  [RUN, "documentação no turno do painel", "knowledge: renderSystemDocs(knowledge.docs)", 'knowledge: ""'],
  [RUN, "roteador do painel", "...(router ? { router } : {})", "...{}"],
  [RUN, "registro de quem viu a senha", 'action: "assistant_credentials_viewed"', 'action: "outra" as never'],
  [TOOLS, "situação do imóvel na agenda", "return loadPropertyLiveStates(db, items, new Date().toISOString());", "return new Map<string, never>();"],
  [DOSSIE, "mesmo local no dossiê", "{ ...out, ...(await samePlaceFor(db, id, ctx.propertyIds)) }", "{ ...out }"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, orig.replace(from, () => to));
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", [RUN, TOOLS, DOSSIE].includes(file) ? PANEL : GUEST], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
