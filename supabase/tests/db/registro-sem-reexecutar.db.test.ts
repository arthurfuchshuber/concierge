import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildRegistro,
  comandosDeTopo,
  md5CorpoNoArquivo,
} from "../../../tools/migrations/registro-sem-reexecutar.mjs";
import { psql, psqlNotices, startDb, stopDb } from "./harness";

/**
 * Registro no histórico SEM reexecutar (reconciliação de histórico das migrations de 17/12 já presentes em produção).
 * O bloco confere o catálogo item a item e só então grava a versão; qualquer divergência aborta e nada é gravado.
 * Contra Postgres real e efêmero: objetos certos registram; corpo trocado, gatilho desligado, coluna diferente e
 * privilégio a mais abortam; a segunda execução não muda nada; dados e objetos ficam intactos.
 */
const DIR = join(process.cwd(), "supabase/migrations");
const mig = (f: string) => readFileSync(join(DIR, f), "utf8");
const F180 = "20261217180000_blindagem_divisao_coanfitriao.sql";
const F190 = "20261225190000_cota_coanfitriao_reserva_alterada.sql";
const F200 = "20261217200000_fase49_guarda_plano_membros_convites.sql";
const V180 = "20261217180000";
const V200 = "20261217200000";

const SEED = `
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
const reg = (v: string) =>
  psql(`SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '${v}'`);
const limpa = (v: string) =>
  psql(`DELETE FROM supabase_migrations.schema_migrations WHERE version = '${v}'`);
const bloco = (v: string) => buildRegistro(v, DIR) as string;

/** Corpo do arquivo sem comentários (de linha inteira e de fim de linha): o que a produção guarda (lido em 26/12/2026). */
const semComentarios = (sql: string, nome: string) => {
  const re = new RegExp(
    `create or replace function public\\.${nome}\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)([\\s\\S]*?)\\1`,
    "i",
  );
  return re
    .exec(sql)![2]!
    .split("\n")
    .filter((l) => !/^\s*--/.test(l))
    .map((l) => l.replace(/\s+--.*$/, ""))
    .join("\n");
};
/** Corpo exato do arquivo (entre os dollar quotes). */
const corpoArquivo = (sql: string, nome: string) =>
  new RegExp(
    `create or replace function public\\.${nome}\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)([\\s\\S]*?)\\1`,
    "i",
  ).exec(sql)![2]!;
const md5 = (s: string) => psql(`SELECT md5($t$${s}$t$)`);

describe("registro sem reexecutar · 20261217180000 e 20261217200000", () => {
  beforeAll(() => {
    startDb(SEED);
    psql(mig(F180));
    psql(mig(F190));
    psql(mig(F200));
  });
  afterAll(() => stopDb());

  describe("o bloco", () => {
    it("é UM comando (um único DO), sem controle de transação, e traz o sha256 do arquivo versionado", () => {
      for (const [v, f] of [
        [V180, F180],
        [V200, F200],
      ] as const) {
        const sql = bloco(v);
        expect(comandosDeTopo(sql)).toHaveLength(1);
        expect(sql).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
        const sha = psql(`SELECT encode(sha256(convert_to($t$${mig(f)}$t$, 'UTF8')), 'hex')`);
        expect(sql).toContain(`sha256 do arquivo versionado: ${sha}`);
      }
    });

    it("statements gravados reproduzem todos os comandos do arquivo (180000: 21; 200000: 6)", () => {
      expect(comandosDeTopo(mig(F180))).toHaveLength(21);
      expect(comandosDeTopo(mig(F200))).toHaveLength(6);
      // nenhum comando perdido: concatenados, contêm o texto de cada função do arquivo
      expect(comandosDeTopo(mig(F180)).join(";")).toContain("cohost_rule_for_property");
    });

    it("trava consultiva de chave estável ANTES das conferências", () => {
      const sql = bloco(V180);
      expect(sql.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(0);
      expect(sql.indexOf("pg_advisory_xact_lock")).toBeLessThan(
        sql.indexOf("RAISE EXCEPTION 'REGISTRO: não confere"),
      );
    });
  });

  describe("comentários: a única diferença entre o arquivo e a produção", () => {
    it("o corpo do arquivo SEM comentários tem exatamente o md5 aceito (prova reproduzível)", () => {
      const f180 = mig(F180);
      expect(md5(semComentarios(f180, "cohost_rule_for_property"))).toBe(
        "1f239cc8de8a8c7a479a8dc19eedafeb",
      );
      expect(md5(semComentarios(f180, "trg_reservation_payout_after"))).toBe(
        "4af14b8b63ee1e91b23358566650f7ad",
      );
      expect(md5CorpoNoArquivo(f180, "cohost_rule_for_property")).not.toBe(
        "1f239cc8de8a8c7a479a8dc19eedafeb",
      );
    });
  });

  describe("20261217180000 (blindagem da divisão do coanfitrião)", () => {
    const restaura = () => {
      psql(mig(F180));
      psql(mig(F190));
    };
    const recria = (n: string, args: string, ret: string, cfg: string, corpo: string) =>
      psql(
        `CREATE OR REPLACE FUNCTION public.${n}(${args}) RETURNS ${ret} LANGUAGE plpgsql ${cfg} AS $b$${corpo}$b$;`,
      );

    it("objetos certos (arquivo, e corpo das duas funções sem comentários): REGISTRA, uma vez", () => {
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      expect(reg(V180)).toBe("1");
      expect(
        psql(`SELECT name FROM supabase_migrations.schema_migrations WHERE version='${V180}'`),
      ).toBe("blindagem_divisao_coanfitriao");
      expect(
        psql(
          `SELECT array_length(statements, 1) FROM supabase_migrations.schema_migrations WHERE version='${V180}'`,
        ),
      ).toBe("21");
    });

    it("2ª execução: avisa 'já registrada e compatível' e não muda nada", () => {
      const antes = psql(
        `SELECT md5(statements::text) FROM supabase_migrations.schema_migrations WHERE version='${V180}'`,
      );
      const out = run(bloco(V180));
      expect(out).toMatch(/já registrada e compatível/);
      expect(out).not.toMatch(/registrada sem reexecutar/);
      expect(reg(V180)).toBe("1");
      expect(
        psql(
          `SELECT md5(statements::text) FROM supabase_migrations.schema_migrations WHERE version='${V180}'`,
        ),
      ).toBe(antes);
      limpa(V180);
    });

    it("corpos aceitos: o do arquivo E o da produção (sem comentários); um terceiro é RECUSADO", () => {
      const f180 = mig(F180);
      // 1) corpo da produção (sem comentários): passa
      recria(
        "cohost_rule_for_property",
        "p_property uuid, p_exclude uuid DEFAULT NULL",
        "jsonb",
        "STABLE SET search_path = public",
        semComentarios(f180, "cohost_rule_for_property"),
      );
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      limpa(V180);
      // 2) um terceiro corpo (mudança de lógica): aborta
      recria(
        "cohost_rule_for_property",
        "p_property uuid, p_exclude uuid DEFAULT NULL",
        "jsonb",
        "STABLE SET search_path = public",
        semComentarios(f180, "cohost_rule_for_property").replace("0.05", "0.5"),
      );
      expect(run(bloco(V180))).toMatch(/não confere: função cohost_rule_for_property/);
      expect(reg(V180)).toBe("0");
      // 3) um terceiro corpo que só difere por um comentário a mais: também aborta (não se normaliza)
      recria(
        "cohost_rule_for_property",
        "p_property uuid, p_exclude uuid DEFAULT NULL",
        "jsonb",
        "STABLE SET search_path = public",
        `${semComentarios(f180, "cohost_rule_for_property")}\n-- outro comentario`,
      );
      expect(run(bloco(V180))).toMatch(/não confere: função cohost_rule_for_property/);
      restaura();
      expect(reg(V180)).toBe("0");
    });

    it("corpo trocado na guarda: aborta e nada é gravado", () => {
      recria(
        "trg_reservation_payout_guard",
        "",
        "trigger",
        "SET search_path = public",
        `${corpoArquivo(mig(F190), "trg_reservation_payout_guard")}\n-- x`,
      );
      expect(run(bloco(V180))).toMatch(/não confere: função trg_reservation_payout_guard/);
      expect(reg(V180)).toBe("0");
      restaura();
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      limpa(V180);
    });

    it("função com search_path diferente (mesmo corpo): aborta", () => {
      recria(
        "cohost_estimate_apply",
        "p_rule jsonb, p_net numeric, p_cleaning numeric",
        "numeric",
        "SET search_path = public",
        corpoArquivo(mig(F180), "cohost_estimate_apply"),
      );
      expect(run(bloco(V180))).toMatch(/não confere: função cohost_estimate_apply/);
      restaura();
      expect(reg(V180)).toBe("0");
    });

    it("gatilho desligado: aborta", () => {
      psql(`ALTER TABLE public.property_reservations DISABLE TRIGGER reservation_payout_after`);
      expect(run(bloco(V180))).toMatch(/não confere: gatilho reservation_payout_after/);
      psql(`ALTER TABLE public.property_reservations ENABLE TRIGGER reservation_payout_after`);
      expect(reg(V180)).toBe("0");
    });

    it("gatilho com outra definição (AFTER trocado por BEFORE): aborta", () => {
      psql(`DROP TRIGGER reservation_payout_after ON public.property_reservations;
            CREATE TRIGGER reservation_payout_after BEFORE INSERT OR UPDATE ON public.property_reservations FOR EACH ROW EXECUTE FUNCTION public.trg_reservation_payout_after();`);
      expect(run(bloco(V180))).toMatch(/não confere: gatilho reservation_payout_after/);
      psql(`DROP TRIGGER reservation_payout_after ON public.property_reservations;
            CREATE TRIGGER reservation_payout_after AFTER INSERT OR UPDATE ON public.property_reservations FOR EACH ROW EXECUTE FUNCTION public.trg_reservation_payout_after();`);
      expect(reg(V180)).toBe("0");
    });

    it("coluna diferente (tipo, ou com valor padrão): aborta", () => {
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN cohost_payout_estimate SET DEFAULT 0`,
      );
      expect(run(bloco(V180))).toMatch(
        /não confere: coluna property_reservations.cohost_payout_estimate/,
      );
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN cohost_payout_estimate DROP DEFAULT`,
      );
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN net_total_pre_payout TYPE integer USING net_total_pre_payout::integer`,
      );
      expect(run(bloco(V180))).toMatch(
        /não confere: coluna property_reservations.net_total_pre_payout/,
      );
      psql(
        `ALTER TABLE public.property_reservations ALTER COLUMN net_total_pre_payout TYPE numeric`,
      );
      expect(reg(V180)).toBe("0");
    });

    it("tabela de eventos: RLS desligada, privilégio a mais (anon, authenticated, PUBLIC), coluna e índice trocados abortam", () => {
      psql(`ALTER TABLE public.reservation_payout_events DISABLE ROW LEVEL SECURITY`);
      expect(run(bloco(V180))).toMatch(/não confere: RLS ligada/);
      psql(`ALTER TABLE public.reservation_payout_events ENABLE ROW LEVEL SECURITY`);
      for (const quem of ["anon", "authenticated", "PUBLIC"]) {
        psql(`GRANT SELECT ON public.reservation_payout_events TO ${quem}`);
        expect(run(bloco(V180))).toMatch(
          /não confere: sem nenhum privilégio de PUBLIC, anon ou authenticated em reservation_payout_events/,
        );
        psql(`REVOKE ALL ON public.reservation_payout_events FROM ${quem}`);
      }
      psql(`GRANT USAGE ON SEQUENCE public.reservation_payout_events_id_seq TO authenticated`);
      expect(run(bloco(V180))).toMatch(/reservation_payout_events_id_seq/);
      psql(`REVOKE ALL ON SEQUENCE public.reservation_payout_events_id_seq FROM authenticated`);
      psql(`ALTER TABLE public.reservation_payout_events ADD COLUMN extra text`);
      expect(run(bloco(V180))).toMatch(/não confere: tabela reservation_payout_events/);
      psql(`ALTER TABLE public.reservation_payout_events DROP COLUMN extra`);
      psql(
        `DROP INDEX public.reservation_payout_events_res_idx; CREATE INDEX reservation_payout_events_res_idx ON public.reservation_payout_events (reservation_id)`,
      );
      expect(run(bloco(V180))).toMatch(/não confere: índice reservation_payout_events_res_idx/);
      psql(
        `DROP INDEX public.reservation_payout_events_res_idx; CREATE INDEX reservation_payout_events_res_idx ON public.reservation_payout_events USING btree (reservation_id, occurred_at)`,
      );
      expect(reg(V180)).toBe("0");
    });

    it("objeto AUSENTE (condição vira NULL): índice, tabela de eventos, coluna e função ausentes abortam, não registram", () => {
      psql(`DROP INDEX public.reservation_payout_events_res_idx`);
      expect(run(bloco(V180))).toMatch(/não confere: índice reservation_payout_events_res_idx/);
      expect(reg(V180)).toBe("0");
      psql(`DROP TABLE public.reservation_payout_events CASCADE`);
      expect(run(bloco(V180))).toMatch(
        /não confere: (tabela reservation_payout_events|RLS ligada|índice)/,
      );
      expect(reg(V180)).toBe("0");
      psql(`ALTER TABLE public.property_reservations DROP COLUMN net_total_pre_payout`);
      expect(run(bloco(V180))).toMatch(/não confere/);
      psql(`DROP FUNCTION public.cohost_estimate_apply(jsonb, numeric, numeric)`);
      expect(run(bloco(V180))).toMatch(/não confere/);
      expect(reg(V180)).toBe("0");
      restaura();
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      limpa(V180);
    });

    it("gatilho de mesmo nome em OUTRA tabela não vale (preso por tgrelid)", () => {
      psql(`CREATE TABLE public.outra_tabela (id int);
            DROP TRIGGER reservation_payout_guard ON public.property_reservations;
            CREATE TRIGGER reservation_payout_guard BEFORE INSERT OR UPDATE ON public.outra_tabela FOR EACH ROW EXECUTE FUNCTION public.trg_reservation_payout_guard();`);
      expect(run(bloco(V180))).toMatch(/não confere: gatilho reservation_payout_guard/);
      psql(`DROP TABLE public.outra_tabela`);
      restaura();
      expect(reg(V180)).toBe("0");
    });

    it("sequence e tabela com ACL padrão (relacl nulo): a conferência usa o tipo certo de objeto e aprova", () => {
      psql(`ALTER SEQUENCE public.reservation_payout_events_id_seq OWNER TO CURRENT_USER`);
      // zera a ACL: volta ao padrão do tipo (só o dono), sem erro de tipo desconhecido na conferência
      psql(
        `UPDATE pg_class SET relacl = NULL WHERE oid IN ('public.reservation_payout_events_id_seq'::regclass, 'public.reservation_payout_events'::regclass)`,
      );
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      limpa(V180);
    });

    it("histórico com a mesma versão e conteúdo diferente: aborta sem alterar", () => {
      psql(
        `INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${V180}', 'blindagem_divisao_coanfitriao', ARRAY['outro']);`,
      );
      expect(run(bloco(V180))).toMatch(/já está no histórico com conteúdo diferente/);
      expect(
        psql(
          `SELECT statements[1] FROM supabase_migrations.schema_migrations WHERE version='${V180}'`,
        ),
      ).toBe("outro");
      limpa(V180);
    });

    it("dados e objetos intactos depois de tudo: registrar não cria, altera nem apaga nada além da linha do histórico", () => {
      const antes = psql(
        `SELECT md5(string_agg(proname || md5(prosrc), ',' ORDER BY proname)) FROM pg_proc WHERE pronamespace='public'::regnamespace`,
      );
      psql(
        `INSERT INTO public.property_reservations (property_id, source, external_uid) VALUES (gen_random_uuid(), 'manual', 'X1')`,
      );
      const linhas = psql(`SELECT count(*) FROM public.property_reservations`);
      expect(run(bloco(V180))).toMatch(/registrada sem reexecutar/);
      expect(
        psql(
          `SELECT md5(string_agg(proname || md5(prosrc), ',' ORDER BY proname)) FROM pg_proc WHERE pronamespace='public'::regnamespace`,
        ),
      ).toBe(antes);
      expect(psql(`SELECT count(*) FROM public.property_reservations`)).toBe(linhas);
      expect(psql(`SELECT count(*) FROM public.reservation_payout_events`)).toBe("0");
      limpa(V180);
    });
  });

  describe("20261217200000 (guarda de plano de membros e convites)", () => {
    it("objetos certos: REGISTRA; 2ª execução não muda nada", () => {
      expect(run(bloco(V200))).toMatch(/registrada sem reexecutar/);
      expect(reg(V200)).toBe("1");
      expect(run(bloco(V200))).toMatch(/já registrada e compatível/);
      expect(reg(V200)).toBe("1");
      limpa(V200);
    });

    it("corpo trocado, função sem SECURITY DEFINER ou com outro search_path: aborta", () => {
      const corpo = corpoArquivo(mig(F200), "guard_account_membership_plan");
      psql(
        `CREATE OR REPLACE FUNCTION public.guard_account_membership_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $b$${corpo}\n-- x$b$;`,
      );
      expect(run(bloco(V200))).toMatch(/não confere: função guard_account_membership_plan/);
      psql(
        `CREATE OR REPLACE FUNCTION public.guard_account_membership_plan() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $b$${corpo}$b$;`,
      );
      expect(run(bloco(V200))).toMatch(/não confere: função guard_account_membership_plan/);
      psql(
        `CREATE OR REPLACE FUNCTION public.guard_account_membership_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $b$${corpo}$b$;`,
      );
      expect(run(bloco(V200))).toMatch(/não confere: função guard_account_membership_plan/);
      psql(mig(F200));
      expect(reg(V200)).toBe("0");
    });

    it("gatilho desligado, ausente ou em outro evento: aborta", () => {
      psql(`ALTER TABLE public.account_members DISABLE TRIGGER trg_guard_account_members_plan`);
      expect(run(bloco(V200))).toMatch(/não confere: gatilho trg_guard_account_members_plan/);
      psql(`ALTER TABLE public.account_members ENABLE TRIGGER trg_guard_account_members_plan`);
      psql(`DROP TRIGGER trg_guard_account_invites_plan ON public.account_member_invites`);
      expect(run(bloco(V200))).toMatch(/não confere: gatilho trg_guard_account_invites_plan/);
      psql(
        `CREATE TRIGGER trg_guard_account_invites_plan BEFORE INSERT OR UPDATE ON public.account_member_invites FOR EACH ROW EXECUTE FUNCTION public.guard_account_membership_plan()`,
      );
      expect(run(bloco(V200))).toMatch(/não confere: gatilho trg_guard_account_invites_plan/);
      psql(`DROP TRIGGER trg_guard_account_invites_plan ON public.account_member_invites;
            CREATE TRIGGER trg_guard_account_invites_plan BEFORE INSERT ON public.account_member_invites FOR EACH ROW EXECUTE FUNCTION public.guard_account_membership_plan()`);
      expect(reg(V200)).toBe("0");
    });

    it("EXECUTE a mais (authenticated, anon ou PUBLIC): aborta", () => {
      for (const quem of ["authenticated", "anon", "PUBLIC"]) {
        psql(`GRANT EXECUTE ON FUNCTION public.guard_account_membership_plan() TO ${quem}`);
        expect(run(bloco(V200))).toMatch(/não confere: EXECUTE de guard_account_membership_plan/);
        psql(`REVOKE EXECUTE ON FUNCTION public.guard_account_membership_plan() FROM ${quem}`);
      }
      psql(
        `REVOKE ALL ON FUNCTION public.guard_account_membership_plan() FROM PUBLIC, anon, authenticated`,
      );
      expect(reg(V200)).toBe("0");
      expect(run(bloco(V200))).toMatch(/registrada sem reexecutar/);
      limpa(V200);
    });
  });
});
