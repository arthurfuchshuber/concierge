#!/usr/bin/env node
// GOV-MIGRATIONS-01.4 (manifesto v2): gera, DOS ARQUIVOS versionados, as pós-condições de funções e gatilhos das migrations
// indicadas. Offline e determinístico: só lê arquivos do repositório; não abre conexão nem escreve arquivo (imprime JSON).
// O resultado é revisado por pessoa antes de entrar em paridade-manifesto.json. Corpo = md5 SEM normalizar do texto entre os
// delimitadores de dólar; "bodyMd5FormatOnly" = md5 do mesmo corpo sem comentários de linha, só para classificar a diferença
// de formatação como classe própria (nunca como igual).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

const md5 = (s) => createHash("md5").update(s).digest("hex");

export function semComentariosDeLinha(corpo) {
  return corpo
    .split("\n")
    .filter((l) => !/^\s*--/.test(l))
    .map((l) => l.replace(/\s+--[^'\n]*$/, ""))
    .join("\n");
}

// Dono esperado das funções do schema público (papel do editor SQL e das migrations). Divergência vira "diverge", nunca "igual".
export const DONO_ESPERADO = "postgres";

const VOLATILIDADE = { volatile: "v", stable: "s", immutable: "i" };

/** Assinatura como o catálogo devolve: sem os valores padrão dos parâmetros. */
export function assinatura(args) {
  return args.replace(/\s+/g, " ").trim().replace(/\s+default\s+[^,]+/gi, "").trim();
}

const PAPEIS = { public: "PUBLIC", anon: "anon", authenticated: "authenticated" };

/** Papéis públicos que o arquivo impede de executar a função: citados num REVOKE e sem GRANT no mesmo arquivo. */
export function papeisSemExecucao(sql, nome) {
  const citados = (verbo, liga) => {
    const re = new RegExp(`\\b${verbo}\\s+(?:all|execute)\\s+on\\s+function\\s+public\\.${nome}\\s*\\([^)]*\\)\\s+${liga}\\s+([\\w\\s,]+)`, "gi");
    return new Set([...sql.matchAll(re)].flatMap((m) => m[1].toLowerCase().split(/[\s,]+/)));
  };
  const revoga = citados("revoke", "from");
  const concede = citados("grant", "to");
  return Object.keys(PAPEIS).filter((r) => revoga.has(r) && !concede.has(r)).map((r) => PAPEIS[r]);
}

/** Funções public.* criadas no arquivo (inclui as embutidas em EXECUTE $registro$...$registro$). */
export function funcoesDoArquivo(sql) {
  const out = [];
  const re = /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([^)]*)\)([\s\S]*?)\bas\s+(\$\w*\$)([\s\S]*?)\4/gi;
  let m;
  while ((m = re.exec(sql))) {
    const [, nome, args, cabecalho, , corpo] = m;
    const ret = /returns\s+(?:setof\s+)?([\w. ]+?)(?:\s+(?:language|security|stable|immutable|volatile|set)\b|\s*$)/i.exec(cabecalho);
    const vol = /\b(stable|immutable|volatile)\b/i.exec(cabecalho);
    const sp = /set\s+search_path\s*(?:=|to)\s*([^\n]+?)(?:\s+(?:as|language|security)\b|\s*$)/i.exec(cabecalho);
    out.push({
      nome,
      args: assinatura(args),
      // "returns table (...)" aparece no catálogo como "record".
      retorno: /returns\s+table\s*\(/i.test(cabecalho) ? "record" : ret ? ret[1].trim().toLowerCase() : null,
      securityDefiner: /security\s+definer/i.test(cabecalho),
      volatilidade: VOLATILIDADE[(vol ? vol[1] : "volatile").toLowerCase()],
      searchPath: sp ? sp[1].replace(/['"]/g, "").trim() : null,
      md5: md5(corpo),
      md5SemComentarios: md5(semComentariosDeLinha(corpo)),
      // registro-4-versoes.mjs usa este campo; o texto que ele gera não pode mudar.
      revogaExecute: new RegExp(`revoke\\s+(?:all|execute)\\s+on\\s+function\\s+public\\.${nome}\\b`, "i").test(sql),
      semExecucao: papeisSemExecucao(sql, nome),
    });
  }
  return out;
}

/** Gatilhos criados no arquivo: nome, tabela e função. */
export function gatilhosDoArquivo(sql) {
  const out = [];
  const re = /create\s+trigger\s+(\w+)\s+([\s\S]*?)\bon\s+public\.(\w+)([\s\S]*?)execute\s+(?:function|procedure)\s+(?:public\.)?(\w+)\s*\(/gi;
  let m;
  while ((m = re.exec(sql))) out.push({ nome: m[1], tabela: m[3], funcao: m[5] });
  return out;
}

/** Postcondições de uma migration, a partir do arquivo. */
export function posCondicoes(sql) {
  const pcs = [];
  for (const f of funcoesDoArquivo(sql)) {
    const pc = { kind: "function", name: f.nome, owner: DONO_ESPERADO, args: f.args, bodyMd5In: [f.md5], returnType: f.retorno, securityDefiner: f.securityDefiner, volatility: f.volatilidade };
    if (f.md5SemComentarios !== f.md5) pc.bodyMd5FormatOnly = [f.md5SemComentarios];
    if (f.searchPath) pc.searchPath = f.searchPath;
    if (f.semExecucao.length > 0) pc.executeDeniedTo = f.semExecucao;
    pcs.push(pc);
  }
  for (const t of gatilhosDoArquivo(sql)) pcs.push({ kind: "trigger", table: `public.${t.tabela}`, name: t.nome, function: t.funcao, enabled: "O" });
  return pcs;
}

export function gerar(versoes, dir = "supabase/migrations") {
  const arquivos = readdirSync(dir).filter((f) => f.endsWith(".sql"));
  const todas = [...versoes].sort().map((versao) => {
    const arq = arquivos.find((f) => f.startsWith(`${versao}_`));
    if (!arq) throw new Error(`arquivo da versão ${versao} não encontrado`);
    return { version: versao, postconditions: posCondicoes(readFileSync(`${dir}/${arq}`, "utf8")) };
  });
  // Função redefinida por migration POSTERIOR: só a última versão responde pelo corpo (o banco tem o corpo final).
  const ultima = new Map();
  for (const e of todas) for (const pc of e.postconditions) if (pc.kind === "function") ultima.set(`${pc.name}(${pc.args})`, e.version);
  return todas.map((e) => ({
    ...e,
    postconditions: e.postconditions.filter((pc) => pc.kind !== "function" || ultima.get(`${pc.name}(${pc.args})`) === e.version),
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const versoes = process.argv.slice(2);
  if (versoes.length === 0) { console.error("uso: gerar-manifesto-v2.mjs <versão>..."); process.exit(2); }
  console.log(JSON.stringify(gerar(versoes), null, 2));
}
