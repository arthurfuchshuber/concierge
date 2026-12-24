// GOV-MIGRATIONS-01.4: o classificador offline de paridade não pode confundir os estados (cada caso mata um mutante).
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { classify, checkPostcondition } from "../../../tools/migrations/paridade.mjs";

const V = "20990101000000";
const FILE = `${V}_exemplo.sql`;
const fn = (over: Record<string, unknown> = {}) => ({ schema: "public", name: "f", args: "uuid", definition: "select auth.uid()", owner: "postgres", search_path: "public, pg_temp", acl_effective: { execute: ["postgres"] }, ...over });
const pcFn = { kind: "function", name: "f", args: "uuid", definitionContains: ["auth.uid()"], owner: "postgres", searchPath: "public, pg_temp", executeDeniedTo: ["anon", "authenticated"] };
const manifest = { migrations: [{ version: V, postconditions: [pcFn, { kind: "trigger", table: "t", name: "trg", function: "f", enabled: "O" }] }] };
const trg = { table: "t", name: "trg", function: "f", enabled: "O" };
const complete = { functions: true, triggers: true, constraints: true, indexes: true, privileges: true };
const snap = (over: Record<string, unknown> = {}) => ({ complete, functions: [fn()], triggers: [trg], constraints: [], indexes: [], privileges: [], ...over });
const run = (o: { files?: string[]; registered?: string[]; snapshot?: unknown; manifest?: unknown }) =>
  classify({ manifest: o.manifest ?? manifest, files: o.files ?? [FILE], registered: o.registered ?? [], snapshot: o.snapshot ?? snap() })[0];

describe("paridade de migrations (01.4)", () => {
  it("consistente: arquivo + registro + estado", () => expect(run({ registered: [V] }).estado).toBe("consistente"));
  it("aplicada sem registro: estado confere, sem registro (M3: não vira nao_aplicada)", () => expect(run({}).estado).toBe("aplicada_sem_registro"));
  it("não aplicada: arquivo presente, sem registro e sem nenhum objeto (M1: arquivo não prova aplicação)", () =>
    expect(run({ snapshot: snap({ functions: [], triggers: [] }) }).estado).toBe("nao_aplicada"));
  it("drift: registro presente com estado divergente (M2: registro não prova consistência)", () =>
    expect(run({ registered: [V], snapshot: snap({ functions: [], triggers: [] }) }).estado).toBe("drift"));
  it("drift parcial: registro presente e só parte confere", () => {
    const r = run({ registered: [V], snapshot: snap({ triggers: [] }) });
    expect(r.estado).toBe("drift");
    expect(r.detalhe).toBe("estado parcial");
  });
  it("parcial sem registro é inconclusivo, não aplicada nem aplicada sem registro (M14)", () =>
    expect(run({ snapshot: snap({ triggers: [] }) }).estado).toBe("inconclusivo"));
  it("M4: função existente com definição diferente não conta", () =>
    expect(run({ registered: [V], snapshot: snap({ functions: [fn({ definition: "select true" })] }) }).estado).toBe("drift"));
  it("dono, search_path e ACL são comparados separadamente", () => {
    for (const over of [{ owner: "outro" }, { search_path: "public" }, { acl_effective: { execute: ["postgres", "anon"] } }])
      expect(run({ registered: [V], snapshot: snap({ functions: [fn(over)] }) }).estado).toBe("drift");
  });
  it("ACL efetiva ausente é inconclusivo, nunca conclusivo", () =>
    expect(run({ registered: [V], snapshot: snap({ functions: [fn({ acl_effective: undefined })] }) }).estado).toBe("inconclusivo"));
  it("M15: seção incompleta não gera resultado conclusivo", () => {
    const s = snap({ complete: { ...complete, triggers: false } });
    expect(run({ registered: [V], snapshot: s }).estado).toBe("inconclusivo");
    expect(run({ snapshot: { functions: [fn()], triggers: [trg] } }).estado).toBe("inconclusivo");
  });
  it("M13: registrada sem arquivo canônico aparece como ausente", () => {
    const r = run({ files: [], registered: [V] });
    expect(r.estado).toBe("ausente");
    expect(r.detalhe).toContain("registrada sem arquivo");
  });
  it("arquivo ausente e sem registro também é ausente", () => expect(run({ files: [] }).estado).toBe("ausente"));
  it("manifesto sem pós-condições é inconclusivo", () => expect(run({ manifest: { migrations: [{ version: V, postconditions: [] }] } }).estado).toBe("inconclusivo"));
  it("tipo desconhecido não conclui", () => expect(checkPostcondition({ kind: "x" }, snap()).ok).toBeNull());
  it("gatilho desabilitado diverge", () => expect(run({ registered: [V], snapshot: snap({ triggers: [{ ...trg, enabled: "D" }] }) }).estado).toBe("drift"));
  it("privilégio: ainda concedido diverge; relação ausente é inconclusivo", () => {
    const pc = { kind: "no_privilege", relation: "public.t", roles: ["authenticated"], privileges: ["TRUNCATE"] };
    expect(checkPostcondition(pc, snap({ privileges: [{ relation: "public.t", grants: { authenticated: ["TRUNCATE"] } }] })).ok).toBe(false);
    expect(checkPostcondition(pc, snap({ privileges: [{ relation: "public.t", grants: { authenticated: [] } }] })).ok).toBe(true);
    expect(checkPostcondition(pc, snap({ privileges: [] })).ok).toBeNull();
  });
  it("não mexe nas entradas e não tem efeito colateral", () => {
    const s = snap();
    const copia = JSON.stringify(s);
    run({ snapshot: s });
    expect(JSON.stringify(s)).toBe(copia);
  });
});

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

describe("paridade: consulta de catálogo e manifesto (01.4)", () => {
  const root = join(__dirname, "../../..");
  const sql = readFileSync(join(root, "tools/migrations/paridade-consulta-catalogo.sql"), "utf8").replace(/--[^\n]*/g, "");
  const man = JSON.parse(readFileSync(join(root, "tools/migrations/paridade-manifesto.json"), "utf8"));
  it("a consulta é um único SELECT, só leitura, sem comandos de escrita ou de sessão", () => {
    expect(sql.trim().toUpperCase().startsWith("SELECT")).toBe(true);
    expect(sql.trim().endsWith(";")).toBe(true);
    expect(sql.trim().slice(0, -1).includes(";")).toBe(false);
    const stripped = sql.replace(/'(?:[^']|'')*'/g, "''");
    expect(stripped).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT|REVOKE|COPY|DO|CALL|SET|EXECUTE|PERFORM)\b/i);
  });
  it("lê só catálogo e a lista de versões registradas (nenhuma tabela de negócio)", () => {
    const stripped = sql.replace(/'(?:[^']|'')*'/g, "''");
    const tabelas = [...stripped.matchAll(/\b(?:FROM|JOIN)\s+([a-z_.]+)/gi)].map((m) => m[1].toLowerCase());
    for (const t of tabelas) expect(["pg_proc", "pg_namespace", "pg_trigger", "pg_class", "pg_constraint", "pg_indexes", "unnest", "aclexplode", "supabase_migrations.schema_migrations"]).toContain(t);
  });
  it("cada migration do manifesto tem arquivo canônico e cada seção consultada existe no contrato", () => {
    const files = readdirSync(join(root, "supabase/migrations"));
    for (const m of man.migrations) expect(files.some((f: string) => f.startsWith(m.version + "_"))).toBe(true);
    for (const sec of ["functions", "triggers", "constraints", "indexes", "privileges"]) expect(sql).toContain(`'${sec}'`);
    expect(existsSync(join(root, "tools/migrations/paridade.mjs"))).toBe(true);
  });
  it("o manifesto não antecipa a classificação (nenhum campo de estado)", () => {
    expect(JSON.stringify(man)).not.toMatch(/"estado"|consistente|aplicada_sem_registro/);
  });
});
