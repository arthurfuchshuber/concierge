import { randomUUID } from "node:crypto";

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export const EVENTS = "ai_system_events";

/** Banco em memória: aplica os filtros usados e recusa id repetido, como a chave da tabela. */
export function makeDb(
  t: Tables,
  fail: Record<string, boolean> = {},
  o: { now?: () => number; dispatch?: (turn: Row) => Promise<void> } = {},
) {
  const from = (table: string) => {
    const preds: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let sort = 0;
    let page: [number, number] | null = null;
    const run = () => {
      if (fail[table]) return { data: null, error: { message: "x" } };
      const hit = (t[table] ?? []).filter((r) => preds.every((p) => p(r)));
      if (patch) for (const r of hit) Object.assign(r, patch);
      if (sort)
        hit.sort((a, b) => sort * String(a["created_at"]).localeCompare(String(b["created_at"])));
      if (page)
        return { data: hit.slice(page[0], page[1] + 1).map((r) => ({ ...r })), error: null };
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q: Record<string, unknown> = {};
    const add = (p: (r: Row) => boolean) => (preds.push(p), q);
    Object.assign(q, {
      select: () => q,
      limit: () => q,
      order: (_c: string, o: { ascending: boolean }) => ((sort ||= o.ascending ? 1 : -1), q),
      range: (a: number, b: number) => ((page = [a, b]), q),
      update: (p: Row) => ((patch = p), q),
      eq: (c: string, v: unknown) => add((r) => r[c] === v),
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => (r[c] ?? null) === v),
      not: (c: string) => add((r) => r[c] != null),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      gte: (c: string, v: string) => add((r) => String(r[c]) >= v),
      like: (c: string, v: string) => add((r) => String(r[c]).startsWith(v.replace("%", ""))),
      or: (e: string) => {
        const cols = [...e.matchAll(/and\((\w+)\.not\.is\.null/g)].map((m) => m[1]!);
        return add((r) => cols.some((c) => !!r[c]));
      },
      insert: (r: Row) => {
        let error: { code: string } | null = null;
        const row: Row = {
          id: randomUUID(),
          created_at: new Date((o.now ?? Date.now)()).toISOString(),
          ...r,
        };
        if (fail["insert"]) error = { code: "XX000" };
        else if ((t[table] ?? []).some((x) => x["id"] === row["id"])) error = { code: "23505" };
        else (t[table] ??= []).push(row);
        const res = { data: error ? null : row, error };
        const ins = { select: () => ins, single: async () => res, then: q["then"] };
        ins.then = (ok: (v: unknown) => unknown) => Promise.resolve(res).then(ok);
        return ins;
      },
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(ok, ko),
    });
    return q;
  };
  const rpc = async (fn: string, a: Row) => {
    if (fn === "dispatch_guest_ai_turn") {
      if (!o.dispatch) return { data: null, error: { message: "sem disparo" } };
      await o.dispatch(a["p_turn"] as Row);
      return { data: 1, error: null };
    }
    t["guest_ai_turns"] = (t["guest_ai_turns"] ?? []).filter(
      (g) => g["trigger_message_id"] !== a["p_trigger_message_id"] || g["state"] === "generating",
    );
    return { data: 1, error: null };
  };
  return { from, rpc };
}
