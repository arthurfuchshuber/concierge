import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * RLS uma vez por consulta (29/12/2026). A lentidão geral do painel vinha da conferência de acesso rodando linha
 * a linha (4.283 linhas: 4 s com a RLS, 0,14 s sem). A migration troca a chamada por linha por uma lista calculada
 * uma vez. Estes testes travam o que não pode regredir no repositório; o efeito no banco é conferido pelo PASSO 3
 * da própria migration, que aborta se o acesso de qualquer pessoa mudar.
 */
const DIR = path.resolve(__dirname, "../../../supabase/migrations");
const NAME = "20261229110000_rls_acesso_uma_vez_por_consulta.sql";
const sql = fs.readFileSync(path.join(DIR, NAME), "utf8");
const body = sql.replace(/^\s*--.*$/gm, "");

/** Última migration (pela ordem do nome) que define a função. */
function lastDefinition(fn: string): string | null {
  const re = new RegExp(`CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${fn}\\s*\\(`, "i");
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
  let last: string | null = null;
  for (const f of files) if (re.test(fs.readFileSync(path.join(DIR, f), "utf8"))) last = f;
  return last;
}

describe("RLS: conferência de acesso uma vez por consulta", () => {
  it("a lista de imóveis é calculada dentro de um SELECT, nunca chamada direto por linha", () => {
    expect(body).toContain("= ANY (( SELECT public.accessible_property_ids())::uuid[])");
    expect(body).toContain("( SELECT public.has_role(auth.uid(), ''admin''::public.app_role))");
  });

  it("a função nova continua executável por quem consulta (é usada dentro das políticas)", () => {
    expect(body).toMatch(/GRANT EXECUTE ON FUNCTION public\.accessible_property_ids\(\) TO anon, authenticated, service_role/);
    expect(body).toMatch(/SECURITY DEFINER\s+SET search_path TO 'public', 'pg_temp'/);
  });

  it("espelha as duas travas da função original: sem usuário e troca de senha obrigatória devolvem lista vazia", () => {
    expect(body).toMatch(/WHEN \(SELECT auth\.uid\(\)\) IS NULL THEN '\{\}'::uuid\[\]/);
    expect(body.match(/must_change_password/g)?.length).toBe(2);
    expect(body).toMatch(/am\.status = 'active'/);
    expect(body).toMatch(/am\.all_properties IS TRUE/);
    expect(body).toMatch(/COALESCE\(pa\.status, 'active'\) = 'active'/);
  });

  it("o script prova a equivalência para todas as pessoas e aborta na primeira diferença", () => {
    expect(body).toMatch(/public\.user_can_access_property\(u\.id, p\.id\)/);
    expect(body).toMatch(/IF antigos IS DISTINCT FROM novos THEN\s+RAISE EXCEPTION/);
    expect(body.indexOf("RAISE EXCEPTION")).toBeLessThan(body.lastIndexOf("COMMIT;"));
    expect(body.trimStart().startsWith("BEGIN;")).toBe(true);
  });

  it("só reescreve políticas do esquema public e não reescreve duas vezes a mesma", () => {
    expect(body).toMatch(/WHERE schemaname = 'public'/);
    expect(body).toContain("(?<!SELECT )has_role");
  });

  it("existe o script que devolve cada política ao texto original", () => {
    const undo = fs.readFileSync(path.resolve(__dirname, "../../../docs/banco/20261229_rls_reversao.sql"), "utf8");
    expect(undo.match(/^ALTER POLICY /gm)?.length ?? 0).toBeGreaterThan(100);
    expect(undo.split("\n").filter((l) => l.startsWith("ALTER POLICY ")).join("\n")).not.toContain("accessible_property_ids");
  });

  it("quem redefinir a regra de acesso por imóvel tem de redefinir a lista junto", () => {
    const list = lastDefinition("accessible_property_ids");
    expect(list).not.toBeNull();
    for (const fn of ["user_can_access_property", "member_can_see_property"]) {
      const last = lastDefinition(fn);
      if (last) expect(last <= list!, `${fn} mudou em ${last} sem atualizar accessible_property_ids`).toBe(true);
    }
  });
});
