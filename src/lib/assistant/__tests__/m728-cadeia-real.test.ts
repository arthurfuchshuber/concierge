/**
 * M7.2 · 7.2.8: o turno do Assistente do Painel pela CADEIA REAL. Turno, agente, roteador, ferramentas e gravação são
 * os de produção; só são falsos o transporte do modelo (roteiro), o banco (em memória, com filtros de verdade), a
 * busca na documentação e o livro de custos. Roda nas duas configurações: laço antigo e fundação comum com roteador
 * (a que está ligada em produção). Nenhuma chamada externa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedBreaker } from "@/lib/ai-core/router/breaker";
import { PLAN_KEY } from "@/lib/billing/plan";
import { TURN_STILL_RUNNING } from "@/lib/assistant-run.shared";

type Row = Record<string, unknown>;
type Step =
  | { kind: "tool"; name: string; args?: Row; wait?: Promise<unknown> }
  | { kind: "text"; text: string; wait?: Promise<unknown> }
  | { kind: "status"; status: number; wait?: Promise<unknown> }
  | { kind: "hang"; wait?: Promise<unknown> };

const ASTRA = "openai/gpt-6-astra";
const FLASH = "google/gemini-3.8-flash";

const h = vi.hoisted(() => ({
  /** Roteiro por pergunta: a chave aparece no texto da mensagem que foi ao modelo. */
  scripts: new Map<string, unknown[]>(),
  sent: [] as Array<{ key: string; body: string; model: string }>,
  props: new Map<string, string[]>(),
  budget: { current: null as unknown },
  costs: [] as Array<Record<string, unknown>>,
  db: { current: null as unknown },
}));

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async (url: string, init: RequestInit) => {
    const body = String(init.body);
    const key = [...h.scripts.keys()].find((k) => body.includes(k)) ?? "";
    h.sent.push({ key, body, model: JSON.parse(body).model });
    const n = h.sent.length;
    const step = (h.scripts.get(key)?.shift() ?? { kind: "text", text: "fim" }) as Step;
    // Como o transporte real, a espera termina se o sinal da chamada for cancelado.
    const aborted = new Promise<never>((_, reject) => {
      const fail = () => reject(new DOMException("abortado", "AbortError"));
      if (init.signal?.aborted) fail();
      init.signal?.addEventListener("abort", fail);
    });
    aborted.catch(() => undefined);
    if (step.kind === "hang") return await aborted;
    if (step.wait) await Promise.race([step.wait, aborted]);
    const ok = (b: string) => ({
      res: new Response(b, { status: 200 }),
      settle: async () => undefined,
    });
    if (step.kind === "status")
      return { res: new Response("erro", { status: step.status }), settle: async () => undefined };
    const args = step.kind === "tool" ? JSON.stringify(step.args ?? {}) : "";
    if (url.endsWith("/chat/completions")) {
      const message =
        step.kind === "tool"
          ? {
              content: null,
              tool_calls: [
                { id: `g${n}`, type: "function", function: { name: step.name, arguments: args } },
              ],
            }
          : { content: step.text };
      return ok(
        JSON.stringify({
          choices: [{ message, finish_reason: step.kind === "tool" ? "tool_calls" : "stop" }],
          usage: { prompt_tokens: 50, completion_tokens: 5 },
        }),
      );
    }
    const output =
      step.kind === "tool"
        ? [{ type: "function_call", name: step.name, call_id: `c${n}`, arguments: args }]
        : [{ type: "message", content: [{ type: "output_text", text: step.text }] }];
    const delta =
      step.kind === "text"
        ? `data: ${JSON.stringify({ type: "response.output_text.delta", delta: step.text })}\n\n`
        : "";
    return ok(
      `${delta}data: ${JSON.stringify({ type: "response.completed", response: { output, usage: { input_tokens: 100, output_tokens: 10 } } })}\n\n`,
    );
  },
}));
vi.mock("@/lib/dashboard.functions", () => ({
  accessiblePropertyIds: async (_s: unknown, _o: unknown, userId: string) =>
    h.props.get(userId) ?? [],
}));
vi.mock("@/lib/assistant/system-knowledge.server", () => ({
  retrieveSystemKnowledge: async () => ({ docs: [] }),
  renderSystemDocs: () => "",
}));
vi.mock("@/lib/ai-cost/tenant.server", () => ({
  userCostContext: async (origin: string, userId: string) => ({
    origin,
    tenantId: `conta-${userId}`,
  }),
}));
vi.mock("@/lib/assistant/budget.server", () => ({
  readAssistantBudget: async () => h.budget.current,
  recordAssistantTurnCost: async (c: Record<string, unknown>) => {
    h.costs.push(c);
    return true;
  },
}));
vi.mock("@/lib/permissions/permission.resolve.server", async (orig) => ({
  ...(await orig<object>()),
  resolveSubjectSnapshot: async () => ({ subject: { plan: PLAN_KEY } }),
}));
vi.mock("@/lib/audit-log.server", () => ({ writeAssistantAudit: async () => undefined }));
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () => ({
    ...(h.db.current as object),
    auth: { getClaims: async () => ({ data: { claims: { sub: "ana" } }, error: null }) },
  }),
}));

/** Banco em memória: aplica os filtros, a ordem e o limite; `fail` simula tabela que não responde. */
function memoryDb(tables: Record<string, Row[]>, fail: Record<string, { code: string }> = {}) {
  let seq = 0;
  const reads: string[] = [];
  const get = (t: string) => (tables[t] ??= []);
  const ctl = {
    /** Roda logo antes de cada INSERT: outra execução agindo no mesmo instante. */
    beforeInsert: null as null | ((rows: Row[]) => void),
    /** Só a leitura depois das `ok` primeiras falha, uma vez. */
    failAfter: null as null | { table: string; ok: number },
    /** Sessão sem permissão de UPDATE. */
    denyUpdate: false,
    /** Só estas linhas recusam UPDATE: `error` = erro devolvido; `silent` = nenhuma linha trocada (RLS). */
    denyRows: new Map<string, "error" | "silent">(),
  };
  /** Coluna ou caminho JSON do PostgREST (`meta->turn->>runId`). */
  const at = (r: Row, k: string): unknown =>
    k.split(/->>?/).reduce<unknown>((v, part) => (v as Row | null | undefined)?.[part], r);
  function query(table: string) {
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<[string, boolean]> = [];
    let max = Infinity;
    let inserted: Row[] | null = null;
    let patch: Row | null = null;
    let conflict = false;
    const result = () => {
      if (conflict) return { data: null, error: { code: "23505" } };
      if (inserted) return { data: inserted, error: null };
      reads.push(table);
      if (fail[table]) return { data: null, error: fail[table] };
      if (ctl.failAfter?.table === table && ctl.failAfter.ok-- === 0) {
        ctl.failAfter = null;
        return { data: null, error: { code: "57014" } };
      }
      let rows = get(table).filter((r) => filters.every((f) => f(r)));
      if (patch && ctl.denyUpdate) return { data: null, error: { code: "42501" } };
      const denied = patch ? rows.map((r) => ctl.denyRows.get(String(r["id"]))).find(Boolean) : undefined;
      if (denied) return denied === "error" ? { data: null, error: { code: "57014" } } : { data: [], error: null };
      if (patch) rows.forEach((r) => Object.assign(r, structuredClone(patch)));
      rows = [...rows].sort((a, b) => {
        for (const [k, asc] of orders) {
          const x = String(a[k] ?? "");
          const y = String(b[k] ?? "");
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      return { data: structuredClone(rows.slice(0, max)), error: null };
    };
    const add = (f: (r: Row) => boolean) => (filters.push(f), q);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const base: any = {
      select: () => q,
      eq: (k: string, v: unknown) => add((r) => at(r, k) === v),
      neq: (k: string, v: unknown) => add((r) => r[k] !== v),
      in: (k: string, v: unknown[]) => add((r) => v.includes(r[k])),
      is: (k: string, v: unknown) => add((r) => (at(r, k) ?? null) === v),
      gt: (k: string, v: string) => add((r) => String(r[k]) > v),
      gte: (k: string, v: string) => add((r) => String(r[k]) >= v),
      lt: (k: string, v: string) => add((r) => String(r[k]) < v),
      lte: (k: string, v: string) => add((r) => String(r[k]) <= v),
      order: (k: string, o?: { ascending?: boolean }) => (
        orders.push([k, o?.ascending !== false]),
        q
      ),
      limit: (n: number) => ((max = n), q),
      insert: (v: Row | Row[]) => {
        inserted = (Array.isArray(v) ? v : [v]).map((r) => ({
          id: `${table}-${++seq}`,
          created_at: new Date(Date.now() + seq).toISOString(),
          ...structuredClone(r),
        }));
        ctl.beforeInsert?.(inserted);
        conflict = inserted.some((n) => get(table).some((r) => r["id"] === n["id"]));
        if (!conflict) get(table).push(...inserted);
        return q;
      },
      update: (v: Row) => ((patch = v), q),
      maybeSingle: async () => {
        const r = result();
        return { ...r, data: r.data?.[0] ?? null };
      },
      single: async () => {
        const r = result();
        return { ...r, data: r.data?.[0] ?? null };
      },
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve().then(result).then(ok, ko),
    };
    // Filtro que este banco não conhece (ilike, or, not…) não pode passar por "sem efeito" em silêncio.
    const q: typeof base = new Proxy(base, {
      get: (t, k) => {
        if (k in t || typeof k === "symbol") return t[k as string];
        throw new Error(`banco de teste sem suporte a .${String(k)}()`);
      },
    });
    return q;
  }
  return Object.assign(ctl, { client: { from: query }, tables, reads, fail });
}

const P = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const imoveis = (from: number, n: number, owner: string) =>
  Array.from({ length: n }, (_, i) => ({
    id: P(from + i),
    name: `Imóvel ${from + i}`,
    owner_id: owner,
    city: "Cidade",
    max_guests: 4,
  }));

function world(
  opts: {
    ana?: number;
    fail?: Record<string, { code: string }>;
    extra?: Record<string, Row[]>;
  } = {},
) {
  const n = opts.ana ?? 2;
  h.props.set(
    "ana",
    imoveis(1, n, "ana").map((p) => p.id),
  );
  h.props.set("bia", [P(900)]);
  const db = memoryDb(
    {
      properties: [...imoveis(1, n, "ana"), { ...imoveis(900, 1, "bia")[0]!, name: "Casa da Bia" }],
      assistant_threads: [
        { id: "th-ana", user_id: "ana" },
        { id: "th-bia", user_id: "bia" },
      ],
      assistant_messages: [],
      reservation_records: [
        {
          id: "r1",
          property_id: P(1),
          reservation_id: "res-1",
          category: "damage",
          kind: "text",
          body: "Copo quebrado",
          created_at: "2026-12-10T12:00:00Z",
        },
        {
          id: "r2",
          property_id: P(900),
          reservation_id: "res-9",
          category: "damage",
          kind: "text",
          body: "Segredo da Bia",
          created_at: "2026-12-11T12:00:00Z",
        },
      ],
      ...(opts.extra ?? {}),
    },
    opts.fail,
  );
  h.db.current = db.client;
  return db;
}

const script = (key: string, ...steps: Step[]) => h.scripts.set(key, steps);
async function ask(
  db: ReturnType<typeof memoryDb>,
  message: string,
  o: { user?: string; resume?: string; open?: string[]; onEvent?: (e: unknown) => void } = {},
) {
  const { runAssistantTurn } = await import("@/lib/assistant-run.server");
  const user = o.user ?? "ana";
  return runAssistantTurn({
    supabase: db.client,
    userId: user,
    onEvent: o.onEvent,
    data: { message, threadId: `th-${user}`, existingUserMessageId: o.resume ?? null, openActionIds: o.open } as never,
  });
}
const messages = (db: ReturnType<typeof memoryDb>, role: string) =>
  db.tables["assistant_messages"]!.filter((m) => m["role"] === role);
const Q = "11111111-1111-4111-8111-111111111111";
const SILENT = "2026-01-01T00:00:00.000Z";
const questionId = (db: ReturnType<typeof memoryDb>) => String(messages(db, "user")[0]!["id"]);
const turnOf = (db: ReturnType<typeof memoryDb>) =>
  (messages(db, "user")[0]!["meta"] as { turn: Row }).turn;
/** O processo que respondia parou de dar sinal (Worker congelado ou encerrado). */
const goSilent = (db: ReturnType<typeof memoryDb>) => {
  turnOf(db)["beatAt"] = SILENT;
};
const stoppedQuestion = (content: string): Row => ({
  id: Q,
  thread_id: "th-ana",
  user_id: "ana",
  role: "user",
  content,
  meta: { turn: { v: 1, state: "running", startedAt: SILENT, runId: "antigo", beatAt: SILENT } },
  created_at: SILENT,
});
/** Resultado de ferramenta como o modelo recebeu, nos dois formatos de transporte. */
function toolOutputs(body: string): string[] {
  const b = JSON.parse(body) as { input?: Row[]; messages?: Row[] };
  return [
    ...(b.input ?? [])
      .filter((i) => i["type"] === "function_call_output")
      .map((i) => String(i["output"])),
    ...(b.messages ?? []).filter((m) => m["role"] === "tool").map((m) => String(m["content"])),
  ];
}
function gate() {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}
const until = async (cond: () => boolean) => {
  await vi.waitFor(() => expect(cond()).toBe(true), { timeout: 5_000, interval: 2 });
};
const DANOS = {
  name: "consultar_danos_portfolio",
  args: { de: "2026-12-01", ate: "2026-12-31", imovel_ids: null, somente_em_aberto: null },
};
const COMPARAR = {
  name: "consultar_portfolico_comparativo",
  args: {
    cidade: null,
    bairro: null,
    endereco: null,
    capacidade_minima: null,
    comodidades: null,
    ids: null,
    periodo: null,
  },
};

describe.each([
  ["laço antigo", "", ""],
  ["fundação comum com roteador", "on", ""],
  ["base elástica (cada modelo decide)", "on", "on"],
])("7.2.8 · cadeia real · %s", (_nome, chave, elastica) => {
  beforeEach(() => {
    vi.stubEnv("LOVABLE_API_KEY", "teste");
    vi.stubEnv("SUPABASE_URL", "http://banco.teste");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "chave-de-teste");
    vi.stubEnv("ASSISTANT_AI_CORE", chave);
    vi.stubEnv("ASSISTANT_AI_ROUTER", chave);
    vi.stubEnv("ASSISTANT_AI_ELASTIC", elastica);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.scripts.clear();
    h.sent.length = 0;
    h.costs.length = 0;
    h.budget.current = null;
    // o circuito é compartilhado pelo processo: fecha o que um teste anterior possa ter marcado
    for (const v of ["google", "openai"] as const) sharedBreaker.acquire(v)?.settle("ok");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("I01 pergunta de danos: uma leitura, resposta gravada uma vez e rastro completo", async () => {
    const db = world();
    script("PERG-1", { kind: "tool", ...DANOS }, { kind: "text", text: "Um dano: copo quebrado." });
    const out = await ask(db, "PERG-1 quais objetos quebraram?");
    expect(out.message.content).toBe("Um dano: copo quebrado.");
    expect(messages(db, "user")).toHaveLength(1);
    expect(messages(db, "assistant")).toHaveLength(1);
    const meta = messages(db, "assistant")[0]!["meta"] as { turn: Row; tools: string[] };
    expect(meta.tools).toEqual(["consultar_danos_portfolio"]);
    expect(meta.turn).toMatchObject({ state: "completed", questionId: out.userMessageId });
    expect(toolOutputs(h.sent[1]!.body)[0]).toContain("Copo quebrado");
    expect(h.sent[0]!.model).toBe(chave ? FLASH : ASTRA);
    expect(h.costs).toHaveLength(1);
  });

  it("I02 conexão cai no meio, pela rota real: o turno termina e grava a resposta", async () => {
    const db = world();
    const g = gate();
    script("PERG-2", { kind: "text", text: "Resposta gravada.", wait: g.wait });
    const { Route } = await import("@/routes/api/assistant-stream");
    const { withRequestLifecycle, createLifecycle } = await import("@/lib/background.server");
    const background: Array<Promise<unknown>> = [];
    const handlers = (
      Route.options as unknown as {
        server: { handlers: { POST: (c: { request: Request }) => Promise<Response> } };
      }
    ).server.handlers;
    const request = new Request("http://painel.teste/api/assistant-stream", {
      method: "POST",
      headers: { authorization: "Bearer token", "content-type": "application/json" },
      body: JSON.stringify({ message: "PERG-2 oi", threadId: null, currentPath: null }),
    });
    const res = await withRequestLifecycle(
      createLifecycle((p) => void background.push(p)),
      () => handlers.POST({ request }),
    );
    expect(res.status).toBe(200);
    await until(() => h.sent.length === 1);
    await res.body!.cancel();
    expect(messages(db, "assistant")).toHaveLength(0);
    g.open();
    expect(background).toHaveLength(1);
    await Promise.all(background);
    expect(messages(db, "assistant").map((m) => m["content"])).toEqual(["Resposta gravada."]);
  });

  it("I03 retomada depois de interrupção: usa o texto gravado e não repete a pergunta", async () => {
    const db = world();
    db.tables["assistant_messages"]!.push({
      id: "q-3",
      thread_id: "th-ana",
      user_id: "ana",
      role: "user",
      content: "PERG-3 original",
      created_at: "2026-12-20T10:00:00Z",
      meta: {},
    });
    script("PERG-3", { kind: "text", text: "Pronto." });
    await ask(db, "outro texto", { resume: "q-3" });
    expect(messages(db, "user")).toHaveLength(1);
    expect(h.sent[0]!.body).toContain("PERG-3 original");
    expect(h.sent[0]!.body).not.toContain("outro texto");
  });

  // 7.2.3: antes, a retomada com o turno vivo rodava a pergunta de novo (duas execuções, dois custos).
  it("I04 retomada com o primeiro turno vivo: não chama o modelo, e a resposta é uma só", async () => {
    const db = world();
    const g = gate();
    script("PERG-4", { kind: "text", text: "Resposta do primeiro.", wait: g.wait });
    const first = ask(db, "PERG-4 lenta");
    await until(() => h.sent.length === 1);
    await expect(ask(db, "x", { resume: questionId(db) })).rejects.toThrow(TURN_STILL_RUNNING);
    expect(h.sent).toHaveLength(1);
    g.open();
    expect((await first).message.content).toBe("Resposta do primeiro.");
    expect(messages(db, "assistant")).toHaveLength(1);
    expect(h.costs).toHaveLength(1);
  });

  it("I04a sinal vencido: a retomada assume e responde; o antigo, se voltar, devolve a mesma", async () => {
    const db = world();
    const g = gate();
    script(
      "PERG-4A",
      { kind: "text", text: "Resposta do primeiro.", wait: g.wait },
      { kind: "text", text: "Resposta da retomada." },
    );
    const first = ask(db, "PERG-4A lenta");
    await until(() => h.sent.length === 1);
    goSilent(db);
    const second = await ask(db, "x", { resume: questionId(db) });
    g.open();
    const done = await first;
    expect(messages(db, "assistant").map((m) => m["content"])).toEqual(["Resposta da retomada."]);
    expect(done.message.id).toBe(second.message.id);
  });

  it("I04b o antigo volta ANTES de a retomada responder: não grava resposta nem falha", async () => {
    for (const late of [
      { kind: "text", text: "Resposta velha." },
      { kind: "status", status: 400 },
    ] as Step[]) {
      const db = world();
      const [g1, g2] = [gate(), gate()];
      h.sent.length = 0;
      h.costs.length = 0;
      script(
        "PERG-4B",
        { ...late, wait: g1.wait },
        { kind: "text", text: "Resposta boa.", wait: g2.wait },
      );
      const first = ask(db, "PERG-4B lenta").catch((e: unknown) => e as Error);
      await until(() => h.sent.length === 1);
      goSilent(db);
      const second = ask(db, "x", { resume: questionId(db) });
      await until(() => h.sent.length === 2);
      g1.open();
      expect(await first).toBeInstanceOf(Error);
      expect(messages(db, "assistant")).toHaveLength(0);
      g2.open();
      expect((await second).message.content).toBe("Resposta boa.");
      expect(messages(db, "assistant")).toHaveLength(1);
      expect(h.costs).toHaveLength(2); // cada execução medida uma vez
    }
  });

  it("I04c duas retomadas juntas de um turno parado: só uma roda", async () => {
    const db = world();
    const g = gate();
    db.tables["assistant_messages"]!.push(stoppedQuestion("PERG-4C"));
    script("PERG-4C", { kind: "text", text: "Uma só.", wait: g.wait });
    const both = [ask(db, "x", { resume: Q }), ask(db, "x", { resume: Q })];
    const settled = Promise.allSettled(both);
    // quem ganhou está preso no modelo: a primeira a terminar é a que perdeu a disputa
    expect(await Promise.race(both.map((p) => p.catch((e: Error) => e.message)))).toBe(
      TURN_STILL_RUNNING,
    );
    g.open();
    const out = await settled;
    expect(out.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(h.sent).toHaveLength(1);
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I04e as duas gravam no MESMO instante, sem posse que as separe: a chave primária deixa uma", async () => {
    const db = world();
    const g = gate();
    script("PERG-4E", { kind: "text", text: "Minha.", wait: g.wait });
    const p = ask(db, "PERG-4E");
    await until(() => h.sent.length === 1);
    const { derivedMessageId } = await import("@/lib/assistant/turn-lease.server");
    const id = await derivedMessageId(questionId(db), "resposta");
    // a outra execução grava entre a releitura e o INSERT desta
    db.beforeInsert = (rows) => {
      if (rows[0]!["role"] !== "assistant") return;
      db.beforeInsert = null;
      db.tables["assistant_messages"]!.push({
        ...structuredClone(rows[0]!),
        id,
        created_at: new Date().toISOString(),
        content: "Da outra.",
      });
    };
    g.open();
    expect((await p).message.content).toBe("Da outra.");
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I04f falha gravada antes não ocupa o lugar da resposta", async () => {
    const { derivedMessageId } = await import("@/lib/assistant/turn-lease.server");
    const [a, b] = [await derivedMessageId(Q, "resposta"), await derivedMessageId(Q, "falha")];
    expect(a).not.toBe(b);
    expect(a).toBe(await derivedMessageId(Q, "resposta"));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("I04g sem conseguir ler ou sem confirmar a posse, a retomada não roda", async () => {
    const db = world();
    db.tables["assistant_messages"]!.push(stoppedQuestion("PERG-4G"));
    db.fail["assistant_messages"] = { code: "57014" };
    await expect(ask(db, "x", { resume: Q })).rejects.toThrow("Tente de novo em alguns segundos");
    delete db.fail["assistant_messages"];
    // a pergunta é lida, mas as respostas não: "sem resposta" não está provado, e a pergunta fica como estava
    db.failAfter = { table: "assistant_messages", ok: 1 };
    await expect(ask(db, "x", { resume: Q })).rejects.toThrow("Tente de novo em alguns segundos");
    expect(turnOf(db)["runId"]).toBe("antigo");
    db.denyUpdate = true;
    await expect(ask(db, "x", { resume: Q })).rejects.toThrow("Tente de novo em alguns segundos");
    expect(h.sent).toHaveLength(0);
  });

  it("I04h sem permissão para o sinal, a pergunta nova roda normal e tem uma resposta", async () => {
    const db = world();
    db.denyUpdate = true;
    script("PERG-4H", { kind: "text", text: "Pronto." });
    expect((await ask(db, "PERG-4H")).message.content).toBe("Pronto.");
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I04i pergunta anterior à 7.2.3 (sem sinal) é retomada como antes", async () => {
    const db = world();
    const old = stoppedQuestion("PERG-4I");
    old["meta"] = {};
    db.tables["assistant_messages"]!.push(old);
    script("PERG-4I", { kind: "text", text: "Retomada." });
    expect((await ask(db, "x", { resume: Q })).message.content).toBe("Retomada.");
  });

  it("I04j o sinal é renovado enquanto roda e para quando o turno termina ou falha", async () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
    const cleared = vi.spyOn(globalThis, "clearInterval");
    for (const end of [
      { kind: "text", text: "ok" },
      { kind: "status", status: 400 },
    ] as Step[]) {
      intervals.mockClear();
      cleared.mockClear();
      const db = world();
      const g = gate();
      h.sent.length = 0;
      script("PERG-4J", { ...end, wait: g.wait });
      const p = ask(db, "PERG-4J").catch(() => null);
      await until(() => h.sent.length === 1);
      const k = intervals.mock.calls.findIndex((c) => c[1] === 15_000);
      expect(k).toBeGreaterThanOrEqual(0);
      goSilent(db);
      (intervals.mock.calls[k]![0] as () => void)();
      await until(() => turnOf(db)["beatAt"] !== SILENT);
      // F6: renovar o sinal não apaga a conta gravada na pergunta
      const question = db.tables["assistant_messages"]!.find((r) => r["content"] === "PERG-4J");
      expect((question!["meta"] as Record<string, unknown>)["account"]).toBeTruthy();
      g.open();
      await p;
      expect(cleared.mock.calls.map((c) => c[0])).toContain(intervals.mock.results[k]!.value);
    }
  });

  it("I04k a posse não dá acesso: pergunta de outra pessoa não é assumida", async () => {
    const db = world();
    db.tables["assistant_messages"]!.push({
      ...stoppedQuestion("PERG-4K"),
      user_id: "bia",
      thread_id: "th-bia",
    });
    await expect(ask(db, "x", { resume: Q })).rejects.toThrow("Não encontrei essa pergunta");
    expect(turnOf(db)["runId"]).toBe("antigo");
  });

  it("I04d releitura que falha (erro devolvido, não lançado): a resposta é gravada e o aviso fica no log", async () => {
    const db = world();
    const g = gate();
    script("PERG-4D", { kind: "text", text: "Resposta pronta.", wait: g.wait });
    const p = ask(db, "PERG-4D");
    await until(() => h.sent.length === 1);
    db.fail["assistant_messages"] = { code: "57014" };
    g.open();
    expect((await p).message.content).toBe("Resposta pronta.");
    expect(messages(db, "assistant")).toHaveLength(1);
    expect(
      vi
        .mocked(console.warn)
        .mock.calls.map((c) => String(c[0]))
        .join(),
    ).toContain("já tinha resposta");
  });

  // Rajada (26/12/2026): o que chega enquanto a IA responde vira um turno só, respondido pela última mensagem.
  const enfileira = async (db: ReturnType<typeof memoryDb>, id: string, message: string) => {
    const { storeBurstMessage } = await import("../burst.server");
    await storeBurstMessage({ db: db.client, id, message, threadId: "th-ana", userId: "ana", stamp: { account: "ana" } });
  };
  const ultimoTexto = (body: string) => {
    const b = JSON.parse(body) as { input?: Row[]; messages?: Row[] };
    return JSON.stringify((b.input ?? b.messages ?? []).filter((m) => m["role"] === "user").at(-1)?.["content"]);
  };
  const textos = (body: string) => {
    const b = JSON.parse(body) as { input?: Row[]; messages?: Row[] };
    return (b.input ?? b.messages ?? [])
      .filter((m) => m["role"] === "user" || m["role"] === "assistant")
      .map((m) => JSON.stringify(m["content"]));
  };

  it("I17 rajada: duas mensagens durante a resposta viram um turno, uma cobrança e uma resposta", async () => {
    const db = world();
    const g = gate();
    script("PERG-17", { kind: "text", text: "Resposta da primeira.", wait: g.wait }, { kind: "text", text: "Resposta das duas." });
    const first = ask(db, "PERG-17 primeira");
    await until(() => h.sent.length === 1);
    await enfileira(db, P(7001), "segunda, do 105");
    await enfileira(db, P(7002), "terceira, só as vencidas");
    g.open();
    await first;
    expect(messages(db, "user")).toHaveLength(3);
    const out = await ask(db, "x", { resume: P(7002) });
    expect(out.message.content).toBe("Resposta das duas.");
    expect(h.sent).toHaveLength(2);
    expect(h.costs).toHaveLength(2);
    const ultima = ultimoTexto(h.sent[1]!.body);
    expect(ultima.indexOf("segunda, do 105")).toBeGreaterThan(-1);
    expect(ultima.indexOf("terceira, só as vencidas")).toBeGreaterThan(ultima.indexOf("segunda, do 105"));
    // cada mensagem aparece uma vez só para o modelo, e a primeira pergunta vem com a resposta dela
    const todos = textos(h.sent[1]!.body);
    expect(todos.filter((t) => t.includes("segunda, do 105"))).toHaveLength(1);
    expect(todos.findIndex((t) => t.includes("Resposta da primeira"))).toBe(
      todos.findIndex((t) => t.includes("PERG-17 primeira")) + 1,
    );
    // no turno seguinte, a rajada é lida junto da resposta dela, não da anterior
    script("PERG-17C", { kind: "text", text: "ok" });
    h.scripts.delete("PERG-17");
    await ask(db, "PERG-17C e agora?");
    const depois = textos(h.sent[2]!.body);
    const at = (s: string) => depois.findIndex((t) => t.includes(s));
    expect(at("Resposta da primeira")).toBeLessThan(at("segunda, do 105"));
    expect(at("terceira, só as vencidas")).toBeLessThan(at("Resposta das duas"));
    // repetir o pedido, pela âncora ou por outra da rajada, devolve a mesma resposta sem novo turno
    for (const id of [P(7001), P(7002)])
      expect((await ask(db, "x", { resume: id })).message.id).toBe(out.message.id);
    expect(h.sent).toHaveLength(3);
  });

  it("I17b a mensagem que espera não entra no turno anterior; a que chega depois da âncora fica para o próximo", async () => {
    const db = world();
    await enfileira(db, P(7011), "PERG-17B uma");
    await enfileira(db, P(7012), "PERG-17B duas");
    const [a, b] = messages(db, "user");
    a!["created_at"] = new Date(Date.now() - 5_000).toISOString();
    b!["created_at"] = new Date(Date.now() - 1_000).toISOString();
    script("PERG-17B", { kind: "text", text: "só a uma" }, { kind: "text", text: "a duas" });
    await ask(db, "x", { resume: P(7011) });
    expect(h.sent[0]!.body).not.toContain("PERG-17B duas");
    expect((b!["meta"] as Row)["burst"]).toBe("open");
    const out = await ask(db, "x", { resume: P(7012) });
    expect(out.message.content).toBe("a duas");
  });

  it("I17c turno da rajada interrompido: a retomada leva de novo as mesmas mensagens", async () => {
    const db = world();
    await enfileira(db, P(7021), "PERG-17D uma");
    await enfileira(db, P(7022), "PERG-17D duas");
    const g = gate();
    script("PERG-17D", { kind: "text", text: "velha", wait: g.wait }, { kind: "text", text: "das duas" });
    const parado = ask(db, "x", { resume: P(7022) }).catch(() => null);
    await until(() => h.sent.length === 1);
    ((messages(db, "user")[1]!["meta"] as Row)["turn"] as Row)["beatAt"] = SILENT;
    const out = await ask(db, "x", { resume: P(7022) });
    expect(ultimoTexto(h.sent[1]!.body)).toContain("PERG-17D uma");
    g.open();
    await parado;
    expect(out.message.content).toBe("das duas");
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I17d sem ler a rajada, o turno não roda; de outra conversa ou pessoa, nada é gravado", async () => {
    const db = world();
    await enfileira(db, P(7031), "PERG-17E uma");
    await enfileira(db, P(7032), "PERG-17E duas");
    db.failAfter = { table: "assistant_messages", ok: 2 };
    await expect(ask(db, "x", { resume: P(7032) })).rejects.toThrow("Não consegui conferir");
    expect(h.sent).toHaveLength(0);
    const { storeBurstMessage } = await import("../burst.server");
    const base = { db: db.client, id: P(7033), message: "oi", userId: "ana", stamp: {} };
    await expect(storeBurstMessage({ ...base, threadId: "th-bia" })).rejects.toThrow();
    // o mesmo envio repetido não grava duas
    await enfileira(db, P(7031), "PERG-17E uma");
    expect(messages(db, "user")).toHaveLength(2);
  });

  it("I17e ação confirmada durante o turno não é tomada como a resposta da pergunta", async () => {
    const db = world();
    const g = gate();
    script("PERG-17F", { kind: "text", text: "Resposta de verdade.", wait: g.wait });
    const run = ask(db, "PERG-17F");
    await until(() => h.sent.length === 1);
    db.tables["assistant_messages"]!.push({
      id: "acao-1",
      thread_id: "th-ana",
      user_id: "ana",
      role: "assistant",
      content: "Criar pendência",
      created_at: new Date(Date.now() + 100).toISOString(),
      meta: { executedAction: "Criar pendência" },
    });
    g.open();
    expect((await run).message.content).toBe("Resposta de verdade.");
  });

  it.each(["error", "silent"] as const)("I17f marcação que falha (%s), toda ou em parte: o modelo não roda, e a nova tentativa leva todas", async (how) => {
    for (const falham of [[P(7041), P(7042), P(7043)], [P(7042)], [P(7043)]]) {
      const db = world();
      h.sent.length = 0;
      for (const [i, n] of [7041, 7042, 7043].entries()) await enfileira(db, P(n), `PERG-17G ${"abc"[i]}`);
      falham.forEach((id) => db.denyRows.set(id, how));
      await expect(ask(db, "x", { resume: P(7043) })).rejects.toThrow("Não consegui conferir");
      expect(h.sent).toHaveLength(0);
      expect(messages(db, "assistant")).toHaveLength(0);
      db.denyRows.clear();
      script("PERG-17G", { kind: "text", text: "das três" });
      expect((await ask(db, "x", { resume: P(7043) })).message.content).toBe("das três");
      const t = ultimoTexto(h.sent[0]!.body);
      for (const l of "abc") expect(t).toContain(`PERG-17G ${l}`);
      expect(h.sent).toHaveLength(1);
    }
  });

  it("I17g parte marcada e a pessoa manda outra: a mensagem nova leva as que ficaram para trás", async () => {
    const db = world();
    for (const n of [7051, 7052]) await enfileira(db, P(n), `PERG-17H ${n}`);
    db.denyRows.set(P(7052), "error");
    await expect(ask(db, "x", { resume: P(7052) })).rejects.toThrow();
    db.denyRows.clear();
    await enfileira(db, P(7053), "PERG-17H 7053");
    script("PERG-17H", { kind: "text", text: "todas" });
    await ask(db, "x", { resume: P(7053) });
    for (const n of [7051, 7052, 7053]) expect(ultimoTexto(h.sent[0]!.body)).toContain(`PERG-17H ${n}`);
  });

  it("I17h correção: o modelo invalida a ação anterior pelo id; id de fora é recusado", async () => {
    const db = world();
    const acao = P(7061);
    db.tables["assistant_messages"]!.push({
      id: "resp-a",
      thread_id: "th-ana",
      user_id: "ana",
      role: "assistant",
      content: "Preparei no 104.",
      created_at: new Date(Date.now() - 1_000).toISOString(),
      meta: {
        account: "ana",
        pendingAction: { actionId: acao, confirmLabel: "Criar pendência", preview: [{ label: "Imóvel", value: "104" }], action: {} },
      },
    });
    const SUB = "definir_acoes_substituidas";
    script(
      "PERG-17I",
      { kind: "tool", name: SUB, args: { acao_ids: [P(9999)] } },
      { kind: "tool", name: SUB, args: { acao_ids: [acao] } },
      { kind: "text", text: "Troquei." },
    );
    const out = await ask(db, "PERG-17I ops, é no 105", { open: [acao, P(9999)] });
    expect(h.sent[0]!.body).toContain("Imóvel: 104");
    expect(toolOutputs(h.sent[1]!.body)[0]).toContain("dados_invalidos");
    expect(out.message.supersededActionIds).toEqual([acao]);
    expect(messages(db, "assistant").at(-1)!["meta"]).toMatchObject({ supersededActions: [acao] });
    // sem ação à espera, a ferramenta nem existe
    script("PERG-17J", { kind: "text", text: "ok" });
    await ask(db, "PERG-17J");
    expect(h.sent.at(-1)!.body).not.toContain(`"name":"${SUB}"`);
  });

  it("I19 caso do sofá (26/12): sem valor pago comparável, o modelo é instruído a pesquisar ou dizer que não há referência", async () => {
    const db = world();
    script("PERG-19", { kind: "text", text: "ok" });
    await ask(db, "PERG-19 quanto custa repor o sofá?");
    const body = h.sent[0]!.body;
    for (const t of ["VALOR SÓ COM FONTE", "nem como faixa", "diga que não há referência", '"pesquisar_preco_internet"'])
      expect(body).toContain(t);
    expect(body).toContain("o nome do proprietário não entra");
  });

  it("I18 o modelo recebe o proprietário ao lado do imóvel, na consulta e no contexto", async () => {
    const db = world();
    db.tables["properties"]![0]!["owner"] = { name: "Dona Marta", trade_name: null };
    script("PERG-18", { kind: "tool", ...DANOS }, { kind: "text", text: "ok" });
    await ask(db, "PERG-18 danos?");
    const out = JSON.parse(toolOutputs(h.sent[1]!.body)[0]!) as { ocorrencias: Row[] };
    expect(out.ocorrencias[0]).toMatchObject({ imovel: "Imóvel 1", proprietario: "Dona Marta" });
    expect(h.sent[0]!.body).toContain("Imóvel 1 (proprietário: Dona Marta)");
    expect(h.sent[0]!.body).toContain("· Imóvel 2 —");
  });

  it("I05 duas perguntas diferentes ao mesmo tempo: cada resposta na sua pergunta", async () => {
    const db = world();
    const g = gate();
    script("PERG-5A", { kind: "text", text: "Resposta A", wait: g.wait });
    script("PERG-5B", { kind: "text", text: "Resposta B" });
    const a = ask(db, "PERG-5A");
    await until(() => h.sent.length === 1);
    // a segunda conversa leva a primeira no histórico; o roteiro é achado pela mensagem mais nova
    h.scripts = new Map([...h.scripts].reverse());
    const b = await ask(db, "PERG-5B");
    g.open();
    const ra = await a;
    expect(ra.message.content).toBe("Resposta A");
    expect(b.message.content).toBe("Resposta B");
    expect(messages(db, "assistant")).toHaveLength(2);
    for (const r of [ra, b]) {
      const row = messages(db, "assistant").find((m) => m["id"] === r.message.id)!;
      expect(((row["meta"] as Row)["turn"] as Row)["questionId"]).toBe(r.userMessageId);
    }
  });

  it("I06 chamada ao modelo estoura o prazo: repete a geração uma vez, sem refazer a ferramenta", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-20T10:00:00Z"), shouldAdvanceTime: true });
    const db = world();
    script(
      "PERG-6",
      { kind: "tool", ...DANOS },
      { kind: "hang" },
      { kind: "text", text: "Consegui." },
    );
    const p = ask(db, "PERG-6 danos");
    await until(() => h.sent.length === 2);
    await vi.advanceTimersByTimeAsync(91_000);
    expect((await p).message.content).toBe("Consegui.");
    expect(db.reads.filter((t) => t === "reservation_records")).toHaveLength(1);
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I07 o prazo do turno acaba com dados já lidos: parcial honesta, gravada como parcial", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-20T10:00:00Z"), shouldAdvanceTime: true });
    const db = world();
    script(
      "PERG-7",
      { kind: "tool", ...DANOS },
      ...Array.from({ length: 6 }, () => ({ kind: "hang" }) as Step),
    );
    const p = ask(db, "PERG-7 danos");
    await until(() => h.sent.length === 2);
    await vi.advanceTimersByTimeAsync(160_000);
    const out = await p;
    expect(out.message.content).toMatch(/Confirmado/);
    expect(out.message.content).toMatch(/Pendente/);
    expect(out.message.content).not.toMatch(/encaminh|atendente|nossa equipe vai/i);
    expect(((messages(db, "assistant")[0]!["meta"] as Row)["turn"] as Row)["state"]).toBe(
      "partial",
    );
  });

  it("I08 leitura que falha chega ao modelo como falha, nunca como 'não existe'", async () => {
    const db = world({ fail: { reservation_records: { code: "57014" } } });
    script(
      "PERG-8",
      { kind: "tool", ...DANOS },
      { kind: "text", text: "Não consegui ler os danos." },
    );
    await ask(db, "PERG-8 danos");
    const r = JSON.parse(toolOutputs(h.sent[1]!.body)[0]!);
    expect(r).toHaveProperty("erro");
    expect(r).toHaveProperty("codigo");
    expect(r).not.toHaveProperty("ocorrencias");
  });

  it("I09 resultado acima do teto: o modelo recebe JSON válido e o aviso do corte", async () => {
    const db = world({ ana: 100 });
    script("PERG-9", { kind: "tool", ...COMPARAR }, { kind: "text", text: "Li parte." });
    await ask(db, "PERG-9 compare");
    const raw = toolOutputs(h.sent[1]!.body)[0]!;
    expect(raw.length).toBeLessThanOrEqual(20_000);
    const r = JSON.parse(raw);
    expect(r.truncado).toBe(true);
    expect(r.total).toBe(100);
    const [c] = r.itensEntregues as Array<{ lista: string; vieram: number; de: number }>;
    expect(c!.de).toBe(100);
    expect(c!.vieram).toBeLessThan(100);
    expect(r[c!.lista]).toHaveLength(c!.vieram);
  });

  // F9 com M1.5: cada pergunta sobre a conta inteira se resolve em UMA chamada, e nada da outra conta aparece.
  it.each([
    [
      "listar_pendencias",
      { propertyId: null, situacao: "pending", busca: null, prazo: "vencidas" },
      { total: 15 },
    ],
    [
      "panorama_geral_operacao",
      { periodo: "hoje", detalhar: true },
      { imoveisAtivos: 15, pendenciasAbertas: { total: 15 } },
    ],
    [COMPARAR.name, { ...COMPARAR.args, de: "2027-01-10", ate: "2027-01-14" }, { total: 15 }],
    [
      "listar_conversas_aguardando",
      { imovel_ids: null, situacao: null, a_partir_de: null },
      { total: 15, esperandoEquipe: 15 },
    ],
    [
      "comparar_cadastro_imoveis",
      { campos: ["city", "checkout_time"], imovel_ids: null },
      { total: 15 },
    ],
  ] as Array<[string, Row, Row]>)(
    "I16 %s: 15 imóveis em uma chamada",
    async (name, args, esperado) => {
      const ids = [...Array.from({ length: 15 }, (_, i) => P(i + 1)), P(900)];
      const db = world({
        ana: 15,
        extra: {
          tasks: ids.map((property_id, i) => ({
            id: `t${i}`,
            title: property_id === P(900) ? "Segredo da Bia" : `Tarefa ${i}`,
            category: "maintenance",
            priority: "high",
            status: "pending",
            due_date: "2026-01-01",
            property_id,
          })),
          property_chat_conversations: ids.map((property_id, i) => ({
            id: `c${i}`,
            property_id,
            guest_name: property_id === P(900) ? "Segredo da Bia" : `Hóspede ${i}`,
            status: "needs_human",
            handoff_at: "2026-12-25T10:00:00Z",
          })),
        },
      });
      script("PERG-16", { kind: "tool", name, args }, { kind: "text", text: "Pronto." });
      const out = await ask(db, "PERG-16 e na conta inteira?");
      expect(out.message.content).toBe("Pronto.");
      expect(h.sent).toHaveLength(2);
      const r = JSON.parse(toolOutputs(h.sent[1]!.body)[0]!);
      expect(r).toMatchObject(esperado);
      expect(r.itensEntregues).toBeUndefined();
      expect(h.sent[1]!.body).not.toContain("Segredo da Bia");
      const meta = messages(db, "assistant")[0]!["meta"] as { tools: string[] };
      expect(meta.tools).toEqual([name]);
    },
  );

  it("I10 imóvel de outra conta pedido pelo modelo: recusado sem ler os registros", async () => {
    const db = world();
    script(
      "PERG-10",
      { kind: "tool", name: DANOS.name, args: { ...DANOS.args, imovel_ids: [P(900)] } },
      { kind: "text", text: "Sem acesso." },
    );
    await ask(db, "PERG-10 danos");
    expect(db.reads).not.toContain("reservation_records");
    expect(h.sent[1]!.body).not.toContain("Segredo da Bia");
  });

  it("I11 pedido de ação: cartão preparado, nada gravado na operação", async () => {
    const db = world({ extra: { profiles: [{ id: "ana", assistant_auto_confirm: true }] } });
    script(
      "PERG-11",
      {
        kind: "tool",
        name: "preparar_criar_pendencia",
        args: {
          propertyId: P(1),
          titulo: "Trocar copo",
          descricao: null,
          categoria: "other",
          prioridade: "low",
          prazo: null,
          recorrenciaDias: null,
          mostrarNaLimpeza: null,
        },
      },
      { kind: "text", text: "Está pronto para confirmar." },
    );
    const out = await ask(db, "PERG-11 cria uma pendência");
    expect(out.message.pendingAction?.action.kind).toBe("create_task");
    expect(db.tables["tasks"] ?? []).toHaveLength(0);
  });

  it("I11b quem termina depois não deixa cartão de ação duplicado", async () => {
    const db = world();
    const g = gate();
    const prep: Step = {
      kind: "tool",
      name: "preparar_criar_pendencia",
      args: {
        propertyId: P(1),
        titulo: "Trocar copo",
        descricao: null,
        categoria: "other",
        prioridade: "low",
        prazo: null,
        recorrenciaDias: null,
        mostrarNaLimpeza: null,
      },
    };
    script("PERG-11B", prep, { kind: "text", text: "Pronto 1.", wait: g.wait }, prep, {
      kind: "text",
      text: "Pronto 2.",
    });
    const first = ask(db, "PERG-11B cria uma pendência");
    await until(() => h.sent.length === 2);
    goSilent(db);
    const second = await ask(db, "x", { resume: questionId(db) });
    g.open();
    expect(second.message.pendingAction).not.toBeNull();
    const done = await first;
    expect(done.message.pendingAction).toBeNull();
    expect(done.autoConfirm).toBe(false);
  });

  it("I13 modelo principal com limite de uso: o reserva responde dentro do mesmo turno", async () => {
    const db = world();
    script("PERG-13", { kind: "status", status: 429 }, { kind: "text", text: "Pelo reserva." });
    if (!chave) {
      // laço antigo não tem reserva: a falha fica registrada e nada é inventado
      h.scripts.set(
        "PERG-13",
        Array.from({ length: 6 }, () => ({ kind: "status", status: 429 })),
      );
      await expect(ask(db, "PERG-13")).rejects.toThrow();
      expect((messages(db, "assistant")[0]!["meta"] as Row)["failed"]).toBe(true);
      return;
    }
    expect((await ask(db, "PERG-13")).message.content).toBe("Pelo reserva.");
    expect(h.sent.map((s) => s.model)).toEqual([FLASH, ASTRA]);
  });

  it("I14 orçamento do dia esgotado: o modelo não é chamado e a pessoa sabe por quê", async () => {
    const db = world();
    h.budget.current = { limitUsd: 1, elasticCapUsd: 3, spentUsd: 3 };
    const out = await ask(db, "PERG-14");
    expect(h.sent).toHaveLength(0);
    expect(out.message.content.length).toBeGreaterThan(20);
    expect(messages(db, "assistant")).toHaveLength(1);
  });

  it("I15 duas pessoas de contas diferentes ao mesmo tempo: nenhum dado cruza", async () => {
    const db = world();
    script("PERG-15A", { kind: "tool", ...DANOS }, { kind: "text", text: "A" });
    script("PERG-15B", { kind: "tool", ...DANOS }, { kind: "text", text: "B" });
    await Promise.all([ask(db, "PERG-15A"), ask(db, "PERG-15B", { user: "bia" })]);
    const bodies = (k: string) =>
      h.sent
        .filter((s) => s.key === k)
        .map((s) => s.body)
        .join("\n");
    expect(bodies("PERG-15A")).toContain("Copo quebrado");
    expect(bodies("PERG-15A")).not.toMatch(/Segredo da Bia|Casa da Bia/);
    expect(bodies("PERG-15B")).toContain("Segredo da Bia");
    expect(bodies("PERG-15B")).not.toMatch(/Copo quebrado|Imóvel 1\b/);
  });
});
