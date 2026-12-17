/**
 * H1 (07/12/2026) — Postgres REAL e efêmero para testes de caracterização de autorização.
 *
 * - Sobe um cluster temporário (initdb + pg_ctl) só com socket local; nada de rede, nada de produção.
 * - Aplica `stub-schema.sql` (papéis/colunas que o Supabase fornece) e, por cima, as REGRAS extraídas das
 *   migrations do repositório, sem reescrever nenhuma: última definição de cada função listada, CREATE/DROP POLICY
 *   das tabelas-alvo na ordem das migrations e os gatilhos de guarda listados.
 * - Cada consulta roda numa transação que termina em ROLLBACK: o estado semeado nunca muda entre testes.
 *
 * Rodar: `npx vitest run -c vitest.db.config.ts` (fora da suíte padrão, que não depende de Postgres instalado).
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const MIGRATIONS_DIR = join(process.cwd(), "supabase/migrations");

/** Funções cuja ÚLTIMA definição nas migrations é aplicada. */
export const RULE_FUNCTIONS = [
  "touch_updated_at",
  "has_role",
  "is_account_member",
  "member_can_see_property",
  "user_can_access_property",
  "has_member_permission",
  "can_write_owner_finance",
  "can_manage_stay_authorizations",
  "guard_stay_authorizations",
  "guard_cleaning_approval",
] as const;

/** Tabelas cujas políticas são reproduzidas (storage.objects só nas do bucket property-images). */
const POLICY_TABLES = [
  "public.guest_arrival_status",
  "public.owner_ledger_entries",
  "public.owner_loose_documents",
  "storage.objects",
];

/**
 * Gatilhos reproduzidos em guest_arrival_status. Ficam de fora só os de REGISTRO (log de autorização e de evento
 * da reserva), que gravam em tabelas de auditoria e não decidem permissão.
 */
export const RULE_TRIGGERS = [
  "guest_arrival_status_touch",
  "guest_arrival_status_guard_stay_authorizations",
  "guest_arrival_status_guard_cleaning_approval",
] as const;

/** Divide SQL em comandos respeitando aspas, comentários e corpos $tag$...$tag$. */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (c === "-" && sql[i + 1] === "-") {
      const j = sql.indexOf("\n", i);
      const e = j < 0 ? sql.length : j;
      cur += sql.slice(i, e);
      i = e;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const j = sql.indexOf("*/", i + 2);
      const e = j < 0 ? sql.length : j + 2;
      cur += sql.slice(i, e);
      i = e;
      continue;
    }
    if (c === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (sql[j] === "'") break;
        j++;
      }
      cur += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === "$") {
      const m = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (m) {
        const tag = m[0];
        const j = sql.indexOf(tag, i + tag.length);
        const e = j < 0 ? sql.length : j + tag.length;
        cur += sql.slice(i, e);
        i = e;
        continue;
      }
    }
    if (c === ";") {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const stripLeadingComments = (s: string) => s.replace(/^(\s*--[^\n]*\n)+/, "").trim();

export type ExtractedRules = {
  /** nome → { arquivo, comando } da última definição. */
  functions: Record<string, { file: string; sql: string }>;
  /**
   * comandos de política/gatilho na ordem das migrations. `via: "loop"` = comando instanciado de um laço dinâmico
   * (`FOREACH t IN ARRAY ARRAY[...] LOOP EXECUTE format('... %I ...', t)`) só para as tabelas-alvo: o texto do
   * format é usado sem alteração, apenas com `%I` substituído pelo nome da tabela e `''` desescapado.
   */
  ordered: Array<{ file: string; sql: string; via?: "loop" }>;
};

const TARGET_PUBLIC_TABLES = POLICY_TABLES.filter((t) => t.startsWith("public.")).map((t) =>
  t.slice(7),
);

/** Expande um laço dinâmico de políticas para as tabelas-alvo que ele percorre (vazio se não percorre nenhuma). */
export function expandPolicyLoop(stmt: string): string[] {
  const arr = /FOREACH\s+(\w+)\s+IN\s+ARRAY\s+ARRAY\s*\[([\s\S]*?)\]/i.exec(stmt);
  if (!arr) return [];
  const tables = [...arr[2]!.matchAll(/'([a-z_0-9]+)'/g)].map((m) => m[1]!);
  const hits = tables.filter((t) => TARGET_PUBLIC_TABLES.includes(t));
  if (!hits.length) return [];
  const fmts = [...stmt.matchAll(/EXECUTE\s+format\(\s*'((?:[^']|'')*)'\s*,\s*(\w+)\s*\)/gi)]
    .filter((m) => m[2] === arr[1] && /policy/i.test(m[1]!))
    .map((m) => m[1]!.replace(/''/g, "'"));
  return hits.flatMap((t) => fmts.map((f) => f.split("%I").join(t)));
}

export function extractRules(dir = MIGRATIONS_DIR): ExtractedRules {
  const functions: ExtractedRules["functions"] = {};
  const ordered: ExtractedRules["ordered"] = [];
  const tableRe = POLICY_TABLES.map((t) => t.replace(".", "\\.")).join("|");
  const policyRe = new RegExp(`^(create|drop)\\s+policy\\b[\\s\\S]*?\\bon\\s+(${tableRe})\\b`, "i");
  const triggerRe = new RegExp(
    `^(create|drop)\\s+trigger\\s+(if\\s+exists\\s+)?(${RULE_TRIGGERS.join("|")})\\b`,
    "i",
  );
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const raw of splitSql(readFileSync(join(dir, file), "utf8"))) {
      const s = stripLeadingComments(raw);
      const fn =
        /^create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_0-9]+)"?\s*\(/i.exec(s);
      if (fn && (RULE_FUNCTIONS as readonly string[]).includes(fn[1]!)) {
        functions[fn[1]!] = { file, sql: s };
        continue;
      }
      const pol = policyRe.exec(s);
      if (pol) {
        if (pol[2]!.toLowerCase() === "storage.objects" && !/property-images/.test(s)) continue;
        ordered.push({ file, sql: s });
        continue;
      }
      if (/^do\s+\$/i.test(s) && /create\s+policy/i.test(s) && /property-images/.test(s)) {
        ordered.push({ file, sql: s });
        continue;
      }
      if (/^do\s+\$/i.test(s) && /policy/i.test(s)) {
        for (const sql of expandPolicyLoop(s)) ordered.push({ file, sql, via: "loop" });
        continue;
      }
      if (triggerRe.test(s)) ordered.push({ file, sql: s });
    }
  }
  return { functions, ordered };
}

type Cluster = { dir: string; sock: string; port: number; bin: string; asPostgres: string[] };

function pgBin(): string {
  const fromEnv = process.env.PG_BIN;
  if (fromEnv) return fromEnv;
  try {
    return execFileSync("pg_config", ["--bindir"], { encoding: "utf8" }).trim();
  } catch {
    const guess = "/usr/lib/postgresql/16/bin";
    if (existsSync(join(guess, "initdb"))) return guess;
    throw new Error("Postgres não encontrado: defina PG_BIN com a pasta de initdb/pg_ctl.");
  }
}

let cluster: Cluster | null = null;

/** Sobe o cluster, aplica esqueleto + regras e semeia. Retorna as regras aplicadas (para os testes de cobertura). */
export function startDb(seedSql: string): ExtractedRules {
  const bin = pgBin();
  const root = process.getuid?.() === 0;
  const asPostgres = root ? ["runuser", "-u", "postgres", "--"] : [];
  const dir = mkdtempSync(join(tmpdir(), "h1-pg-"));
  chmodSync(dir, 0o777);
  const data = join(dir, "data");
  const sock = dir;
  const port = 20000 + Math.floor(Math.random() * 20000);
  const run = (cmd: string, args: string[]) => {
    const full = [...asPostgres, cmd, ...args];
    const r = spawnSync(full[0]!, full.slice(1), { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${cmd} falhou: ${r.stderr || r.stdout}`);
  };
  run(join(bin, "initdb"), [
    "-D",
    data,
    "-U",
    "postgres",
    "--auth=trust",
    "-E",
    "UTF8",
    "--no-sync",
  ]);
  run(join(bin, "pg_ctl"), [
    "-D",
    data,
    "-w",
    "-o",
    `-k ${sock} -p ${port} -c listen_addresses='' -c fsync=off`,
    "start",
    "-l",
    join(dir, "pg.log"),
  ]);
  cluster = { dir, sock, port, bin, asPostgres };

  psql(readFileSync(join(process.cwd(), "supabase/tests/db/stub-schema.sql"), "utf8"));
  const rules = extractRules();
  for (const name of RULE_FUNCTIONS) {
    const f = rules.functions[name];
    if (!f) throw new Error(`Função ${name} não encontrada nas migrations.`);
    psql(f.sql + ";");
  }
  for (const s of rules.ordered) psql(s.sql + ";");
  psql(seedSql);
  return rules;
}

/**
 * Aplica uma fixture de `supabase/tests/db/fixtures/` (ex.: fotografia de produção não versionada). Só neste banco
 * efêmero; a fixture nunca passa a fazer parte das "regras extraídas das migrations".
 */
export function applyFixture(file: string): string {
  const sql = readFileSync(join(process.cwd(), "supabase/tests/db/fixtures", file), "utf8");
  psql(sql);
  return sql;
}

export function stopDb() {
  if (!cluster) return;
  const { dir, bin, asPostgres } = cluster;
  const full = [
    ...asPostgres,
    join(bin, "pg_ctl"),
    "-D",
    join(dir, "data"),
    "-m",
    "immediate",
    "stop",
  ];
  spawnSync(full[0]!, full.slice(1));
  rmSync(dir, { recursive: true, force: true });
  cluster = null;
}

/** Executa SQL como superusuário. Lança em erro. Retorna a saída sem alinhamento (-A -t). */
export function psql(sql: string): string {
  return psqlFull(sql).stdout;
}

/** Igual a psql(), mas devolve também os avisos (NOTICE) que o psql escreve na saída de erro. */
export function psqlNotices(sql: string): string {
  const r = psqlFull(sql);
  return `${r.stdout}\n${r.stderr}`.trim();
}

function psqlFull(sql: string): { stdout: string; stderr: string } {
  if (!cluster) throw new Error("Banco não iniciado.");
  const file = join(cluster.dir, `q-${Date.now()}-${Math.random().toString(36).slice(2)}.sql`);
  writeFileSync(file, sql);
  chmodSync(file, 0o644);
  const r = spawnSync(
    join(cluster.bin, "psql"),
    [
      "-h",
      cluster.sock,
      "-p",
      String(cluster.port),
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      // erros saem com o SQLSTATE ("ERROR:  42501: ..."): o teste confere o CÓDIGO, não só o texto
      "-v",
      "VERBOSITY=verbose",
      "-f",
      file,
    ],
    { encoding: "utf8" },
  );
  rmSync(file, { force: true });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout).trim());
  return { stdout: r.stdout.trim(), stderr: r.stderr.trim() };
}

export type Actor = { kind: "user"; uid: string } | { kind: "service_role" } | { kind: "anon" };

export type Outcome = { ok: true; out: string } | { ok: false; error: string };

/**
 * Executa `sql` como o ator informado (mesma troca de papel + claims que o PostgREST faz), sempre com ROLLBACK.
 * Retorna a última saída ou o erro do Postgres (ex.: "new row violates row-level security policy").
 */
export function as(actor: Actor, sql: string): Outcome {
  const claims =
    actor.kind === "user"
      ? JSON.stringify({ sub: actor.uid, role: "authenticated" })
      : JSON.stringify({ role: actor.kind });
  const role = actor.kind === "user" ? "authenticated" : actor.kind;
  const script = [
    "BEGIN;",
    `SELECT set_config('request.jwt.claims', '${claims}', true) \\g /dev/null`,
    `SET LOCAL ROLE ${role};`,
    sql.trim().replace(/;?$/, ";"),
    "ROLLBACK;",
  ].join("\n");
  try {
    return { ok: true, out: psql(script) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Número de linhas que um UPDATE/DELETE/INSERT afetaria para o ator (0 = a RLS filtrou). Lança se o banco recusar. */
export function affected(actor: Actor, dml: string): number {
  const r = as(
    actor,
    `WITH w AS (${dml.trim().replace(/;$/, "")} RETURNING 1) SELECT count(*) FROM w`,
  );
  if (!r.ok) throw new Error(r.error);
  return Number(r.out.split("\n").pop());
}
