import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BOOTSTRAP_PRICE_VERSIONS } from "../catalog";
import { seedSqlRows } from "./fixtures";

const sql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261129200000_ai_price_catalog.sql"),
  "utf8",
);
const code = sql.replace(/^\s*--.*$/gm, "");

describe("migration do catálogo de preços", () => {
  it("a carga inicial é exatamente o catálogo embarcado", () => {
    const seed = /-- seed:begin\n([\s\S]*?)\n-- seed:end/.exec(sql)?.[1];
    expect(seed).toBe(seedSqlRows(BOOTSTRAP_PRICE_VERSIONS));
  });

  it("as duas tabelas são somente de acréscimo, impostas por gatilho (UPDATE, DELETE e TRUNCATE)", () => {
    for (const table of ["ai_price_versions", "ai_price_sync_runs"]) {
      expect(code).toContain(
        `before update or delete on public.${table} for each row execute function public.ai_price_forbid_change()`,
      );
      expect(code).toContain(
        `before truncate on public.${table} for each statement execute function public.ai_price_forbid_change()`,
      );
    }
    expect(code).toMatch(/function public\.ai_price_forbid_change\(\)[\s\S]*?raise exception/);
  });

  it("RLS ligada, nenhum acesso para anon/authenticated, service_role só lê e escreve só pelas funções", () => {
    for (const table of ["ai_price_versions", "ai_price_sync_runs"])
      expect(code).toContain(`alter table public.${table} enable row level security`);
    expect(code).toContain(
      "revoke all on public.ai_price_versions, public.ai_price_sync_runs from public, anon, authenticated, service_role",
    );
    expect(code).toContain(
      "grant select on public.ai_price_versions, public.ai_price_sync_runs to service_role",
    );
    expect(code).not.toMatch(/create policy/i);
    expect(code.match(/^grant .*$/gm)).toEqual([
      "grant select on public.ai_price_versions, public.ai_price_sync_runs to service_role;",
      "grant execute on function public.ai_price_record_sync(jsonb, jsonb) to service_role;",
      "grant execute on function public.ai_price_decide_pending(uuid, text, text) to service_role;",
    ]);
    expect(code).not.toMatch(/grant [^;]* to [^;]*\b(anon|authenticated|public)\b/);
  });

  it("preço sempre positivo, com precisão integral, e vigência coerente", () => {
    expect(code).toMatch(/price numeric not null/);
    expect(code).toContain("check (price > 0)");
    expect(code).toContain("check (valid_to is null or valid_to > valid_from)");
    expect(code).toContain("unique (version_key, status)");
  });

  it("não toca nada que já existe, não agenda nada e pode ser reexecutada", () => {
    expect(code).not.toMatch(
      /\bcron\.|\bnet\.http|\bdrop table\b|\balter table (?!public\.ai_price_)|\bdelete from\b|\bupdate public\.|\btruncate (?!on)/i,
    );
    expect(code.match(/create table (?!if not exists)/gi)).toBeNull();
    expect(code.match(/create (?:unique )?index (?!if not exists)/gi)).toBeNull();
    expect(code.match(/create function/gi)).toBeNull();
    expect(code).toContain("on conflict (version_key, status) do nothing");
    const touched = [...code.matchAll(/\bpublic\.([a-z_]+)/g)].map((m) => m[1]!);
    expect([...new Set(touched)].sort()).toEqual([
      "ai_price_decide_pending",
      "ai_price_forbid_change",
      "ai_price_record_sync",
      "ai_price_sync_runs",
      "ai_price_versions",
    ]);
  });
});
