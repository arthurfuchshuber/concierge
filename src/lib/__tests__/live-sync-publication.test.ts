import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Incidente de 04/12/2026: o app assinava tabelas fora da publicação `supabase_realtime` e o Supabase recusava
 * a assinatura INTEIRA — o tempo real ficou fora do ar para todos por semanas sem ninguém perceber.
 * Toda tabela assinada por `LiveSync` precisa ser publicada por alguma migration, e a última migration que
 * a menciona na publicação não pode removê-la (DROP).
 */
const root = process.cwd();
const liveSrc = readFileSync(join(root, "src/components/LiveSync.tsx"), "utf8");
const block = liveSrc.slice(liveSrc.indexOf("const TABLES = ["), liveSrc.indexOf("];", liveSrc.indexOf("const TABLES = [")));
const subscribed = [...block.matchAll(/"([a-z_0-9]+)"/g)].map((m) => m[1]!);

const migDir = join(root, "supabase/migrations");
const files = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
const state = new Map<string, "add" | "drop">();
for (const f of files) {
  const sql = readFileSync(join(migDir, f), "utf8");
  if (!/supabase_realtime/i.test(sql)) continue;
  for (const m of sql.matchAll(/ALTER\s+PUBLICATION\s+supabase_realtime\s+(ADD|DROP)\s+TABLE\s+([^;]+);/gi)) {
    for (const raw of m[2]!.split(",")) {
      const t = raw.trim().replace(/^public\./i, "").replace(/"/g, "");
      if (/^[a-z_0-9]+$/.test(t)) state.set(t, m[1]!.toUpperCase() === "ADD" ? "add" : "drop");
    }
  }
  // migrations em laço (DO $$ … alvo text[] := ARRAY['a','b'] … ADD TABLE … %I)
  const arr = sql.match(/ARRAY\s*\[([\s\S]*?)\]/i);
  if (arr && /ADD\s+TABLE\s+public\.%I/i.test(sql)) for (const m of arr[1]!.matchAll(/'([a-z_0-9]+)'/g)) state.set(m[1]!, "add");
}

describe("tempo real: toda tabela assinada é publicada", () => {
  it("a lista do LiveSync foi lida", () => {
    expect(subscribed.length).toBeGreaterThan(40);
    expect(subscribed).toContain("guest_arrival_status");
  });
  it("nenhuma tabela assinada fica fora da publicação (senão o canal inteiro é recusado)", () => {
    const missing = subscribed.filter((t) => state.get(t) !== "add");
    expect(missing).toEqual([]);
  });
});
