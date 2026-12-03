// ETAPA FINANCEIRA 1 contra PostgreSQL REAL (17.x, a versão maior da produção): catálogo de preços, livro de custos e a
// integração com o orçamento existente. Usa o cluster local dos testes da IA; sem binários do PostgreSQL 17 a suíte é
// pulada (nunca passa "no escuro"). Para rodar: `GUEST_AI_PG_BIN=/caminho/do/postgres17/bin npx vitest run <este arquivo>`.
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PG_AVAILABLE, startCluster, type PgCluster } from "@/lib/guest-ai/__tests__/pg/pg-cluster";
import { PRICE_CATALOG, resolveModelRates } from "@/lib/ai-pricing/catalog";
import { AI_COST_ORIGINS } from "../origins";

const REPO = path.resolve(__dirname, "..", "..", "..", "..");
const mig = (f: string) => path.join(REPO, "supabase/migrations", f);
const BUDGET_STUB = path.join(REPO, "src/lib/guest-ai/__tests__/pg/budget-listing-stub.sql");
const PROD_LIKE = path.join(__dirname, "pg", "production-like.sql");
const MIG_TURNS = mig("20261117200000_guest_ai_turns.sql");
const MIG_CATALOG = mig("20261129200000_ai_price_catalog.sql");
const MIG_LEDGER = mig("20261130100000_ai_cost_ledger.sql");
const MIG_ASSISTANT = mig("20261202180000_assistant_budget_governance.sql");

const FLASH = "google/gemini-3.8-flash";
const T1 = "a1000000-0000-4000-8000-000000000001";
const T2 = "a2000000-0000-4000-8000-000000000002";

describe.skipIf(!PG_AVAILABLE)("Etapa Financeira 1 · PostgreSQL real", () => {
  let pg: PgCluster;
  let old: PgCluster;
  beforeAll(() => {
    pg = startCluster([BUDGET_STUB, MIG_TURNS, PROD_LIKE, MIG_CATALOG, MIG_LEDGER, MIG_ASSISTANT], {
      bin: process.env.GUEST_AI_PG_BIN,
    });
    old = startCluster([BUDGET_STUB, MIG_TURNS], { bin: process.env.GUEST_AI_PG_BIN });
  }, 120_000);
  afterAll(() => {
    pg?.stop();
    old?.stop();
  });

  const rpc = async (fn: string, payload: Record<string, unknown>, role = "service_role") =>
    JSON.parse(
      await pg.sql(`select public.${fn}($j$${JSON.stringify(payload)}$j$::jsonb)`, { role }),
    ) as Record<string, unknown>;
  const one = async (q: string, c: PgCluster = pg) => (await c.sql(q)).trim();

  async function listing(
    c: PgCluster,
    tenant: string,
    opts: { enabled?: boolean; limit?: number | null } = {},
  ) {
    const id = randomUUID();
    await c.sql(`insert into public.properties (id, owner_id) values ('${id}','${tenant}');
      insert into public.property_listing_raw_data (property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled, ai_daily_cost_limit_usd)
      values ('${id}', '${tenant}', '${id}', ${opts.enabled ?? true}, ${opts.limit ?? "null"})`);
    return id;
  }
  async function conversation(
    c: PgCluster,
    property: string,
    ids?: { c: string; m: string },
    reservation: string | null = null,
  ) {
    const conv = ids?.c ?? randomUUID();
    const msg = ids?.m ?? randomUUID();
    const extra =
      c === pg
        ? `; update public.property_chat_conversations set reservation_id = ${reservation ? `'${reservation}'` : "null"} where id = '${conv}'`
        : "";
    await c.sql(`insert into public.property_chat_conversations (id, property_id) values ('${conv}','${property}');
      insert into public.property_chat_messages (id, conversation_id, sender_type, role) values ('${msg}','${conv}','guest','user')${extra}`);
    return { c: conv, m: msg };
  }
  async function turn(
    c: PgCluster,
    tenant: string,
    property: string,
    o: { cost?: number; state?: string; code?: string | null; ids?: { c: string; m: string } } = {},
  ) {
    const k = await conversation(c, property, o.ids);
    const id = randomUUID();
    await c.sql(`insert into public.guest_ai_turns (id, tenant_id, property_id, conversation_id, trigger_message_id, surface, state, outcome_kind, outcome_code, gateway_cost_usd)
      values ('${id}','${tenant}','${property}','${k.c}','${k.m}','airbnb','${o.state ?? "no_suggestion"}',${o.state === "generating" ? "null" : "'reply'"},${o.code ? `'${o.code}'` : "null"},${o.cost ?? 0})`);
    return { id, ...k };
  }
  async function claim(
    c: PgCluster,
    tenant: string,
    property: string,
    ids?: { c: string; m: string },
  ): Promise<string> {
    const k = await conversation(c, property, ids);
    return one(
      `select (public.guest_ai_claim_turn('${tenant}','${property}','${k.c}','${k.m}','airbnb',1,1))->>'result'`,
      c,
    );
  }
  const open = (over: Record<string, unknown>) =>
    rpc("ai_cost_open_attempt", {
      ai_call_id: randomUUID(),
      attempt_no: 1,
      origin: "guest_reply.generation",
      route: "lovable-gateway",
      upstream_provider: "google",
      model_id: FLASH,
      wire: "chat",
      price_modality: "gemini-developer-api:paid:standard",
      price_input: "0.75",
      price_output: "3.75",
      price_cache_read: "0.075",
      price_keys: { input: "k-in", output: "k-out" },
      catalog_version: "2026-11-30.1",
      reserved_cost_usd: "0.05",
      daily_cost_limit_usd: "1",
      turn_cost_ceiling_usd: "1",
      ...over,
    });
  const settle = (attempt: unknown, over: Record<string, unknown> = {}) =>
    rpc("ai_cost_settle_attempt", {
      attempt_id: attempt,
      outcome: "ok",
      consumption: "measured",
      usage_source: "provider",
      input_tokens: 1000,
      output_tokens: 100,
      ...over,
    });
  // Abre e liquida uma tentativa com custo exato em dólares (entrada a US$ 1 por 1M ⇒ tokens = custo × 1e6). Serve para
  // MONTAR o cenário: não passa pela conferência de orçamento (`daily_cost_limit_usd` nulo), que é o que se testa depois.
  async function spendLedger(over: Record<string, unknown>, usd: number) {
    const o = await open({
      price_input: "1",
      price_output: "1",
      price_cache_read: null,
      daily_cost_limit_usd: null,
      ...over,
    });
    expect(o.result).toBe("opened");
    const s = await settle(o.attempt_id, { input_tokens: Math.round(usd * 1e6), output_tokens: 0 });
    expect(s.result).toBe("settled");
    return o.attempt_id as string;
  }
  /** O livro não pode ser apagado: cada cenário de orçamento usa contas novas, nunca vistas pelo livro. */
  const account = () => randomUUID();
  const reset = () =>
    Promise.all(
      [pg, old].map((c) =>
        c.sql(
          "truncate public.guest_ai_turns, public.property_chat_messages, public.property_chat_conversations, public.property_listing_raw_data, public.properties",
        ),
      ),
    );

  // ───────────────────────── catálogo ─────────────────────────
  describe("catálogo de preços", () => {
    it("roda em PostgreSQL 17 e a carga é exatamente o catálogo do código", async () => {
      expect(pg.version).toMatch(/^17\./);
      const rows = (
        await pg.sql(
          "select version_key || '=' || price::text || '=' || coalesce(to_char(valid_to at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),'-') from public.ai_price_versions order by 1",
        )
      ).split("\n");
      expect(rows).toEqual(
        PRICE_CATALOG.map((v) => `${v.key}=${v.price}=${v.validTo ?? "-"}`).sort(),
      );
    });

    it("a resolução no banco é a mesma do código, inclusive antes da vigência, na virada de 2027 e depois dela", async () => {
      const models = [...new Map(PRICE_CATALOG.map((v) => [v.modelId, v])).values()];
      for (const at of [
        "2026-11-28T23:59:59Z",
        "2026-11-29T00:00:00Z",
        "2026-12-31T23:59:59Z",
        "2027-01-01T00:00:00Z",
        "2028-06-01T12:00:00Z",
      ]) {
        for (const m of models) {
          const db = (
            await pg.sql(
              `select rate_category || '=' || price::text from public.ai_price_rates_at('${m.route}','${m.modelId}','${m.modality}','${at}') order by 1`,
            )
          )
            .split("\n")
            .filter(Boolean);
          const r = resolveModelRates(PRICE_CATALOG, {
            route: m.route,
            modelId: m.modelId,
            at: Date.parse(at),
          });
          const code = r.ok
            ? [
                ["cache_read", r.rates.cacheRead],
                ["cache_write", r.rates.cacheWrite],
                ["input", r.rates.input],
                ["output", r.rates.output],
              ]
                .filter(([, x]) => x)
                .map(([c, x]) => `${c as string}=${(x as { price: string }).price}`)
            : [];
          expect(db, `${m.modelId} @ ${at}`).toEqual(code);
        }
      }
    });

    it("somente acréscimo: UPDATE, DELETE e TRUNCATE recusados até para o dono; nenhum papel de aplicação grava", async () => {
      for (const q of [
        "update public.ai_price_versions set price = 1",
        "delete from public.ai_price_versions",
        "truncate public.ai_price_versions",
      ])
        expect((await pg.trySql(q)).ok, q).toBe(false);
      for (const role of ["anon", "authenticated", "service_role", "sandbox_exec"]) {
        const ins = await pg.trySql(
          "insert into public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, source_url, source_checked_at, catalog_version, origin) values ('x','x','x','x','x','x','input',1,now(),'https://x.dev/','2026-01-01','2026-01-01.1','manual')",
          { role },
        );
        expect(ins.ok, role).toBe(false);
        expect(
          await one(
            `select has_table_privilege('${role}','public.ai_price_versions','INSERT') or has_table_privilege('${role}','public.ai_price_versions','UPDATE') or has_table_privilege('${role}','public.ai_price_versions','DELETE')`,
          ),
        ).toBe("f");
      }
      expect(
        await one("select has_table_privilege('service_role','public.ai_price_versions','SELECT')"),
      ).toBe("t");
      for (const role of ["anon", "authenticated", "sandbox_exec"])
        expect(
          await one(`select has_table_privilege('${role}','public.ai_price_versions','SELECT')`),
          role,
        ).toBe("f");
      expect(await one("select count(*) from public.ai_price_versions")).toBe(
        String(PRICE_CATALOG.length),
      );
    });

    it("revisão em sequência e vinculada; versão repetida é ignorada; mesma chave com outro preço é recusada; vencido não resolve", async () => {
      const cols =
        "version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, catalog_version, origin, note";
      const row = (
        rev: number,
        price: string,
        sup: string | null,
        from = "2020-01-01T00:00:00Z",
        to: string | null = null,
      ) =>
        `('lovable-gateway|test/model|test:mod|input|${from}|r${rev}','lovable-gateway','test','test/model','model','test:mod','input',${price},'${from}',${to ? `'${to}'` : "null"},${rev},${sup ? `'${sup}'` : "null"},'https://example.dev/p','2026-11-30T00:00:00Z','2026-11-30.2','manual',null)`;
      const k1 = "lovable-gateway|test/model|test:mod|input|2020-01-01T00:00:00Z|r1";
      const ins = (r: string) =>
        pg.trySql(
          `insert into public.ai_price_versions (${cols}) values ${r} on conflict (version_key) do nothing`,
        );
      expect((await ins(row(2, "5", k1))).ok).toBe(false); // revisão 2 sem a 1
      expect((await ins(row(1, "5", null))).ok).toBe(true);
      expect((await ins(row(1, "5", null))).ok).toBe(true); // reenvio idêntico: ignorado
      expect((await ins(row(1, "6", null))).ok).toBe(false); // mesma chave, outro preço
      expect((await ins(row(3, "7", k1))).ok).toBe(false); // pula a revisão 2
      expect((await ins(row(2, "7", null))).ok).toBe(false); // revisão sem vínculo
      expect((await ins(row(2, "7", k1))).ok).toBe(true);
      expect(
        await one(
          "select price::text from public.ai_price_rates_at('lovable-gateway','test/model','test:mod', now())",
        ),
      ).toBe("7");
      expect(
        await one("select count(*) from public.ai_price_versions where model_id = 'test/model'"),
      ).toBe("2");
      // preço com fim de vigência no passado e sem sucessor: não há tarifa aplicável
      expect(
        (await ins(row(1, "9", null, "2021-01-01T00:00:00Z", "2021-06-01T00:00:00Z"))).ok,
      ).toBe(true);
      expect(
        await one(
          "select count(*) from public.ai_price_rates_at('lovable-gateway','test/model','test:mod', now())",
        ),
      ).toBe("0");
      expect(
        await one(
          "select price::text from public.ai_price_rates_at('lovable-gateway','test/model','test:mod', '2021-03-01')",
        ),
      ).toBe("9");
      expect(
        await one(
          "select price::text from public.ai_price_rates_at('lovable-gateway','test/model','test:mod', '2020-06-01')",
        ),
      ).toBe("7");
    });

    it("a migration que a rotina de consulta gera é aceita pelo banco, só acrescenta e pode ser reaplicada", async () => {
      const { runPriceCheck } = await import("../../../../scripts/ai-prices-sync");
      const { additionsMigrationSql } = await import("@/lib/ai-pricing/sync");
      const { FLASH_DATED, googleMarkdown, openAiImageMarkdown, openAiMarkdown } =
        await import("@/lib/ai-pricing/__tests__/fixtures");
      const now = Date.parse("2026-12-10T09:17:00Z");
      const md = googleMarkdown({
        ...FLASH_DATED,
        output: "$3.75 through December 31, 2026.   \n  $8.00 starting January 1, 2027.",
      });
      const web = (async (url: string) =>
        new Response(String(url).includes("google") ? md : String(url).includes("gpt-image") ? openAiImageMarkdown() : openAiMarkdown(), {
          headers: { "content-type": "text/markdown" },
        })) as unknown as typeof fetch;
      const r = await runPriceCheck({ nowMs: now, fetchImpl: web });
      expect(r.additions.map((v) => [v.rateCategory, v.price, v.revision])).toEqual([
        ["output", "8", 2],
      ]);
      const sql = additionsMigrationSql(r.additions, r.version);
      const before = Number(await one("select count(*) from public.ai_price_versions"));
      await pg.sql(sql);
      await pg.sql(sql);
      expect(Number(await one("select count(*) from public.ai_price_versions"))).toBe(before + 1);
      // a revisão passa a valer para a vigência de 2027; o preço de 2026 e a revisão anterior continuam no histórico
      expect(
        await one(
          `select price::text from public.ai_price_rates_at('lovable-gateway','${FLASH}','gemini-developer-api:paid:standard','2027-02-01') where rate_category = 'output'`,
        ),
      ).toBe("8");
      expect(
        await one(
          `select price::text from public.ai_price_rates_at('lovable-gateway','${FLASH}','gemini-developer-api:paid:standard','2026-12-15') where rate_category = 'output'`,
        ),
      ).toBe("3.75");
      expect(
        await one(
          `select string_agg(price::text, ',' order by revision) from public.ai_price_versions where model_id = '${FLASH}' and rate_category = 'output' and valid_from = '2027-01-01T00:00:00Z'`,
        ),
      ).toBe("7.5,8");
    });

    it("as duas migrations podem ser reexecutadas sem erro e sem mudar nada", async () => {
      const before = await one("select count(*) from public.ai_price_versions");
      for (const f of [MIG_CATALOG, MIG_LEDGER]) await pg.sql(readFileSync(f, "utf8"));
      expect(await one("select count(*) from public.ai_price_versions")).toBe(before);
    });
  });

  // ───────────────────────── dono não superusuário (como na produção) ─────────────────────────
  describe("migrations aplicadas por um dono NÃO superusuário", () => {
    // Na produção quem aplica as migrations é o papel `postgres`, que é dono dos objetos mas NÃO é superusuário, e os
    // privilégios padrão dele dão SELECT+INSERT a `sandbox_exec` em toda tabela nova. Aqui o mesmo arranjo, num banco à parte.
    const DB = "donocomum";
    const q = (sql: string, role?: string) => pg.sql(sql, { db: DB, ...(role ? { role } : {}) });
    const BASE = [
      path.join(REPO, "src/lib/guest-ai/__tests__/pg/supabase-like-setup.sql"),
      BUDGET_STUB,
      PROD_LIKE,
    ];

    it("as três migrations rodam como o dono comum, e o resultado é o mesmo: nada para papéis de aplicação, escrita só pelas funções", async () => {
      await pg.sql(`create database ${DB}`, { db: "postgres" });
      await pg.sql(
        "do $$ begin if not exists (select 1 from pg_roles where rolname = 'prod_owner') then create role prod_owner nosuperuser nologin bypassrls; end if; end $$",
        { db: "postgres" },
      );
      for (const f of BASE) await q(readFileSync(f, "utf8"));
      await q(`grant all on schema public to prod_owner; grant usage on schema cron, auth to prod_owner; grant all on all tables in schema cron to prod_owner;
        grant all on all sequences in schema cron to prod_owner;
        do $$ declare r record; begin
          for r in select c.oid::regclass as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' loop
            execute format('alter table %s owner to prod_owner', r.t); end loop;
          for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
            execute format('alter function %s owner to prod_owner', r.f); end loop;
        end $$;
        alter default privileges for role prod_owner in schema public grant all on tables to anon, authenticated, service_role;
        alter default privileges for role prod_owner in schema public grant select, insert on tables to sandbox_exec;
        alter default privileges for role prod_owner in schema public grant execute on functions to anon, authenticated, service_role`);
      expect(await q("select rolsuper::text from pg_roles where rolname = 'prod_owner'")).toBe(
        "false",
      );
      for (const f of [MIG_TURNS, MIG_CATALOG, MIG_LEDGER])
        await q(readFileSync(f, "utf8"), "prod_owner");

      expect(
        await q(
          "select string_agg(distinct tableowner, ',') from pg_tables where tablename in ('ai_cost_ledger','ai_price_versions','guest_ai_turns')",
        ),
      ).toBe("prod_owner");
      expect(await q("select count(*) from public.ai_price_versions")).toBe(
        String(PRICE_CATALOG.length),
      );
      // o privilégio padrão deu INSERT a sandbox_exec na criação; a migration tirou
      for (const t of ["ai_cost_ledger", "ai_price_versions"])
        for (const role of ["anon", "authenticated", "sandbox_exec"])
          for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE"])
            expect(
              await q(`select has_table_privilege('${role}','public.${t}','${priv}')`),
              `${role} ${priv} ${t}`,
            ).toBe("f");
      expect(
        await q("select has_table_privilege('sandbox_exec','public.guest_ai_turns','INSERT')"),
      ).toBe("t"); // tabela antiga: é o que existe hoje, fora do escopo
      for (const role of ["anon", "authenticated", "sandbox_exec"])
        for (const fn of [
          "ai_cost_open_attempt(jsonb)",
          "ai_cost_settle_attempt(jsonb)",
          "ai_cost_adjust(jsonb)",
        ])
          expect(await q(`select has_function_privilege('${role}','public.${fn}','EXECUTE')`)).toBe(
            "f",
          );

      // ciclo completo pelas funções, como o servidor faz (service_role)
      const tenant = randomUUID();
      const prop = randomUUID();
      const conv = randomUUID();
      const msg = randomUUID();
      await q(`insert into public.properties (id, owner_id) values ('${prop}','${tenant}');
        insert into public.property_listing_raw_data (property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled) values ('${prop}','${tenant}','${prop}',true);
        insert into public.property_chat_conversations (id, property_id) values ('${conv}','${prop}');
        insert into public.property_chat_messages (id, conversation_id, sender_type, role) values ('${msg}','${conv}','guest','user')`);
      const call = async (fn: string, p: Record<string, unknown>) =>
        JSON.parse(
          await q(`select public.${fn}($j$${JSON.stringify(p)}$j$::jsonb)`, "service_role"),
        ) as Record<string, unknown>;
      expect(
        await q(
          `select (public.guest_ai_claim_turn('${tenant}','${prop}','${conv}','${msg}','airbnb',1,1))->>'result'`,
          "service_role",
        ),
      ).toBe("claimed");
      const turnId = await q(
        `select id from public.guest_ai_turns where conversation_id = '${conv}'`,
      );
      const opened = await call("ai_cost_open_attempt", {
        ai_call_id: randomUUID(),
        attempt_no: 1,
        origin: "guest_reply.generation",
        turn_id: turnId,
        route: "lovable-gateway",
        model_id: FLASH,
        wire: "chat",
        price_input: "0.75",
        price_output: "3.75",
        reserved_cost_usd: "0.05",
        daily_cost_limit_usd: "1",
        turn_cost_ceiling_usd: "1",
      });
      expect(opened.result).toBe("opened");
      expect(
        await call("ai_cost_settle_attempt", {
          attempt_id: opened.attempt_id,
          outcome: "ok",
          consumption: "measured",
          usage_source: "provider",
          input_tokens: 1000,
          output_tokens: 500,
        }),
      ).toMatchObject({ result: "settled", calculated_cost_usd: 0.002625 });
      expect(
        await q(
          `select account_spent::float8 from public.guest_ai_budget_state('${tenant}','${prop}',1,0.15)`,
        ),
      ).toBe("0.152625");
      // o próprio dono não grava direto, e ninguém altera nem apaga
      const direct = `insert into public.ai_cost_ledger (id, event, attempt_id, ai_call_id, attempt_no, budget_at, scope, origin, budget_domain, route, model_id, wire, unattributed_reason)
        select g, 'attempt_open', g, gen_random_uuid(), 1, now(), 'platform', 'translation.message', 'none', 'lovable-gateway', '${FLASH}', 'chat', 'platform_shared' from gen_random_uuid() g`;
      const accepted = (sql: string, role: string) =>
        q(sql, role).then(
          () => true,
          () => false,
        );
      for (const role of ["prod_owner", "service_role", "sandbox_exec"])
        expect(await accepted(direct, role), role).toBe(false);
      expect(
        await accepted("update public.ai_cost_ledger set reserved_cost_usd = 0", "prod_owner"),
      ).toBe(false);
      expect(await accepted("delete from public.ai_price_versions", "prod_owner")).toBe(false);
      expect(await accepted("truncate public.ai_cost_ledger cascade", "prod_owner")).toBe(false);
    }, 120_000);
  });

  // ───────────────────────── livro de custos ─────────────────────────
  describe("livro de custos", () => {
    it("privilégios: aplicação não lê nem grava; service_role só lê e só grava pelas funções; funções têm search_path fixo", async () => {
      for (const role of ["anon", "authenticated", "sandbox_exec"]) {
        for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"])
          expect(
            await one(`select has_table_privilege('${role}','public.ai_cost_ledger','${priv}')`),
            `${role} ${priv}`,
          ).toBe("f");
        expect(
          await one(`select has_table_privilege('${role}','public.ai_cost_attempts','SELECT')`),
          role,
        ).toBe("f");
        for (const fn of [
          "ai_cost_open_attempt(jsonb)",
          "ai_cost_settle_attempt(jsonb)",
          "ai_cost_adjust(jsonb)",
          "ai_cost_rollup(text,timestamptz,timestamptz,uuid)",
          "guest_ai_budget_state(uuid,uuid,numeric,numeric)",
          "guest_ai_claim_turn(uuid,uuid,uuid,uuid,text,numeric,numeric)",
        ])
          expect(
            await one(`select has_function_privilege('${role}','public.${fn}','EXECUTE')`),
            `${role} ${fn}`,
          ).toBe("f");
      }
      expect(
        await one(
          "select has_table_privilege('service_role','public.ai_cost_ledger','INSERT') or has_table_privilege('service_role','public.ai_cost_ledger','UPDATE') or has_table_privilege('service_role','public.ai_cost_ledger','DELETE')",
        ),
      ).toBe("f");
      expect(
        await one(
          "select has_function_privilege('service_role','public.guest_ai_budget_state(uuid,uuid,numeric,numeric)','EXECUTE')",
        ),
      ).toBe("f");
      const loose =
        await one(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and (p.proname like 'ai_cost_%' or p.proname like 'ai_price_%' or p.proname in ('guest_ai_budget_state','guest_ai_claim_turn'))
          and not coalesce(p.proconfig::text, '') like '%search_path=pg_catalog, pg_temp%'`);
      expect(loose).toBe("0");
      expect(
        await one(
          "select relrowsecurity::text from pg_class where oid = 'public.ai_cost_ledger'::regclass",
        ),
      ).toBe("true");
      expect(
        await one(
          "select count(*) from pg_policies where tablename in ('ai_cost_ledger','ai_price_versions')",
        ),
      ).toBe("0");
    });

    it("gravação direta recusada (dono incluído); UPDATE, DELETE e TRUNCATE recusados", async () => {
      const p = await listing(pg, T1);
      const o = await open({ property_id: p });
      expect(o.result).toBe("opened");
      const direct = `insert into public.ai_cost_ledger (id, event, attempt_id, ai_call_id, attempt_no, budget_at, scope, origin, budget_domain, route, model_id, wire, unattributed_reason)
        select g, 'attempt_open', g, gen_random_uuid(), 1, now(), 'platform', 'translation.message', 'none', 'lovable-gateway', '${FLASH}', 'chat', 'platform_shared' from gen_random_uuid() g`;
      expect((await pg.trySql(direct)).ok).toBe(false);
      expect(
        (await pg.trySql(`set ai_cost.writer = 'on'; ${direct}`, { role: "sandbox_exec" })).ok,
      ).toBe(false);
      expect(
        (await pg.trySql(`set ai_cost.writer = 'on'; ${direct}`, { role: "service_role" })).ok,
      ).toBe(false);
      for (const q of [
        `update public.ai_cost_ledger set reserved_cost_usd = 0 where id = '${o.attempt_id}'`,
        `delete from public.ai_cost_ledger where id = '${o.attempt_id}'`,
        "truncate public.ai_cost_ledger cascade",
      ])
        expect((await pg.trySql(q)).ok, q).toBe(false);
      expect(
        await one(`select count(*) from public.ai_cost_ledger where id = '${o.attempt_id}'`),
      ).toBe("1");
    });

    it("hierarquia: o banco deriva conta, anúncio, reserva, conversa e mensagem e recusa combinação incoerente", async () => {
      const pA = await listing(pg, T1);
      const pB = await listing(pg, T2);
      const res = randomUUID();
      const alien = randomUUID();
      await pg.sql(
        `insert into public.property_reservations values ('${res}','${pA}'), ('${alien}','${pB}')`,
      );
      const k = await conversation(pg, pA, undefined, res);
      const t = await turn(pg, T1, pA, { state: "generating" });

      const byTurn = await open({ turn_id: t.id });
      const byMsg = await open({ origin: "incident.detection", message_id: k.m });
      const byConv = await open({ origin: "learning.team_message", conversation_id: k.c });
      const byRes = await open({ origin: "guest_memory.stay_summary", reservation_id: res });
      const byProp = await open({ origin: "guide.daily_tip", property_id: pA });
      const byTenant = await open({
        origin: "panel.assistant",
        tenant_id: T1,
        reserved_cost_usd: null,
      });
      const platform = await open({
        origin: "guide.city_news_curation",
        unattributed_reason: "platform_shared_city_content",
        reserved_cost_usd: null,
      });
      for (const r of [byTurn, byMsg, byConv, byRes, byProp, byTenant, platform])
        expect(r.result).toBe("opened");
      const row = (id: unknown) =>
        one(
          `select scope || '|' || coalesce(tenant_id::text,'-') || '|' || coalesce(property_id::text,'-') || '|' || coalesce(reservation_id::text,'-') || '|' || coalesce(conversation_id::text,'-') || '|' || coalesce(turn_id::text,'-') || '|' || coalesce(message_id::text,'-') || '|' || array_to_string(missing_ids, ',') from public.ai_cost_ledger where id = '${id}'`,
        );
      expect(await row(byTurn.attempt_id)).toBe(
        `turn|${T1}|${pA}|-|${t.c}|${t.id}|${t.m}|reservation_id`,
      );
      expect(await row(byMsg.attempt_id)).toBe(
        `message|${T1}|${pA}|${res}|${k.c}|-|${k.m}|turn_id`,
      );
      expect(await row(byConv.attempt_id)).toBe(
        `conversation|${T1}|${pA}|${res}|${k.c}|-|-|turn_id,message_id`,
      );
      expect(await row(byRes.attempt_id)).toBe(
        `reservation|${T1}|${pA}|${res}|-|-|-|conversation_id,turn_id,message_id`,
      );
      expect(await row(byProp.attempt_id)).toBe(
        `property|${T1}|${pA}|-|-|-|-|reservation_id,conversation_id,turn_id,message_id`,
      );
      expect(await row(byTenant.attempt_id)).toBe(
        `tenant|${T1}|-|-|-|-|-|property_id,reservation_id,conversation_id,turn_id,message_id`,
      );
      expect(await row(platform.attempt_id)).toBe(
        "platform|-|-|-|-|-|-|tenant_id,property_id,reservation_id,conversation_id,turn_id,message_id",
      );

      // reserva gravada na conversa que é de OUTRO imóvel nunca é atribuída
      const k2 = await conversation(pg, pA, undefined, alien);
      const noRes = await open({ origin: "incident.detection", conversation_id: k2.c });
      expect(
        await one(
          `select coalesce(reservation_id::text,'-') from public.ai_cost_ledger where id = '${noRes.attempt_id}'`,
        ),
      ).toBe("-");

      expect(await open({ conversation_id: k.c, tenant_id: T2 })).toMatchObject({
        result: "invalid",
        reason: "scope",
      });
      expect(await open({ conversation_id: k.c, property_id: pB })).toMatchObject({
        result: "invalid",
        reason: "scope",
      });
      expect(await open({ turn_id: t.id, conversation_id: k.c })).toMatchObject({
        result: "invalid",
        reason: "scope",
      });
      expect(await open({ conversation_id: k.c, reservation_id: alien })).toMatchObject({
        result: "invalid",
        reason: "scope",
      });
      expect(await open({ conversation_id: randomUUID() })).toMatchObject({
        result: "invalid",
        reason: "conversation",
      });
      expect(await open({ property_id: randomUUID() })).toMatchObject({
        result: "invalid",
        reason: "property",
      });
      expect(await open({ origin: "guide.daily_tip" })).toMatchObject({
        result: "invalid",
        reason: "unattributed_reason",
      });
      expect(await open({ origin: "unknown.origin", property_id: pA })).toMatchObject({
        result: "invalid",
        reason: "origin",
      });
      expect(
        await open({
          origin: "guest_reply.decision_reply",
          unattributed_reason: "platform_shared",
        }),
      ).toMatchObject({ result: "invalid", reason: "guest_ai_scope" });
      expect(await open({ property_id: pA, reserved_cost_usd: null })).toMatchObject({
        result: "invalid",
        reason: "guest_ai_scope",
      });
    });

    it("origens: a lista do banco é a mesma do código, com o mesmo domínio", async () => {
      const db = (
        await pg.sql(
          `select o || '=' || public.ai_cost_origin_domain(o) from unnest(array[${Object.keys(
            AI_COST_ORIGINS,
          )
            .map((o) => `'${o}'`)
            .join(",")}]) o order by 1`,
        )
      ).split("\n");
      expect(db).toEqual(
        Object.entries(AI_COST_ORIGINS)
          .map(([o, d]) => `${o}=${d.domain}`)
          .sort(),
      );
      const sql = readFileSync(MIG_LEDGER, "utf8");
      const listed = [
        ...(/-- origins:begin([\s\S]*?)-- origins:end/.exec(sql)?.[1] ?? "").matchAll(
          /when '([^']+)'/g,
        ),
      ]
        .map((m) => m[1])
        .sort();
      expect(listed).toEqual(Object.keys(AI_COST_ORIGINS).sort());
    });

    it("liquidação: custo exato em numeric, cache na tarifa de cache, falha sem consumo = zero, resultado incerto = pior caso", async () => {
      const p = await listing(pg, T1);
      const a = await open({ property_id: p, origin: "guide.daily_tip" });
      expect(
        await settle(a.attempt_id, {
          input_tokens: 34791,
          output_tokens: 1489,
          reasoning_tokens: 900,
        }),
      ).toMatchObject({ result: "settled", cost_basis: "provider_usage" });
      // 34.791 × 0,75 + 1.489 × 3,75 = 26.093,25 + 5.583,75 = 31.677 micro-dólares
      expect(
        await one(
          `select calculated_cost_usd::text from public.ai_cost_attempts where attempt_id = '${a.attempt_id}'`,
        ),
      ).toBe("0.03167700000000000000");
      expect(await settle(a.attempt_id)).toMatchObject({ result: "already_settled" });

      const cached = await open({ property_id: p, origin: "guide.daily_tip" });
      await settle(cached.attempt_id, {
        input_tokens: 1000,
        cached_input_tokens: 400,
        output_tokens: 0,
      });
      // 600 × 0,75 + 400 × 0,075 = 480 micro-dólares
      expect(
        Number(
          await one(
            `select calculated_cost_usd from public.ai_cost_attempts where attempt_id = '${cached.attempt_id}'`,
          ),
        ),
      ).toBe(0.00048);

      const rejected = await open({ property_id: p, origin: "guide.daily_tip" });
      expect(
        await settle(rejected.attempt_id, {
          outcome: "error",
          error_code: "rate_limited",
          http_status: 429,
          consumption: "none",
        }),
      ).toMatchObject({ cost_basis: "no_consumption" });
      const timeout = await open({
        property_id: p,
        origin: "guide.daily_tip",
        reserved_cost_usd: "0.0123",
      });
      expect(
        await settle(timeout.attempt_id, {
          outcome: "timeout",
          error_code: "timeout",
          consumption: "unknown",
        }),
      ).toMatchObject({ cost_basis: "worst_case_reserved" });
      const blind = await open({
        property_id: p,
        origin: "guide.daily_tip",
        reserved_cost_usd: null,
      });
      expect(
        await settle(blind.attempt_id, { outcome: "aborted", consumption: "unknown" }),
      ).toMatchObject({ cost_basis: "unknown" });
      const estimated = await open({ property_id: p, origin: "guide.daily_tip" });
      expect(await settle(estimated.attempt_id, { usage_source: "estimated" })).toMatchObject({
        cost_basis: "estimated_usage",
      });
      const unpriced = await open({
        property_id: p,
        origin: "audio.transcription",
        model_id: "openai/gpt-4o-transcribe",
        wire: "audio_transcription",
        price_input: null,
        price_output: null,
        price_cache_read: null,
        price_keys: null,
        reserved_cost_usd: null,
      });
      expect(
        await settle(unpriced.attempt_id, { input_tokens: 50, output_tokens: 20 }),
      ).toMatchObject({ cost_basis: "not_priced" });
      const status = (id: unknown) =>
        one(
          `select cost_status || '|' || coalesce(calculated_cost_usd::float8::text,'-') from public.ai_cost_attempts where attempt_id = '${id}'`,
        );
      expect(await status(rejected.attempt_id)).toBe("settled|0");
      expect(await status(timeout.attempt_id)).toBe("settled|0.0123");
      expect(await status(blind.attempt_id)).toBe("unknown|-");
      expect(await status(unpriced.attempt_id)).toBe("not_priced|-");
      // tentativa aberta e nunca liquidada: resultado não confirmado, com o pior caso à vista
      const lost = await open({
        property_id: p,
        origin: "guide.daily_tip",
        reserved_cost_usd: "0.07",
      });
      expect(
        await one(
          `select cost_status || '|' || reserved_cost_usd::float8::text from public.ai_cost_attempts where attempt_id = '${lost.attempt_id}'`,
        ),
      ).toBe("unconfirmed|0.07");
      expect(await settle(randomUUID())).toMatchObject({ result: "missing" });
      expect(
        await settle(a.attempt_id, { consumption: "measured", input_tokens: null }),
      ).toMatchObject({ result: "invalid" });
    });

    it("histórico: preço novo não recalcula nada; correção, estorno e conciliação são eventos novos vinculados", async () => {
      const p = await listing(pg, T1);
      const a = await open({ property_id: p, origin: "guide.daily_tip" });
      await settle(a.attempt_id, { input_tokens: 1_000_000, output_tokens: 0 }); // US$ 0,75
      const cost = () =>
        one(
          `select calculated_cost_usd::float8::text || '|' || coalesce(provider_cost_usd::float8::text,'-') || '|' || adjustments from public.ai_cost_attempts where attempt_id = '${a.attempt_id}'`,
        );
      const snapshot = () =>
        one(
          `select md5(string_agg(l::text, '|' order by seq)) from public.ai_cost_ledger l where attempt_id = '${a.attempt_id}' and event in ('attempt_open','attempt_settled')`,
        );
      const frozen = await snapshot();
      expect(await cost()).toBe("0.75|-|0");
      // o preço de tabela dobra no catálogo: o que já foi registrado continua com o preço aplicado na época
      await pg.sql(`insert into public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, source_url, source_checked_at, catalog_version, origin)
        values ('lovable-gateway|${FLASH}|gemini-developer-api:paid:standard|input|2026-11-30T00:00:00Z|r1','lovable-gateway','google','${FLASH}','gemini-3.8-flash','gemini-developer-api:paid:standard','input',1.5,'2026-11-30T00:00:00Z','https://aistudio.google.com/docs/pricing.md','2026-11-30T00:00:00Z','2026-11-30.3','manual')`);
      expect(await cost()).toBe("0.75|-|0");
      expect(
        await one(
          `select price_input::text from public.ai_cost_ledger where id = '${a.attempt_id}'`,
        ),
      ).toBe("0.75");

      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "correction",
          calculated_delta_usd: "-0.25",
          reason: "contagem de tokens corrigida",
        }),
      ).toMatchObject({ result: "adjusted" });
      expect(await cost()).toBe("0.5|-|1");
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "provider_reconciliation",
          provider_cost_usd: "0.61",
          provider_cost_source: "lovable_ai_dashboard",
          reason: "valor conferido no painel do provedor",
        }),
      ).toMatchObject({ result: "adjusted" });
      expect(await cost()).toBe("0.5|0.61|2"); // custo técnico e valor do provedor lado a lado, um não substitui o outro
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "reversal",
          reason: "chamada estornada",
        }),
      ).toMatchObject({ result: "adjusted", calculated_delta_usd: -0.5 });
      expect(await cost()).toBe("0|0.61|3");
      expect(await snapshot()).toBe(frozen); // os registros originais não mudaram em nada
      expect(
        await one(
          `select string_agg(adjustment_kind, ',' order by seq) from public.ai_cost_ledger where attempt_id = '${a.attempt_id}' and event = 'adjustment'`,
        ),
      ).toBe("correction,provider_reconciliation,reversal");

      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "reversal",
          reason: "de novo",
        }),
      ).toMatchObject({ result: "nothing_to_reverse" });
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "correction",
          calculated_delta_usd: "-1",
          reason: "abaixo de zero",
        }),
      ).toMatchObject({ result: "invalid", reason: "negative_total" });
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: a.attempt_id,
          kind: "correction",
          calculated_delta_usd: "0.1",
          reason: "x",
        }),
      ).toMatchObject({ result: "invalid" });
      const openOnly = await open({ property_id: p, origin: "guide.daily_tip" });
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: openOnly.attempt_id,
          kind: "reversal",
          reason: "sem liquidação",
        }),
      ).toMatchObject({ result: "not_settled" });
      // tentativa sem preço na época recebe o custo depois, por ajuste, sem recalcular a linha original
      const late = await open({
        property_id: p,
        origin: "audio.transcription",
        model_id: "openai/gpt-4o-transcribe",
        wire: "audio_transcription",
        price_input: null,
        price_output: null,
        price_cache_read: null,
        reserved_cost_usd: null,
      });
      await settle(late.attempt_id, { input_tokens: 10, output_tokens: 10 });
      expect(
        await rpc("ai_cost_adjust", {
          attempt_id: late.attempt_id,
          kind: "correction",
          calculated_delta_usd: "0.002",
          reason: "preço confirmado depois na fonte oficial",
        }),
      ).toMatchObject({ result: "adjusted" });
      expect(
        await one(
          `select cost_status || '|' || calculated_cost_usd::float8::text from public.ai_cost_attempts where attempt_id = '${late.attempt_id}'`,
        ),
      ).toBe("settled|0.002");
    });

    it("consolidação: uma mensagem com chamada principal, complementar, nova tentativa e retry; todo nível soma o mesmo total", async () => {
      // o livro é somente de acréscimo: mede-se a DIFERENÇA de cada nível entre antes e depois deste cenário
      const LEVELS = [
        "tenant",
        "property",
        "reservation",
        "conversation",
        "turn",
        "message",
        "call",
        "attempt",
        "origin",
        "route_model",
      ] as const;
      type Group = { usd: number; attempts: number; calls: number };
      const snapshot = async (
        level: string,
        tenant: string | null = null,
      ): Promise<Record<string, Group>> => {
        const out = await pg.sql(
          `select coalesce(level_key,'∅') || '=' || calculated_cost_usd::float8::text || '=' || attempts || '=' || calls
          from public.ai_cost_rollup('${level}', now() - interval '1 day', now() + interval '1 hour', ${tenant ? `'${tenant}'` : "null"})`,
          { role: "service_role" },
        );
        return Object.fromEntries(
          out
            .split("\n")
            .filter(Boolean)
            .map((l) => {
              const [k, c, n, calls] = l.split("=");
              return [k!, { usd: Number(c), attempts: Number(n), calls: Number(calls) }];
            }),
        );
      };
      const before: Record<string, Record<string, Group>> = {};
      for (const level of LEVELS) before[level] = await snapshot(level);
      const roll = async (
        level: string,
        tenant: string | null = null,
      ): Promise<Record<string, Group>> => {
        const now = await snapshot(level, tenant);
        const out: Record<string, Group> = {};
        for (const [k, g] of Object.entries(now)) {
          const b0 = before[level]![k] ?? { usd: 0, attempts: 0, calls: 0 };
          if (g.attempts > b0.attempts)
            out[k] = {
              usd: g.usd - b0.usd,
              attempts: g.attempts - b0.attempts,
              calls: g.calls - b0.calls,
            };
        }
        return out;
      };
      const T1 = account();
      const T2 = account();
      const pA = await listing(pg, T1);
      const pB = await listing(pg, T1);
      const pX = await listing(pg, T2);
      const res = randomUUID();
      await pg.sql(`insert into public.property_reservations values ('${res}','${pA}')`);
      const t = await turn(pg, T1, pA, { state: "generating" });
      await pg.sql(
        `update public.property_chat_conversations set reservation_id = '${res}' where id = '${t.c}'`,
      );
      const call1 = randomUUID();
      const call2 = randomUUID();
      // chamada principal: 1ª tentativa estoura o prazo (pior caso), 2ª responde
      const a1 = await open({
        turn_id: t.id,
        ai_call_id: call1,
        attempt_no: 1,
        reserved_cost_usd: "0.04",
      });
      await settle(a1.attempt_id, {
        outcome: "timeout",
        error_code: "timeout",
        consumption: "unknown",
      });
      const a2 = await open({ turn_id: t.id, ai_call_id: call1, attempt_no: 2 });
      await settle(a2.attempt_id, { input_tokens: 20000, output_tokens: 1000 }); // 0,015 + 0,00375
      // nova rodada da mesma mensagem (correção) e a chamada complementar dos sinais operacionais
      const a3 = await open({ turn_id: t.id, ai_call_id: call2, attempt_no: 1 });
      await settle(a3.attempt_id, { input_tokens: 20000, output_tokens: 400 }); // 0,015 + 0,0015
      const a4 = await open({ turn_id: t.id, origin: "guest_reply.ops_signals" });
      await settle(a4.attempt_id, { input_tokens: 4000, output_tokens: 200 }); // 0,003 + 0,00075
      // outras origens: outro anúncio da conta, outra conta, conta sem anúncio, plataforma
      await spendLedger({ property_id: pB, origin: "guide.daily_tip" }, 0.002);
      await spendLedger({ property_id: pX, origin: "translation.message" }, 0.5);
      await spendLedger({ tenant_id: T1, origin: "panel.assistant", reserved_cost_usd: null }, 0.3);
      await spendLedger(
        {
          origin: "knowledge.index_embedding",
          unattributed_reason: "platform_shared_knowledge",
          reserved_cost_usd: null,
        },
        0.01,
      );
      // duplicidade impossível: a mesma tentativa da mesma chamada não abre duas vezes
      expect(
        (
          await pg.trySql(
            `select public.ai_cost_open_attempt('${JSON.stringify({ ai_call_id: call1, attempt_no: 2, origin: "guest_reply.generation", route: "lovable-gateway", model_id: FLASH, wire: "chat", reserved_cost_usd: "0.01", turn_id: t.id })}'::jsonb)`,
            { role: "service_role" },
          )
        ).ok,
      ).toBe(false);

      const turnTotal = 0.04 + 0.01875 + 0.0165 + 0.00375;
      const byTurn = await roll("turn");
      expect(byTurn[t.id]!.usd).toBeCloseTo(turnTotal, 10);
      expect(byTurn[t.id]).toMatchObject({ attempts: 4, calls: 3 });
      expect((await roll("message"))[t.m]!.usd).toBeCloseTo(turnTotal, 10);
      expect((await roll("conversation"))[t.c]!.usd).toBeCloseTo(turnTotal, 10);
      expect((await roll("reservation"))[res]!.usd).toBeCloseTo(turnTotal, 10);
      const byCall = await roll("call");
      expect(byCall[call1]).toMatchObject({ attempts: 2, calls: 1 });
      expect(byCall[call1]!.usd).toBeCloseTo(0.05875, 10);
      const byProp = await roll("property");
      expect(byProp[pA]!.usd).toBeCloseTo(turnTotal, 10);
      expect(byProp[pB]!.usd).toBeCloseTo(0.002, 10);
      const byTenant = await roll("tenant");
      expect(byTenant[T1]!.usd).toBeCloseTo(turnTotal + 0.002 + 0.3, 10);
      expect(byTenant[T2]!.usd).toBeCloseTo(0.5, 10);
      expect(byTenant["∅"]!.usd).toBeCloseTo(0.01, 10); // custo de plataforma: visível, não rateado
      const byOrigin = await roll("origin");
      expect(byOrigin["guest_reply.generation"]!.usd).toBeCloseTo(0.04 + 0.01875 + 0.0165, 10);
      expect(byOrigin["guest_reply.ops_signals"]!.usd).toBeCloseTo(0.00375, 10);
      // sem duplicidade: a soma de QUALQUER nível é o mesmo total do período, igual à soma das tentativas
      const total = turnTotal + 0.002 + 0.5 + 0.3 + 0.01;
      for (const level of LEVELS) {
        const groups = Object.values(await roll(level));
        expect(
          groups.reduce((n, g) => n + g.usd, 0),
          level,
        ).toBeCloseTo(total, 10);
        expect(
          groups.reduce((n, g) => n + g.attempts, 0),
          level,
        ).toBe(8);
      }
      // e o total do livro inteiro é a soma das tentativas, uma vez cada
      expect(
        Number(
          await one(
            "select (select coalesce(sum(calculated_cost_usd),0) from public.ai_cost_attempts) - (select coalesce(sum(calculated_cost_usd),0) from public.ai_cost_ledger where event in ('attempt_settled','adjustment'))",
          ),
        ),
      ).toBe(0);
      // isolamento entre contas: o filtro por conta nunca traz custo de outra
      expect(Object.keys(await snapshot("property", T2))).toEqual([pX]);
      expect(Object.keys(await snapshot("tenant", T1))).toEqual([T1]);
      expect(
        (
          await pg.trySql("select * from public.ai_cost_rollup('qualquer', now(), now(), null)", {
            role: "service_role",
          })
        ).ok,
      ).toBe(false);
    });
  });

  // ───────────────────────── orçamento existente ─────────────────────────
  describe("orçamento existente (teto por anúncio e por conta)", () => {
    it("sem tentativas no livro, a função nova decide EXATAMENTE como a anterior (comparação lado a lado)", async () => {
      let seed = 20261130;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff);
      const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
      let blocked = 0;
      let allowed = 0;
      for (let s = 0; s < 36; s++) {
        await reset();
        const tenants = [account(), account()];
        const props: { tenant: string; id: string }[] = [];
        for (const tenant of tenants) {
          const n = 1 + Math.floor(rnd() * 4);
          for (let i = 0; i < n; i++) {
            const id = randomUUID();
            const enabled = rnd() > 0.2;
            const limit = rnd() > 0.8 ? pick([0.5, 2, 5]) : null;
            for (const c of [pg, old])
              await c.sql(`insert into public.properties (id, owner_id) values ('${id}','${tenant}');
                insert into public.property_listing_raw_data (property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled, ai_daily_cost_limit_usd) values ('${id}','${tenant}','${id}',${enabled},${limit ?? "null"})`);
            props.push({ tenant, id });
          }
        }
        const nTurns = Math.floor(rnd() * 9);
        for (let i = 0; i < nTurns; i++) {
          const p = pick(props);
          const kind = pick([
            "cost",
            "cost",
            "cost",
            "generating",
            "timeout_zero",
            "timeout_cost",
            "yesterday",
          ] as const);
          const ids = { c: randomUUID(), m: randomUUID() };
          const cost = Math.round(rnd() * pick([0.2, 0.9, 1.6, 3.2]) * 1e6) / 1e6;
          for (const c of [pg, old]) {
            const t = await turn(c, p.tenant, p.id, {
              ids,
              state:
                kind === "generating"
                  ? "generating"
                  : kind.startsWith("timeout")
                    ? "generation_failed"
                    : "no_suggestion",
              code: kind.startsWith("timeout") ? "generation_timeout" : null,
              cost: kind === "generating" || kind === "timeout_zero" ? 0 : cost,
            });
            if (kind === "yesterday")
              await c.sql(
                `update public.guest_ai_turns set generation_started_at = now() - interval '2 days' where id = '${t.id}'`,
              );
          }
        }
        for (let i = 0; i < 3; i++) {
          const p = pick(props);
          const ids = { c: randomUUID(), m: randomUUID() };
          const a = await claim(old, p.tenant, p.id, ids);
          const b = await claim(pg, p.tenant, p.id, ids);
          expect(b, `cenário ${s}, reivindicação ${i}`).toBe(a);
          if (a === "daily_budget_exceeded") blocked++;
          else if (a === "claimed") allowed++;
        }
      }
      // a comparação só prova algo se exercitou os dois lados da regra
      expect(blocked).toBeGreaterThan(8);
      expect(allowed).toBeGreaterThan(8);
    }, 240_000);

    it("regras preservadas com o custo vindo do livro: base US$ 1, elástico até 3×, compartilhado na conta, isolado entre contas", async () => {
      await reset();
      let T1 = account();
      const T2 = account();
      const a = await listing(pg, T1);
      // base: US$ 1 por anúncio (0,85 + reserva 0,15 cabe; 0,86 não)
      await spendLedger({ property_id: a, origin: "learning.team_message" }, 0.85);
      expect(await claim(pg, T1, a)).toBe("claimed");
      await reset();
      T1 = account();
      const a2 = await listing(pg, T1);
      await spendLedger({ property_id: a2, origin: "learning.team_message" }, 0.86);
      expect(await claim(pg, T1, a2)).toBe("daily_budget_exceeded");

      // elasticidade: com 4 anúncios (conta US$ 4) um anúncio vai até 3× o próprio teto, e não além
      await reset();
      T1 = account();
      const [e1] = [
        await listing(pg, T1),
        await listing(pg, T1),
        await listing(pg, T1),
        await listing(pg, T1),
      ];
      await spendLedger({ property_id: e1, origin: "incident.detection" }, 2.8);
      expect(await claim(pg, T1, e1)).toBe("claimed"); // 2,8 + 0,15 ≤ 3
      await spendLedger({ property_id: e1, origin: "incident.detection" }, 0.1); // a reivindicada acima ainda reserva 0,15
      expect(await claim(pg, T1, e1)).toBe("daily_budget_exceeded");

      // compartilhamento: o gasto de outros anúncios da conta consome a folga comum e bloqueia um anúncio parado
      await reset();
      T1 = account();
      const s1 = await listing(pg, T1);
      const s2 = await listing(pg, T1);
      const s3 = await listing(pg, T1);
      await spendLedger({ property_id: s1, origin: "guest_memory.stay_summary" }, 2);
      await spendLedger({ property_id: s2, origin: "guest_memory.stay_summary" }, 0.9);
      expect(await claim(pg, T1, s3)).toBe("daily_budget_exceeded");

      // isolamento: o gasto de uma conta nunca afeta a outra
      const x = await listing(pg, T2);
      expect(await claim(pg, T2, x)).toBe("claimed");
    });

    it("todas as rodadas, tentativas, falhas e chamadas complementares de um turno contam (antes só a última rodada)", async () => {
      await reset();
      const T1 = account();
      const a = await listing(pg, T1);
      // turno concluído cujo registro antigo guardaria só a última rodada (US$ 0,10), com três tentativas no livro
      const t = await turn(pg, T1, a, { cost: 0.1 });
      await spendLedger({ turn_id: t.id }, 0.3);
      await spendLedger({ turn_id: t.id }, 0.3);
      const failed = await open({ turn_id: t.id, reserved_cost_usd: "0.2" });
      await settle(failed.attempt_id, {
        outcome: "timeout",
        error_code: "timeout",
        consumption: "unknown",
      });
      await spendLedger({ turn_id: t.id, origin: "guest_reply.ops_signals" }, 0.06);
      const state = () =>
        one(
          `select account_spent::float8::text || '|' || listing_spent::float8::text from public.guest_ai_budget_state('${T1}','${a}',1,0.15)`,
        );
      expect(await state()).toBe("0.86|0.86"); // 0,3 + 0,3 + 0,2 (pior caso) + 0,06; o 0,10 antigo não entra de novo
      expect(await claim(pg, T1, a)).toBe("daily_budget_exceeded");
      // estorno vinculado devolve a folga, sem apagar nada
      await rpc("ai_cost_adjust", {
        attempt_id: failed.attempt_id,
        kind: "reversal",
        reason: "provedor confirmou que não processou",
      });
      expect(await state()).toBe("0.66|0.66");
      expect(await claim(pg, T1, a)).toBe("claimed");
    });

    it("custo não desaparece: turno apagado continua contando; tentativa sem desfecho conta pelo pior caso", async () => {
      await reset();
      let T1 = account();
      const a = await listing(pg, T1);
      const t = await turn(pg, T1, a, { cost: 0.9 });
      await spendLedger({ turn_id: t.id }, 0.9);
      await pg.sql(
        `select public.guest_ai_release_unsent_turn('${t.c}','${t.m}', now() + interval '1 minute')`,
      );
      expect(await one(`select count(*) from public.guest_ai_turns where id = '${t.id}'`)).toBe(
        "0",
      );
      expect(await claim(pg, T1, a)).toBe("daily_budget_exceeded"); // antes, apagar o turno apagava o gasto do dia

      await reset();
      T1 = account();
      const b = await listing(pg, T1);
      await open({
        property_id: b,
        origin: "guest_reply.decision_reply",
        reserved_cost_usd: "0.9",
      }); // aberta e nunca liquidada
      expect(
        await one(
          `select account_spent::float8 from public.guest_ai_budget_state('${T1}','${b}',1,0.15)`,
        ),
      ).toBe("0.9");
      expect(await claim(pg, T1, b)).toBe("daily_budget_exceeded");
    });

    it("geração em curso: vale a reserva de US$ 0,15 (a tentativa aberta dentro dela não conta em dobro)", async () => {
      await reset();
      const T1 = account();
      const a = await listing(pg, T1);
      await spendLedger({ property_id: a, origin: "incident.detection" }, 0.7);
      const t = await turn(pg, T1, a, { state: "generating" });
      const inFlight = await open({ turn_id: t.id, reserved_cost_usd: "0.6" });
      expect(inFlight.result).toBe("opened"); // dentro da geração reivindicada: não passa por nova conferência
      expect(
        await one(
          `select account_spent::float8 from public.guest_ai_budget_state('${T1}','${a}',1,0.15)`,
        ),
      ).toBe("0.85");
      expect(await claim(pg, T1, a)).toBe("claimed"); // 0,7 + 0,15 (em curso) + 0,15 (nova) = 1,0
      // interrompida sem custo: continua valendo a reserva, como sempre
      await pg.sql(
        `update public.guest_ai_turns set state = 'generation_failed', outcome_code = 'generation_timeout' where id = '${t.id}'`,
      );
      expect(
        await one(
          `select account_spent::float8 from public.guest_ai_budget_state('${T1}','${a}',1,0.15)`,
        ),
      ).toBe("1");
    });

    it("chamada avulsa da IA de atendimento respeita o MESMO teto; funcionalidade convencional não consome o orçamento", async () => {
      await reset();
      let T1 = account();
      const T2 = account();
      const a = await listing(pg, T1);
      const b = await listing(pg, T2);
      await spendLedger({ property_id: a, origin: "translation.message" }, 5); // convencional: registrada, fora do orçamento
      await spendLedger({ tenant_id: T1, origin: "panel.assistant", reserved_cost_usd: null }, 5);
      expect(
        await one(
          `select account_spent::float8 from public.guest_ai_budget_state('${T1}','${a}',1,0.15)`,
        ),
      ).toBe("0");
      expect(await claim(pg, T1, a)).toBe("claimed");

      await reset();
      T1 = account();
      const c = await listing(pg, T1);
      await spendLedger({ property_id: c, origin: "learning.team_message" }, 0.9);
      const k = await conversation(pg, c);
      const refused = await open({ origin: "incident.detection", conversation_id: k.c });
      expect(refused.result).toBe("budget_daily_exceeded");
      expect(
        await one(
          `select event || '|' || (metadata->>'blocked_by') from public.ai_cost_ledger where id = '${refused.attempt_id}'`,
        ),
      ).toBe("blocked|budget_daily_exceeded");
      // a recusa não gera custo nem tentativa, e a outra conta segue normalmente
      expect(
        await one(
          `select count(*) from public.ai_cost_attempts where attempt_id = '${refused.attempt_id}'`,
        ),
      ).toBe("0");
      const other = await listing(pg, T2);
      expect((await open({ origin: "incident.detection", property_id: other })).result).toBe(
        "opened",
      );
      expect(b).toBeTruthy();
      // nenhum limite novo: o teto é sempre o da conta/anúncio; não existe teto por chamada nem por dia nesta função
      const src = readFileSync(MIG_LEDGER, "utf8");
      expect(src.match(/3 \* (v_unit|v_state\.unit)/g)).toHaveLength(2);
      expect(src.match(/least\((p_turn_cost_ceiling_usd|v_ceiling), 0\.15\)/g)).toHaveLength(2);
    });
  });
});
