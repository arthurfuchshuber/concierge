// M7.5.36 2A: cada garantia do parecer tem um mutante que os testes precisam matar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const W = "src/lib/guest-ai/tools/web-search.ts";
const X = "src/lib/guest-ai/tools/executor.ts";
const G = "src/lib/guest-ai/turn/generator.server.ts";
const R = "src/lib/guest-ai-tool-use.server.ts";
const S = "src/lib/guest-ai/system-prompt.ts";
const C = "src/lib/guest-ai/composer.ts";
const GEN = "src/lib/guest-ai/turn/generate.server.ts";
const TESTS = [
  "src/lib/__tests__/m7536-2a-bateria.test.ts",
  "src/lib/guest-ai/tools/__tests__/frente2-ferramentas.test.ts",
  "src/lib/guest-ai/tools/__tests__/m7536-busca-com-tempo.test.ts",
  "src/lib/guest-ai/tools/__tests__/m7536-2a-grounding.test.ts",
  "src/lib/__tests__/m7536-2a-registro-consultas.test.ts",
  "src/lib/guest-ai/__tests__/m7536-investigar-antes-de-transferir.test.ts",
  "src/lib/guest-ai/__tests__/guide-maps-events.test.ts",
  "src/lib/guest-ai/__tests__/turn-generate.test.ts",
];
const files = [W, X, G, R, S, C, GEN];
const orig = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
const M = [
  [W, "recusada sem estado", 'estado: "recusada", motivo: refusal }', 'motivo: refusal }'],
  [W, "falha sem estado", 'if (!res.ok) return { ok: false, erro: "indisponivel", estado: "falhou" };', 'if (!res.ok) return { ok: false, erro: "indisponivel" };'],
  [W, "sem quantidade", "      quantidade: resultados.length,\n", ""],
  [W, "resumo vira página lida", 'profundidade: "resumo",', 'profundidade: "pagina",'],
  [W, "vazio vira erro", "  return out;\n}", "  return out.length ? out : null;\n}"],
  [W, "descrição manda dizer que não encontrou", "Quantidade zero não prova que o fato não existe", "Sem resultado útil, diga que não encontrou informação confiável"],
  [X, "timeout sem estado", 'estado: inResult.erro === "argumentos_invalidos" ? "recusada" : "falhou"', 'estado: "ok" as never'],
  [G, "registro nunca chamado", "deps.onToolUse(o);", ""],
  [G, "registro que lança derruba o turno", "/* silent — o registro da consulta nunca derruba o turno */", "throw new Error('x');"],
  [R, "portfólio entra no registro", '  "calculate_property_distance",\n]);', '  "calculate_property_distance",\n  "query_portfolio",\n]);'],
  [R, "retorno sem corte", "result: sanitizeResult(i.result, terms).slice(0, TOOL_RESULT_RECORD_CHARS),", "result: sanitizeResult(i.result, terms),"],
  [R, "registro lança", "  } catch {\n    // sem registro: a resposta ao hóspede segue\n  }", "  } catch (e) {\n    throw e;\n  }"],
  [S, "frase antiga do roteiro volta", "busca que falhou ou foi recusada não diz nada sobre ele", "sem afirmar que pesquisou"],
  [S, "roteiro sem limite da confirmação", "explique com naturalidade até onde conseguiu confirmar", "siga com o que sabe"],
  [C, "notícia sem indício", 'natureza: "indicio",', ""],
  [R, "recusada grava a consulta", 'args: refused ? OMITTED : sanitizeArgs(i.args, terms),', "args: i.args,"],
  [R, "argumento sem crivo", "args: refused ? OMITTED : sanitizeArgs(i.args, terms),", "args: refused ? OMITTED : i.args,"],
  [R, "retorno sem crivo", "result: sanitizeResult(i.result, terms).slice(0, TOOL_RESULT_RECORD_CHARS),", "result: i.result.slice(0, TOOL_RESULT_RECORD_CHARS),"],
  [R, "termo privado passa", "return terms.some((t) => {", "return false && terms.some((t) => {"],
  [R, "endereço sem crivo", "sources: sanitizeSources(i.sources ?? [], terms),", "sources: [...(i.sources ?? [])],"],
  [W, "endereço com consulta e fragmento", "return `${u.protocol}//${u.host}${u.pathname}`.slice(0, 300);", "return url.slice(0, 300);"],
  [X, "endereços vão ao modelo", "inResult = rest as ToolResult;", "inResult = rawResult;"],
  [G, "consulta só observada na entrega", "        if (deps.onToolUse) {\n          for (const o of outcomes) {", "        if (false) {\n          for (const o of outcomes) {"],
  [G, "entregue sempre verdadeiro", "if (delivered && deps.onToolDelivered) {", "if (deps.onToolDelivered) {"],
  [S, "roteiro manda dizer que não tem informação", "Evento que não está no bloco também se pesquisa", "Fora dele, diga que não tem informação"],
  [S, "roteiro sem fonte oficial para afirmar", "quando o organizador, o local ou o órgão oficial os confirmar", "quando houver notícia"],
  [GEN, "consultas não gravadas no turno", "toolUseWriter && toolUses.length > 0\n        ?", "false\n        ?"],
];
let killed = 0;
for (const [f, name, from, to] of M) {
  if (!orig[f].includes(from)) { console.log(`INVÁLIDO ${name}`); continue; }
  writeFileSync(f, orig[f].replace(from, to));
  const r = spawnSync("npx", ["vitest", "run", ...TESTS], { encoding: "utf8", timeout: 240000 });
  writeFileSync(f, orig[f]);
  const dead = r.status !== 0;
  if (dead) killed++;
  console.log(`${dead ? "morto" : "SOBREVIVEU"} ${name}`);
}
console.log(`${killed}/${M.length} mortos`);
process.exit(killed === M.length ? 0 : 1);
