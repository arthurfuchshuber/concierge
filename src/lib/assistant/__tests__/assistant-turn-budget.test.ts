import { beforeEach, describe, expect, it, vi } from "vitest";

const runAgent = vi.fn();
const recordAssistantTurnCost = vi.fn(async () => true);
const readAssistantBudget = vi.fn();

vi.mock("@/lib/dashboard.functions", () => ({ accessiblePropertyIds: async () => ["p1"] }));
vi.mock("@/lib/assistant/system-knowledge.server", () => ({
  retrieveSystemKnowledge: async () => ({ docs: [] }),
  renderSystemDocs: () => "",
}));
vi.mock("@/lib/assistant/tools.server", () => ({ buildAssistantTools: () => [] }));
vi.mock("@/lib/llm/gateway.server", () => ({ runAgent }));
vi.mock("@/lib/ai-cost/tenant.server", () => ({
  userCostContext: async () => ({ origin: "panel.assistant", tenantId: "acc-1" }),
}));
vi.mock("@/lib/assistant/budget.server", () => ({ readAssistantBudget, recordAssistantTurnCost }));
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
function fakeDb() {
  const inserts: Array<{ table: string; rows: Row | Row[] }> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain = (table: string): any => ({
    select: () => chain(table),
    eq: () => chain(table),
    order: () => chain(table),
    limit: () => Promise.resolve({ data: [] }),
    maybeSingle: async () => ({ data: table === "assistant_threads" ? { id: "th-1" } : null }),
    single: async () => ({ data: { id: "th-1" }, error: null }),
    insert: (rows: Row | Row[]) => {
      inserts.push({ table, rows });
      return chain(table);
    },
    update: () => chain(table),
  });
  return { db: { from: (t: string) => chain(t) }, inserts };
}

beforeEach(() => {
  runAgent.mockReset();
  recordAssistantTurnCost.mockClear();
  readAssistantBudget.mockReset();
});

describe("turno do assistente com o teto esgotado", () => {
  it("não chama o modelo, responde com a situação, grava a conversa e registra o turno barrado do operador", async () => {
    readAssistantBudget.mockResolvedValue({ limitUsd: 2.5, elasticCapUsd: 7.5, spentUsd: 7.5 });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    const events: Array<{ type: string }> = [];
    const out = await runAssistantTurn({
      supabase: db,
      userId: "user-A",
      data: { message: "feche o mês", threadId: "th-1" } as never,
      onEvent: (e) => events.push(e),
    });
    expect(runAgent).not.toHaveBeenCalled();
    expect(out.message.content).toContain("orçamento diário");
    expect(events.some((e) => e.type === "delta")).toBe(true);
    const msgs = inserts.find((i) => i.table === "assistant_messages")!.rows as Row[];
    expect(msgs.map((m) => m["user_id"])).toEqual(["user-A", "user-A"]);
    expect(recordAssistantTurnCost).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-A",
        accountId: "acc-1",
        budgetStatus: "blocked",
        blocked: true,
      }),
    );
  });

  it("abaixo do teto elástico o modelo é chamado e o turno é registrado com tokens e modelo", async () => {
    readAssistantBudget.mockResolvedValue({ limitUsd: 2.5, elasticCapUsd: 7.5, spentUsd: 3 });
    runAgent.mockResolvedValue({
      text: "Pronto.",
      toolCalls: [],
      usage: { inputTokens: 10, outputTokens: 5, costUsd: 0 },
      model: "google/gemini-3.8-flash",
      steps: 1,
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db } = fakeDb();
    const out = await runAssistantTurn({
      supabase: db,
      userId: "user-A",
      data: { message: "oi", threadId: "th-1" } as never,
    });
    expect(runAgent).toHaveBeenCalledOnce();
    expect(out.message.content).toBe("Pronto.");
    expect(recordAssistantTurnCost).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-A",
        accountId: "acc-1",
        modelId: "google/gemini-3.8-flash",
        inputTokens: 10,
        outputTokens: 5,
        budgetStatus: "elastic",
      }),
    );
  });

  it("sem estado do orçamento (migration ausente) o turno segue normalmente", async () => {
    readAssistantBudget.mockResolvedValue(null);
    runAgent.mockResolvedValue({
      text: "ok",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      model: "m",
      steps: 1,
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db } = fakeDb();
    await runAssistantTurn({
      supabase: db,
      userId: "user-A",
      data: { message: "oi", threadId: "th-1" } as never,
    });
    expect(runAgent).toHaveBeenCalledOnce();
  });
});
