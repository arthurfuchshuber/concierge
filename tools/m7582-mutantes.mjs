// M7.5.82: cada recorte da leitura do anúncio de uma opção tem um mutante que o teste precisa matar.
// Uso: node tools/m7582-mutantes.mjs [parte do nome]
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const D = "src/lib/guest-ai/data/offered-listing.server.ts";
const P = "src/lib/guest-ai/offered-listing.ts";
const L = "src/lib/guest-ai/tools/listing-read.ts";
const X = "src/lib/guest-ai/tools/executor.ts";
const G = "src/lib/guest-ai/turn/generate.server.ts";
const TEST = "src/lib/guest-ai/__tests__/m7582-ler-anuncio.test.ts";
/** O fio entre o calendário e a leitura só existe no turno montado. */
const ASSEMBLY = "src/lib/guest-ai/__tests__/m7543-montagem-real.test.ts";
const M = [
  [D, "link sem oferta", "if (!o.offeredNow && !(await sentByAi(db, turn.conversationId, listingId))) return null;", ""],
  [D, "outra conversa", '.eq("conversation_id", conversationId)', ""],
  [D, "link da pessoa", '    .eq("sender_type", "ai")\n', "", 'm["sender_type"] === "ai" && ', ""],
  [D, "nota interna", 'm["is_internal_note"] !== true && ', ""],
  [D, "na fila", 'm["delivery_status"] !== "queued" && ', ""],
  [D, "falha de entrega", '!== "failed" && link', '!== "x" && link'],
  [D, "número parecido", "(?!\\\\d)", ""],
  [D, "pausado", '.is("sync_paused_at", null)', ""],
  [D, "fora do ar", '.is("not_found_at", null)', ""],
  [D, "outra conta", '      .eq("owner_id", turn.tenantId)\n', "", 'p["owner_id"] === turn.tenantId && ', "", "fetchUnitCleaner(db, id, turn.tenantId)", 'fetchUnitCleaner(db, id, str(unit["owner_id"]))'],
  [D, "arquivado", '      .is("archived_at", null)\n', "", ' && !p["archived_at"]', ""],
  [D, "outra cidade", " && city && cityOf(p) === city", ""],
  [D, "cidade desconhecida", " && city && cityOf(p)", " && cityOf(p)"],
  [D, "próprio imóvel", 'r["property_id"] !== turn.propertyId && ', ""],
  [D, "imóvel vazio no filtro", ".filter(Boolean)", ""],
  [G, "opção do calendário não autoriza", "if (listingId) offeredNow.add(listingId);", ""],
  [G, "qualquer link autoriza", "offeredNow: offeredNow.has(id)", "offeredNow: true"],
  [P, "preço", "!PRICE.test(line) &&", ""],
  [P, "número solto", '(field === "estrutura" || !LOOSE_NUMBER.test(line)) &&', ""],
  [P, "ano de construção some", 'field === "estrutura" || !LOOSE', "!LOOSE"],
  [P, "dado pessoal", "!PERSONAL.test(line) &&", ""],
  [P, "endereço", "!(street && ` ${lineKey(line)} `.includes(` ${street} `)) &&", ""],
  [P, "segredo", 'SECRET_SCRUBBER.scan(line).status === "safe" &&', ""],
  [P, "valor cadastrado", " &&\n    input.clean(line) === line", ""],
  [P, "modo de entrada", "ENTRY_LINE.test(p) || ", ""],
  [P, "seção de instruções", "if (entry || ", "if ("],
  [P, "seção não termina", "entry = ENTRY_HEADING", "entry ||= ENTRY_HEADING"],
  [L, "corte calado", "...(cut ?", "...(false ?"],
  [L, "sem teto", "JSON.stringify(r).length <= max", "true"],
  [L, "teto do executor", "resultMaxChars: LISTING_READ_MAX_CHARS,", ""],
  [X, "leitura autoriza a si mesma", 'if (call.name === "query_portfolio") for', "for"],
  [X, "identidade sem prova", 'name !== "query_portfolio" && name !== "read_listing"', 'name !== "query_portfolio"'],
];
let killed = 0;
const RUN = M.filter((m) => m[1].includes(process.argv[2] ?? ""));
for (const [file, name, ...swaps] of RUN) {
  const orig = readFileSync(file, "utf8");
  let next = orig;
  let valid = true;
  for (let i = 0; i < swaps.length; i += 2) {
    if (next.split(swaps[i]).length !== 2) valid = false;
    next = next.replace(swaps[i], () => swaps[i + 1]);
  }
  if (!valid) {
    console.log(`INVÁLIDO ${name}`);
    continue;
  }
  writeFileSync(file, next);
  let r;
  try {
    r = spawnSync("npx", ["vitest", "run", ...(file === G ? [ASSEMBLY, "-t", "M7.5.82"] : [TEST])], { encoding: "utf8" });
  } finally {
    writeFileSync(file, orig);
  }
  if (r.status !== 0) killed += 1;
  console.log(`${r.status !== 0 ? "morto" : "VIVO "} ${name}`);
}
console.log(`${killed}/${RUN.length} mortos`);
process.exit(killed === RUN.length ? 0 : 1);
