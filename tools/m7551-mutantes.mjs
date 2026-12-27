// M7.5.51: cada recorte do "mesmo local" tem um mutante que o teste precisa matar.
// Uso: node tools/m7551-mutantes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const P = "src/lib/guest-ai/same-place.ts";
const S = "src/lib/guest-ai/data/same-place.server.ts";
const T = "src/lib/assistant/tools-readonly.server.ts";
const B = "src/lib/guest-ai/context/builder.server.ts";
const TEST = "src/lib/guest-ai/__tests__/m7551-mesmo-local.test.ts";
const M = [
  [P, "campo herdado do objeto", "Object.hasOwn(FIELD_OF_KEY, key) ?", "key in FIELD_OF_KEY ?"],
  [P, "preço passa", "!PRICE.test(line) && ", ""],
  [P, "número solto passa", '(field === "estrutura" || !LOOSE_NUMBER.test(line)) && ', ""],
  [P, "ano de construção some", 'field === "estrutura" || !LOOSE', "!LOOSE"],
  [P, "dado pessoal passa", "!PERSONAL.test(line) && ", ""],
  [P, "segredo passa", ' && SECRET_SCRUBBER.scan(line).status === "safe"', ""],
  [P, "seção reservada passa", "if (reserved || ", "if ("],
  [P, "seção reservada não termina", "reserved = isReservedHeading", "reserved ||= isReservedHeading"],
  [P, "regra por outro campo", "rules.has(lineKey(line)) || ", ""],
  [P, "método de entrada passa", 'if (field === "estrutura" &&', "if (false &&"],
  [P, "igual descartado como repetido", "if (!mayCross(text, field)) return;", "if (own.has(key) || !mayCross(text, field)) return;"],
  [P, "igual sem marca", "own.has(key) ? { shared: true as const } : {}", "{}"],
  [P, "lista das iguais some", "same.length ?", "false ?"],
  [P, "frase com dois-pontos some", "if (isBareHeading(line)) continue;", "continue;"],
  [P, "título vira frase", "if (isBareHeading(line)) continue;", ""],
  [P, "igual não sai primeiro", "Number(!!a.shared) - Number(!!b.shared) || ", ""],
  [P, "origem perdida", "prior.from.push(u.name)", "void 0"],
  [P, "acesso ensinado passa", "LEARNING_STAYS.has(l.category) || ", ""],
  [P, "equipamento sem reserva", "!o.reserved && ", "false && "],
  [P, "sem teto", "<= SAME_PLACE_MAX_CHARS", "<= Infinity"],
  [P, "ordem do banco", ".sort((a, b) => a.id.localeCompare(b.id))", ""],
  [P, "descrição não sai primeiro", " || ORDER.indexOf(a.field) - ORDER.indexOf(b.field)", ""],
  [P, "omissão escondida", "p.omitted ?", "false ?"],
  [P, "bloco não informado", "...(blocks.length ?", "...(false ?"],
  [S, "aprendizado não aprovado", '.eq("status", "approved")', ""],
  [S, "anúncio antigo", '.order("synced_at", { ascending: false })', '.order("synced_at", { ascending: true })'],
  [S, "falha vira vazio", 'return { status: "unavailable" };\n    const partial', 'return { status: "none" };\n    const partial'],
  [S, "quebra vira vazio", '} catch {\n    return { status: "unavailable" };', '} catch {\n    return { status: "none" };'],
  [S, "pergunta interna passa", "audience.get(`faq:${text(f[\"id\"])}`) ?? ", ""],
  [S, "campo interno passa", 'e["custom_audience"] === "P" && ', ""],
  [S, "credencial marcada pública passa", ' && !text(e["field_key"]).startsWith(CREDENTIAL_ENTRY_PREFIX)', ""],
  [S, "campo do sistema passa", 'text(e["field_key"]).startsWith("custom:") && ', ""],
  [S, "resposta de acesso passa", ' && faqAudience(`${label}\\n${value}`) === "P"', ""],
  [S, "título de regra passa", " && !isReservedHeading(label)", ""],
  [S, "teto sem aviso", ">= SAME_PLACE_LIMITS[k]", "> SAME_PLACE_LIMITS[k]"],
  [S, "parcial vazio vira não há", 'partial ? "unavailable" : "none"', '"none"'],
  [P, "leitura parcial escondida", "p.partial ?", "false ?"],
  [T, "outra conta no painel", ".filter((r) => r.owner_id === self.owner_id)", ""],
  [T, "arquivado no painel", '.is("archived_at", null).limit(501)', ".limit(501)"],
  [T, "imóvel fora do alcance", '.in("id", [...visibleIds])', ""],
  [B, "falha sem incerteza", 'if (samePlace.status === "unavailable")', "if (false)"],
];
let killed = 0;
for (const [file, name, from, to] of M) {
  const orig = readFileSync(file, "utf8");
  if (orig.split(from).length !== 2) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, orig.replace(from, () => to));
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
