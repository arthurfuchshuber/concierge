import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * M7.5.13 · migration `20261219120000_guest_ai_presence_shadow.sql` contra POSTGRES REAL e efêmero (nada toca a
 * produção; a migration NÃO está aplicada). Cobre: criação, RLS e leitura pelos membros do imóvel, privilégios da
 * tabela e da RPC, SECURITY DEFINER com search_path fixo, vínculo conversa⇄reserva (outra reserva do mesmo imóvel,
 * reserva de outro imóvel e reserva nula), escopo (tenant, mensagem e evidência de outra conversa ou da equipe),
 * valores inválidos, idempotência (a repetição não altera o registro original) e reaplicação da migration.
 */
const MIG = readFileSync(join(process.cwd(), "supabase/migrations/20261219120000_guest_ai_presence_shadow.sql"), "utf8");

const T = P.OWNER_A;
const PA = ID.PROP_A1;
const PB = ID.PROP_B;
const C1 = "c1000000-0000-4000-8000-000000000001";
const C2 = "c2000000-0000-4000-8000-000000000002";
const C3 = "c3000000-0000-4000-8000-000000000003"; // OUTRA conversa do mesmo imóvel, vinculada à outra reserva
const R1 = "f1000000-0000-4000-8000-000000000001";
const R1B = "f1000000-0000-4000-8000-0000000000bb"; // outra reserva do MESMO imóvel, não vinculada à conversa
const R2 = "f2000000-0000-4000-8000-000000000002";
const M1 = "e1000000-0000-4000-8000-000000000001";
const M1b = "e1000000-0000-4000-8000-000000000002";
const M2 = "e2000000-0000-4000-8000-000000000001"; // mensagem de OUTRA conversa
const MSTAFF = "e1000000-0000-4000-8000-000000000009"; // mensagem da equipe na conversa 1
const HASH = "a".repeat(64);

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_NONE}'),('${P.OUTSIDER}'),('${P.OWNER_B}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
INSERT INTO public.properties (id, owner_id) VALUES ('${PA}', '${P.OWNER_A}'), ('${PB}', '${P.OWNER_B}');
CREATE TABLE public.property_reservations (id uuid PRIMARY KEY, property_id uuid NOT NULL);
CREATE TABLE public.property_chat_conversations (id uuid PRIMARY KEY, property_id uuid NOT NULL, reservation_id uuid);
CREATE TABLE public.property_chat_messages (id uuid PRIMARY KEY, conversation_id uuid NOT NULL, role text, is_internal_note boolean DEFAULT false);
INSERT INTO public.property_reservations VALUES ('${R1}', '${PA}'), ('${R1B}', '${PA}'), ('${R2}', '${PB}');
INSERT INTO public.property_chat_conversations VALUES ('${C1}', '${PA}', '${R1}'), ('${C2}', '${PB}', '${R2}'), ('${C3}', '${PA}', '${R1B}');
INSERT INTO public.property_chat_messages (id, conversation_id, role) VALUES
  ('${M1}', '${C1}', 'user'), ('${M1b}', '${C1}', 'user'), ('${M2}', '${C2}', 'user'), ('${MSTAFF}', '${C1}', 'assistant');
`;

const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "object") return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const args = (msg: string, over: Record<string, unknown> = {}) => ({
  p_tenant_id: T,
  p_property_id: PA,
  p_conversation_id: C1,
  p_trigger_message_id: msg,
  p_reservation_id: R1,
  p_suggestion_id: null,
  p_outcome: "would_conclude",
  p_code: null,
  p_evidence_message_id: msg,
  p_items: [{ kind: "use_report", provenance: "first_person_experience", temporal: "past_or_present_fact", confidence: "high", counted: true, code: null }],
  p_item_count: 1,
  p_counted_count: 1,
  p_policy_version: "presence-policy.1",
  p_contract_version: "presence.1",
  p_prompt_hash: HASH,
  p_regular_path: "none",
  ...over,
});
const callSql = (a: Record<string, unknown>) =>
  `SELECT public.guest_ai_presence_record(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(", ")})`;
/** Executa as chamadas em UMA transação do service_role (com ROLLBACK) e devolve o JSON de cada uma. */
const run = (...calls: Array<Record<string, unknown>>) => {
  const r = as({ kind: "service_role" }, calls.map(callSql).join(";\n"));
  if (!r.ok) throw new Error(r.error);
  return r.out
    .split("\n")
    .filter((l) => l.trim().startsWith("{"))
    .map((l) => JSON.parse(l.trim()) as { result?: string; reason?: string });
};

beforeAll(() => {
  startDb(SEED);
  psql(MIG);
}, 120_000);
afterAll(() => stopDb());

describe("M7.5.13 · auditoria do modo sombra (PostgreSQL real)", () => {
  it("migration sem cron, chamada externa nem escrita em card", () => {
    const sql = MIG.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/cron\.|net\.http|pg_net|http_post|guest_arrival_status|guest_ai_ops_actions/i);
  });

  it("RLS ligada; authenticated só lê; anon nada; ninguém escreve direto", () => {
    expect(psql("select relrowsecurity from pg_class where oid = 'public.guest_ai_presence_shadow'::regclass").trim().split("\n").pop()).toBe("t");
    for (const [role, priv, want] of [
      ["authenticated", "SELECT", "t"],
      ["authenticated", "INSERT", "f"],
      ["authenticated", "UPDATE", "f"],
      ["authenticated", "DELETE", "f"],
      ["anon", "SELECT", "f"],
      ["service_role", "INSERT", "f"],
      ["service_role", "UPDATE", "f"],
      ["service_role", "DELETE", "f"],
    ] as const)
      expect(psql(`select has_table_privilege('${role}', 'public.guest_ai_presence_shadow', '${priv}')`).trim().split("\n").pop(), `${role} ${priv}`).toBe(want);
  });

  it("RPC: só service_role executa; SECURITY DEFINER com search_path fixo", () => {
    const fn = "public.guest_ai_presence_record(uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, jsonb, integer, integer, text, text, text, text)";
    for (const [role, want] of [["anon", "f"], ["authenticated", "f"], ["service_role", "t"]] as const)
      expect(psql(`select has_function_privilege('${role}', '${fn}', 'EXECUTE')`).trim().split("\n").pop(), role).toBe(want);
    expect(psql(`select prosecdef || ' ' || array_to_string(proconfig, ',') from pg_proc where oid = '${fn}'::regprocedure`).trim().split("\n").pop()).toBe("true search_path=pg_catalog, pg_temp");
  });

  it("grava would_conclude e recusa com código; a tabela não tem coluna de texto", () => {
    const [a, b] = run(args(M1), args(M1b, { p_outcome: "refused", p_code: "presence_insufficient", p_evidence_message_id: null, p_counted_count: 0 }));
    expect(a!.result).toBe("recorded");
    expect(b!.result).toBe("recorded");
    const cols = psql("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema='public' and table_name='guest_ai_presence_shadow'").trim().split("\n").pop()!.split(",");
    expect(cols.some((c) => /text|quote|body|content|message_text/.test(c))).toBe(false);
  });

  it("idempotência: a repetição devolve exists e NÃO altera o registro original", () => {
    // dono do banco só para LER o estado (service_role não tem SELECT na tabela, de propósito); a RPC é a mesma
    const out = psql(
      `BEGIN;\n${callSql(args(M1))};\n${callSql(args(M1, { p_outcome: "refused", p_code: "presence_contradiction", p_evidence_message_id: null, p_counted_count: 0 }))};\nSELECT outcome || ' ' || coalesce(code, '-') || ' ' || (select count(*) from public.guest_ai_presence_shadow) FROM public.guest_ai_presence_shadow WHERE trigger_message_id = '${M1}';\nROLLBACK;`,
    );
    const lines = out.split("\n").map((l) => l.trim()).filter(Boolean);
    expect(lines.filter((l) => l.includes('"recorded"'))).toHaveLength(1);
    expect(lines.filter((l) => l.includes('"exists"'))).toHaveLength(1);
    expect(lines.at(-1)).toBe("would_conclude - 1");
  });

  it("vínculo conversa⇄reserva: outra reserva do MESMO imóvel, reserva de outro imóvel e reserva nula são recusadas", () => {
    const rs = run(args(M1, { p_reservation_id: R1B }), args(M1, { p_reservation_id: R2 }), args(M1, { p_reservation_id: null }));
    for (const r of rs) expect(r).toMatchObject({ result: "invalid", reason: "reservation" });
    expect(rs).toHaveLength(3);
  });

  it("escopo: tenant errado, mensagem de outra conversa e evidência de outra conversa ou da equipe são recusados", () => {
    const rs = run(
      args(M1, { p_tenant_id: P.OWNER_B }),
      args(M2),
      args(M1, { p_evidence_message_id: M2 }),
      args(M1, { p_evidence_message_id: MSTAFF }),
    );
    expect(rs.map((r) => r.reason)).toEqual(["scope", "message", "evidence", "evidence"]);
  });

  it("valores inválidos: recusa sem código, código com would_conclude, hash curto, versão fora do padrão, caminho e itens inválidos", () => {
    const overs: Array<Record<string, unknown>> = [
      { p_outcome: "refused", p_code: null },
      { p_outcome: "would_conclude", p_code: "presence_x" },
      { p_prompt_hash: "abc123" },
      { p_policy_version: "Política 1!" },
      { p_regular_path: "talvez" },
      { p_item_count: 9 },
      { p_items: { a: 1 } },
    ];
    const rs = run(...overs.map((o) => args(M1, o)));
    expect(rs).toHaveLength(overs.length);
    for (const r of rs) expect(r.result).toBe("invalid");
  });

  it("membros do imóvel leem a auditoria; outra conta e quem é de fora não", () => {
    psql(`${callSql(args(M1))};`);
    const n = (uid: string) => {
      const r = as({ kind: "user", uid }, "SELECT count(*) FROM public.guest_ai_presence_shadow");
      if (!r.ok) throw new Error(r.error);
      return Number(r.out.split("\n").pop());
    };
    expect(n(P.OWNER_A)).toBe(1);
    expect(n(P.AGENT_NONE)).toBe(1);
    expect(n(P.OWNER_B)).toBe(0);
    expect(n(P.OUTSIDER)).toBe(0);
    const w = as({ kind: "user", uid: P.OWNER_A }, `INSERT INTO public.guest_ai_presence_shadow (tenant_id, property_id, conversation_id, trigger_message_id, outcome, item_count, counted_count, policy_version, contract_version, prompt_hash, regular_path) VALUES ('${T}', '${PA}', '${C1}', '${M1b}', 'would_conclude', 0, 0, 'p.1', 'c.1', '${HASH}', 'none')`);
    expect(w.ok).toBe(false);
  });

  it("reaplicar a migration é inofensivo e não apaga registros", () => {
    const before = psql("select count(*) from public.guest_ai_presence_shadow").trim().split("\n").pop();
    psql(MIG);
    expect(psql("select count(*) from public.guest_ai_presence_shadow").trim().split("\n").pop()).toBe(before);
  });
});
