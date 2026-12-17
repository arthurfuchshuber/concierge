#!/usr/bin/env node
// GOV-MIGRATIONS-01.3 (P2): monta o "pacote de aplicação" de UMA migration de supabase/migrations para o titular colar no
// editor SQL do Lovable. O pacote é UM ÚNICO comando (um bloco DO), então é atômico por construção, seja qual for o jeito
// como o editor trata transações: ou a migration roda E a versão é registrada no histórico, ou nada acontece.
//
// O registro grava em supabase_migrations.schema_migrations exatamente o que `supabase migration repair <v> --status
// applied` grava (comprovado com o CLI 3.6.0 contra a mesma estrutura de produção: version, name, statements;
// created_by, idempotency_key e rollback ficam nulos). Conflito de versão:
//   - ausente: aplica e registra;
//   - presente com name e statements IGUAIS: NÃO executa a migration de novo nem duplica; só avisa "já registrada e
//     compatível" (reexecutar seria outra operação, com autorização explícita à parte);
//   - presente com QUALQUER diferença: aborta tudo, nada muda.
// Só aceita arquivo de UM comando (padrão das migrations autocomprovadas: um bloco DO), porque aí `statements` é o
// arquivo inteiro sem o ";" final, igual ao CLI. Arquivo com vários comandos ou com BEGIN/COMMIT é recusado.
//
// Uso: node tools/migrations/pacote-aplicacao.mjs supabase/migrations/<versao>_<nome>.sql > pacote.sql
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

/** version e name como o CLI do Supabase extrai do nome do arquivo. */
export function versionAndName(file) {
  const m = /^(\d+)_(.+)\.sql$/.exec(basename(file));
  if (!m) throw new Error(`nome de arquivo fora do padrão <versão>_<nome>.sql: ${basename(file)}`);
  return { version: m[1], name: m[2] };
}

/** Quebra simplificada só para CONTAR comandos de topo (comentários, strings, identificadores e dollar quotes). */
export function topLevelStatementCount(sql) {
  let n = 0;
  let has = false;
  for (let i = 0; i < sql.length; ) {
    const c = sql[i];
    if (c === "-" && sql[i + 1] === "-") {
      const e = sql.indexOf("\n", i);
      i = e < 0 ? sql.length : e + 1;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      if (e < 0) throw new Error("comentário /* sem fim");
      i = e + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      for (;;) {
        const e = sql.indexOf(c, j);
        if (e < 0) throw new Error(`texto ${c} sem fim`);
        if (sql[e + 1] === c) j = e + 2;
        else {
          i = e + 1;
          break;
        }
      }
      has = true;
      continue;
    }
    if (c === "$") {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (m) {
        const e = sql.indexOf(m[0], i + m[0].length);
        if (e < 0) throw new Error(`dollar quote ${m[0]} sem fim`);
        i = e + m[0].length;
        has = true;
        continue;
      }
    }
    if (c === ";") {
      if (has) n++;
      has = false;
      i++;
      continue;
    }
    if (!/\s/.test(c)) has = true;
    i++;
  }
  return n + (has ? 1 : 0);
}

/** `statements` como o CLI grava para um arquivo de um comando: o arquivo sem o espaço final e sem o ";" final. */
export function cliStatements(sql) {
  return [sql.replace(/\s+$/, "").replace(/;$/, "")];
}

function dollarTag(sql, base) {
  for (let k = 0; ; k++) {
    const tag = `$${base}${k}$`;
    if (!sql.includes(tag)) return tag;
  }
}

export function buildPackage(file, sql = readFileSync(file, "utf8")) {
  const { version, name } = versionAndName(file);
  if (topLevelStatementCount(sql) !== 1)
    throw new Error("o pacote só aceita migration de UM comando (bloco DO autocomprovado)");
  if (/^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\b/im.test(sql.replace(/\$([A-Za-z_]\w*)?\$[\s\S]*?\$\1\$/g, "")))
    throw new Error("migration com controle de transação próprio não cabe no pacote");
  const [stmt] = cliStatements(sql);
  const sha256 = createHash("sha256").update(sql).digest("hex");
  const tm = dollarTag(sql, "mig");
  const tp = dollarTag(sql + tm, "pacote");
  const tn = dollarTag(sql + tm + tp, "nome");
  const out = `-- Pacote de aplicação GOV-MIGRATIONS-01.3 — migration ${version}_${name}.sql
-- sha256 do arquivo: ${sha256}
-- UM comando só: aplica a migration e registra a versão no histórico na mesma transação; falha = nada muda.
DO ${tp}
DECLARE
  v_version CONSTANT text := '${version}';
  v_name CONSTANT text := ${tn}${name}${tn};
  v_statements CONSTANT text[] := ARRAY[${tm}${stmt}${tm}];
  v_hist record;
  v_registrada boolean;
BEGIN
  SELECT name, statements INTO v_hist FROM supabase_migrations.schema_migrations WHERE version = v_version;
  v_registrada := FOUND;
  IF v_registrada AND (v_hist.name IS DISTINCT FROM v_name OR v_hist.statements IS DISTINCT FROM v_statements) THEN
    RAISE EXCEPTION 'GOV-MIGRATIONS: versão % já está no histórico com conteúdo diferente (name %, md5 statements %); nada alterado',
      v_version, v_hist.name, md5(array_to_string(v_hist.statements, E'\\n'));
  END IF;

  IF v_registrada THEN
    RAISE NOTICE 'GOV-MIGRATIONS: % já registrada e compatível; migration NÃO executada de novo, nada alterado', v_version;
    RETURN;
  END IF;

  EXECUTE v_statements[1];
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES (v_version, v_name, v_statements);
  RAISE NOTICE 'GOV-MIGRATIONS: % aplicada e registrada', v_version;
END
${tp};
`;
  return { version, name, sha256, sql: out };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  if (!file) {
    console.error("uso: node tools/migrations/pacote-aplicacao.mjs supabase/migrations/<arquivo>.sql");
    process.exit(2);
  }
  process.stdout.write(buildPackage(file).sql);
}
