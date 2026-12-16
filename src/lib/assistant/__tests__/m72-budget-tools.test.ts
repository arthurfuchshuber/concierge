/**
 * M7.2 · 7.2.2 (parecer do GPT no PR #431): o orçamento do turno limita também as FERRAMENTAS, de ponta a ponta
 * no `runAssistantTurn`: ferramenta comum, ferramenta longa, ferramenta que estoura e fechamento parcial.
 * O agente é falso; o relógio é falso (vi.useFakeTimers), o resto é o código real do turno.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FINISH_RESERVE_MS, TURN_BUDGET_MS, TURN_HARD_LIMIT_MS } from "@/lib/assistant/orchestration";
const runAgent = vi.fn();
const recordAssistantTurnCost = vi.fn(async (_i: unknown) => true);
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
  recordAssistantTurnCost: (i: unknown) => recordAssistantTurnCost(i),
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
function fakeDb(messages: Row[] = []) {
  const inserts: Array<{ table: string; rows: Row | Row[] }> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain = (table: string, filters: Array<(r: Row) => boolean> = []): any => {
    const rows = () =>
      table === "assistant_messages" ? messages.filter((r) => filters.every((f) => f(r))) : [];
    return {
      select: () => chain(table, filters),
      eq: (k: string, v: unknown) => chain(table, [...filters, (r) => r[k] === v]),
      neq: (k: string, v: unknown) => chain(table, [...filters, (r) => r[k] !== v]),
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
      update: () => chain(table, filters),
      then: (res: (v: unknown) => void) => res({ data: null, error: null }),
    };
  };
  return { db: { from: (t: string) => chain(t) }, inserts };
}
const msgRows = (inserts: Array<{ table: string; rows: Row | Row[] }>) =>
  inserts
    .filter((i) => i.table === "assistant_messages")
    .flatMap((i) => (Array.isArray(i.rows) ? i.rows : [i.rows]));



const T0 = Date.UTC(2026, 11, 16, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ["Date", "setTimeout", "clearTimeout"] });
  runAgent.mockReset();
  recordAssistantTurnCost.mockClear();
  buildAssistantTools.mockReset();
});
afterEach(() => vi.useRealTimers());

type Exec = (a: object) => Promise<unknown>;
type AgentParams = {
  tools: Array<{ name: string; execute: Exec }>;
  orchestration: { budget: { callTimeoutMs(): number | null; remainingMs(): number } };
};
const agentResult = (over: Record<string, unknown> = {}) => ({
  text: "",
  toolCalls: [],
  usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
  model: "m",
  steps: 1,
  stop: null,
  partial: false,
  synthesis: null,
  ...over,
});
async function turn() {
  const { runAssistantTurn } = await import("@/lib/assistant-run.server");
  const { db, inserts } = fakeDb();
  await runAssistantTurn({ supabase: db, userId: "u", data: { message: "resumo das pendências", threadId: "th-1" } as never });
  const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
  return { a, turn: (a["meta"] as Row)["turn"] as Row };
}

describe("ferramenta comum respeita o que resta do turno", () => {
  it("sem tempo útil a ferramenta NEM começa; o modelo recebe 'não deu tempo' e o turno fecha parcial sem o modelo", async () => {
    const execute = vi.fn(async () => ({ itens: [1] }));
    buildAssistantTools.mockReturnValue([{ name: "listar_pendencias", description: "", parameters: {}, execute }]);
    let seen: unknown = null;
    runAgent.mockImplementation(async (p: AgentParams) => {
      vi.setSystemTime(T0 + TURN_BUDGET_MS - FINISH_RESERVE_MS - 1_000);
      seen = await p.tools[0]!.execute({});
      expect(p.orchestration.budget.callTimeoutMs()).toBeNull();
      return agentResult({ stop: "sem_tempo", partial: true, toolCalls: [{ name: "listar_pendencias", args: {}, result: seen }] });
    });
    const { a, turn: t } = await turn();
    expect(execute).not.toHaveBeenCalled();
    expect(seen).toMatchObject({ erro: "tempo_esgotado", codigo: expect.any(String) });
    expect(t).toMatchObject({ state: "partial", reason: "sem_tempo" });
    expect(String(a["content"])).toContain("Indisponível: pendências");
    expect((t["tools"] as Row[])[0]).toMatchObject({ name: "listar_pendencias", timedOut: true });
  });

  it("perto do fim, a ferramenta recebe só o que resta (não os 15 s dela) e é cortada no prazo do turno", async () => {
    buildAssistantTools.mockReturnValue([
      { name: "listar_pendencias", description: "", parameters: {}, execute: () => new Promise(() => undefined) },
    ]);
    let cutAt = 0;
    runAgent.mockImplementation(async (p: AgentParams) => {
      vi.setSystemTime(T0 + TURN_BUDGET_MS - FINISH_RESERVE_MS - 5_000); // restam 5 s úteis
      const started = Date.now();
      const pending = p.tools[0]!.execute({});
      await vi.advanceTimersByTimeAsync(5_000);
      await pending;
      cutAt = Date.now() - started;
      return agentResult({ text: "Confirmado: nada." });
    });
    await turn();
    expect(cutAt).toBe(5_000);
  });
});

describe("ferramenta longa: extensão só quando termina", () => {
  it("imagem que TERMINA em 60 s empurra o prazo do turno", async () => {
    buildAssistantTools.mockReturnValue([
      {
        name: "gerar_imagem",
        description: "",
        parameters: {},
        execute: async () => {
          vi.setSystemTime(Date.now() + 60_000);
          return { ok: true };
        },
      },
    ]);
    let before = 0;
    let after = 0;
    runAgent.mockImplementation(async (p: AgentParams) => {
      vi.setSystemTime(T0 + 100_000);
      before = p.orchestration.budget.remainingMs();
      await p.tools[0]!.execute({});
      after = p.orchestration.budget.remainingMs();
      return agentResult({ text: "pronto" });
    });
    await turn();
    expect(before).toBe(TURN_BUDGET_MS - 100_000);
    // gastou 60 s e ganhou 60 s: o prazo restante continua o mesmo
    expect(after).toBe(before);
  });

  it("imagem que ESTOURA não ganha extensão e nunca passa do teto absoluto", async () => {
    buildAssistantTools.mockReturnValue([
      { name: "gerar_imagem", description: "", parameters: {}, execute: () => new Promise(() => undefined) },
    ]);
    let ran = 0;
    let after = 0;
    runAgent.mockImplementation(async (p: AgentParams) => {
      vi.setSystemTime(T0 + 200_000); // perto do teto: a imagem só pode ir até 240 s menos a reserva
      const started = Date.now();
      const pending = p.tools[0]!.execute({});
      await vi.advanceTimersByTimeAsync(TURN_HARD_LIMIT_MS - FINISH_RESERVE_MS - 200_000);
      const r = await pending;
      ran = Date.now() - started;
      after = p.orchestration.budget.remainingMs();
      expect(r).toMatchObject({ erro: "tempo_esgotado" });
      return agentResult({ stop: "sem_tempo", partial: true });
    });
    await turn();
    expect(ran).toBe(TURN_HARD_LIMIT_MS - FINISH_RESERVE_MS - 200_000);
    expect(after).toBeLessThan(0); // sem extensão: o prazo comum (150 s) já tinha passado
  });
});

describe("ferramentas longas em paralelo no turno real", () => {
  it("duas imagens de 60 s ao mesmo tempo estendem o prazo em 60 s, não 120 s", async () => {
    const slow = () => new Promise((r) => setTimeout(() => r({ ok: true }), 60_000));
    buildAssistantTools.mockReturnValue([
      { name: "gerar_imagem", description: "", parameters: {}, execute: slow },
      { name: "exportar_relatorio_pdf", description: "", parameters: {}, execute: slow },
    ]);
    let before = 0;
    let after = 0;
    runAgent.mockImplementation(async (p: AgentParams) => {
      vi.setSystemTime(T0 + 20_000);
      before = p.orchestration.budget.remainingMs();
      const both = Promise.all([p.tools[0]!.execute({}), p.tools[1]!.execute({})]);
      await vi.advanceTimersByTimeAsync(60_000);
      await both;
      after = p.orchestration.budget.remainingMs();
      return agentResult({ text: "pronto" });
    });
    await turn();
    // passaram 60 s reais e o prazo ganhou 60 s: o restante não muda (com a soma dupla, subiria 60 s)
    expect(after).toBe(before);
  });
});
