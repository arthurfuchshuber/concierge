import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * FASE 1 — blindagem do banco (05/12/2026). Confere, no texto da migration, as decisões que evitam derrubar o
 * sistema: funções usadas em políticas de RLS (ou chamadas pelo cliente do usuário) NUNCA perdem o EXECUTE de
 * `authenticated`; só as 4 internas são revogadas; o search_path preserva auth/extensions; a escrita direta em
 * account_companies não é liberada; billing_terms não expõe as anotações internas; só índices duplicados saem.
 */
const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261205140000_security_and_performance_hardening.sql"), "utf8");
const code = sql.replace(/--.*$/gm, "");
const arrayOf = (name: string) => {
  const m = code.match(new RegExp(`${name}\\s+text\\[\\]\\s*:=\\s*ARRAY\\s*\\[([\\s\\S]*?)\\]`));
  return m ? [...m[1]!.matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1]!) : [];
};

// usadas em políticas de RLS / canal de presença / pelo cliente do usuário (conferido em produção em 05/12/2026)
const MUST_STAY_EXECUTABLE = [
  "has_role", "user_can_access_property", "is_account_member", "has_member_permission", "user_is_group_member",
  "can_access_stakeholder_data", "member_can_see_property", "member_sees_all_properties", "can_join_presence_topic",
  "can_read_permission_catalog", "can_read_system_doc", "current_verified_email", "accept_my_account_invite",
  "decline_my_account_invite", "guest_ai_learning_review", "match_ai_system_docs", "search_ai_system_docs_text",
  "can_manage_stay_authorizations",
];

describe("Fase 1 — blindagem do banco", () => {
  it("cobre as 22 funções SECURITY DEFINER com search_path terminando em pg_temp", () => {
    expect(arrayOf("todas")).toHaveLength(22);
    expect(code).toMatch(/SET search_path = %s, pg_temp/);
  });

  it("nunca revoga função usada em política de RLS ou chamada pelo cliente do usuário", () => {
    const revogar = arrayOf("revogar");
    expect(revogar.sort()).toEqual(["_may_inspect_user", "account_member_role_of", "has_active_subscription", "user_owns_property_in_city"]);
    for (const f of MUST_STAY_EXECUTABLE) expect(revogar, f).not.toContain(f);
    expect(code).not.toMatch(/REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.(has_role|user_can_access_property|is_account_member)/i);
  });

  it("search_path preserva os schemas que cada função já usava (auth, extensions)", () => {
    expect(code).toMatch(/substring\(r\.cfg FROM 'search_path=/);
  });

  it("32 tabelas só de backend: sem privilégio de anon/authenticated + política de service_role", () => {
    const t = arrayOf("so_backend");
    expect(t).toHaveLength(32);
    expect(new Set(t).size).toBe(32);
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.%I FROM anon, authenticated/);
    expect(code).toMatch(/CREATE POLICY "service_role_manage_all" ON public\.%I FOR ALL TO service_role/);
  });

  it("account_companies: o dono só LÊ (escrita direta pularia o validador da Receita)", () => {
    expect(code).toMatch(/GRANT SELECT ON TABLE public\.account_companies TO authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*account_companies TO authenticated/i);
    expect(code).not.toMatch(/account_companies[^;]*FOR ALL TO authenticated/i);
  });

  it("billing_terms: leitura sem as anotações internas do admin (notes, updated_by)", () => {
    const grant = code.match(/GRANT SELECT \(([^)]*)\)\s*ON public\.billing_terms TO authenticated/);
    expect(grant).not.toBeNull();
    expect(grant![1]).not.toMatch(/\bnotes\b|\bupdated_by\b/);
  });

  it("só os 5 índices duplicados saem, todos com IF EXISTS", () => {
    const drops = [...code.matchAll(/DROP INDEX IF EXISTS public\.([a-z_0-9]+);/g)].map((m) => m[1]);
    expect(drops.sort()).toEqual(["city_references_group_idx", "idx_chat_conv_property_last", "idx_chat_msg_conv", "idx_permission_nodes_parent", "property_assignments_unique_link"]);
    expect(code).not.toMatch(/DROP INDEX(?! IF EXISTS)/);
    expect(code).not.toMatch(/property_assignments_tenant_id_property_id_user_id_key;/);
  });

  it("idempotente: só DO $$ com checagem de existência, DROP … IF EXISTS e políticas recriadas", () => {
    for (const m of code.matchAll(/CREATE POLICY "([^"]+)" ON public\.(\w+)/g))
      expect(code, m[1]).toContain(`DROP POLICY IF EXISTS "${m[1]}" ON public.${m[2]}`);
  });

  it("WhatsApp em standby: a migration não toca em nada do WhatsApp", () => {
    expect(code).not.toMatch(/whatsapp/i);
  });
});
