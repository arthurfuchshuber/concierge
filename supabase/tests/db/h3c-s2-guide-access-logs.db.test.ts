import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { affected, applyFixture, as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * H3-c S2: a migration `20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql` fecha o caminho C3 (UPDATE de
 * qualquer coluna de `guide_access_logs` direto pelo PostgREST). Regras já decididas pelo titular: datas oficiais são
 * gestão (D-H3-5, gravadas pelo servidor depois de `operation_edit`); horário previsto de chegada é execução (D-H3b-2,
 * toda a equipe que vê o imóvel). O oráculo prova o privilégio EFETIVO por perfil, não só a presença dos comandos
 * (parecer do GPT, 17/12/2026).
 */

const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20261217070000_h3c_s2_guide_access_logs_update_por_coluna.sql",
  ),
  "utf8",
);
const FIXTURE = "guide-access-logs.versionado-2026-07-24.sql";

const LOG_A1 = "a0000000-0000-4000-8000-0000000c3c01";
const LOG_B = "b0000000-0000-4000-8000-0000000c3c02";

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_NONE}'),('${P.OUTSIDER}'),
  ('${P.SAAS_ADMIN}'),('${P.OWNER_B}');
INSERT INTO public.properties (id, owner_id) VALUES ('${ID.PROP_A1}', '${P.OWNER_A}'), ('${ID.PROP_B}', '${P.OWNER_B}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${P.SAAS_ADMIN}', 'admin');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true);
`;

const LOGS = `
INSERT INTO public.guide_access_logs (id, property_id, guest_name, checkin_date, checkout_date, guest_arrival_time) VALUES
  ('${LOG_A1}', '${ID.PROP_A1}', 'Hóspede Teste A', '2026-12-20', '2026-12-23', '15:00'),
  ('${LOG_B}', '${ID.PROP_B}', 'Hóspede Teste B', '2026-12-20', '2026-12-23', '15:00');
`;

const u = (uid: string): Actor => ({ kind: "user", uid });
const OWNER_A = u(P.OWNER_A);
const AGENT_EDIT = u(P.AGENT_EDIT);
const AGENT_VIEW = u(P.AGENT_NONE); // membro ativo que vê o imóvel, sem operation_edit
const OUTSIDER = u(P.OUTSIDER);
const SAAS_ADMIN = u(P.SAAS_ADMIN); // admin SaaS que NÃO é membro da conta A
const OWNER_B = u(P.OWNER_B);

const setTime = (log: string) =>
  `UPDATE public.guide_access_logs SET guest_arrival_time = '18:30' WHERE id = '${log}'`;
const setDates = (log: string) =>
  `UPDATE public.guide_access_logs SET checkin_date = '2026-12-21', checkout_date = '2026-12-24' WHERE id = '${log}'`;
const OTHER_COLUMNS = [
  "checkin_date = '2026-12-21'",
  "checkout_date = NULL",
  "guest_name = 'x'",
  "guest_phone = 'x'",
  "reservation_code = 'x'",
  "property_id = property_id",
  "guest_documents = NULL",
];

/** Privilégio de UPDATE efetivo (com herança) por papel: tabela inteira e colunas, numa linha estável. */
const PRIVS = `
SELECT string_agg(r || ':' || CASE WHEN has_table_privilege(r, 'public.guide_access_logs', 'UPDATE') THEN 'TABELA' ELSE
  coalesce((SELECT string_agg(a.attname, ',' ORDER BY a.attname) FROM pg_attribute a
             WHERE a.attrelid = 'public.guide_access_logs'::regclass AND a.attnum > 0 AND NOT a.attisdropped
               AND has_column_privilege(r, 'public.guide_access_logs', a.attname, 'UPDATE')), '-') END, ' ' ORDER BY r)
  FROM unnest(ARRAY['anon','authenticated','public','service_role']) r`;

function migrate(sql = MIGRATION): string {
  try {
    psql(sql);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

function deniedColumn(actor: Actor, set: string, log = LOG_A1): string {
  const r = as(actor, `UPDATE public.guide_access_logs SET ${set} WHERE id = '${log}'`);
  return r.ok ? "PERMITIDO" : r.error;
}

beforeAll(() => {
  startDb(SEED);
  applyFixture(FIXTURE);
  psql(LOGS);
});
afterAll(() => stopDb());

describe("H3-c S2 · antes da migration (caminho C3 aberto)", () => {
  it("quem só vê o imóvel muda as datas oficiais direto pelo PostgREST (o furo que a S2 fecha)", () => {
    expect(affected(AGENT_VIEW, setDates(LOG_A1))).toBe(1);
    expect(psql(PRIVS)).toBe("anon:- authenticated:TABELA public:- service_role:TABELA");
  });
});

describe("H3-c S2 · depois da migration (privilégio efetivo por perfil)", () => {
  beforeAll(() => {
    expect(migrate()).toBe("");
  });

  it("authenticated fica só com UPDATE em guest_arrival_time; anon e PUBLIC sem UPDATE; service_role intacto", () => {
    expect(psql(PRIVS)).toBe(
      "anon:- authenticated:guest_arrival_time public:- service_role:TABELA",
    );
  });

  it("horário previsto de chegada: toda a equipe que vê o imóvel altera (D-H3b-2)", () => {
    expect(affected(OWNER_A, setTime(LOG_A1))).toBe(1);
    expect(affected(AGENT_EDIT, setTime(LOG_A1))).toBe(1);
    expect(affected(AGENT_VIEW, setTime(LOG_A1))).toBe(1);
  });

  it("horário previsto de chegada: quem não vê o imóvel não alcança a linha (RLS)", () => {
    expect(affected(OUTSIDER, setTime(LOG_A1))).toBe(0);
    expect(affected(OWNER_B, setTime(LOG_A1))).toBe(0);
    expect(affected(OWNER_A, setTime(LOG_B))).toBe(0);
    const adminSees = psql(
      `SELECT public.user_can_access_property('${P.SAAS_ADMIN}', '${ID.PROP_A1}')`,
    );
    expect(affected(SAAS_ADMIN, setTime(LOG_A1))).toBe(adminSees === "t" ? 1 : 0);
  });

  it("datas oficiais e demais colunas: nenhum perfil autenticado grava direto (nem titular, nem operation_edit)", () => {
    for (const actor of [OWNER_A, AGENT_EDIT, AGENT_VIEW, OUTSIDER, SAAS_ADMIN, OWNER_B]) {
      for (const set of OTHER_COLUMNS) {
        expect(deniedColumn(actor, set)).toMatch(/permission denied for table guide_access_logs/);
      }
      expect(
        deniedColumn(actor, "guest_arrival_time = '18:30', checkin_date = '2026-12-21'"),
      ).toMatch(/permission denied/);
    }
  });

  it("anon não altera nem o horário", () => {
    expect(deniedColumn({ kind: "anon" }, "guest_arrival_time = '18:30'")).toMatch(
      /permission denied/,
    );
  });

  it("o servidor (service_role) continua gravando as datas depois da autorização no código", () => {
    expect(affected({ kind: "service_role" }, setDates(LOG_A1))).toBe(1);
  });

  it("idempotente: aplicar de novo não muda nada", () => {
    const before = psql(PRIVS);
    expect(migrate()).toBe("");
    expect(psql(PRIVS)).toBe(before);
  });
});

describe("H3-c S2 · estados de partida piores que o versionado", () => {
  it("authenticated com ALL na tabela e PUBLIC com UPDATE: a migration fecha igual", () => {
    psql(
      `GRANT ALL ON public.guide_access_logs TO authenticated; GRANT UPDATE ON public.guide_access_logs TO PUBLIC;`,
    );
    expect(migrate()).toBe("");
    expect(psql(PRIVS)).toBe(
      "anon:- authenticated:guest_arrival_time public:- service_role:TABELA",
    );
    psql(
      `REVOKE INSERT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.guide_access_logs FROM authenticated;`,
    );
  });

  it("UPDATE concedido só em coluna (sem UPDATE de tabela) também é retirado", () => {
    psql(
      `GRANT UPDATE (checkin_date, guest_name) ON public.guide_access_logs TO authenticated, anon;`,
    );
    expect(psql(PRIVS)).toBe(
      "anon:checkin_date,guest_name authenticated:checkin_date,guest_arrival_time,guest_name public:- service_role:TABELA",
    );
    expect(migrate()).toBe("");
    expect(psql(PRIVS)).toBe(
      "anon:- authenticated:guest_arrival_time public:- service_role:TABELA",
    );
  });

  it("UPDATE herdado de outro papel: a migration ABORTA (não corrige em silêncio) e nada muda", () => {
    psql(
      `CREATE ROLE h3c_herda NOLOGIN; GRANT UPDATE ON public.guide_access_logs TO h3c_herda; GRANT h3c_herda TO authenticated;`,
    );
    const before = psql(PRIVS);
    expect(migrate()).toMatch(/H3-c S2: authenticated ainda tem UPDATE na tabela inteira/);
    expect(psql(PRIVS)).toBe(before);
    psql(
      `REVOKE h3c_herda FROM authenticated; REVOKE ALL ON public.guide_access_logs FROM h3c_herda; DROP ROLE h3c_herda;`,
    );
    expect(migrate()).toBe("");
  });
});

describe("H3-c S2 · mutantes (cada um precisa ser reprovado pelo oráculo)", () => {
  const CORRECT = "anon:- authenticated:guest_arrival_time public:- service_role:TABELA";
  const START = `GRANT UPDATE ON public.guide_access_logs TO authenticated; GRANT UPDATE (guest_name) ON public.guide_access_logs TO anon;`;
  const INHERIT = `CREATE ROLE h3c_mut NOLOGIN; GRANT UPDATE ON public.guide_access_logs TO h3c_mut; GRANT h3c_mut TO authenticated;`;
  const UNINHERIT = `REVOKE h3c_mut FROM authenticated; REVOKE ALL ON public.guide_access_logs FROM h3c_mut; DROP ROLE h3c_mut;`;
  const mutants: Array<[string, (s: string) => string, string, string]> = [
    [
      "sem GRANT do horário",
      (s) => s.replace(/  GRANT UPDATE \(guest_arrival_time\)[^\n]*\n/, ""),
      START,
      "",
    ],
    [
      "sem REVOKE de tabela",
      (s) =>
        s.replace(
          /  REVOKE UPDATE ON public\.guide_access_logs FROM PUBLIC, anon, authenticated;\n/,
          "",
        ),
      START,
      "",
    ],
    [
      "REVOKE sem anon",
      (s) => s.replace("FROM PUBLIC, anon, authenticated;", "FROM PUBLIC, authenticated;"),
      START,
      "",
    ],
    [
      "GRANT amplo em vez de por coluna",
      (s) => s.replace("GRANT UPDATE (guest_arrival_time) ON", "GRANT UPDATE ON"),
      START,
      "",
    ],
    [
      "sem pós-condição (herança passa calada)",
      (s) => s.replace(/  -- Pós-condição[\s\S]*?  END LOOP;\n  END LOOP;\n/, ""),
      START + INHERIT,
      UNINHERIT,
    ],
    // Equivalente (não entra): tirar o teste de UPDATE de TABELA da pós-condição. UPDATE de tabela implica
    // has_column_privilege em todas as colunas, então o laço por coluna aborta do mesmo jeito; o teste de tabela só
    // deixa a mensagem mais clara.
  ];

  for (const [name, mutate, setup, teardown] of mutants) {
    it(`mutante morto: ${name}`, () => {
      const m = mutate(MIGRATION);
      expect(m).not.toBe(MIGRATION);
      psql(setup);
      let killed: boolean;
      try {
        const err = migrate(m);
        const privs = psql(PRIVS);
        // com herança, a migration correta ABORTA; sem herança, ela fecha em CORRECT
        killed = setup.includes("h3c_mut") ? err === "" : !(err === "" && privs === CORRECT);
      } finally {
        if (teardown) psql(teardown);
        psql(`GRANT UPDATE ON public.guide_access_logs TO authenticated;`);
      }
      expect(killed).toBe(true);
      expect(migrate()).toBe("");
      expect(psql(PRIVS)).toBe(CORRECT);
    });
  }
});
