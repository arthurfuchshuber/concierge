#!/usr/bin/env node
// Gera a REFERÊNCIA do registro das 6 versões de 26/12 num Postgres de teste efêmero: sobe um cluster temporário, cria o
// esqueleto das tabelas de que as migrations dependem, APLICA os próprios arquivos em ordem e lê o catálogo com a mesma
// expressão que o bloco de registro usa. Local e descartável; não usa produção.
// Uso: PG_BIN=<pasta com initdb, pg_ctl, psql> node tools/migrations/gerar-referencia-6.mjs > tools/migrations/registro-6-referencia-pg17.json
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ESQUELETO_SQL, VERSOES, inspecaoSql } from "./registro-6-versoes.mjs";

/** Cria o Postgres de teste, devolve { psql(sql), psqlArquivo(path), parar() }. */
export function subirPostgresDeTeste(pgBin = process.env.PG_BIN) {
  if (!pgBin) throw new Error("defina PG_BIN");
  const root = process.getuid?.() === 0;
  const como = root ? ["runuser", "-u", "postgres", "--"] : [];
  const base = mkdtempSync(join(tmpdir(), "ref6-pg-"));
  chmodSync(base, 0o777);
  const data = join(base, "data");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const run = (cmd, args) => {
    const full = [...como, cmd, ...args];
    const r = spawnSync(full[0], full.slice(1), { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${cmd} falhou: ${r.stderr || r.stdout}`);
    return r.stdout;
  };
  const conn = (db) => ["-h", base, "-p", String(port), "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"];
  run(join(pgBin, "initdb"), ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--no-sync"]);
  run(join(pgBin, "pg_ctl"), ["-D", data, "-w", "-o", `-k ${base} -p ${port} -c listen_addresses='' -c fsync=off`, "start", "-l", join(base, "pg.log")]);
  return {
    base,
    psql: (sql, db = "postgres") => run(join(pgBin, "psql"), [...conn(db), "-At", "-c", sql]),
    psqlArquivo: (path, db = "postgres") => run(join(pgBin, "psql"), [...conn(db), "-q", "-f", path]),
    parar: () => {
      try { run(join(pgBin, "pg_ctl"), ["-D", data, "-m", "immediate", "stop"]); } catch { /* já parado */ }
      rmSync(base, { recursive: true, force: true });
    },
  };
}

export function gerarReferencia6({ pgBin = process.env.PG_BIN, dir = "supabase/migrations" } = {}) {
  const pg = subirPostgresDeTeste(pgBin);
  try {
    const esq = join(pg.base, "esqueleto.sql");
    writeFileSync(esq, ESQUELETO_SQL);
    chmodSync(esq, 0o644);
    pg.psqlArquivo(esq);
    for (const [, base] of VERSOES) {
      const arq = join(dir, `${base}.sql`);
      pg.psqlArquivo(arq);
    }
    const saida = pg.psql(`SET search_path = public, pg_catalog; SELECT ${inspecaoSql()}`);
    return JSON.parse(saida.trim().split("\n").pop());
  } finally {
    pg.parar();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(JSON.stringify(gerarReferencia6(), null, 2) + "\n");
}
