import { beforeEach, describe, expect, it, vi } from "vitest";

const runAgent = vi.fn();
const buildAssistantTools = vi.fn((_p: unknown): unknown[] => []);

vi.mock("@/lib/dashboard.functions", () => ({ accessiblePropertyIds: async () => ["p1"] }));
vi.mock("@/lib/assistant/system-knowledge.server", () => ({
  retrieveSystemKnowledge: async () => ({ docs: [] }),
  renderSystemDocs: () => "",
}));
vi.mock("@/lib/assistant/tools.server", () => ({
  buildAssistantTools: (p: unknown) => buildAssistantTools(p),
}));
vi.mock("@/lib/llm/gateway.server", () => ({ runAgent }));
vi.mock("@/lib/ai-cost/tenant.server", () => ({
  userCostContext: async () => ({ origin: "panel.assistant", tenantId: "acc-1" }),
}));
vi.mock("@/lib/assistant/budget.server", () => ({
  readAssistantBudget: async () => null,
  recordAssistantTurnCost: async () => true,
}));
vi.mock("@/lib/assistant/context/builder.server", async (orig) => ({
  ...(await orig<object>()),
  loadAssistantScope: async () => ({
    propertyCount: 1,
    properties: [],
    role: "owner",
    isAccountOwner: true,
    integrations: [],
    personal: [],
  }),
}));

type Row = Record<string, unknown>;
const Q_ID = "11111111-1111-4111-8111-111111111111";
const QUESTION = {
  id: Q_ID,
  thread_id: "th-1",
  user_id: "user-A",
  role: "user",
  content: "Compile as avarias do mês",
  created_at: "2026-12-14T10:00:00Z",
};

/** Banco falso com filtros reais (eq/gt/gte) sobre `assistant_messages`. */
function fakeDb(messages: Row[]) {
  const inserts: Array<{ table: string; rows: Row | Row[] }> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain = (table: string, filters: Array<(r: Row) => boolean> = []): any => {
    const rows = () =>
      table === "assistant_messages" ? messages.filter((r) => filters.every((f) => f(r))) : [];
    return {
      select: () => chain(table, filters),
      eq: (k: string, v: unknown) => chain(table, [...filters, (r) => r[k] === v]),
      neq: (k: string, v: unknown) => chain(table, [...filters, (r) => r[k] !== v]),
      gt: (k: string, v: string) => chain(table, [...filters, (r) => String(r[k]) > v]),
      gte: (k: string, v: string) => chain(table, [...filters, (r) => String(r[k]) >= v]),
      order: () => chain(table, filters),
      limit: () => Promise.resolve({ data: rows() }),
      maybeSingle: async () => ({
        data: table === "assistant_threads" ? { id: "th-1" } : (rows()[0] ?? null),
      }),
      single: async () => ({ data: { id: "new-id" }, error: null }),
      insert: (r: Row | Row[]) => {
        inserts.push({ table, rows: r });
        return chain(table, filters);
      },
      // posse da pergunta (7.2.3): a troca condicionada devolve a linha atualizada
      update: () => ({
        ...chain(table, filters),
        eq: () => chain(table, filters).update(),
        is: () => chain(table, filters).update(),
        select: async () => ({ data: [{ id: "x" }], error: null }),
      }),
    };
  };
  return { db: { from: (t: string) => chain(t) }, inserts };
}

const answerOf = () => ({
  text: "Três avarias.",
  toolCalls: [],
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
  model: "m",
  steps: 1,
});

const userRows = (inserts: Array<{ table: string; rows: Row | Row[] }>) =>
  inserts
    .filter((i) => i.table === "assistant_messages")
    .flatMap((i) => (Array.isArray(i.rows) ? i.rows : [i.rows]))
    .filter((r) => r["role"] === "user");

beforeEach(() => {
  runAgent.mockReset();
  buildAssistantTools.mockReset();
  buildAssistantTools.mockReturnValue([]);
});

describe("retomada de turno interrompido (14/12/2026)", () => {
  it("responde à pergunta gravada sem gravá-la de novo, usando o texto do banco", async () => {
    runAgent.mockResolvedValue(answerOf());
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb([QUESTION]);
    const out = await runAssistantTurn({
      supabase: db,
      userId: "user-A",
      data: { message: "texto adulterado", threadId: "th-1", existingUserMessageId: Q_ID } as never,
    });
    expect(userRows(inserts)).toHaveLength(0);
    expect(out.userMessageId).toBe(Q_ID);
    expect(out.message.content).toBe("Três avarias.");
    const input = runAgent.mock.calls[0]![0].input as Array<{ content: unknown }>;
    expect(input[input.length - 1]!.content).toBe("Compile as avarias do mês");
  });

  it("se a resposta já existe, devolve a mesma e não roda o turno de novo", async () => {
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb([
      QUESTION,
      {
        id: "ans-1",
        thread_id: "th-1",
        user_id: "user-A",
        role: "assistant",
        content: "Já respondido.",
        meta: { sources: [] },
        created_at: "2026-12-14T10:00:40Z",
      },
    ]);
    const out = await runAssistantTurn({
      supabase: db,
      userId: "user-A",
      data: { message: "x", threadId: "th-1", existingUserMessageId: Q_ID } as never,
    });
    expect(runAgent).not.toHaveBeenCalled();
    expect(inserts.filter((i) => i.table === "assistant_messages")).toHaveLength(0);
    expect(out.message).toMatchObject({
      id: "ans-1",
      content: "Já respondido.",
      pendingAction: null,
    });
  });

  it("recusa pergunta de outra pessoa, de outra conversa ou que não é pergunta", async () => {
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    for (const row of [
      { ...QUESTION, user_id: "user-B" },
      { ...QUESTION, thread_id: "th-2" },
      { ...QUESTION, role: "assistant" },
    ]) {
      const { db, inserts } = fakeDb([row]);
      await expect(
        runAssistantTurn({
          supabase: db,
          userId: "user-A",
          data: { message: "x", threadId: "th-1", existingUserMessageId: Q_ID } as never,
        }),
      ).rejects.toThrow("Não encontrei essa pergunta");
      expect(runAgent).not.toHaveBeenCalled();
      expect(inserts).toHaveLength(0);
    }
  });

  // F6 (parecer de 25/12): a pergunta só continua na conta em que foi feita, antes da posse e do modelo.
  it("retoma só na conta da pergunta; sem marca, só com vínculo único; conta ilegível é erro temporário", async () => {
    runAgent.mockResolvedValue(answerOf());
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const resume = async (meta: Row | undefined, links: string[] | "erro") => {
      runAgent.mockClear();
      const { db, inserts } = fakeDb([{ ...QUESTION, ...(meta ? { meta } : {}) }]);
      let writes = 0;
      const members = {
        eq: () => members,
        then: (res: (v: unknown) => void) =>
          res(
            links === "erro"
              ? { data: null, error: { message: "fora" } }
              : { data: links.map((owner_id) => ({ owner_id })), error: null },
          ),
      };
      const watched = {
        from: (t: string) => {
          if (t === "account_members") return { select: () => members };
          const c = db.from(t);
          return t === "assistant_messages"
            ? { ...c, update: (v: unknown) => ((writes += 1), c.update(v)) }
            : c;
        },
      };
      const out = await runAssistantTurn({
        supabase: watched,
        userId: "user-A",
        data: { message: "x", threadId: "th-1", existingUserMessageId: Q_ID } as never,
      }).then(
        (r) => r.message.content,
        (e: Error) => e.message,
      );
      return { out, ran: runAgent.mock.calls.length, touched: writes + inserts.length > 0 };
    };
    const resumed = { out: "Três avarias.", ran: 1, touched: true };
    const refused = {
      out: expect.stringContaining("Pode mandar de novo?"),
      ran: 0,
      touched: false,
    };
    expect(await resume({ account: "conta-A" }, ["conta-A"])).toEqual(resumed);
    expect(await resume({ account: "conta-A" }, ["conta-B"])).toEqual(refused);
    expect(await resume(undefined, ["conta-A"])).toEqual(resumed);
    expect(await resume(undefined, ["conta-A", "conta-B"])).toEqual(refused);
    expect(await resume({ account: "conta-A" }, "erro")).toEqual({
      out: expect.stringContaining("Tente de novo em alguns segundos"),
      ran: 0,
      touched: false,
    });
  });

  it("retomada sem conversa informada é recusada", async () => {
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db } = fakeDb([QUESTION]);
    await expect(
      runAssistantTurn({
        supabase: db,
        userId: "user-A",
        data: { message: "x", threadId: null, existingUserMessageId: Q_ID } as never,
      }),
    ).rejects.toThrow("Não encontrei essa pergunta");
  });

  it("ferramenta que estoura o prazo devolve tempo_esgotado ao modelo e não deixa cartão de ação", async () => {
    vi.useFakeTimers();
    try {
      const prepared = { current: null as unknown };
      buildAssistantTools.mockImplementation((p: unknown) => {
        const ref = (p as { prepared: { current: unknown } }).prepared;
        return [
          {
            name: "preparar_criar_pendencia",
            description: "",
            parameters: {},
            execute: () =>
              new Promise((resolve) => {
                // Termina só depois do prazo e ainda tenta deixar uma ação preparada.
                setTimeout(() => {
                  ref.current = {
                    action: { kind: "create_task" },
                    preview: [],
                    confirmLabel: "Criar",
                  };
                  prepared.current = ref.current;
                  resolve({ ok: true });
                }, 20_000);
              }),
          },
        ];
      });
      let toolResult: unknown;
      runAgent.mockImplementation(
        async (p: { tools: Array<{ execute: (a: object) => Promise<unknown> }> }) => {
          const pending = p.tools[0]!.execute({});
          await vi.advanceTimersByTimeAsync(15_001);
          toolResult = await pending;
          await vi.advanceTimersByTimeAsync(10_000);
          return answerOf();
        },
      );
      const { runAssistantTurn } = await import("@/lib/assistant-run.server");
      const { db } = fakeDb([]);
      const out = await runAssistantTurn({
        supabase: db,
        userId: "user-A",
        data: { message: "cria uma pendência no 105", threadId: "th-1" } as never,
      });
      expect(toolResult).toMatchObject({
        erro: "tempo_esgotado",
        ferramenta: "preparar_criar_pendencia",
      });
      expect(prepared.current).not.toBeNull();
      expect(out.message.pendingAction).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
