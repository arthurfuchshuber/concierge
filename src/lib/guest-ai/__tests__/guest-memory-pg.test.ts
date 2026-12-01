/**
 * MEMÓRIA DO HÓSPEDE · migration `20261130210000_guest_ai_guest_memory.sql` contra POSTGRES REAL.
 *
 * Aplica a migration num ambiente que reproduz os papéis e os privilégios padrão da produção e roda:
 *  - a suíte SQL (`pg/guest-memory-tests.sql`): escopo (só Channex, IA ligada, sem retroativo), vínculo
 *    reserva ↔ titular ↔ perfil feito pelo banco, isolamento entre hóspedes e entre contas, tentativas ×
 *    adiamentos, ativação/desativação/reativação da IA e privilégios efetivos papel a papel;
 *  - sessões concorrentes REAIS: aquisição, gravação com a linha da execução travada, posse vencida ou substituída;
 *  - a memória contra o livro financeiro existente (`pg/guest-memory-ledger-tests.sql`): resultado desconhecido,
 *    orçamento insuficiente, virada do dia e a folga de US$ 0,15 do orçamento existente.
 * Cada verificação SQL grava uma linha em `t.r`; aqui só se confere que nenhuma falhou.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PG_AVAILABLE, startCluster, type PgCluster } from "./pg/pg-cluster";

const REPO = path.resolve(__dirname, "../../../..");
const MIG = (f: string) => path.join(REPO, "supabase/migrations", f);
const HERE = (f: string) => path.join(__dirname, "pg", f);
const MIGRATION = MIG("20261130210000_guest_ai_guest_memory.sql");
const SCHEDULE = MIG("20261130233000_guest_memory_schedule.sql");
const IDENTITY = MIG("20261201120000_guest_memory_titular_identity.sql");
let pg: PgCluster;

/** Roda um arquivo SQL (com meta-comandos do psql) como o dono do banco de teste. */
const file = (f: string) =>
  execFileSync(
    "psql",
    ["-h", pg.dir, "-p", String(pg.port), "-U", "postgres", "-d", pg.db, "-v", "ON_ERROR_STOP=1", "-q", "-tA", "-f", f],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
const R = (n: number) => `b0000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const first = (out: string) => out.trim().split("\n")[0] ?? "";
const server = async (q: string) => first(await pg.sql(q, { role: "service_role" }));
const owner = async (q: string) => first(await pg.sql(q));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const claim = (n: number) => `select public.guest_ai_claim_stay_memory('${R(n)}', 300) ->> 'result'`;
const record = (n: number, token: string) =>
  `select public.guest_ai_record_stay_summary('${R(n)}', '${token}', '{"versao":1}', '[]', '{"k":"${n}"}', true) ->> 'result'`;
const failures = (where = "true") =>
  owner(
    `select coalesce(string_agg(bloco || ' · ' || caso || ' => ' || coalesce(obtido, 'NULL'), E'\\n' order by n), '') from t.r where not ok and ${where}`,
  );
const count = (where = "true") => owner(`select count(*) from t.r where ${where}`).then(Number);
const token = (k: string) => owner(`select t.tk('${k}')`);
const profileOf = (n: number) =>
  owner(`select canonical_id from public.guest_ai_stay_memory_runs where reservation_id = '${R(n)}'`);
const holdProfile = (canonicalId: string, seconds: number) =>
  pg.sql(
    `begin; select 1 from public.guest_ai_guest_profiles where canonical_id = '${canonicalId}' for update; select pg_sleep(${seconds}); commit;`,
  );

describe.skipIf(!PG_AVAILABLE)("Memória do hóspede · migration contra PostgreSQL real", () => {
  beforeAll(async () => {
    pg = startCluster(
      [HERE("budget-listing-stub.sql"), HERE("guest-memory-fixture.sql"), HERE("guest-memory-seed.sql"), MIGRATION, SCHEDULE, IDENTITY],
      { bin: process.env.GUEST_AI_PG_BIN },
    );
    file(HERE("guest-memory-tests.sql"));
    // estadias para os testes de concorrência e do livro financeiro: adquiridas e já vinculadas ao titular
    await pg.sql(
      `select t.reserva(n, 1, -3, -1, '2 hours', jsonb_build_object('ota_guest_id', 'airbnb:9' || n, 'names', jsonb_build_array('Hospede Teste ' || n))) from generate_series(40, 47) n;
       select t.claim('k' || n, t.res(n)) from generate_series(41, 47) n;
       select public.guest_ai_stay_memory_bind_titular(t.res(n), t.tk('k' || n)) from generate_series(41, 47) n;`,
    );
  }, 180_000);
  afterAll(() => pg?.stop());

  it("suíte SQL: escopo, vínculo com o titular, isolamento, tentativas, IA ligada/desligada e privilégios", async () => {
    expect(await failures()).toBe("");
    expect(await count()).toBeGreaterThanOrEqual(287);
  });

  it("as migrations podem ser reaplicadas sem erro", () => {
    expect(() => file(MIGRATION)).not.toThrow();
    expect(() => file(SCHEDULE)).not.toThrow();
    expect(() => file(IDENTITY)).not.toThrow();
  });

  it("titular de reserva antiga: lê o identificador na revisão PLANA da Channex, ignorando a revisão mascarada", async () => {
    await pg.sql(`select t.reserva(96, 1, -4, -1, '2 hours', '{"names":["Diego Prado Alves"]}');
      insert into public.channex_raw_records (entity_type, channex_id, payload) values
        ('booking_revision', 'rev-96a', jsonb_build_object('booking_id', 'bk-96', 'ota_name', 'AirBNB', 'raw_message', '***')),
        ('booking_revision', 'rev-96b', jsonb_build_object('booking_id', 'bk-96', 'ota_name', 'AirBNB', 'raw_message', '{"reservation":{"guest_id":313538293}}'));`);
    expect(await owner(`select ota from public.guest_ai_stay_memory_titular('${R(96)}')`)).toBe("airbnb:313538293");
    expect(await owner(`select t.claim('k96', '${R(96)}')`)).toBe("claimed");
    expect(await server(`select public.guest_ai_stay_memory_bind_titular('${R(96)}', '${await token("k96")}') ->> 'result'`)).toBe("bound");
    expect(await owner(`select count(*) from public.guest_ai_guest_identities where value = 'airbnb:313538293'`)).toBe("1");
  });

  it("a função de titular continua interna: nenhum papel de aplicação executa", async () => {
    for (const role of ["anon", "authenticated", "service_role", "sandbox_exec"])
      expect(await owner(`select has_function_privilege('${role}', 'public.guest_ai_stay_memory_titular(uuid)', 'EXECUTE')::text`)).toBe("false");
  });

  it("estadia pulada por falta de identificação volta para a fila; as demais puladas não", async () => {
    await pg.sql(`select t.reserva(97, 1, -4, -1, '2 hours', '{"names":["Elisa Moura Reis"]}');
      select t.reserva(98, 1, -4, -1, '2 hours', '{"ota_guest_id":"airbnb:9898","names":["Fabio Lins Rocha"]}');
      insert into public.guest_ai_stay_memory_runs (reservation_id, tenant_id, status, reason)
        select t.res(97), p.owner_id, 'skipped', 'titular_no_anchor' from public.properties p where p.id = 'a0000000-0000-0000-0000-000000000001'
        union all
        select t.res(98), p.owner_id, 'skipped', 'material_missing' from public.properties p where p.id = 'a0000000-0000-0000-0000-000000000001';`);
    file(IDENTITY);
    expect(await owner(`select status || '/' || reason from public.guest_ai_stay_memory_runs where reservation_id = '${R(97)}'`)).toBe("waiting/reopened_identity");
    expect(await owner(`select status || '/' || reason from public.guest_ai_stay_memory_runs where reservation_id = '${R(98)}'`)).toBe("skipped/material_missing");
    const pending = await pg.sql(`select reservation_id from public.guest_ai_pending_stay_memories(200)`, { role: "service_role" });
    expect(pending).toContain(R(97));
  });

  it("relógio: um único agendamento, a cada 5 minutos, com espera de 150 s e sem limite no corpo", async () => {
    expect(await owner(`select count(*) || '/' || max(schedule) from cron.job where jobname like 'guest-memory%'`)).toBe("1/*/5 * * * *");
    const cmd = await pg.sql(`select command from cron.job where jobname = 'guest-memory-5min'`);
    expect(cmd).toContain("timeout_milliseconds := 150000");
    expect(cmd).toContain("/api/public/cron/guest-memory");
    expect(cmd).not.toContain("'limit'");
  });

  it("fila: só o servidor consulta; até 200 por consulta; check-out mais antigo primeiro", async () => {
    expect(await owner(`select has_function_privilege('anon', 'public.guest_ai_pending_stay_memories(integer)', 'EXECUTE')::text || '/' || has_function_privilege('authenticated', 'public.guest_ai_pending_stay_memories(integer)', 'EXECUTE')::text || '/' || has_function_privilege('sandbox_exec', 'public.guest_ai_pending_stay_memories(integer)', 'EXECUTE')::text || '/' || has_function_privilege('service_role', 'public.guest_ai_pending_stay_memories(integer)', 'EXECUTE')::text`)).toBe("false/false/false/true");
    await pg.sql(`select t.reserva(n, 1, -9, -(n - 88), '1 hour', jsonb_build_object('ota_guest_id', 'airbnb:7' || n)) from generate_series(90, 94) n`);
    const dates = (await pg.sql(`select checkout_date from public.guest_ai_pending_stay_memories(500)`, { role: "service_role" })).split("\n").filter(Boolean);
    expect(dates.length).toBeGreaterThan(1);
    expect(dates.length).toBeLessThanOrEqual(200);
    expect([...dates].sort()).toEqual(dates);
  });

  it.each([
    "grant select on public.guest_ai_guest_profiles to public",
    "grant select (internal_assessment) on public.guest_ai_guest_profiles to service_role",
    "grant insert on public.guest_ai_stay_memory_runs to sandbox_exec",
    "grant execute on function public.guest_ai_stay_memory_profile(uuid, uuid) to public",
    "grant execute on function public.guest_ai_upsert_titular_profile(uuid, text, text[], text) to service_role",
    "grant execute on function public.guest_ai_claim_stay_memory(uuid, integer) to anon",
  ])("conferência final aborta com privilégio indevido: %s", async (grant) => {
    const sql = readFileSync(MIGRATION, "utf8");
    const check = sql.slice(sql.indexOf("do $check$"), sql.indexOf("$check$;", sql.indexOf("do $check$")) + "$check$;".length);
    const r = await pg.trySql(`begin; ${grant}; ${check} rollback;`);
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.error).toMatch(/privilégio indevido/);
  });

  describe("sessões concorrentes reais", () => {
    it("8 sessões adquirindo a mesma estadia: 1 adquire, 7 recebem busy", async () => {
      const out = await Promise.all(Array.from({ length: 8 }, () => server(claim(40))));
      expect(out.sort()).toEqual([...Array(7).fill("busy"), "claimed"]);
    }, 30_000);

    it("aquisição concorrente ESPERA a gravação terminar e encontra a estadia concluída", async () => {
      const t = await token("k41");
      const a = pg.sql(`begin; ${record(41, t)}; select pg_sleep(2); commit;`, { role: "service_role" });
      await sleep(600);
      const started = Date.now();
      const b = await server(claim(41));
      expect(first(await a)).toBe("recorded");
      expect(b).toBe("completed");
      expect(Date.now() - started).toBeGreaterThan(900);
    }, 30_000);

    it("durante a gravação a posse não pode ser vencida nem trocada; quem tenta no meio só vê concluída", async () => {
      const t = await token("k42");
      const pf = await profileOf(42);
      const hold = holdProfile(pf, 3);
      await sleep(400);
      const a = server(record(42, t)); // trava a execução e espera o perfil
      await sleep(500);
      const tamper = await pg.trySql(
        `set lock_timeout = '700ms'; update public.guest_ai_stay_memory_runs set lease_expires_at = now() - interval '2 hours' where reservation_id = '${R(42)}'`,
      );
      const b = server(claim(42));
      expect(tamper.ok ? "alterou" : tamper.error).toMatch(/lock timeout/);
      expect(await a).toBe("recorded");
      expect(await b).toBe("completed");
      await hold;
      expect(await owner(`select stay_count from public.guest_ai_guest_profiles where canonical_id = '${pf}'`)).toBe("1");
    }, 30_000);

    it("posse que VENCE enquanto espera a trava do perfil: nada é gravado; volta pela cadência contando tentativa", async () => {
      const t = await token("k43");
      const pf = await profileOf(43);
      const hold = holdProfile(pf, 3);
      await pg.sql(
        `update public.guest_ai_stay_memory_runs set lease_expires_at = clock_timestamp() + interval '1500 milliseconds' where reservation_id = '${R(43)}'`,
      );
      await sleep(300);
      expect(await server(record(43, t))).toBe("lease_lost");
      await hold;
      expect(
        await owner(`select stay_count || '/' || internal_assessment::text from public.guest_ai_guest_profiles where canonical_id = '${pf}'`),
      ).toBe("0/{}");
      expect(await server(claim(43))).toBe("not_due");
      expect(
        await owner(`select status || '/' || attempts from public.guest_ai_stay_memory_runs where reservation_id = '${R(43)}'`),
      ).toBe("waiting/1");
    }, 30_000);

    it("posse substituída antes da gravação: o worker antigo não grava, não lê e não encerra; o novo grava", async () => {
      const old = await token("k44");
      await pg.sql(
        `update public.guest_ai_stay_memory_runs set lease_expires_at = now() - interval '2 hours' where reservation_id = '${R(44)}'`,
      );
      expect(await owner(`select t.claim('k44b', '${R(44)}')`)).toBe("claimed");
      const fresh = await token("k44b");
      expect(await server(record(44, old))).toBe("lease_lost");
      expect(await server(`select public.guest_ai_stay_memory_profile('${R(44)}', '${old}') ->> 'result'`)).toBe("lease_lost");
      expect(
        await server(`select public.guest_ai_finish_stay_memory('${R(44)}', '${old}', 'failed', 'x', true) ->> 'result'`),
      ).toBe("lease_lost");
      expect(await server(`select public.guest_ai_stay_memory_bind_titular('${R(44)}', '${fresh}') ->> 'result'`)).toBe("bound");
      expect(await server(record(44, fresh))).toBe("recorded");
    }, 30_000);

    it("dois encerramentos simultâneos com o mesmo token: só um vale e a tentativa conta uma vez", async () => {
      const t = await token("k45");
      const finish = `select public.guest_ai_finish_stay_memory('${R(45)}', '${t}', 'failed', 'llm_timeout', true) ->> 'result'`;
      expect((await Promise.all([server(finish), server(finish)])).sort()).toEqual(["finished", "lease_lost"]);
      expect(await owner(`select attempts from public.guest_ai_stay_memory_runs where reservation_id = '${R(45)}'`)).toBe("1");
    }, 30_000);
  });

  it("memória × livro financeiro existente: resultado desconhecido, orçamento insuficiente, virada do dia, folga de 0,15", async () => {
    for (const m of ["20261117200000_guest_ai_turns.sql", "20261129200000_ai_price_catalog.sql", "20261130100000_ai_cost_ledger.sql"])
      file(MIG(m));
    file(HERE("guest-memory-ledger-tests.sql"));
    expect(await failures("bloco in ('T7', 'T8', 'M')")).toBe("");
    expect(await count("bloco in ('T7', 'T8', 'M')")).toBeGreaterThanOrEqual(30);
  }, 120_000);
});
