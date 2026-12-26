// GOV-MIGRATIONS-01.4 (manifesto v2): corpo por md5 sem normalizar, atributos conferidos à parte e alerta de migration fora do manifesto.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { checkPostcondition, migrationsSemEntradaNoManifesto } from "../../../tools/migrations/paridade.mjs";

const complete = { functions: true };
const fn = (over: Record<string, unknown> = {}) => ({
  schema: "public", name: "f", args: "", definition: "x", owner: "postgres", search_path: "public",
  body_md5: "aaa", return_type: "trigger", security_definer: false, volatility: "v",
  acl_effective: { execute: [] }, acl_explicit: [], proacl_is_default: false, ...over,
});
const snap = (f: unknown) => ({ complete, functions: [f] });
const pc = { kind: "function", name: "f", bodyMd5In: ["aaa"], returnType: "trigger", securityDefiner: false, volatility: "v" };

describe("paridade v2: corpo e atributos", () => {
  it("confere quando md5 e atributos batem", () => expect(checkPostcondition(pc, snap(fn())).ok).toBe(true));
  it("md5 diferente (inclusive só de formatação) diverge, nunca igual", () =>
    expect(checkPostcondition(pc, snap(fn({ body_md5: "bbb" }))).ok).toBe(false));
  it("md5 ausente na fotografia é desconhecido, não conferido", () =>
    expect(checkPostcondition(pc, snap(fn({ body_md5: undefined }))).ok).toBe(null));
  it("aceita qualquer md5 da lista declarada", () =>
    expect(checkPostcondition({ ...pc, bodyMd5In: ["zzz", "bbb"] }, snap(fn({ body_md5: "bbb" }))).ok).toBe(true));
  it("retorno, SECURITY DEFINER e volatilidade são conferidos um a um", () => {
    for (const over of [{ return_type: "jsonb" }, { security_definer: true }, { volatility: "s" }])
      expect(checkPostcondition(pc, snap(fn(over))).ok).toBe(false);
  });
  it("atributo declarado e ausente na fotografia é desconhecido", () =>
    expect(checkPostcondition(pc, snap(fn({ volatility: undefined }))).ok).toBe(null));
});

describe("alerta: migration sem entrada no manifesto (nunca bloqueia)", () => {
  const manifest = { migrations: [{ version: "20260101000000" }], isentas: ["20260103000000"] };
  it("lista só as que faltam, ordenadas, e respeita as isentas", () =>
    expect(
      migrationsSemEntradaNoManifesto({
        manifest,
        files: ["20260102000000_b.sql", "20260101000000_a.sql", "20260103000000_c.sql", "20260104000000_d.sql"],
      }),
    ).toEqual(["20260102000000_b.sql", "20260104000000_d.sql"]));
  it("sem faltantes devolve lista vazia", () =>
    expect(migrationsSemEntradaNoManifesto({ manifest, files: ["20260101000000_a.sql"] })).toEqual([]));

  it("aviso no repositório real: lista o que o manifesto ainda não cobre, sem falhar", () => {
    const m = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql"));
    const sem = migrationsSemEntradaNoManifesto({ manifest: m, files });
    if (sem.length > 0) console.warn(`[GOV-MIGRATIONS-01.4] ${sem.length} migration(s) sem entrada no manifesto de paridade (alerta, não bloqueio)`);
    expect(Array.isArray(sem)).toBe(true);
  });
});

// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { inventarioSemArquivo, nomesCriadosEmArquivos } from "../../../tools/migrations/paridade.mjs";

describe("inventário: objeto no banco sem arquivo (só alerta)", () => {
  const criados = nomesCriadosEmArquivos([
    "CREATE OR REPLACE FUNCTION public.a() RETURNS int AS $$ select 1 $$;\ncreate trigger t1 before insert on public.x for each row execute function a();",
    'create function "b"(x int) returns int as $$ select 1 $$;',
  ]);
  const snap = (inv: unknown, ok = true) => ({ complete: { inventory: ok }, inventory: inv });
  it("lista função e gatilho sem arquivo, ordenados", () => {
    const r = inventarioSemArquivo({ snapshot: snap({ functions: ["z", "a", "b", "y"], triggers: ["t1", "t9"] }), criados });
    expect(r).toEqual({ ok: true, funcoes: ["y", "z"], gatilhos: ["t9"] });
  });
  it("inventário ausente ou incompleto é desconhecido, nunca 'tudo certo'", () => {
    expect(inventarioSemArquivo({ snapshot: snap(undefined), criados }).ok).toBe(null);
    expect(inventarioSemArquivo({ snapshot: snap({ functions: [], triggers: [] }, false), criados }).ok).toBe(null);
  });
});

// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { gerar } from "../../../tools/migrations/gerar-manifesto-v2.mjs";

describe("manifesto v2 acompanha os arquivos", () => {
  it("diferença só de comentário é classe própria, não igual", () => {
    const pcF = { kind: "function", name: "f", bodyMd5In: ["aaa"], bodyMd5FormatOnly: ["bbb"] };
    const r = checkPostcondition(pcF, snap(fn({ body_md5: "bbb" })));
    expect(r.ok).toBe(false);
    expect(r.formatacao).toBe(true);
  });
  it("as entradas geradas dos arquivos de 25 e 26/12 estão idênticas às do manifesto (função e gatilho)", () => {
    const m = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
    const versoes = m.migrations.map((e: any) => e.version).filter((v: string) => v >= "20261225000000" && v !== "20261226003000");
    expect(versoes.length).toBeGreaterThanOrEqual(8);
    for (const g of gerar(versoes)) expect(m.migrations.find((e: any) => e.version === g.version).postconditions).toEqual(g.postconditions);
  });
});
