#!/usr/bin/env node
// H4-TRUNCATE-REVOKE — executor determinístico de mutantes da migration (condição C7 do GPT, 17/12/2026).
// Mesmo rigor do H5.2: ocorrência ÚNICA exigida para cada troca (pré-checagem de todas antes de rodar; 0 ou >1
// aborta), um mutante por vez sobre o arquivo limpo, só a suíte da migration, morte só por falha de ASSERÇÃO de um
// teste de COMPORTAMENTO (o teste que compara o texto da migration não conta), erro de carga/preparação = ERRO,
// restauração conferida por sha256 e `git status` limpo no fim.
// Uso: PG_BIN=/caminho/do/pg/bin node tools/h4/mutantes-h4-truncate-revoke.mjs [saida.tsv]
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ALVO = "supabase/migrations/20261217090000_h4_truncate_revoke_anon_authenticated.sql";
const SUITE = "supabase/tests/db/h4-truncate-revoke.db.test.ts";
const TESTE_TEXTUAL = "a migration só contém";
const REV = "  REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;";
const ADP =
  "  ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;";
const sha = (s) => createHash("sha256").update(s).digest("hex");

const MUTANTES = [
  [
    "MT-01",
    "revoga também de service_role",
    [[REV, REV.replace("authenticated;", "authenticated, service_role;")]],
  ],
  ["MT-02", "esquece o ALTER DEFAULT PRIVILEGES", [[ADP, ""]]],
  [
    "MT-03",
    "revoga só de authenticated",
    [[REV, REV.replace("anon, authenticated", "authenticated")]],
  ],
  [
    "MT-04",
    "revoga de PUBLIC em vez dos papéis",
    [[REV, REV.replace("anon, authenticated", "PUBLIC")]],
  ],
  ["MT-05", "revoga ALL em vez de TRUNCATE", [[REV, REV.replace("REVOKE TRUNCATE", "REVOKE ALL")]]],
  [
    "MT-06",
    "revoga também REFERENCES e TRIGGER",
    [[REV, REV.replace("TRUNCATE", "TRUNCATE, REFERENCES, TRIGGER")]],
  ],
  [
    "MT-07",
    "mexe no padrão de sequências",
    [
      [
        ADP,
        ADP +
          "\nALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE UPDATE ON SEQUENCES FROM anon;",
      ],
    ],
  ],
  ["MT-08", "ALTER DEFAULT sem IN SCHEMA public", [[ADP, ADP.replace(" IN SCHEMA public", "")]]],
];

const count = (hay, needle) => (needle ? hay.split(needle).length - 1 : 0);
const original = readFileSync(ALVO, "utf8");
const hashOriginal = sha(original);
for (const [id, , trocas] of MUTANTES)
  for (const [o] of trocas)
    if (count(original, o) !== 1) {
      console.error(
        `ABORTADO: ${id}: trecho original com ${count(original, o)} ocorrências (exige 1)`,
      );
      process.exit(2);
    }

const work = mkdtempSync(path.join(tmpdir(), "mut-h4-"));
const linhas = ["id\tdescricao\tresultado\ttestes_que_falharam"];
let vivos = 0;
let erros = 0;
try {
  for (const [id, desc, trocas] of MUTANTES) {
    let mutado = original;
    for (const [o, n] of trocas) mutado = mutado.replace(o, () => n);
    if (mutado === original) throw new Error(`${id}: troca não alterou o arquivo`);
    writeFileSync(ALVO, mutado);
    const out = path.join(work, `${id}.json`);
    spawnSync(
      "npx",
      [
        "vitest",
        "run",
        "-c",
        "vitest.db.config.ts",
        SUITE,
        "--reporter=json",
        `--outputFile=${out}`,
      ],
      {
        stdio: "ignore",
        env: { ...process.env, CI: "1" },
      },
    );
    writeFileSync(ALVO, original);
    if (sha(readFileSync(ALVO, "utf8")) !== hashOriginal)
      throw new Error(`${id}: restauração falhou`);
    let res = "ERRO";
    let falhas = "";
    try {
      const j = JSON.parse(readFileSync(out, "utf8"));
      const asserts = j.testResults.flatMap((f) => f.assertionResults ?? []);
      const carga = j.testResults.some(
        (f) => f.status === "failed" && asserts.every((a) => a.status !== "failed"),
      );
      const comportamento = asserts.filter(
        (a) => a.status === "failed" && !a.title.startsWith(TESTE_TEXTUAL),
      );
      if (carga) res = "ERRO";
      else if (comportamento.length > 0) {
        res = "MORTO";
        falhas = comportamento.map((a) => a.title.split(":")[0]).join(" ; ");
      } else res = "VIVO";
    } catch {
      res = "ERRO";
    }
    if (res === "VIVO") vivos++;
    if (res === "ERRO") erros++;
    linhas.push([id, desc, res, falhas].join("\t"));
    console.log(`${id}\t${res}\t${falhas}`);
  }
} finally {
  writeFileSync(ALVO, original);
  rmSync(work, { recursive: true, force: true });
}
const sujo = execFileSync("git", ["status", "--porcelain", "--", ALVO], {
  encoding: "utf8",
}).trim();
if (sujo) {
  console.error(`árvore suja após a rodada: ${sujo}`);
  process.exit(3);
}
if (process.argv[2]) writeFileSync(process.argv[2], linhas.join("\n") + "\n");
console.log(
  `\nmortos ${MUTANTES.length - vivos - erros}/${MUTANTES.length}, vivos ${vivos}, erros ${erros}`,
);
process.exit(vivos + erros === 0 ? 0 : 1);
