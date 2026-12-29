import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * 26/12/2026: a versão aplicada fora do repositório conferia a permissão com o id do IMÓVEL no lugar do TITULAR e
 * recusava a equipe autorizada. Aqui: o defeito é reproduzido, a migration entra e os dois lados são conferidos.
 */
const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20261226004500_trava_conclusao_checkin_pela_conta_do_titular.sql",
  ),
  "utf8",
);
const OWNER = "11111111-1111-1111-1111-111111111111";
const TEAM = "22222222-2222-2222-2222-222222222222";
const VIEWER = "33333333-3333-3333-3333-333333333333";
const PROPERTY = "99999999-9999-9999-9999-999999999999";
const user = (uid: string) => ({ kind: "user" as const, uid });
const server = { kind: "service_role" as const };

const SETUP = `
DO $$ BEGIN CREATE TYPE public.member_permission AS ENUM ('operation_view', 'operation_edit'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DROP TABLE IF EXISTS public.guest_arrival_status, public.properties CASCADE;
CREATE TABLE public.properties (id uuid PRIMARY KEY, owner_id uuid NOT NULL);
CREATE TABLE public.guest_arrival_status (id int PRIMARY KEY, property_id uuid NOT NULL, kind text NOT NULL, status text NOT NULL);
GRANT ALL ON public.properties, public.guest_arrival_status TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.has_member_permission(_user_id uuid, _owner_id uuid, _permission public.member_permission)
RETURNS boolean LANGUAGE sql AS $$ SELECT _owner_id = '${OWNER}'::uuid AND _user_id IN ('${OWNER}'::uuid, '${TEAM}'::uuid) $$;
INSERT INTO public.properties VALUES ('${PROPERTY}', '${OWNER}');
INSERT INTO public.guest_arrival_status SELECT g, '${PROPERTY}', 'checkin', 'pending' FROM generate_series(1, 9) g;
CREATE FUNCTION public.guard_checkin_direct_write() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'authenticated' AND NEW.kind = 'checkin' AND NEW.status = 'done'
     AND NOT public.has_member_permission(auth.uid(), NEW.property_id, 'operation_edit') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_guard_checkin_direct_write BEFORE INSERT OR UPDATE ON public.guest_arrival_status
  FOR EACH ROW EXECUTE FUNCTION public.guard_checkin_direct_write();
`;
const conclude = (id: number) =>
  `update public.guest_arrival_status set status = 'done' where id = ${id}`;
const create = (id: number, kind = "checkin") =>
  `insert into public.guest_arrival_status values (${id}, '${PROPERTY}', '${kind}', 'done')`;
const denied = (r: ReturnType<typeof as>) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(/Acesso negado/);
};

beforeAll(() => {
  startDb("");
  psql(SETUP);
  denied(as(user(TEAM), conclude(1))); // o defeito: equipe autorizada recusada
  psql(MIGRATION);
  psql(MIGRATION); // rodar de novo não dá erro
});
afterAll(stopDb);

describe("conclusão de check-in pelo painel", () => {
  it("titular, equipe com permissão e servidor concluem, atualizando ou criando a linha", () => {
    for (const r of [
      as(user(TEAM), conclude(1)),
      as(user(OWNER), conclude(2)),
      as(server, conclude(3)),
      as(user(TEAM), create(20)),
      as(user(OWNER), create(21)),
    ])
      expect(r).toMatchObject({ ok: true });
  });

  it("quem não tem permissão de operação é recusado, atualizando ou criando", () => {
    denied(as(user(VIEWER), conclude(4)));
    denied(as(user(VIEWER), create(22)));
  });

  it("a trava só olha a conclusão do check-in: outras gravações não passam por ela", () => {
    expect(as(user(VIEWER), create(23, "checkout"))).toMatchObject({ ok: true });
    expect(
      as(user(VIEWER), "update public.guest_arrival_status set status = 'pending' where id = 5"),
    ).toMatchObject({ ok: true });
  });

  // 28/12/2026: "Finalizar Limpeza" fechava o check-in com upsert na sessão do prestador. O gatilho de inclusão roda
  // antes de o banco ver que a linha já existe, e recusava mesmo com o check-in já concluído.
  it("upsert sobre check-in já concluído é recusado a quem não opera; a rotina do servidor fecha a estadia", () => {
    const seed = "update public.guest_arrival_status set status = 'done' where id = 6;";
    psql(seed);
    denied(as(user(VIEWER), `insert into public.guest_arrival_status values (6, '${PROPERTY}', 'checkin', 'done') on conflict (id) do update set status = excluded.status`));
    expect(as(server, conclude(6))).toMatchObject({ ok: true });
    expect(as(server, create(24))).toMatchObject({ ok: true });
  });
});
