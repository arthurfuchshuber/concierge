// M7.5.42: cada critério da evidência de evento tem um mutante que o teste precisa matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const FILE = "src/lib/city-news-official.ts";
const FN = "src/lib/city-news.functions.ts";
const orig = { [FILE]: readFileSync(FILE, "utf8"), [FN]: readFileSync(FN, "utf8") };
const M = [
  [FILE, "data: exigida", 'if (!startDate && !endDate) return { ok: false, reason: "sem_data" };', ""],
  [FILE, "local: exigido", 'if (!venue) return { ok: false, reason: "sem_local" };', ""],
  [FILE, "cidade ausente", 'if (!city) return { ok: false, reason: "cidade_ausente" };', ""],
  [FILE, "cidade diferente", 'if (city !== cityCore(cityLabel)) return', 'if (false) return'],
  [FILE, "cidade sem normalizar acento", '.replace(/[\\u0300-\\u036f]/g, "")', ""],
  [FILE, "fonte oficial", '.includes(str(x.sourceKind))', '.includes(str(x.sourceKind)) || true'],
  [FILE, "imprensa entra", '["organizador", "local", "bilheteria", "prefeitura"]', '["organizador", "local", "bilheteria", "prefeitura", "imprensa"]'],
  [FILE, "rede social entra", '["organizador", "local", "bilheteria", "prefeitura"]', '["organizador", "local", "bilheteria", "prefeitura", "rede_social"]'],
  [FILE, "trecho exigido", 'if (snippet.length < SNIPPET_MIN_CHARS) return { ok: false, reason: "sem_trecho" };', ""],
  [FILE, "trecho existe na página", 'if (!pageN.includes(snippet)) return { ok: false, reason: "trecho_inexistente" };', ""],
  [FILE, "categoria: só evento", '|| it.hasSchedule === true || !!it.startDate || !!it.endDate', ""],
  [FILE, "programação sem categoria", 'it.hasSchedule === true ||', ""],
  [FILE, "dia no trecho", 'if (!new RegExp(', 'if (false && !new RegExp('],
  [FILE, "dia isolado", '(?<!\\\\d)0?${day}(?!\\\\d)', '0?${day}'],
  [FILE, "local na página", 'if (!pageN.includes(compare(venue)))', 'if (false)'],
  [FILE, "markdown fora", '.replace(/[*_`~]+/g, "")', ''],
  [FILE, "link mantém texto", '.replace(/!?\\[([^\\]]*)\\]\\([^)]*\\)/g, "$1")', ''],
  [FILE, "sufixo da cidade", 'split(/\\s+-\\s+|[,/]/)[0]', 'split(/\\s+-\\s+|[,/]/)'],
  [FILE, "cidade por contém", 'if (city !== cityCore(cityLabel))', 'if (!city.includes(cityCore(cityLabel)))'],
  [FN, "log por motivo", 'console.info("[city-news] itens com data descartados', 'void ("[city-news] itens com data descartados'],
  [FN, "item sem confirmação mantido", 'verified.has(i))', 'verified.has(i) || true)'],
  [FN, "sem chave mantém itens com data", 'if (!key) return clean(items.filter((it) => !needsEventVerification(it)));', 'if (!key) return clean(items);'],
  [FN, "marca de curadoria vaza", 'const clean = (list: NewsItem[]): NewsItem[] => list.map(({ hasSchedule: _h, ...rest }) => rest);', 'const clean = (list: NewsItem[]): NewsItem[] => list;'],
  [FN, "venue da página ignorado", 'items[i].venue = evidence.venue;', ''],
];
let killed = 0;
for (const [f, name, from, to] of M) {
  if (!orig[f].includes(from)) { console.log(`INVÁLIDO ${name}`); continue; }
  writeFileSync(f, orig[f].replace(from, to));
  const r = spawnSync("npx", ["vitest", "run", "src/lib/__tests__/m7542-evento-oficial.test.ts"], { encoding: "utf8" });
  writeFileSync(f, orig[f]);
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
