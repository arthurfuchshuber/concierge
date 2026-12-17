import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { as, psql, splitSql, startDb, stopDb } from "./harness";

/**
 * M7.5.7.2 A3 (O30): o rastro do pedido formal em `ai_system_events` é escrito só pelo servidor e lido pela conta.
 * Banco efêmero com a tabela, os GRANTs e a política da migration que a criou; por cima, os GRANTs de tabela vistos em
 * produção em 17/12/2026 (anon/authenticated com INSERT/UPDATE/DELETE, padrão do Supabase) para provar que é a RLS
 * que barra a escrita, não a falta de privilégio. Nenhuma regra nova; nada é aplicado em produção.
 */

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20260804015245_3995a07e-8536-43bc-a513-193dad730207.sql"),
  "utf8",
);
const TABLE_SQL = splitSql(MIGRATION)
  .map((s) => s.replace(/^(\s*--[^\n]*\n)+/g, "").trim())
  .filter((s) => /ai_system_events/.test(s) && !/^create\s+index/i.test(s));

const EV_A = "a0000000-0000-4000-8000-0000000a3e01";
const EV_B = "b0000000-0000-4000-8000-0000000a3e02";
const CONV_A = "a0000000-0000-4000-8000-0000000a3c01";
const MSG_A = "a0000000-0000-4000-8000-0000000a3a01";

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_NONE}'),('${P.OUTSIDER}'),('${P.SAAS_ADMIN}'),('${P.OWNER_B}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${P.SAAS_ADMIN}', 'admin');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
`;

const insertSql = (id: string, tenant: string) => `
INSERT INTO public.ai_system_events (id, tenant_id, organization_id, actor_type, event_type, event_category, entity_type,
  entity_id, source, channel, metadata, severity, conversation_id, property_id, result)
VALUES ('${id}', '${tenant}', '${tenant}', 'AI_AGENT', 'guest_ai.formal_change_handoff', 'AI_DECISION', 'property_chat_message',
  '${MSG_A}', 'guest_ai', 'airbnb', '{"kinds":["dates"],"channel_outcome":"encaminhamento_registrado"}', 'notice', '${CONV_A}', '${ID.PROP_A1}', 'success')`;

beforeAll(() => {
  startDb(SEED);
  for (const s of TABLE_SQL) psql(s + ";");
  psql("GRANT INSERT, UPDATE, DELETE ON public.ai_system_events TO anon, authenticated;");
  psql(insertSql(EV_A, P.OWNER_A) + ";");
  psql(insertSql(EV_B, P.OWNER_B) + ";");
}, 120_000);
afterAll(() => stopDb());

const count = (uid: string) => {
  const r = as({ kind: "user", uid }, "SELECT count(*) FROM public.ai_system_events");
  if (!r.ok) throw new Error(r.error);
  return Number(r.out.split("\n").pop());
};

describe("A3 · O30 ai_system_events: escrita só do servidor, leitura pela conta", () => {
  it("a migration traz tabela, RLS e a política de leitura", () => {
    expect(TABLE_SQL.some((s) => /create table/i.test(s))).toBe(true);
    expect(TABLE_SQL.some((s) => /enable row level security/i.test(s))).toBe(true);
    expect(TABLE_SQL.some((s) => /create policy/i.test(s))).toBe(true);
  });
  it("titular e membro da conta A leem o evento de A; outra conta e quem é de fora não", () => {
    expect(count(P.OWNER_A)).toBe(1);
    expect(count(P.AGENT_NONE)).toBe(1);
    expect(count(P.OWNER_B)).toBe(1); // só o da própria conta B
    expect(as({ kind: "user", uid: P.OWNER_B }, `SELECT id FROM public.ai_system_events WHERE id = '${EV_A}'`)).toMatchObject({ ok: true, out: "" });
    expect(count(P.OUTSIDER)).toBe(0);
    expect(count(P.SAAS_ADMIN)).toBe(2);
  });
  it("authenticated não insere, não altera e não apaga (RLS), nem na própria conta", () => {
    const ins = as({ kind: "user", uid: P.OWNER_A }, insertSql("a0000000-0000-4000-8000-0000000a3e09", P.OWNER_A));
    expect(ins.ok).toBe(false);
    if (!ins.ok) expect(ins.error).toMatch(/row-level security/);
    const upd = as({ kind: "user", uid: P.OWNER_A }, `WITH w AS (UPDATE public.ai_system_events SET result = 'failure' RETURNING 1) SELECT count(*) FROM w`);
    expect(upd).toMatchObject({ ok: true });
    if (upd.ok) expect(upd.out.split("\n").pop()).toBe("0");
    const del = as({ kind: "user", uid: P.OWNER_A }, `WITH w AS (DELETE FROM public.ai_system_events RETURNING 1) SELECT count(*) FROM w`);
    // DELETE negado de um dos dois jeitos aceitos: erro de permissão/RLS OU zero linhas; nunca linha apagada.
    if (del.ok) expect(del.out.split("\n").pop()).toBe("0");
    else expect(del.error).toMatch(/permission denied|row-level security/);
    // prova pelo estado: o evento da conta A continua lá, inalterado
    const still = as({ kind: "service_role" }, `SELECT result FROM public.ai_system_events WHERE id = '${EV_A}'`);
    expect(still).toMatchObject({ ok: true });
    if (still.ok) expect(still.out.split("\n").pop()).toBe("success");
    expect(as({ kind: "anon" }, insertSql("a0000000-0000-4000-8000-0000000a3e0a", P.OWNER_A)).ok).toBe(false);
  });
  it("o servidor (service_role) grava", () => {
    const r = as({ kind: "service_role" }, insertSql("a0000000-0000-4000-8000-0000000a3e0b", P.OWNER_A));
    expect(r.ok).toBe(true);
  });
});
