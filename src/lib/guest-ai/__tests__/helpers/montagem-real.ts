/**
 * MONTAGEM REAL (M7.5.43): banco em memória para rodar o turno inteiro SEM injetar nenhuma dependência. Só as bordas são
 * falsas (cliente do banco e provedor do modelo). Diferenças de propósito para o `memoryDb`: cada `select` devolve só as
 * colunas pedidas (coluna esquecida na projeção aparece aqui como em produção) e filtro desconhecido fica em `gaps`, em
 * vez de sumir num `catch` de melhor esforço.
 */
export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
export interface RpcCall {
  fn: string;
  args: Record<string, unknown>;
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** `a`, `apelido:a`, `apelido:a->>b`, `relacao(...)` e `apelido:relacao(...)`; relação sai como está semeada. */
function project(row: Row, select: string): Row {
  if (select.trim() === "*") return { ...row };
  const out: Row = {};
  for (const part of splitTop(select)) {
    const embed = part.indexOf("(");
    const head = embed >= 0 ? part.slice(0, embed) : part;
    const colon = head.indexOf(":");
    const source = (colon >= 0 ? head.slice(colon + 1) : head).split("!")[0]!.trim();
    const alias = (colon >= 0 ? head.slice(0, colon) : source.split(/->>?/).pop()!).trim();
    if (embed >= 0) {
      out[alias] = row[alias] ?? row[source] ?? null;
      continue;
    }
    const path = source.split(/->>?/);
    let v: unknown = row[path[0]!];
    for (const k of path.slice(1)) v = (v as Row | null | undefined)?.[k];
    out[alias] = v ?? null;
  }
  return out;
}

const at = (r: Row, column: string): unknown => {
  const path = column.split(/->>?/);
  let v: unknown = r[path[0]!];
  for (const k of path.slice(1)) v = (v as Row | null | undefined)?.[k];
  return v ?? null;
};

export function assemblyDb(tables: Tables, rpcs: Record<string, (args: Record<string, unknown>) => unknown> = {}) {
  const gaps = new Set<string>();
  const calls: RpcCall[] = [];
  const writes: Array<{ table: string; op: string; row: Row }> = [];
  const from = (table: string) => {
    const all = (tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<{ c: string; asc: boolean }> = [];
    let columns = "*";
    let op: "select" | "update" | "insert" | "upsert" | "delete" = "select";
    let payload: Row[] = [];
    let max = Infinity;
    let skip = 0;
    let one = false;
    let head = false;
    const cmp = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b)));
    const has = (c: string, f: (v: unknown) => boolean) => (filters.push((r) => f(at(r, c))), q);
    const run = () => {
      if (op === "insert" || op === "upsert") {
        for (const row of payload) {
          const same = row["id"] != null ? all.find((r) => r["id"] === row["id"]) : undefined;
          if (same && op === "insert") return { data: null, error: { code: "23505", message: "duplicada" }, count: null };
          writes.push({ table, op, row });
          if (same) Object.assign(same, row);
          else all.push({ id: `novo-${table}-${all.length + 1}`, created_at: new Date().toISOString(), ...(table === "property_chat_messages" ? { is_internal_note: false } : {}), ...row });
        }
        const data = payload.map((r) => project({ ...all.at(-1), ...r }, columns));
        return { data: one ? data[0] : data, error: null, count: data.length };
      }
      let hit = all.filter((r) => filters.every((f) => f(r)));
      for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => (o.asc ? 1 : -1) * cmp(at(a, o.c), at(b, o.c)));
      const count = hit.length;
      hit = hit.slice(skip, skip + max);
      if (op === "update")
        for (const r of hit) {
          writes.push({ table, op, row: payload[0]! });
          Object.assign(r, payload[0]);
        }
      if (op === "delete") for (const r of hit) all.splice(all.indexOf(r), 1);
      const data = head ? null : hit.map((r) => project(r, columns));
      return { data: one ? (data?.[0] ?? null) : data, error: null, count };
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const known: Record<string, (...a: any[]) => unknown> = {
      select: (c = "*", o?: { head?: boolean }) => ((columns = c), (head = o?.head === true), q),
      insert: (r: Row | Row[]) => ((op = "insert"), (payload = [r].flat()), q),
      upsert: (r: Row | Row[]) => ((op = "upsert"), (payload = [r].flat()), q),
      update: (r: Row) => ((op = "update"), (payload = [r]), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => has(c, (x) => x === v),
      neq: (c: string, v: unknown) => has(c, (x) => x !== null && x !== v),
      is: (c: string, v: unknown) => has(c, (x) => x === v),
      in: (c: string, v: unknown[]) => has(c, (x) => v.includes(x)),
      gt: (c: string, v: unknown) => has(c, (x) => x !== null && cmp(x, v) > 0),
      gte: (c: string, v: unknown) => has(c, (x) => x !== null && cmp(x, v) >= 0),
      lt: (c: string, v: unknown) => has(c, (x) => x !== null && cmp(x, v) < 0),
      lte: (c: string, v: unknown) => has(c, (x) => x !== null && cmp(x, v) <= 0),
      not: (c: string, o: string, v: unknown) => {
        if (o === "is") return has(c, (x) => x !== v);
        if (o === "in") return has(c, (x) => !String(v).replace(/[()"]/g, "").split(",").includes(String(x)));
        gaps.add(`${table}.not.${o}`);
        return q;
      },
      like: (c: string, v: string) => has(c, (x) => typeof x === "string" && new RegExp(`^${v.split("%").map(escapeRe).join(".*")}$`, "s").test(x)),
      or: (expr: string) => {
        const test = (p: string): ((r: Row) => boolean) => {
          if (p.startsWith("and(")) {
            const all = splitTop(p.slice(4, -1)).map(test);
            return (r) => all.every((t) => t(r));
          }
          const m = /^([\w>-]+)\.(not\.is|eq|neq|is|gt|gte|lt|lte)\.(.*)$/.exec(p);
          if (!m) return (gaps.add(`${table}.or(${p})`), () => false);
          const [, c, o, raw] = m as unknown as [string, string, string, string];
          const v = raw === "null" ? null : raw.replace(/^"|"$/g, "");
          return (r) => {
            const x = at(r, c);
            if (o === "is" || o === "not.is") return (x === null ? v === null : String(x) === v) === (o === "is");
            if (x === null) return false;
            const d = cmp(String(x), String(v));
            return { eq: d === 0, neq: d !== 0, gt: d > 0, gte: d >= 0, lt: d < 0, lte: d <= 0 }[o] === true;
          };
        };
        const tests = splitTop(expr).map(test);
        filters.push((r) => tests.some((t) => t(r)));
        return q;
      },
      order: (c: string, o?: { ascending?: boolean }) => (orders.push({ c, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((max = n), q),
      range: (a: number, b: number) => ((skip = a), (max = b - a + 1), q),
      abortSignal: () => q,
      returns: () => q,
      maybeSingle: () => ((one = true), q),
      single: () => ((one = true), q),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
    };
    const q: object = new Proxy(known, {
      get(t, p) {
        if (typeof p !== "string" || p in t) return t[p as string];
        gaps.add(`${table}.${p}`);
        return () => q;
      },
    });
    return q;
  };
  const client: Record<string, unknown> = {
    from,
    rpc: (fn: string, args: Record<string, unknown> = {}) => {
      calls.push({ fn, args });
      const h = Object.keys(rpcs).includes(fn) ? rpcs[fn] : undefined;
      if (!h) gaps.add(`rpc.${fn}`);
      const done = Promise.resolve({ data: h ? h(args) : null, error: h ? null : { code: "PGRST202" } });
      return Object.assign(done, { abortSignal: () => done });
    },
    storage: { from: () => ({ download: async () => ({ data: null, error: { message: "sem arquivo" } }) }) },
  };
  return { client, gaps, calls, writes, tables };
}

/** RPCs do turno respondendo como o banco responde quando tudo dá certo. */
export function turnRpcs(over: Record<string, (args: Record<string, unknown>) => unknown> = {}) {
  let n = 0;
  return {
    guest_ai_claim_turn: () => ({ result: "claimed", suggestion_id: SUGGESTION, generation_attempts: 1 }),
    guest_ai_turn_state: () => ({ result: "ok", state: "generating", generation_attempts: 1 }),
    guest_ai_store_turn: () => ({ result: "stored" }),
    guest_ai_record_trace: () => ({ result: "recorded" }),
    ai_cost_open_attempt: () => ({ result: "opened", attempt_id: `tentativa-${++n}` }),
    ai_cost_settle_attempt: () => ({ result: "settled" }),
    guest_ai_ops_record: () => ({ result: "recorded" }),
    guest_ai_ops_claim: () => ({ result: "claimed", id: "acao-1" }),
    guest_ai_ops_finish: () => ({ result: "finished" }),
    guest_ai_presence_record: () => ({ result: "recorded" }),
    guest_ai_regional_record_use: () => null,
    ...over,
  };
}
export const SUGGESTION = "50000000-0000-4000-8000-000000000001";
