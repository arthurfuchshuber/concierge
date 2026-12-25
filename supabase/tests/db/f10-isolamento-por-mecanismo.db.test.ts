import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { applyFixture, as, psql, startDb, stopDb } from "./harness";

/**
 * F10 (25/12/2026): cada FORMA de separar uma conta da outra tem um caso negativo de outra conta e o controle positivo
 * da própria conta. Não é um teste por tabela: tabelas com a mesma forma de proteção não se repetem.
 * Funções e políticas são a fotografia do catálogo de produção (fixture), porque várias já diferem das migrations.
 * Formas já provadas em outros arquivos: financeiro dos proprietários (h2), pasta própria de fotos e
 * `user_can_access_property` no funil (h1), `ai_system_events` (m7572), presença sombra (m7513), datas da estadia (h3c).
 */

const FIXTURE = "f10-isolamento.production-snapshot-2026-12-25.sql";

// md5 do corpo em produção (pg_proc.prosrc), lido em 25/12/2026.
const PROD_MD5: Record<string, string> = {
  _may_inspect_user: "1ef70b678a5ec6d9e397e4f7fdd41e8c",
  account_member_role_of: "894263b7a489d03a8095b12307eb35a7",
  can_access_stakeholder_data: "b38ab2dfb0dfcd8532389b2025ab8354",
  can_edit_task_finance: "8bc355ffd5b8f76cbf021b4545c385df",
  can_join_presence_topic: "e5cb741991c29a57ac156c9e34ba6c4d",
  current_verified_email: "07c8fa0ed08ad6ab31ad3c339ea44a50",
  decline_my_account_invite: "797c11e4c0f7743203e11d0ca107b893",
  guest_ai_learning_review: "c42e8eb1ab4f0624f8e628bcb3a169cd",
  has_member_permission: "8cac5192ea2a30dc84a615a548dc2448",
  has_role: "2147361d698f244cb18ed18ec2e3d3a8",
  is_account_member: "4c8447cad7f2405e477fd72c73f99e2f",
  member_can_see_property: "bbf7bcf1338f7e8a30bd064d0d0c8864",
  member_sees_all_properties: "edd40a1dc781927b3a2758c62b872ab8",
  user_can_access_property: "9a2c56066c0c96a277d0d4c24ce86a2b",
  user_is_group_member: "1b69c69397ac9a3c59864b2da92a0c32",
};

// Impressão de cada política em produção (pg_policies), lida em 25/12/2026 com POLICY_PRINT: comando, tipo, papéis,
// USING e WITH CHECK, na forma canônica que o próprio Postgres escreve.
const PROD_POLICY_MD5: Record<string, string> = {
  "public.account_api_keys · Titular gerencia suas chaves de API":
    "5c43aff56349122e6ef7d6b7665a605f",
  "public.account_member_invites · Invitee can view own invite": "f151ae454fa5d9245e106842e4798152",
  "public.account_member_invites · Owners manage invites": "5c43aff56349122e6ef7d6b7665a605f",
  "public.account_user_activities · account_user_activities_select":
    "3221c0b6e3decec0d3e2c43846dd1903",
  "public.channex_calendar_import · calendar_import_select": "e01995b31670c9f7b708ba23f59fbf2c",
  "public.city_reference_groups · groups: members read": "c9d77fc91908f54ab811b918a5e53383",
  "public.city_reference_groups · groups: members update": "567828884840d6fa7c9cd896216441dd",
  "public.guest_ai_learning_entries · learning entries readable by property team":
    "b0b754034a39e97e3c79e35426f8d869",
  "public.guest_push_subscriptions · No direct API access": "18ce770623bdc0207f6dc47946097c0f",
  "public.permission_assignments · Members read their own permission assignments":
    "8f340f6794f8a5ae38f6c519b8a32525",
  "public.permission_assignments · Owners manage permission assignments":
    "e0dce807cfb8bbf3591c8701ae0ea9c1",
  "public.property_owners · Account can manage owners": "b460a06f4516f16eae3d072d57d29df2",
  "public.property_owners · Scoped members see related owners": "36897bd1c27145202187cc9e390d6116",
  "public.tasks · Account can manage tasks": "3fc9cd3bda0666282da59c2062e02e33",
  "realtime.messages · presence: authorized users can read topic":
    "1b77bbb79a562076e8a516818c2bb169",
  "storage.objects · Staff can read chat attachments": "16d293d18355953e7d316e977f16ff40",
  "storage.objects · Staff can upload chat attachments": "0cade3f9a4bf67aa76bc27a5581ded93",
  "storage.objects · assistant-exports owner select": "e736629d5b979188757863aa05802ac6",
};
const POLICY_PRINT = `SELECT schemaname || '.' || tablename || ' · ' || policyname || '=' ||
  md5(concat_ws('|', cmd, permissive, array_to_string(roles, ','), coalesce(qual, '-'), coalesce(with_check, '-')))
  FROM pg_policies`;

const X = {
  OWNER_CONTACT_A: "a0000000-0000-4000-8000-00000000f101",
  GROUP_A: "a0000000-0000-4000-8000-00000000f102",
  INVITE_A: "a0000000-0000-4000-8000-00000000f103",
  LEARN_A: "a0000000-0000-4000-8000-00000000f104",
} as const;

// Só as colunas que as regras leem. Todas as tabelas com GRANT amplo: quem barra tem de ser a RLS.
const SCHEMA = `
CREATE TYPE public.account_member_role AS ENUM ('owner', 'agent', 'viewer');
CREATE TYPE public.account_member_status AS ENUM ('active', 'pending', 'inactive');
ALTER TABLE public.account_members ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.account_members ALTER COLUMN status TYPE public.account_member_status USING status::public.account_member_status;
ALTER TABLE public.account_members ALTER COLUMN role TYPE public.account_member_role USING role::public.account_member_role;
ALTER TABLE public.properties ADD COLUMN owner_contact_id uuid;
ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN email_confirmed_at timestamptz;
CREATE TABLE auth.identities (user_id uuid, provider text, identity_data jsonb);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims', true)::jsonb $$;
CREATE SCHEMA realtime;
GRANT USAGE ON SCHEMA realtime TO anon, authenticated;
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('realtime.topic', true) $$;
CREATE TABLE realtime.messages (id int);
CREATE TABLE public.service_providers (id uuid PRIMARY KEY, account_owner_id uuid, member_user_id uuid);
CREATE TABLE public.property_owners (id uuid PRIMARY KEY, account_owner_id uuid);
CREATE TABLE public.account_api_keys (owner_id uuid);
CREATE TABLE public.channex_calendar_import (property_id uuid);
CREATE TABLE public.tasks (account_owner_id uuid, property_id uuid, title text);
CREATE TABLE public.guest_ai_learning_entries (id uuid PRIMARY KEY, owner_id uuid, property_id uuid, status text,
  decided_by uuid, decided_at timestamptz, decision_note text);
CREATE TABLE public.guest_ai_learning_events (entry_id uuid, status text, actor uuid, note text);
CREATE TABLE public.city_reference_groups (id uuid PRIMARY KEY, name text);
CREATE TABLE public.city_reference_group_members (group_id uuid, property_id uuid);
CREATE TABLE public.account_member_invites (id uuid PRIMARY KEY, owner_id uuid, email text, status text, updated_at timestamptz);
CREATE TABLE public.permission_assignments (tenant_id uuid, user_id uuid);
CREATE TABLE public.account_user_activities (account_owner_id uuid);
CREATE TABLE public.guest_push_subscriptions (id int);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['public.account_api_keys','public.channex_calendar_import','public.tasks','public.guest_ai_learning_entries',
    'public.property_owners','public.city_reference_groups','public.account_member_invites','public.permission_assignments',
    'public.account_user_activities','public.guest_push_subscriptions','realtime.messages'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO anon, authenticated', t);
  END LOOP;
END $$;
GRANT SELECT ON public.account_members TO authenticated;
`;

const SEED_BASE = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_NONE}'),('${P.OUTSIDER}'),('${P.OWNER_B}'),('${P.PROVIDER_B_USER}');
INSERT INTO public.properties (id, owner_id) VALUES ('${ID.PROP_A1}','${P.OWNER_A}'),('${ID.PROP_B}','${P.OWNER_B}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}','${P.AGENT_NONE}','active','agent',true),
  ('${P.OWNER_B}','${P.PROVIDER_B_USER}','active','owner',true);
`;

const SEED = `
UPDATE auth.users SET email = 'pessoa-' || right(id::text, 4) || left(id::text, 1) || '@exemplo.test', email_confirmed_at = now();
INSERT INTO auth.identities SELECT id, 'email', jsonb_build_object('email', email) FROM auth.users;
INSERT INTO public.property_owners VALUES ('${X.OWNER_CONTACT_A}','${P.OWNER_A}');
INSERT INTO public.account_api_keys VALUES ('${P.OWNER_A}');
INSERT INTO public.channex_calendar_import VALUES ('${ID.PROP_A1}');
INSERT INTO public.tasks VALUES ('${P.OWNER_A}','${ID.PROP_A1}','do imóvel'),('${P.OWNER_A}',NULL,'da conta');
INSERT INTO public.guest_ai_learning_entries (id, owner_id, property_id, status) VALUES ('${X.LEARN_A}','${P.OWNER_A}','${ID.PROP_A1}','pending');
INSERT INTO public.city_reference_groups VALUES ('${X.GROUP_A}','grupo de A');
INSERT INTO public.city_reference_group_members VALUES ('${X.GROUP_A}','${ID.PROP_A1}');
INSERT INTO public.account_member_invites SELECT '${X.INVITE_A}','${P.OWNER_A}', email, 'pending', now() FROM auth.users WHERE id = '${P.OUTSIDER}';
INSERT INTO public.permission_assignments VALUES ('${P.OWNER_A}','${P.AGENT_NONE}');
INSERT INTO public.account_user_activities VALUES ('${P.OWNER_A}');
INSERT INTO public.guest_push_subscriptions VALUES (1);
INSERT INTO realtime.messages VALUES (1);
INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-attachments','${ID.PROP_A1}/foto.jpg'),('assistant-exports','${P.OWNER_A}/relatorio.pdf');
`;

const countOf = (table: string, where = "true") => `SELECT count(*) FROM ${table} WHERE ${where}`;
const presence = (kind: string, id: string) =>
  `SET LOCAL realtime.topic = 'presence:${kind}:${id}'; ${countOf("realtime.messages")}`;
const returning = (dml: string) => `WITH w AS (${dml} RETURNING 1) SELECT count(*) FROM w`;

type Case = {
  mechanism: string;
  sql: string;
  /** Quem tem direito, e o que recebe. */
  allowed: string;
  value: string;
  /** Resultado de outra conta: "0"/"f" (a linha não existe para ela) ou recusa explícita. */
  denied: string | RegExp;
  /** Regra enfraquecida que PRECISA ser notada pelo caso negativo. */
  weaken: string;
};

const openFn = (signature: string, returns = "boolean", value = "true") =>
  `CREATE OR REPLACE FUNCTION public.${signature} RETURNS ${returns} LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT ${value} $$;`;
const openPolicy = (name: string, table: string) =>
  `ALTER POLICY "${name}" ON ${table} USING (true);`;

const CASES: Case[] = [
  {
    mechanism: "dono direto da linha (owner_id = pessoa)",
    sql: countOf("public.account_api_keys"),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openPolicy("Titular gerencia suas chaves de API", "public.account_api_keys"),
  },
  {
    mechanism: "dono pelo imóvel (subconsulta em properties)",
    sql: countOf("public.channex_calendar_import"),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openPolicy("calendar_import_select", "public.channex_calendar_import"),
  },
  {
    mechanism: "membro da conta + imóvel (tarefas do imóvel)",
    sql: countOf("public.tasks", "property_id IS NOT NULL"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken:
      openFn("is_account_member(_user_id uuid, _owner_id uuid)") +
      openFn("user_can_access_property(_user_id uuid, _property_id uuid)"),
  },
  {
    mechanism: "membro com a carteira toda (tarefas sem imóvel)",
    sql: countOf("public.tasks", "property_id IS NULL"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken:
      openFn("is_account_member(_user_id uuid, _owner_id uuid)") +
      openFn("member_sees_all_properties(_user_id uuid, _owner_id uuid)"),
  },
  {
    mechanism: "gravação com o id de outra conta (WITH CHECK)",
    sql: returning(`INSERT INTO public.tasks VALUES ('${P.OWNER_A}','${ID.PROP_A1}','nova')`),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: /42501.*row-level security/,
    weaken: `ALTER POLICY "Account can manage tasks" ON public.tasks USING (true) WITH CHECK (true);`,
  },
  {
    mechanism: "equipe que vê o imóvel (member_can_see_property)",
    sql: countOf("public.guest_ai_learning_entries"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken: openFn("member_can_see_property(_user_id uuid, _owner_id uuid, _property_id uuid)"),
  },
  {
    mechanism: "dados de envolvidos (can_access_stakeholder_data + recorte restritivo)",
    sql: countOf("public.property_owners"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken:
      openFn("can_access_stakeholder_data(_user_id uuid, _owner_id uuid)") +
      openFn("member_sees_all_properties(_user_id uuid, _owner_id uuid)"),
  },
  {
    mechanism: "grupo de cidade: leitura (user_is_group_member)",
    sql: countOf("public.city_reference_groups"),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openFn("user_is_group_member(_user_id uuid, _group_id uuid)"),
  },
  {
    mechanism: "grupo de cidade: alteração",
    sql: returning(`UPDATE public.city_reference_groups SET name = 'x'`),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openFn("user_is_group_member(_user_id uuid, _group_id uuid)"),
  },
  {
    mechanism: "convite: só o e-mail confirmado do convidado vê",
    sql: countOf("public.account_member_invites"),
    allowed: P.OUTSIDER,
    value: "1",
    denied: "0",
    weaken: openPolicy("Invitee can view own invite", "public.account_member_invites"),
  },
  {
    mechanism: "convite: só o convidado recusa (decline_my_account_invite)",
    sql: `SELECT public.decline_my_account_invite('${X.INVITE_A}')`,
    allowed: P.OUTSIDER,
    value: "t",
    denied: "f",
    weaken: `DO $$ BEGIN EXECUTE replace(pg_get_functiondef('public.decline_my_account_invite(uuid)'::regprocedure), 'AND lower(email) = caller_email', ''); END $$;`,
  },
  {
    mechanism: "permissões: a própria pessoa ou o titular",
    sql: countOf("public.permission_assignments"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken: openPolicy("Owners manage permission assignments", "public.permission_assignments"),
  },
  {
    mechanism: "permissões: titular não atribui permissão na conta de outro",
    sql: returning(
      `INSERT INTO public.permission_assignments VALUES ('${P.OWNER_A}','${P.AGENT_NONE}')`,
    ),
    allowed: P.OWNER_A,
    value: "1",
    denied: /42501.*row-level security/,
    weaken: `ALTER POLICY "Owners manage permission assignments" ON public.permission_assignments WITH CHECK (true);`,
  },
  {
    mechanism: "titular ou co-titular (vínculo com papel na própria política)",
    sql: countOf("public.account_user_activities"),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openPolicy("account_user_activities_select", "public.account_user_activities"),
  },
  {
    mechanism: "função que decide pela sessão (guest_ai_learning_review)",
    sql: `SELECT public.guest_ai_learning_review('${X.LEARN_A}', 'approve')`,
    allowed: P.OWNER_A,
    value: "approved",
    denied: /not_authorized/,
    weaken: openFn(
      "has_member_permission(_user_id uuid, _owner_id uuid, _permission member_permission)",
    ),
  },
  {
    mechanism: "função que decide pela conta informada (can_edit_task_finance)",
    sql: `SELECT public.can_edit_task_finance('${P.OWNER_A}')`,
    allowed: P.AGENT_NONE,
    value: "t",
    denied: "f",
    weaken: openFn(
      "has_member_permission(_user_id uuid, _owner_id uuid, _permission member_permission)",
    ),
  },
  {
    mechanism: "canal em tempo real do imóvel (can_join_presence_topic)",
    sql: presence("property", ID.PROP_A1),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken: openFn("can_join_presence_topic(_topic text)"),
  },
  {
    mechanism: "canal em tempo real do envolvido",
    sql: presence("stakeholder", X.OWNER_CONTACT_A),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken: openFn("can_access_stakeholder_data(_user_id uuid, _owner_id uuid)"),
  },
  {
    mechanism: "arquivo na pasta do imóvel: leitura",
    sql: countOf("storage.objects", "bucket_id = 'chat-attachments'"),
    allowed: P.AGENT_NONE,
    value: "1",
    denied: "0",
    weaken: openFn("user_can_access_property(_user_id uuid, _property_id uuid)"),
  },
  {
    mechanism: "arquivo na pasta do imóvel: envio",
    sql: `INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-attachments','${ID.PROP_A1}/nova.jpg'); SELECT 'enviado'`,
    allowed: P.AGENT_NONE,
    value: "enviado",
    denied: /42501.*row-level security/,
    weaken: openFn("user_can_access_property(_user_id uuid, _property_id uuid)"),
  },
  {
    mechanism: "arquivo na pasta da pessoa (exportações do Assistente)",
    sql: countOf("storage.objects", "bucket_id = 'assistant-exports'"),
    allowed: P.OWNER_A,
    value: "1",
    denied: "0",
    weaken: openPolicy("assistant-exports owner select", "storage.objects"),
  },
];

const last = (out: string) => out.split("\n").pop();
const user = (uid: string) => ({ kind: "user" as const, uid });

beforeAll(() => {
  startDb(SEED_BASE);
  psql(SCHEMA);
  applyFixture(FIXTURE);
  psql(SEED);
}, 120_000);
afterAll(() => stopDb());

describe("F10 · isolamento entre contas, uma vez por forma de proteção", () => {
  it("as funções testadas são as de produção (md5 do corpo)", () => {
    const rows = psql(
      `SELECT proname || '=' || encode(convert_to(prosrc, 'UTF8'), 'hex') FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN (${Object.keys(
        PROD_MD5,
      )
        .map((n) => `'${n}'`)
        .join(",")})`,
    ).split("\n");
    const md5 = Object.fromEntries(
      rows.map((r) => {
        const [name, hex] = r.split("=") as [string, string];
        return [name, createHash("md5").update(Buffer.from(hex, "hex")).digest("hex")];
      }),
    );
    expect(md5).toEqual(PROD_MD5);
  });

  it("as políticas testadas são as de produção (impressão canônica)", () => {
    const local = Object.fromEntries(
      psql(POLICY_PRINT)
        .split("\n")
        .map((r) => [r.slice(0, r.lastIndexOf("=")), r.slice(r.lastIndexOf("=") + 1)]),
    );
    // Políticas de fotos que o harness já traz das migrations ficam de fora: são provadas em h1-authorization.
    const fromFixture = Object.fromEntries(
      Object.entries(local).filter(([k]) => k in PROD_POLICY_MD5),
    );
    expect(fromFixture).toEqual(PROD_POLICY_MD5);
    const sql = readFileSync(join(process.cwd(), "supabase/tests/db/fixtures", FIXTURE), "utf8");
    expect(sql.match(/^CREATE POLICY/gm)).toHaveLength(Object.keys(PROD_POLICY_MD5).length);
  });

  for (const c of CASES) {
    describe(c.mechanism, () => {
      it("a própria conta alcança", () => {
        const r = as(user(c.allowed), c.sql);
        expect(r.ok ? last(r.out) : r.error).toBe(c.value);
      });
      it("titular e co-titular de outra conta não alcançam", () => {
        for (const uid of [P.OWNER_B, P.PROVIDER_B_USER]) {
          const r = as(user(uid), c.sql);
          if (typeof c.denied === "string") expect(r.ok ? last(r.out) : r.error).toBe(c.denied);
          else expect(r.ok ? r.out : r.error).toMatch(c.denied);
        }
      });
      it("o caso negativo nota a regra enfraquecida", () => {
        // A mudança vive na mesma transação que o as() desfaz: nada vaza para o próximo caso.
        const r = as(
          user(P.OWNER_B),
          `RESET ROLE; ${c.weaken} SET LOCAL ROLE authenticated; ${c.sql}`,
        );
        expect(r.ok ? last(r.out) : r.error).toBe(c.value);
      });
    });
  }

  it("tabela fechada ao cliente: nem anônimo nem titular leem ou gravam", () => {
    for (const actor of [{ kind: "anon" as const }, user(P.OWNER_A)]) {
      expect(as(actor, countOf("public.guest_push_subscriptions"))).toEqual({ ok: true, out: "0" });
      expect(as(actor, "INSERT INTO public.guest_push_subscriptions VALUES (2)").ok).toBe(false);
    }
  });

  it("a fixture só tem estrutura (nenhum INSERT de dado fora de corpo de função)", () => {
    const sql = readFileSync(join(process.cwd(), "supabase/tests/db/fixtures", FIXTURE), "utf8");
    expect(sql.replace(/\$function\$[\s\S]*?\$function\$/g, "")).not.toMatch(/insert\s+into/i);
  });
});
