#!/usr/bin/env node
// Gera a REFERÊNCIA (definições exatas de gatilho, constraint e regra de acesso) num Postgres de teste efêmero, a partir das
// instruções dos arquivos das 4 versões do registro. Local e descartável: sobe um cluster temporário, aplica o esqueleto mínimo
// e as instruções, lê o catálogo e apaga tudo. Não usa produção.
// Uso: PG_BIN=<pasta com initdb, pg_ctl, psql> node tools/migrations/gerar-referencia-pg.mjs  > registro-4-referencia-pg17.json
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { instrucoesDosArquivos, sqlDaReferencia } from "./registro-4-versoes.mjs";

export function gerarReferencia({ pgBin = process.env.PG_BIN, dir = "supabase/migrations" } = {}) {
  if (!pgBin) throw new Error("defina PG_BIN");
  const root = process.getuid?.() === 0;
  const como = root ? ["runuser", "-u", "postgres", "--"] : [];
  const base = mkdtempSync(join(tmpdir(), "ref-pg-"));
  chmodSync(base, 0o777);
  const data = join(base, "data");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const run = (cmd, args) => {
    const full = [...como, cmd, ...args];
    const r = spawnSync(full[0], full.slice(1), { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${cmd} falhou: ${r.stderr || r.stdout}`);
    return r.stdout;
  };
  const psql = (sql) => run(join(pgBin, "psql"), ["-h", base, "-p", String(port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql]);
  run(join(pgBin, "initdb"), ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--no-sync"]);
  run(join(pgBin, "pg_ctl"), ["-D", data, "-w", "-o", `-k ${base} -p ${port} -c listen_addresses='' -c fsync=off`, "start", "-l", join(base, "pg.log")]);
  try {
    const { esqueleto, aplicar, leitura } = sqlDaReferencia(instrucoesDosArquivos(dir));
    psql(esqueleto);
    psql(aplicar);
    const ref = JSON.parse(psql(leitura).trim().split("\n").pop());
    return ref;
  } finally {
    try { run(join(pgBin, "pg_ctl"), ["-D", data, "-m", "immediate", "stop"]); } catch { /* já parado */ }
    rmSync(base, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(JSON.stringify(gerarReferencia(), null, 2) + "\n");
}
void execFileSync;
