import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { gerarConsulta } from "../../../tools/migrations/gerar-consulta-v2.mjs";
// @ts-expect-error módulo .mjs de ferramenta, sem tipos
import { classify } from "../../../tools/migrations/paridade.mjs";
import { psql, startDb, stopDb } from "./harness";

/**
 * GOV-MIGRATIONS-01.4, consulta v2: contra Postgres real e efêmero, a consulta gerada do manifesto (1) roda dentro de uma
 * transação SOMENTE LEITURA (prova que não escreve), (2) devolve as seções com o corpo por md5 e os atributos, e (3) não lê
 * tabela de negócio: o conteúdo de uma tabela sentinela nunca aparece na fotografia.
 */
const SEED = `
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('20990101000000', 'x');
CREATE TABLE public.dado_sentinela (id int, segredo text);
INSERT INTO public.dado_sentinela VALUES (1, 'SEGREDO-DO-CLIENTE-123');
CREATE FUNCTION public.guard_checkin_direct_write() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $f$ BEGIN RETURN NEW; END $f$;
CREATE TABLE public.ai_system_events (id int, tenant_id uuid);
ALTER TABLE public.ai_system_events ENABLE ROW LEVEL SECURITY;
DO $r$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;
CREATE POLICY "Tenant reads own system events" ON public.ai_system_events FOR SELECT TO authenticated USING (tenant_id IS NOT NULL);
CREATE FUNCTION public.funcao_sem_arquivo() RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$;
`;

const manifest = JSON.parse(readFileSync("tools/migrations/paridade-manifesto.json", "utf8"));

function fotografia(): Record<string, any> {
  const { corpo } = gerarConsulta(manifest);
  const out = psql(`BEGIN READ ONLY;\n${corpo.replace(/;\s*$/, "")} ;\nCOMMIT;`);
  const json = out.split("\n").map((l: string) => l.trim()).find((l: string) => l.startsWith("{"));
  return JSON.parse(json as string);
}

describe("consulta v2 do catálogo", () => {
  beforeAll(() => { startDb(SEED); });
  afterAll(() => { stopDb(); });

  it("roda em transação somente leitura e devolve as seções e a versão 2", () => {
    const f = fotografia();
    expect(f.meta.query_version).toBe(2);
    for (const k of ["functions", "triggers", "constraints", "indexes", "privileges", "policies", "inventory"]) expect(f.complete[k]).toBe(true);
    expect(f.registered_versions).toEqual(["20990101000000"]);
  });

  it("traz corpo por md5 e atributos da função do manifesto", () => {
    const f = fotografia();
    const g = f.functions.find((x: any) => x.name === "guard_checkin_direct_write");
    expect(g.body_md5).toMatch(/^[0-9a-f]{32}$/);
    expect(g.return_type).toBe("trigger");
    expect(g.security_definer).toBe(false);
    expect(g.volatility).toBe("v");
    expect(g.search_path).toBe("public, pg_temp");
  });

  it("regra de acesso traz comando, tipo, papéis, USING e WITH CHECK", () => {
    const r = fotografia().policies.find((x: any) => x.name === "Tenant reads own system events");
    expect(r.cmd).toBe("SELECT");
    expect(r.permissive).toBe("PERMISSIVE");
    expect(r.roles).toEqual(["authenticated"]);
    expect(r.qual).toContain("tenant_id");
    expect(r.with_check).toBe("");
  });

  it("inventário lista função pública que nenhum arquivo cria, só pelo nome", () => {
    const f = fotografia();
    expect(f.inventory.functions).toContain("funcao_sem_arquivo");
  });

  it("não lê dado de negócio: o conteúdo da tabela sentinela não aparece", () => {
    expect(JSON.stringify(fotografia())).not.toContain("SEGREDO-DO-CLIENTE-123");
  });

  it("o classificador aceita a fotografia (migrations ausentes no banco de teste saem como ausente/nao_aplicada, sem erro)", () => {
    const f = fotografia();
    const r = classify({ manifest, files: [], registered: f.registered_versions, snapshot: f });
    expect(Array.isArray(r)).toBe(true);
  });

  it("o hash impresso muda quando o manifesto muda (consulta alterada exige nova autorização)", () => {
    const a = gerarConsulta(manifest).sha256;
    const alterado = JSON.parse(JSON.stringify(manifest));
    alterado.migrations[0].postconditions.push({ kind: "function", name: "outra_funcao" });
    expect(gerarConsulta(alterado).sha256).not.toBe(a);
    expect(gerarConsulta(manifest).sha256).toBe(a);
  });
});
