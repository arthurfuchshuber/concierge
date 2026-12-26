import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildRegistroCurto,
  comandosDeTopo,
} from "../../../tools/migrations/registro-sem-reexecutar.mjs";
import { psql, psqlNotices, startDb, stopDb } from "./harness";

/**
 * Registro curto e único das 3 migrations de 17/12 (030000, 180000, 200000), já presentes em produção sem registro.
 * "statements" guarda só [nome do arquivo, sha256]. Contra Postgres real e efêmero: objetos certos registram as 3;
 * qualquer divergência (em qualquer das 3) aborta sem registro parcial; 2ª execução não muda nada.
 */
const DIR = join(process.cwd(), "supabase/migrations");
const mig = (f: string) => readFileSync(join(DIR, f), "utf8");
const F030 = "20261217030000_h2_r1_vinculo_mesma_conta.sql";
const F180 = "20261217180000_blindagem_divisao_coanfitriao.sql";
const F190 = "20261225190000_cota_coanfitriao_reserva_alterada.sql";
const F200 = "20261217200000_fase49_guarda_plano_membros_convites.sql";
const VERSOES = ["20261217030000", "20261217180000", "20261217200000"];

const SEED = `
CREATE TABLE public.property_owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL
);
CREATE TABLE public.property_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, source text NOT NULL, external_uid text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed', net_total numeric, cleaning_fee numeric, cohost_payout numeric, host_net_payout numeric,
  financial_breakdown jsonb, raw_payload jsonb, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (property_id, source, external_uid));
CREATE TABLE public.subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, status text NOT NULL,
  environment text NOT NULL DEFAULT 'live', current_period_end timestamptz, trial_ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.account_member_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, email text NOT NULL,
  role text NOT NULL DEFAULT 'agent', status text NOT NULL DEFAULT 'pending');
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);
`;

const run = (sql: string): string => {
  try {
    return psqlNotices(sql);
  } catch (e) {
    return String((e as Error).message);
  }
};
const bloco = () => buildRegistroCurto(DIR) as string;
const total = () =>
  psql(
    `SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version IN (${VERSOES.map((v) => `'${v}'`).join(",")})`,
  );
const limpa = () =>
  psql(
    `DELETE FROM supabase_migrations.schema_migrations WHERE version IN (${VERSOES.map((v) => `'${v}'`).join(",")})`,
  );
const restaura = () => {
  psql(mig(F030));
  psql(mig(F180));
  psql(mig(F190));
  psql(mig(F200));
};
const sha = (sql: string) => psql(`SELECT encode(sha256(convert_to($t$${sql}$t$, 'UTF8')), 'hex')`);

describe("registro curto e único das 3 migrations de 17/12", () => {
  beforeAll(() => {
    startDb(SEED);
    restaura();
  });
  afterAll(() => stopDb());

  it("é UM comando, curto (cabe em uma mensagem) e sem BEGIN/COMMIT", () => {
    const sql = bloco();
    expect(comandosDeTopo(sql)).toHaveLength(1);
    expect(sql.length).toBeLessThan(14000);
    expect(sql).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
  });

  it("objetos certos: registra as 3 versões, com statements = [arquivo, sha256] igual ao do arquivo", () => {
    expect(run(bloco())).toMatch(/20261217030000 registrada sem reexecutar/);
    expect(total()).toBe("3");
    for (const [v, f] of [
      ["20261217030000", F030],
      ["20261217180000", F180],
      ["20261217200000", F200],
    ] as const) {
      expect(
        psql(
          `SELECT statements[1] FROM supabase_migrations.schema_migrations WHERE version='${v}'`,
        ),
      ).toBe(`supabase/migrations/${f}`);
      expect(
        psql(
          `SELECT statements[2] FROM supabase_migrations.schema_migrations WHERE version='${v}'`,
        ),
      ).toBe(`sha256:${sha(mig(f))}`);
    }
  });

  it("2ª execução: avisa que já estão registradas e não muda nada", () => {
    const antes = psql(
      `SELECT md5(string_agg(version || statements::text, ',' ORDER BY version)) FROM supabase_migrations.schema_migrations`,
    );
    expect(run(bloco())).toMatch(/as 3 versões já estão registradas e compatíveis/);
    expect(total()).toBe("3");
    expect(
      psql(
        `SELECT md5(string_agg(version || statements::text, ',' ORDER BY version)) FROM supabase_migrations.schema_migrations`,
      ),
    ).toBe(antes);
    limpa();
  });

  it("uma versão já registrada (compatível): registra só as que faltam; com conteúdo diferente: aborta sem tocar nas outras", () => {
    run(bloco());
    psql(`DELETE FROM supabase_migrations.schema_migrations WHERE version='20261217200000'`);
    expect(run(bloco())).toMatch(/20261217200000 registrada sem reexecutar/);
    expect(total()).toBe("3");
    psql(
      `DELETE FROM supabase_migrations.schema_migrations WHERE version IN ('20261217030000','20261217180000')`,
    );
    psql(
      `UPDATE supabase_migrations.schema_migrations SET statements = ARRAY['outro'] WHERE version='20261217200000'`,
    );
    expect(run(bloco())).toMatch(
      /versão 20261217200000 já está no histórico com conteúdo diferente/,
    );
    expect(total()).toBe("1");
    limpa();
  });

  describe("qualquer divergência, em qualquer das 3, aborta SEM registro parcial", () => {
    it("H2-R1: restrição ausente, com outra definição, ou FK simples antiga de volta", () => {
      psql(
        `ALTER TABLE public.owner_loose_documents DROP CONSTRAINT owner_loose_documents_ficha_mesma_conta_fkey`,
      );
      expect(run(bloco())).toMatch(
        /não confere: restrição owner_loose_documents_ficha_mesma_conta_fkey/,
      );
      expect(total()).toBe("0");
      restaura();
      psql(
        `ALTER TABLE public.owner_ledger_entries ADD CONSTRAINT owner_ledger_entries_property_id_fkey FOREIGN KEY (property_id) REFERENCES public.properties(id)`,
      );
      expect(run(bloco())).toMatch(/ainda existe FK simples antiga/);
      expect(total()).toBe("0");
      psql(
        `ALTER TABLE public.owner_ledger_entries DROP CONSTRAINT owner_ledger_entries_property_id_fkey`,
      );
      psql(`ALTER TABLE public.owner_loose_documents DROP CONSTRAINT owner_loose_documents_ficha_mesma_conta_fkey;
            ALTER TABLE public.owner_loose_documents ADD CONSTRAINT owner_loose_documents_ficha_mesma_conta_fkey FOREIGN KEY (stakeholder_id, account_owner_id) REFERENCES public.property_owners(id, account_owner_id) ON DELETE SET NULL (stakeholder_id)`);
      expect(run(bloco())).toMatch(
        /não confere: restrição owner_loose_documents_ficha_mesma_conta_fkey/,
      );
      expect(total()).toBe("0");
      psql(
        `ALTER TABLE public.owner_loose_documents DROP CONSTRAINT owner_loose_documents_ficha_mesma_conta_fkey`,
      );
      restaura();
    });

    it("180000: corpo trocado, gatilho desligado, coluna com padrão, RLS, índice e privilégio a mais", () => {
      psql(
        `CREATE OR REPLACE FUNCTION public.cohost_estimate_apply(p_rule jsonb, p_net numeric, p_cleaning numeric) RETURNS numeric LANGUAGE plpgsql IMMUTABLE AS $b$ begin return 1; end; $b$`,
      );
      expect(run(bloco())).toMatch(/não confere: função cohost_estimate_apply/);
      restaura();
      psql(`ALTER TABLE public.property_reservations DISABLE TRIGGER reservation_payout_guard`);
      expect(run(bloco())).toMatch(/não confere: gatilho reservation_payout_guard/);
      psql(`ALTER TABLE public.property_reservations ENABLE TRIGGER reservation_payout_guard`);
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN net_total_pre_payout SET DEFAULT 0`,
      );
      expect(run(bloco())).toMatch(
        /não confere: coluna property_reservations.net_total_pre_payout/,
      );
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN net_total_pre_payout DROP DEFAULT`,
      );
      psql(`ALTER TABLE public.reservation_payout_events DISABLE ROW LEVEL SECURITY`);
      expect(run(bloco())).toMatch(/não confere: RLS ligada/);
      psql(`ALTER TABLE public.reservation_payout_events ENABLE ROW LEVEL SECURITY`);
      psql(`DROP INDEX public.reservation_payout_events_res_idx`);
      expect(run(bloco())).toMatch(/não confere: índice reservation_payout_events_res_idx/);
      psql(
        `CREATE INDEX reservation_payout_events_res_idx ON public.reservation_payout_events(reservation_id, occurred_at)`,
      );
      for (const quem of ["anon", "authenticated", "PUBLIC"]) {
        psql(`GRANT SELECT ON public.reservation_payout_events TO ${quem}`);
        expect(run(bloco())).toMatch(
          /não confere: privilégios de PUBLIC, anon ou authenticated em reservation_payout_events/,
        );
        psql(`REVOKE ALL ON public.reservation_payout_events FROM ${quem}`);
      }
      expect(total()).toBe("0");
    });

    it("180000: as duas funções com dois md5 aceitos (arquivo e produção sem comentários); um terceiro é recusado", () => {
      const re =
        /create or replace function public\.cohost_rule_for_property\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\1/i;
      const corpo = re
        .exec(mig(F180))![2]!
        .split("\n")
        .filter((l) => !/^\s*--/.test(l))
        .map((l) => l.replace(/\s+--.*$/, ""))
        .join("\n");
      const recria = (c: string) =>
        psql(
          `CREATE OR REPLACE FUNCTION public.cohost_rule_for_property(p_property uuid, p_exclude uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $b$${c}$b$`,
        );
      recria(corpo);
      expect(run(bloco())).toMatch(/registrada sem reexecutar/);
      limpa();
      recria(corpo.replace("0.05", "0.5"));
      expect(run(bloco())).toMatch(/não confere: função cohost_rule_for_property/);
      expect(total()).toBe("0");
      restaura();
    });

    it("200000: EXECUTE a mais, função sem SECURITY DEFINER e gatilho em outro evento", () => {
      for (const quem of ["authenticated", "anon", "PUBLIC"]) {
        psql(`GRANT EXECUTE ON FUNCTION public.guard_account_membership_plan() TO ${quem}`);
        expect(run(bloco())).toMatch(/não confere: EXECUTE de guard_account_membership_plan/);
        psql(`REVOKE EXECUTE ON FUNCTION public.guard_account_membership_plan() FROM ${quem}`);
      }
      psql(`ALTER FUNCTION public.guard_account_membership_plan() SECURITY INVOKER`);
      expect(run(bloco())).toMatch(/não confere: função guard_account_membership_plan/);
      psql(`ALTER FUNCTION public.guard_account_membership_plan() SECURITY DEFINER`);
      psql(`DROP TRIGGER trg_guard_account_invites_plan ON public.account_member_invites;
            CREATE TRIGGER trg_guard_account_invites_plan BEFORE INSERT OR UPDATE ON public.account_member_invites FOR EACH ROW EXECUTE FUNCTION public.guard_account_membership_plan()`);
      expect(run(bloco())).toMatch(/não confere: gatilho trg_guard_account_invites_plan/);
      expect(total()).toBe("0");
      restaura();
    });

    it("objeto ausente (condição NULL): tabela de eventos ou função ausentes abortam", () => {
      psql(`DROP TABLE public.reservation_payout_events CASCADE`);
      expect(run(bloco())).toMatch(/não confere/);
      restaura();
      psql(`DROP FUNCTION public.guard_account_membership_plan() CASCADE`);
      expect(run(bloco())).toMatch(/não confere/);
      expect(total()).toBe("0");
      restaura();
      expect(run(bloco())).toMatch(/registrada sem reexecutar/);
      limpa();
    });
  });

  it("dados e objetos intactos: registrar só grava as linhas do histórico", () => {
    const antes = psql(
      `SELECT md5(string_agg(proname || md5(prosrc), ',' ORDER BY proname)) FROM pg_proc WHERE pronamespace='public'::regnamespace`,
    );
    const cons = psql(
      `SELECT md5(string_agg(conname, ',' ORDER BY conname)) FROM pg_constraint WHERE connamespace='public'::regnamespace`,
    );
    expect(run(bloco())).toMatch(/registrada sem reexecutar/);
    expect(
      psql(
        `SELECT md5(string_agg(proname || md5(prosrc), ',' ORDER BY proname)) FROM pg_proc WHERE pronamespace='public'::regnamespace`,
      ),
    ).toBe(antes);
    expect(
      psql(
        `SELECT md5(string_agg(conname, ',' ORDER BY conname)) FROM pg_constraint WHERE connamespace='public'::regnamespace`,
      ),
    ).toBe(cons);
    expect(psql(`SELECT count(*) FROM public.reservation_payout_events`)).toBe("0");
  });
});
