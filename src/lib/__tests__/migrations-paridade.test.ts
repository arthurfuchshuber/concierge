// GOV-MIGRATIONS-01.4: o classificador offline de paridade não pode confundir os estados (cada caso mata um mutante).
import { describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { classify, checkPostcondition } from "../../../tools/migrations/paridade.mjs";

const V = "20990101000000";
const FILE = `${V}_exemplo.sql`;
const fn = (over: Record<string, unknown> = {}) => ({ schema: "public", name: "f", args: "uuid", definition: "select auth.uid()", owner: "postgres", search_path: "public, pg_temp", acl_effective: { execute: ["postgres"] }, acl_explicit: [], proacl_is_default: false, ...over });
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
  it("seção marcada completa mas ausente ou malformada é inconclusivo, nunca 'objeto ausente'", () => {
    const semFuncoes = { complete, triggers: [trg], constraints: [], indexes: [], privileges: [] };
    expect(run({ registered: [V], snapshot: semFuncoes }).estado).toBe("inconclusivo");
    expect(run({ registered: [V], snapshot: snap({ functions: { x: 1 } }) }).estado).toBe("inconclusivo");
    expect(run({ snapshot: snap({ triggers: "nada" }) }).estado).toBe("inconclusivo");
  });
  it("versão duplicada no histórico e dois arquivos com a mesma versão são inconclusivos", () => {
    expect(run({ registered: [V, V] }).estado).toBe("inconclusivo");
    expect(run({ registered: [V, V] }).detalhe).toContain("duplicada");
    const r = run({ files: [FILE, `${V}_outro.sql`], registered: [V] });
    expect(r.estado).toBe("inconclusivo");
    expect(r.detalhe).toContain("dois arquivos");
  });
  it("ACL explícita (proacl) é comparada separadamente da efetiva, inclusive PUBLIC", () => {
    const m2 = { migrations: [{ version: V, postconditions: [{ kind: "function", name: "f", args: "uuid", executeExplicitDeniedTo: ["PUBLIC", "anon"] }] }] };
    const com = (acl: unknown) => run({ manifest: m2, registered: [V], snapshot: snap({ functions: [fn({ acl_explicit: acl })] }) }).estado;
    expect(com([{ grantee: "postgres", privilege: "EXECUTE" }])).toBe("consistente");
    expect(com([{ grantee: "PUBLIC", privilege: "EXECUTE" }])).toBe("drift");
    expect(com([{ grantee: "anon", privilege: "EXECUTE" }])).toBe("drift");
    expect(com(undefined)).toBe("inconclusivo");
    // ACL padrão (proacl nulo) não é concessão explícita; sem a indicação, nada se conclui
    const padrao = (extra: Record<string, unknown>) => run({ manifest: m2, registered: [V], snapshot: snap({ functions: [fn({ acl_explicit: [{ grantee: "PUBLIC", privilege: "EXECUTE" }], ...extra })] }) }).estado;
    expect(padrao({ proacl_is_default: true })).toBe("consistente");
    expect(padrao({ proacl_is_default: false })).toBe("drift");
    expect(padrao({ proacl_is_default: undefined })).toBe("inconclusivo");
    // efetiva limpa, explícita suja: a diferença não pode ser diluída
    const suja = fn({ acl_effective: { execute: [] }, acl_explicit: [{ grantee: "PUBLIC", privilege: "EXECUTE" }] });
    expect(run({ manifest: m2, registered: [V], snapshot: snap({ functions: [suja] }) }).estado).toBe("drift");
  });
  it("PUBLIC na ACL efetiva reprova a negação quando o manifesto exige PUBLIC negado", () => {
    const m2 = { migrations: [{ version: V, postconditions: [{ kind: "function", name: "f", args: "uuid", executeDeniedTo: ["PUBLIC", "anon"] }] }] };
    const com = (execute: string[]) => run({ manifest: m2, registered: [V], snapshot: snap({ functions: [fn({ acl_effective: { execute } })] }) }).estado;
    expect(com(["postgres"])).toBe("consistente");
    expect(com(["postgres", "PUBLIC"])).toBe("drift");
  });
  it("assinatura: o catálogo devolve nomes de parâmetros ('_user_id uuid'); tipos ou assinatura completa conferem, outro tipo não", () => {
    const com = (args: string, esperado: string) => run({ manifest: { migrations: [{ version: V, postconditions: [{ kind: "function", name: "f", args: esperado }] }] }, registered: [V], snapshot: snap({ functions: [fn({ args })] }) }).estado;
    expect(com("uuid", "uuid")).toBe("consistente");
    expect(com("_user_id uuid", "uuid")).toBe("consistente");
    expect(com("_user_id uuid", "_user_id uuid")).toBe("consistente");
    expect(com("_user_id uuid, _role app_role", "uuid, app_role")).toBe("consistente");
    expect(com("_user_id uuid", "text")).toBe("drift");
    expect(com("_user_id uuid, _role app_role", "uuid")).toBe("drift");
  });
  it("assinatura: tipos de várias palavras e com modificadores/vírgula interna, com e sem nome de parâmetro", () => {
    const com = (args: string, esperado: string) => run({ manifest: { migrations: [{ version: V, postconditions: [{ kind: "function", name: "f", args: esperado }] }] }, registered: [V], snapshot: snap({ functions: [fn({ args })] }) }).estado;
    expect(com("double precision", "double precision")).toBe("consistente");
    expect(com("x double precision", "double precision")).toBe("consistente");
    expect(com("x double precision", "x double precision")).toBe("consistente");
    expect(com("timestamp with time zone, p_n integer", "timestamp with time zone, integer")).toBe("consistente");
    expect(com("p numeric(10, 2), q text", "numeric(10, 2), text")).toBe("consistente");
    expect(com("numeric(10, 2)", "numeric(10, 2)")).toBe("consistente");
    expect(com("double precision", "integer")).toBe("drift");
    expect(com("p numeric(10, 2)", "numeric(10, 3)")).toBe("drift");
    expect(com("p numeric(10, 2), q text", "numeric(10, 2)")).toBe("drift");
    expect(com("", "")).toBe("consistente");
  });
  it("objetos de origem Drizzle congelada ficam separados e não provam migration Supabase", () => {
    const m3 = { objects: [{ id: "public.f(uuid)", origin: "drizzle", postconditions: [pcFn] }], migrations: [{ version: V, postconditions: [{ kind: "index", table: "t", name: "idx" }] }] };
    const r = classify({ manifest: m3, files: [FILE], registered: [], snapshot: snap() });
    expect(r.find((x: { objeto?: string }) => x.objeto)?.estado).toBe("consistente");
    expect(r.find((x: { version?: string }) => x.version === V)?.estado).toBe("nao_aplicada");
  });
  it("objeto de origem Drizzle: ausente, drift (parcial) e inconclusivo (sem seção) não viram consistente", () => {
    const obj = { id: "o", postconditions: [pcFn] };
    const st = (snapshot: unknown) => classify({ manifest: { objects: [obj], migrations: [] }, files: [], registered: [], snapshot })[0].estado;
    expect(st(snap({ functions: [] }))).toBe("ausente");
    expect(st(snap({ functions: [fn({ owner: "outro" })] }))).toBe("drift"); // existe porém incompatível: nunca "ausente"
    expect(st({ complete: { ...complete, functions: false } })).toBe("inconclusivo");
    const duas = { objects: [{ id: "o", postconditions: [pcFn, { kind: "trigger", table: "t", name: "nao-existe" }] }], migrations: [] };
    expect(classify({ manifest: duas, files: [], registered: [], snapshot: snap() })[0].estado).toBe("drift");
  });
  it("sem registro: objeto existente porém incompatível é inconclusivo, não 'não aplicada'", () => {
    const m4 = { migrations: [{ version: V, postconditions: [pcFn, { kind: "trigger", table: "t", name: "trg" }] }] };
    const r = (snapshot: unknown) => run({ manifest: m4, snapshot });
    // função existe com definição incompatível, gatilho ausente
    expect(r(snap({ functions: [fn({ definition: "select true" })], triggers: [] })).estado).toBe("inconclusivo");
    expect(r(snap({ functions: [fn({ definition: "select true" })], triggers: [] })).detalhe).toContain("incompatível");
    // nada existe: continua não aplicada
    expect(r(snap({ functions: [], triggers: [] })).estado).toBe("nao_aplicada");
    // com registro e divergente: drift
    expect(run({ manifest: m4, registered: [V], snapshot: snap({ functions: [fn({ definition: "select true" })], triggers: [] }) }).estado).toBe("drift");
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
    for (const campo of ["acl_explicit", "acl_effective", "proacl_is_default", "search_path"]) expect(sql).toContain(`'${campo}'`);
    expect(sql).toContain("pg_get_function_identity_arguments");
    expect(sql).toContain("AS cfg(setting)");
    expect(existsSync(join(root, "tools/migrations/paridade.mjs"))).toBe(true);
  });
  it("o manifesto não antecipa a classificação (nenhum campo de estado)", () => {
    expect(JSON.stringify(man)).not.toMatch(/"estado"|consistente|aplicada_sem_registro/);
  });
});
