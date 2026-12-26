// M7.5.54, etapa 1: cada recorte da situação do imóvel tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const PURE = "src/lib/property-live-state.ts";
const LOAD = "src/lib/property-live-state.server.ts";
const TOOL = "src/lib/assistant/tools.server.ts";
const CTX = "src/lib/guest-ai/context/builder.server.ts";
const PROMPT = "src/lib/guest-ai/system-prompt.ts";
const TEST = "src/lib/guest-ai/__tests__/m7554-situacao-do-imovel.test.ts";
const M = [
  [PURE, "ignora a véspera", "addDays(i.entryDay, -1)", "i.entryDay"],
  [PURE, "vale depois da saída", "(!isDay(i.exitDay) || i.today <= i.exitDay)", "true"],
  [PURE, "ocupação que atravessa a entrada", " || before.some((o) => o.checkout! > i.entryDay)", ""],
  [PURE, "duas saídas no mesmo dia", "before.filter((o) => o.checkout === last.checkout).length > 1 || ", ""],
  [PURE, "bloqueio vira estadia", ' || last.status !== "confirmed"', ""],
  [PURE, "giro ainda por vir vira pronto", 'if (last.checkout! > today) return { preparation: "preparo_previsto", readySince: null };', ""],
  [PURE, "cartão em dobro", "if (cards.length > 1) return unknown;", ""],
  [PURE, "saída esquecida vira 'não liberado'", 'last.checkout === today ? { preparation: "aguardando_liberacao", readySince: null } : unknown', '({ preparation: "aguardando_liberacao", readySince: null } as const)'],
  [PURE, "limpeza dispensada vira pronto", "if (!card.cleaningType) return unknown;", ""],
  [PURE, "conclusão no futuro", " || done > Date.parse(i.nowIso)", ""],
  [PURE, "limpeza avulsa antiga conta", "d >= last.checkout! && ", ""],
  [PURE, "limpeza avulsa futura conta", " && d <= i.entryDay)", ")"],
  [PURE, "reparo antigo conta", "created >= recentFrom || ", "true || "],
  [PURE, "prazo vencido conta", "m.dueDate >= today && ", ""],
  [PURE, "entrada registrada mantém o preparo", "...s, preparation: null, readySince: null", "...s"],
  [LOAD, "leitura cortada passa", " || data.length >= LIVE_STATE_ROW_LIMIT", ""],
  [LOAD, "erro de leitura vira vazio", "if (error || !Array.isArray(data)", "if (error) return []; if (!Array.isArray(data)"],
  [LOAD, "cancelada conta", '.in("status", ["confirmed", "blocked"])', ""],
  [LOAD, "outro imóvel conta", 's["property_id"] === i.propertyId && ', ""],
  [LOAD, "limpeza avulsa de outro imóvel", 'manual.filter((m) => m["property_id"] === i.propertyId)', "manual"],
  [CTX, "falha some em vez de 'sem registro'", "read = NO_LIVE_RECORD;", "read = null;"],
  [TOOL, "painel lê quem já entrou", 'r.status !== "done" && ', ""],
  [PURE, "título do reparo vai ao hóspede", '({ ...m, title: "ha_reparo_pendente" })', "m"],
  [PROMPT, "promete aviso", " nem garantir aviso", ""],
  [PROMPT, "volta a tratar sozinha", "abrir exceção a eles é decisão da equipe", "vale o horário oficial"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (!orig.includes(from)) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(
    file,
    orig.replace(from, () => to),
  );
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", TEST], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
