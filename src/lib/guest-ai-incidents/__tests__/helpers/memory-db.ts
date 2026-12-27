/** Banco em memória que aplica os filtros de verdade e recusa id repetido, como a chave da tabela real. */
export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export type Fail = { read?: string[]; insert?: string[] };

export function memoryDb(tables: Tables, fail: Fail = {}) {
  return {
    from(t: string) {
      const all = (tables[t] ??= []);
      const filters: Array<(r: Row) => boolean> = [];
      let sort: ((a: Row, b: Row) => number) | null = null;
      let patch: Row | null = null;
      let max = Infinity;
      const run = () => {
        if (fail.read?.includes(t)) return { data: null, error: { message: "x" } };
        const hit = all.filter((r) => filters.every((f) => f(r)));
        if (sort) hit.sort(sort);
        const out = hit.slice(0, max);
        if (patch) for (const r of out) Object.assign(r, patch);
        return { data: out, error: null };
      };
      const q = {
        select: () => q,
        order: (c: string, o?: { ascending?: boolean }) => {
          const dir = o?.ascending === false ? -1 : 1;
          const before = sort;
          sort = (a, b) => before?.(a, b) || dir * String(a[c]).localeCompare(String(b[c]));
          return q;
        },
        limit: (n: number) => ((max = n), q),
        update: (p: Row) => ((patch = p), q),
        insert: async (row: Row) => {
          if (fail.insert?.includes(t)) return { error: { message: "x" } };
          if (row["id"] && all.some((r) => r["id"] === row["id"]))
            return { error: { code: "23505", message: "duplicada" } };
          // cada gravação um segundo depois da anterior
          const at = new Date(Date.parse("2026-12-24T20:00:05Z") + all.length * 1000);
          all.push({ created_at: at.toISOString(), ...row });
          return { error: null };
        },
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
        is: (c: string, v: null) => (filters.push((r) => (r[c] ?? null) === v), q),
        gte: (c: string, v: unknown) => (filters.push((r) => String(r[c]) >= String(v)), q),
        like: () => q,
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
        lte: (c: string, v: unknown) => (filters.push((r) => String(r[c]) <= String(v)), q),
        or: (s: string) => {
          const parts = s.split(",").map((x) => x.split(".eq."));
          filters.push((r) => parts.some(([c, v]) => r[c!] === v));
          return q;
        },
        maybeSingle: async () => {
          const r = run();
          return { ...r, data: r.data?.[0] ?? null };
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  } as never;
}
