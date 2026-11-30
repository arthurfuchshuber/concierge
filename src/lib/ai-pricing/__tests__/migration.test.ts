// Conferência ESTÁTICA das migrations da Etapa Financeira 1 (o comportamento real é provado em PostgreSQL 17 por
// `src/lib/ai-cost/__tests__/ai-cost-pg.test.ts`).
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PRICE_CATALOG } from "../catalog";
import { catalogSeedBlock } from "../sync";

const DIR = resolve(process.cwd(), "supabase/migrations");
const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");
const strip = (sql: string) => sql.replace(/^\s*--.*$/gm, "");
const CATALOG = read("20261129200000_ai_price_catalog.sql");
const LEDGER = read("20261130100000_ai_cost_ledger.sql");
const TURNS = read("20261117200000_guest_ai_turns.sql");

describe("migrations da Etapa Financeira 1", () => {
  it("o catálogo do banco é exatamente o do código: a soma dos blocos de carga de todas as migrations de preço", () => {
    const blocks = readdirSync(DIR)
      .filter((f) => /_ai_price_.*\.sql$/.test(f))
      .sort()
      .flatMap((f) =>
        [...read(f).matchAll(/-- catalog:begin\n[\s\S]*?\n-- catalog:end/g)].map((m) => m[0]),
      );
    const rows = (block: string) => block.split("\n").filter((l) => l.startsWith("  ("));
    const expected = rows(catalogSeedBlock(PRICE_CATALOG))
      .map((l) => l.replace(/,$/, ""))
      .sort();
    expect(
      blocks
        .flatMap(rows)
        .map((l) => l.replace(/,$/, ""))
        .sort(),
    ).toEqual(expected);
  });

  it("as duas rodam numa transação, com `search_path` fixo em toda função e sem tocar objeto alheio", () => {
    for (const sql of [CATALOG, LEDGER]) {
      const code = strip(sql);
      expect(code.trim().startsWith("begin;")).toBe(true);
      expect(code.trim().endsWith("commit;")).toBe(true);
      const functions = code.match(/create or replace function [\s\S]*?\nas \$\$/g) ?? [];
      expect(functions.length).toBeGreaterThan(0);
      for (const f of functions) expect(f).toContain("set search_path = pg_catalog, pg_temp");
      expect(code).not.toMatch(
        /\bcron\.|\bnet\.http|\bdrop table\b|\bdelete from public\.(?!guest_ai_turns)|\bcreate policy\b/i,
      );
      expect(code.match(/create table (?!if not exists)/gi)).toBeNull();
      expect(code).not.toMatch(/grant [^;]* to [^;]*\b(anon|authenticated|public|sandbox_exec)\b/i);
    }
    expect(strip(CATALOG)).not.toMatch(/\balter table (?!public\.ai_price_versions)/i);
    expect(strip(LEDGER)).not.toMatch(/\balter table (?!public\.ai_cost_ledger)/i);
  });

  it("tabelas novas: RLS ligada, nada para papéis de aplicação, `sandbox_exec` revogado e guarda de escrita por gatilho", () => {
    for (const [sql, table] of [
      [CATALOG, "ai_price_versions"],
      [LEDGER, "ai_cost_ledger"],
    ] as const) {
      const code = strip(sql);
      expect(code).toContain(`alter table public.${table} enable row level security`);
      expect(code).toContain(
        `revoke all on public.${table} from public, anon, authenticated, service_role`,
      );
      expect(code).toMatch(new RegExp(`revoke all on public\\.${table} from sandbox_exec`));
      expect(code).toMatch(
        new RegExp(
          `before insert or update or delete on public\\.${table}\\s+for each row execute function public\\.${table}_guard\\(\\)`,
        ),
      );
      expect(code).toMatch(
        new RegExp(
          `before truncate on public\\.${table}\\s+for each statement execute function public\\.${table}_guard\\(\\)`,
        ),
      );
    }
    expect(strip(CATALOG).match(/^grant .*$/gm)).toEqual([
      "grant select on public.ai_price_versions to service_role;",
      "grant execute on function public.ai_price_rates_at(text, text, text, timestamptz) to service_role;",
    ]);
    expect(strip(LEDGER).match(/^grant .*$/gm)).toEqual([
      "grant select on public.ai_cost_ledger, public.ai_cost_attempts to service_role;",
    ]);
  });

  it("precisão e integridade: preço e custo em numeric sem escala fixa, identidade única do preço e uma liquidação por tentativa", () => {
    const c = strip(CATALOG);
    expect(c).toMatch(/price numeric not null/);
    expect(c).toContain("check (price > 0 and price = round(price, 6))");
    expect(c).toContain("unique (route, model_id, modality, rate_category, valid_from, revision)");
    expect(c).toContain("check (valid_to is null or valid_to > valid_from)");
    const l = strip(LEDGER);
    for (const col of [
      "calculated_cost_usd numeric,",
      "reserved_cost_usd numeric,",
      "provider_cost_usd numeric,",
      "price_input numeric,",
    ])
      expect(l).toContain(col);
    expect(l).not.toMatch(/numeric\(\d+/);
    expect(l).toContain(
      "create unique index if not exists ai_cost_ledger_one_settlement_idx on public.ai_cost_ledger (attempt_id) where event = 'attempt_settled'",
    );
    expect(l).toContain(
      "create unique index if not exists ai_cost_ledger_call_attempt_idx on public.ai_cost_ledger (ai_call_id, attempt_no)",
    );
  });

  it("a reivindicação do turno é a MESMA de antes, com uma única troca: o gasto do dia vem da regra única do orçamento", () => {
    const body = (sql: string) => {
      const m = /create or replace function public\.guest_ai_claim_turn\([\s\S]*?\nend \$\$;/.exec(
        sql,
      );
      if (!m) throw new Error("função não encontrada");
      return m[0].replace(/\s+/g, " ");
    };
    const before = body(TURNS);
    const after = body(LEDGER);
    const oldBlock = before.slice(
      before.indexOf("v_day_start := "),
      before.indexOf("if v_account_spent + v_reserve > v_account_cap"),
    );
    const newBlock = after.slice(
      after.indexOf("select b.unit, b.account_cap"),
      after.indexOf("if v_account_spent + v_reserve > v_account_cap"),
    );
    expect(oldBlock.length).toBeGreaterThan(400);
    expect(newBlock).toBe(
      "select b.unit, b.account_cap, b.account_spent, b.listing_spent into v_unit, v_account_cap, v_account_spent, v_listing_spent from public.guest_ai_budget_state(p_tenant_id, p_property_id, p_daily_cost_limit_usd, v_reserve) b; ",
    );
    // fora a variável do início do dia (que foi para a regra única), o resto do texto é idêntico
    expect(after.replace(newBlock, "").replace(/\s+/g, " ")).toBe(
      before.replace(oldBlock, "").replace(" v_day_start timestamptz;", "").replace(/\s+/g, " "),
    );
    // valores do orçamento intactos nas duas versões: reserva de US$ 0,15, elástico até 3×, teto por turno ≤ US$ 1
    for (const rule of [
      "v_reserve := least(p_turn_cost_ceiling_usd, 0.15);",
      "v_listing_spent + v_reserve > 3 * v_unit",
      "p_turn_cost_ceiling_usd > 1",
    ]) {
      expect(before).toContain(rule);
      expect(after).toContain(rule);
    }
  });

  it("a regra única do orçamento usa a mesma leitura de teto do anúncio e da conta que a função anterior", () => {
    const norm = (s: string) => s.replace(/\s+/g, " ");
    const before = norm(TURNS);
    const state = norm(
      /create or replace function public\.guest_ai_budget_state\([\s\S]*?\nend \$\$;/.exec(
        LEDGER,
      )![0],
    );
    for (const piece of [
      "(select max(l.ai_daily_cost_limit_usd) from public.property_listing_raw_data l where l.property_id = p_property_id), p_daily_cost_limit_usd)",
      "where p.owner_id = p_tenant_id and l.airbnb_ai_enabled group by l.property_id) x;",
      "v_account_cap := greatest(v_account_cap, v_unit);",
      "(date_trunc('day', now() at time zone 'UTC')) at time zone 'UTC'",
    ]) {
      expect(before).toContain(piece);
      expect(state).toContain(piece);
    }
  });
});
