import { describe, expect, it, vi } from "vitest";

/** Pulso (08/12/2026): sem COUNT exato a cada rodada; contagem só no pulso profundo. */
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    let validate: (i: unknown) => unknown = (i) => i;
    b.middleware = () => b;
    b.inputValidator = (v: (i: unknown) => unknown) => ((validate = v), b);
    b.handler = (h: (a: { context: unknown; data: unknown }) => unknown) =>
      (arg: { data?: unknown; context: unknown }) => h({ context: arg.context, data: validate(arg.data) });
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { getChangePulse, WATCHED_TABLES } = await import("@/lib/change-pulse.functions");

function fakeSb() {
  const calls: Array<{ table: string; count: boolean }> = [];
  return {
    calls,
    from(table: string) {
      const q: Record<string, unknown> = {};
      q.select = (_c: string, o?: { count?: string; head?: boolean }) => {
        if (o?.count) {
          calls.push({ table, count: true });
          return Promise.resolve({ count: 5, data: null });
        }
        calls.push({ table, count: false });
        return q;
      };
      q.order = () => q;
      q.limit = () => Promise.resolve({ data: [{ updated_at: "2026-12-08", created_at: "2026-12-08", completed_at: "2026-12-08" }] });
      return q;
    },
  };
}
const call = getChangePulse as unknown as (a: { data?: unknown; context: unknown }) => Promise<{ pulse: string; counts?: string }>;

describe("getChangePulse", () => {
  it("pulso comum: só a data mais recente de cada tabela, nenhuma contagem", async () => {
    const sb = fakeSb();
    const r = await call({ data: { deep: false }, context: { supabase: sb } });
    expect(sb.calls.filter((c) => c.count)).toEqual([]);
    expect(sb.calls.length).toBe(WATCHED_TABLES.length);
    expect(r.counts).toBeUndefined();
    expect(r.pulse.split("|")).toHaveLength(WATCHED_TABLES.length);
  });
  it("pulso profundo: soma a contagem (detecta exclusões)", async () => {
    const sb = fakeSb();
    const r = await call({ data: { deep: true }, context: { supabase: sb } });
    expect(sb.calls.filter((c) => c.count)).toHaveLength(WATCHED_TABLES.length);
    expect(r.counts).toContain("tasks:5");
  });
  it("sem argumento (cliente antigo ainda aberto) = pulso comum", async () => {
    const sb = fakeSb();
    await call({ context: { supabase: sb } });
    expect(sb.calls.filter((c) => c.count)).toEqual([]);
  });
});
