#!/usr/bin/env node
// GOV-MIGRATIONS-01.4: paridade contínua entre o repositório e uma FOTOGRAFIA do catálogo de produção.
// SOMENTE DIAGNÓSTICO e OFFLINE: não abre conexão, não aplica SQL, não registra migration, não corrige objeto e não
// escreve arquivo. A fotografia é um JSON produzido pela consulta de catálogo (só leitura) que o titular executa e cola.
//
// Estados (um por migration do manifesto):
//   ausente            arquivo canônico ou objeto/pós-condição necessária não encontrado (o detalhe diz qual)
//   nao_aplicada       arquivo presente, sem registro e sem NENHUM objeto/pós-condição esperado
//   aplicada_sem_registro  sem registro, mas todas as pós-condições conferem (inferência de estado, não prova histórica)
//   drift              com registro, mas o estado efetivo diverge (inclui parcial)
//   inconclusivo       evidência insuficiente, ambígua ou seção da fotografia incompleta
//   consistente        arquivo, registro e estado efetivo coerentes
// ATENÇÃO: definitionContains verifica TRECHOS obrigatórios da definição, não equivalência semântica completa. Objetos de
// origem Drizzle congelada (manifest.objects) são classificados à parte e NÃO provam a aplicação de nenhuma migration Supabase.
// Uma migration registrada sem arquivo canônico aparece como "ausente" (nunca some do relatório).
//
// Uso: node tools/migrations/paridade.mjs <manifesto.json> <fotografia.json> [diretorio-migrations]
import { readFileSync, readdirSync } from "node:fs";

export const ESTADOS = ["ausente", "nao_aplicada", "aplicada_sem_registro", "drift", "inconclusivo", "consistente"];

const SECOES = { function: "functions", trigger: "triggers", constraint: "constraints", index: "indexes", no_privilege: "privileges", policy: "policies", policy_absent: "policies" };

function norm(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

// pg_get_function_identity_arguments devolve os argumentos COM os nomes dos parâmetros (ex.: "_user_id uuid"). O manifesto pode
// declarar a assinatura completa ("_user_id uuid") ou só os tipos ("uuid"); ambas as formas conferem com a mesma função.
export function argsMatch(snapshotArgs, expected) {
  const a = splitTop(snapshotArgs);
  const e = splitTop(expected);
  if (a.length !== e.length) return false;
  // LIMITAÇÃO CONHECIDA: um tipo de várias palavras declarado só pela última palavra ("precision") coincide com "double precision"; o
  // manifesto deve declarar o tipo completo ou a assinatura completa.
  // por argumento: igual como está (tipo sozinho ou assinatura completa) OU igual depois de tirar o NOME do parâmetro (1º token).
  // Tipos de várias palavras ("double precision") e com modificadores e vírgula interna ("numeric(10, 2)") ficam intactos.
  return a.every((seg, i) => norm(seg) === norm(e[i]) || norm(seg.trim().split(/\s+/).slice(1).join(" ")) === norm(e[i]));
}

/** Separa por vírgula só no nível de topo (fora de parênteses). */
function splitTop(str) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of String(str ?? "")) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim() !== "" || out.length > 0) out.push(cur.trim());
  return out;
}

/** Confere UMA pós-condição contra a fotografia: { ok: true|false|null, motivo }. null = não dá para saber. */
export function checkPostcondition(pc, snap) {
  const secao = SECOES[pc.kind];
  if (!secao) return { ok: null, motivo: `tipo de pós-condição desconhecido: ${pc.kind}` };
  if (!snap.complete || snap.complete[secao] !== true) return { ok: null, motivo: `seção "${secao}" da fotografia ausente ou incompleta` };
  // seção declarada completa mas ausente ou malformada NÃO prova inexistência de objeto
  if (!Array.isArray(snap[secao])) return { ok: null, motivo: `seção "${secao}" marcada como completa, mas ausente ou malformada` };
  const rows = snap[secao];
  if (pc.kind === "function") {
    const f = rows.find((r) => r.schema === (pc.schema ?? "public") && r.name === pc.name && (pc.args === undefined || argsMatch(r.args, pc.args)));
    if (!f) return { ok: false, ausente: true, motivo: `função ${pc.name} não encontrada` };
    const def = norm(f.definition);
    for (const frag of pc.definitionContains ?? []) if (!def.includes(norm(frag))) return { ok: false, motivo: `definição de ${pc.name} sem o trecho esperado` };
    for (const frag of pc.definitionNotContains ?? []) if (def.includes(norm(frag))) return { ok: false, motivo: `definição de ${pc.name} contém trecho proibido` };
    // v2: corpo por md5 SEM normalizar (bodyMd5In = lista aceita); diferença só de formatação é classe própria, nunca "igual"
    if (pc.bodyMd5In !== undefined) {
      if (typeof f.body_md5 !== "string") return { ok: null, motivo: `md5 do corpo de ${pc.name} ausente na fotografia` };
      if (!pc.bodyMd5In.includes(f.body_md5)) {
        if ((pc.bodyMd5FormatOnly ?? []).includes(f.body_md5)) return { ok: false, formatacao: true, motivo: `corpo de ${pc.name} difere só de formatação (comentários); classe própria, não é igual` };
        return { ok: false, motivo: `corpo de ${pc.name} diverge (md5)` };
      }
    }
    for (const [campo, chave] of [["returnType", "return_type"], ["securityDefiner", "security_definer"], ["volatility", "volatility"]]) {
      if (pc[campo] === undefined) continue;
      if (f[chave] === undefined) return { ok: null, motivo: `${chave} de ${pc.name} ausente na fotografia` };
      if (f[chave] !== pc[campo]) return { ok: false, motivo: `${chave} de ${pc.name} diverge` };
    }
    if (pc.owner !== undefined && f.owner !== pc.owner) return { ok: false, motivo: `dono de ${pc.name} diverge` };
    if (pc.searchPath !== undefined && norm(f.search_path) !== norm(pc.searchPath)) return { ok: false, motivo: `search_path de ${pc.name} diverge` };
    for (const role of pc.executeDeniedTo ?? []) {
      if (!f.acl_effective || typeof f.acl_effective !== "object") return { ok: null, motivo: `ACL efetiva de ${pc.name} ausente` };
      if ((f.acl_effective.execute ?? []).includes(role)) return { ok: false, motivo: `${role} ainda executa ${pc.name}` };
    }
    // ACL EXPLÍCITA (proacl): comparada separadamente da efetiva; o default (proacl nulo) é reportado, nunca presumido
    for (const role of pc.executeExplicitDeniedTo ?? []) {
      if (typeof f.proacl_is_default !== "boolean") return { ok: null, motivo: `indicação de ACL padrão (proacl_is_default) de ${pc.name} ausente` };
      // ACL padrão (proacl nulo) NÃO é concessão explícita: o que ela concede aparece só na ACL efetiva
      if (f.proacl_is_default) continue;
      if (!Array.isArray(f.acl_explicit)) return { ok: null, motivo: `ACL explícita de ${pc.name} ausente` };
      if (f.acl_explicit.some((a) => a && a.grantee === role && a.privilege === "EXECUTE")) return { ok: false, motivo: `${role} tem EXECUTE explícito em ${pc.name}` };
    }
    return { ok: true };
  }
  if (pc.kind === "trigger") {
    const t = rows.find((r) => r.table === pc.table && r.name === pc.name);
    if (!t) return { ok: false, ausente: true, motivo: `gatilho ${pc.name} não encontrado` };
    if (pc.function !== undefined && t.function !== pc.function) return { ok: false, motivo: `função do gatilho ${pc.name} diverge` };
    if (pc.enabled !== undefined && t.enabled !== pc.enabled) return { ok: false, motivo: `estado de habilitação do gatilho ${pc.name} diverge` };
    return { ok: true };
  }
  if (pc.kind === "constraint") {
    const c = rows.find((r) => r.table === pc.table && r.name === pc.name);
    if (!c) return { ok: false, ausente: true, motivo: `constraint ${pc.name} não encontrada` };
    if (pc.definition !== undefined && norm(c.definition) !== norm(pc.definition)) return { ok: false, motivo: `definição da constraint ${pc.name} diverge` };
    for (const frag of pc.definitionContains ?? []) if (!norm(c.definition).includes(norm(frag))) return { ok: false, motivo: `definição da constraint ${pc.name} sem o trecho esperado` };
    return { ok: true };
  }
  if (pc.kind === "policy") {
    const r = rows.find((x) => x.table === pc.table && x.name === pc.name);
    if (!r) return { ok: false, ausente: true, motivo: `regra de acesso ${pc.name} não encontrada` };
    if (pc.cmd !== undefined && r.cmd !== pc.cmd) return { ok: false, motivo: `comando da regra ${pc.name} diverge` };
    for (const frag of pc.qualContains ?? []) if (!norm(r.qual).includes(norm(frag))) return { ok: false, motivo: `regra ${pc.name} sem o trecho esperado` };
    for (const frag of pc.withCheckContains ?? []) {
      if (typeof r.with_check !== "string") return { ok: null, motivo: `with_check da regra ${pc.name} ausente na fotografia` };
      if (!norm(r.with_check).includes(norm(frag))) return { ok: false, motivo: `with_check da regra ${pc.name} sem o trecho esperado` };
    }
    if (pc.withCheckEquals !== undefined) {
      if (typeof r.with_check !== "string") return { ok: null, motivo: `with_check da regra ${pc.name} ausente na fotografia` };
      if (norm(r.with_check) !== norm(pc.withCheckEquals)) return { ok: false, motivo: `with_check da regra ${pc.name} diverge` };
    }
    if (pc.roles !== undefined) {
      if (!Array.isArray(r.roles)) return { ok: null, motivo: `papéis da regra ${pc.name} ausentes na fotografia` };
      if ([...r.roles].sort().join(",") !== [...pc.roles].sort().join(",")) return { ok: false, motivo: `papéis da regra ${pc.name} divergem` };
    }
    if (pc.permissive !== undefined) {
      if (typeof r.permissive !== "string") return { ok: null, motivo: `tipo (permissiva/restritiva) da regra ${pc.name} ausente na fotografia` };
      if (r.permissive !== pc.permissive) return { ok: false, motivo: `tipo (permissiva/restritiva) da regra ${pc.name} diverge` };
    }
    return { ok: true };
  }
  // regra antiga que a migration removeu: regras se somam, então ela de volta desfaz a restrição das novas
  if (pc.kind === "policy_absent") {
    return rows.some((x) => x.table === pc.table && x.name === pc.name) ? { ok: false, motivo: `regra de acesso ${pc.name} ainda existe` } : { ok: true };
  }
  if (pc.kind === "index") {
    return rows.some((r) => r.table === pc.table && r.name === pc.name) ? { ok: true } : { ok: false, ausente: true, motivo: `índice ${pc.name} não encontrado` };
  }
  // no_privilege: nenhum dos papéis tem nenhum dos privilégios na relação
  const rel = rows.find((r) => r.relation === pc.relation);
  if (!rel) return { ok: null, motivo: `relação ${pc.relation} ausente na seção de privilégios` };
  for (const role of pc.roles) for (const p of pc.privileges) if ((rel.grants?.[role] ?? []).includes(p)) return { ok: false, motivo: `${role} ainda tem ${p} em ${pc.relation}` };
  return { ok: true };
}

/** Classifica cada migration do manifesto. files: nomes de arquivo canônicos; registered: versões do histórico. */
export function classify({ manifest, files, registered, snapshot }) {
  const regSet = new Set(registered ?? []);
  const regDup = new Set();
  { const vistosReg = new Set(); for (const v of registered ?? []) { if (vistosReg.has(v)) regDup.add(v); vistosReg.add(v); } }
  const fileByVersion = new Map();
  const fileDup = new Set();
  for (const f of files ?? []) {
    const m = /^(\d+)_/.exec(f);
    if (!m) continue;
    if (fileByVersion.has(m[1])) fileDup.add(m[1]);
    else fileByVersion.set(m[1], f);
  }
  const out = [];
  const vistos = new Set();
  for (const e of manifest.migrations ?? []) {
    vistos.add(e.version);
    const arquivo = fileByVersion.get(e.version);
    const registrada = regSet.has(e.version);
    const base = { version: e.version, arquivo: arquivo ?? null, registrada };
    if (!arquivo) { out.push({ ...base, estado: "ausente", detalhe: registrada ? "registrada sem arquivo canônico" : "arquivo canônico ausente" }); continue; }
    if (fileDup.has(e.version)) { out.push({ ...base, estado: "inconclusivo", detalhe: "dois arquivos canônicos com a mesma versão" }); continue; }
    if (regDup.has(e.version)) { out.push({ ...base, estado: "inconclusivo", detalhe: "versão duplicada no histórico registrado" }); continue; }
    const pcs = e.postconditions ?? [];
    if (pcs.length === 0) { out.push({ ...base, estado: "inconclusivo", detalhe: "manifesto sem pós-condições verificáveis" }); continue; }
    const res = pcs.map((pc) => checkPostcondition(pc, snapshot ?? {}));
    const ok = res.filter((r) => r.ok === true).length;
    const bad = res.filter((r) => r.ok === false);
    const unknown = res.filter((r) => r.ok === null);
    const ev = { pos_condicoes: pcs.length, conferem: ok, divergem: bad.map((b) => b.motivo), so_formatacao: bad.filter((b) => b.formatacao).map((b) => b.motivo), desconhecidas: unknown.map((u) => u.motivo) };
    if (unknown.length > 0) { out.push({ ...base, estado: "inconclusivo", detalhe: "evidência incompleta", ...ev }); continue; }
    if (bad.length === 0) { out.push({ ...base, estado: registrada ? "consistente" : "aplicada_sem_registro", detalhe: registrada ? "arquivo, registro e estado coerentes" : "estado confere sem registro (inferência, não prova histórica)", ...ev }); continue; }
    if (registrada) { out.push({ ...base, estado: "drift", detalhe: ok > 0 ? "estado parcial" : "estado efetivo diverge", ...ev }); continue; }
    // sem registro: "não aplicada" só se NADA existe; objeto existente mas incompatível, ou estado parcial, é inconclusivo
    const incompativeis = bad.filter((b) => !b.ausente).length;
    if (ok === 0 && incompativeis === 0) out.push({ ...base, estado: "nao_aplicada", detalhe: "nenhuma pós-condição confere e nenhum objeto esperado existe", ...ev });
    else if (ok === 0) out.push({ ...base, estado: "inconclusivo", detalhe: "objeto existente porém incompatível, sem registro", ...ev });
    else out.push({ ...base, estado: "inconclusivo", detalhe: "estado parcial sem registro", ...ev });
  }
  // objetos sem migration canônica correspondente (funções versionadas só no caminho Drizzle congelado): sem registro a conferir
  for (const o of manifest.objects ?? []) {
    const res = (o.postconditions ?? []).map((pc) => checkPostcondition(pc, snapshot ?? {}));
    const ok = res.filter((r) => r.ok === true).length;
    const bad = res.filter((r) => r.ok === false);
    const unknown = res.filter((r) => r.ok === null);
    const ev = { pos_condicoes: res.length, conferem: ok, divergem: bad.map((b) => b.motivo), so_formatacao: bad.filter((b) => b.formatacao).map((b) => b.motivo), desconhecidas: unknown.map((u) => u.motivo) };
    let estado = "consistente";
    if (res.length === 0 || unknown.length > 0) estado = "inconclusivo";
    else if (bad.length > 0) estado = ok === 0 && bad.every((b) => b.ausente) ? "ausente" : "drift";
    out.push({ objeto: o.id, origem: o.origin ?? null, estado, ...ev });
  }
  // registrada, mas fora do manifesto: não some do relatório
  for (const v of regSet) if (!vistos.has(v) && manifest.reportRegisteredOutsideManifest === true) out.push({ version: v, arquivo: fileByVersion.get(v) ?? null, registrada: true, estado: "inconclusivo", detalhe: "registrada e fora do manifesto" });
  return out;
}

/** Alerta (nunca bloqueio): arquivos de migration cuja versão não consta no manifesto (nem como migration). */
export function migrationsSemEntradaNoManifesto({ manifest, files }) {
  const noManifesto = new Set((manifest.migrations ?? []).map((e) => e.version));
  const isentas = new Set(manifest.isentas ?? []);
  const sem = [];
  for (const f of files ?? []) {
    const m = /^(\d+)_/.exec(f);
    if (m && !noManifesto.has(m[1]) && !isentas.has(m[1])) sem.push(f);
  }
  return sem.sort();
}

/** Nomes de funções e gatilhos criados em QUALQUER arquivo SQL (migrations Supabase e Drizzle congelado). */
export function nomesCriadosEmArquivos(textos) {
  const funcoes = new Set();
  const gatilhos = new Set();
  for (const t of textos) {
    for (const m of t.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(/gi)) funcoes.add(m[1]);
    for (const m of t.matchAll(/create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+"?(\w+)"?/gi)) gatilhos.add(m[1]);
  }
  return { funcoes, gatilhos };
}

/** Inventário (só alerta, nunca autorização para remover): objetos do schema público que existem no banco e em nenhum arquivo. */
export function inventarioSemArquivo({ snapshot, criados }) {
  const inv = snapshot?.inventory;
  if (!inv || snapshot.complete?.inventory !== true) return { ok: null, motivo: "inventário ausente ou incompleto na fotografia" };
  return {
    ok: true,
    funcoes: (inv.functions ?? []).filter((n) => !criados.funcoes.has(n)).sort(),
    gatilhos: (inv.triggers ?? []).filter((n) => !criados.gatilhos.has(n)).sort(),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , manifestPath, snapPath, dir = "supabase/migrations"] = process.argv;
  if (!manifestPath || !snapPath) { console.error("uso: paridade.mjs <manifesto.json> <fotografia.json> [dir]"); process.exit(2); }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const snapshot = JSON.parse(readFileSync(snapPath, "utf8"));
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql"));
  const result = classify({ manifest, files, registered: snapshot.registered_versions ?? [], snapshot });
  const raiz = ["supabase/migrations", "drizzle/migrations"];
  const textos = raiz.flatMap((d) => { try { return readdirSync(d).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(`${d}/${f}`, "utf8")); } catch { return []; } });
  const inventario = inventarioSemArquivo({ snapshot, criados: nomesCriadosEmArquivos(textos) });
  const semEntrada = migrationsSemEntradaNoManifesto({ manifest, files });
  console.log(JSON.stringify({ meta: snapshot.meta ?? null, resultado: result, inventario_sem_arquivo: inventario, migrations_sem_entrada_no_manifesto: semEntrada }, null, 2));
}
