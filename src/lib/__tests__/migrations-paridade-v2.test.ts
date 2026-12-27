// GOV-MIGRATIONS-01.4 (manifesto v2): corpo por md5 sem normalizar, atributos conferidos à parte e alerta de migration fora do manifesto.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { checkPostcondition, classify, migrationsSemEntradaNoManifesto } from "../../../tools/migrations/paridade.mjs";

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
import { gerar, posCondicoes } from "../../../tools/migrations/gerar-manifesto-v2.mjs";

describe("manifesto v2 acompanha os arquivos", () => {
  it("diferença só de comentário é classe própria, não igual", () => {
    const pcF = { kind: "function", name: "f", bodyMd5In: ["aaa"], bodyMd5FormatOnly: ["bbb"] };
    const r = checkPostcondition(pcF, snap(fn({ body_md5: "bbb" })));
    expect(r.ok).toBe(false);
    expect(r.formatacao).toBe(true);
  });
  it("as entradas geradas dos arquivos desde 25/12 estão idênticas às do manifesto (função e gatilho)", () => {
    const m = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
    const versoes = m.migrations.map((e: any) => e.version).filter((v: string) => v >= "20261225000000");
    expect(versoes.length).toBeGreaterThanOrEqual(13);
    // Regras, índices e privilégios são declarados à mão; o gerador responde só por função e gatilho.
    const geravel = (p: any) => p.kind === "function" || p.kind === "trigger";
    for (const g of gerar(versoes))
      expect(m.migrations.find((e: any) => e.version === g.version).postconditions.filter(geravel), g.version).toEqual(g.postconditions);
  });
  it("cobre todas as migrations desde 25/12; a que só insere preços fica isenta e declarada", () => {
    const m = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
    const files = readdirSync("supabase/migrations").filter((f) => f >= "20261225" && f < "20261227001501");
    expect(migrationsSemEntradaNoManifesto({ manifest: m, files })).toEqual([]);
    expect(m.isentas).toEqual(["20261226161022"]);
  });
  it("assinatura sem valor padrão, retorno em tabela como record e só os papéis que o arquivo revoga", () => {
    const sql = `create or replace function public.f(p_a uuid, p_b date default null, p_c jsonb default null)
returns table (x int) language sql stable set search_path = public as $x$ select 1 $x$;
revoke all on function public.f(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.f(uuid, date, jsonb) to authenticated, service_role;`;
    const [f] = posCondicoes(sql);
    expect(f.args).toBe("p_a uuid, p_b date, p_c jsonb");
    expect(f.returnType).toBe("record");
    expect(f.executeDeniedTo).toEqual(["PUBLIC", "anon"]);
  });
});

describe("regra de acesso: with_check, papéis e tipo", () => {
  const pol = (over: Record<string, unknown> = {}) => ({ table: "public.t", name: "p", cmd: "SELECT", qual: "true", with_check: "", roles: ["authenticated"], permissive: "PERMISSIVE", ...over });
  const s = (r: unknown) => ({ complete: { policies: true }, policies: [r] });
  const pc = { kind: "policy", table: "public.t", name: "p", cmd: "SELECT", roles: ["authenticated"], permissive: "PERMISSIVE", withCheckEquals: "" };
  it("confere quando tudo bate", () => expect(checkPostcondition(pc, s(pol())).ok).toBe(true));
  it("papéis, tipo e with_check divergentes são reprovados, um a um", () => {
    for (const over of [{ roles: ["authenticated", "anon"] }, { roles: ["public"] }, { permissive: "RESTRICTIVE" }, { with_check: "true" }])
      expect(checkPostcondition(pc, s(pol(over))).ok).toBe(false);
  });
  it("campo ausente na fotografia é desconhecido", () => {
    for (const over of [{ roles: undefined }, { permissive: undefined }, { with_check: undefined }])
      expect(checkPostcondition(pc, s(pol(over))).ok).toBe(null);
  });
});

describe("dono esperado e classe de formatação visíveis", () => {
  it("toda função do manifesto v2 declara o dono esperado", () => {
    const m = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));
    const fns = m.migrations.filter((e: any) => e.version >= "20261225000000").flatMap((e: any) => e.postconditions).filter((p: any) => p.kind === "function");
    expect(fns.length).toBeGreaterThan(10);
    for (const f of fns) expect(f.owner, f.name).toBe("postgres");
  });
  it("dono diferente reprova", () =>
    expect(checkPostcondition({ kind: "function", name: "f", owner: "postgres" }, snap(fn({ owner: "outro" }))).ok).toBe(false));
  it("classify mostra a classe de formatação no resultado", () => {
    const V = "20990101000000";
    const man = { migrations: [{ version: V, postconditions: [{ kind: "function", name: "f", bodyMd5In: ["aaa"], bodyMd5FormatOnly: ["bbb"] }] }] };
    const r = classify({ manifest: man, files: [`${V}_x.sql`], registered: [V], snapshot: { complete, functions: [fn({ body_md5: "bbb" })] } })[0];
    expect(r.estado).toBe("drift");
    expect(r.so_formatacao.length).toBe(1);
  });
});

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("função redefinida por migration posterior", () => {
  const fnSql = (corpo: string) =>
    `create or replace function public.f() returns trigger language plpgsql set search_path = public as $$ begin ${corpo} end $$;`;
  it("só a última versão responde pelo corpo da função", () => {
    const dir = mkdtempSync(join(tmpdir(), "man-"));
    writeFileSync(join(dir, "20990101000000_a.sql"), fnSql("return new;"));
    writeFileSync(join(dir, "20990102000000_b.sql"), fnSql("return old;"));
    const [a, b] = gerar(["20990101000000", "20990102000000"], dir);
    expect(a.postconditions.filter((p: any) => p.kind === "function")).toHaveLength(0);
    expect(b.postconditions.filter((p: any) => p.kind === "function")).toHaveLength(1);
  });
  it("sem redefinição, cada versão mantém a sua função", () => {
    const dir = mkdtempSync(join(tmpdir(), "man-"));
    writeFileSync(join(dir, "20990101000000_a.sql"), fnSql("return new;"));
    const [a] = gerar(["20990101000000"], dir);
    expect(a.postconditions.filter((p: any) => p.kind === "function")).toHaveLength(1);
  });
});
