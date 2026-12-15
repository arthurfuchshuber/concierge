import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  TURN_STALE_MS,
  TurnTrace,
  compareAssistantMessages,
  sortAssistantMessages,
  startedTurnMeta,
  turnFailureReason,
  turnStatus,
} from "@/lib/assistant/turn-trace";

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

beforeEach(() => {
  runAgent.mockReset();
  recordAssistantTurnCost.mockClear();
  buildAssistantTools.mockReset();
  buildAssistantTools.mockReturnValue([]);
});

describe("7.2.1-A/B: turno medido do começo ao fim", () => {
  it("a pergunta é gravada com estado running ANTES do modelo; a resposta leva o rastro completo", async () => {
    buildAssistantTools.mockReturnValue([
      {
        name: "consultar_danos_portfolio",
        description: "",
        parameters: {},
        execute: async () => ({ itens: [] }),
      },
    ]);
    runAgent.mockImplementation(
      async (p: {
        tools: Array<{ execute: (a: object) => Promise<unknown> }>;
        onModelCall: (c: unknown) => void;
      }) => {
        p.onModelCall({
          step: 1,
          final: false,
          model: "m",
          ms: 1200,
          ok: true,
          inputTokens: 100,
          outputTokens: 5,
        });
        await p.tools[0]!.execute({});
        p.onModelCall({
          step: 2,
          final: false,
          model: "m",
          ms: 800,
          ok: true,
          inputTokens: 120,
          outputTokens: 40,
        });
        return {
          text: "Duas pendências.",
          toolCalls: [{ name: "consultar_danos_portfolio" }],
          usage: { inputTokens: 220, outputTokens: 45, costUsd: 0 },
          model: "m",
          steps: 2,
        };
      },
    );
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({
      supabase: db,
      userId: "u",
      data: { message: "resumo detalhado das pendências de danos", threadId: "th-1" } as never,
    });
    const rows = msgRows(inserts);
    const q = rows.find((r) => r["role"] === "user")!;
    expect((q["meta"] as Row)["turn"]).toMatchObject({ state: "running", v: 1 });
    const a = rows.find((r) => r["role"] === "assistant")!;
    const turn = (a["meta"] as Row)["turn"] as Row;
    expect(turn).toMatchObject({ state: "completed", effort: "max", model: "m" });
    expect(turn["modelCalls"]).toHaveLength(2);
    expect(turn["tools"]).toEqual([
      expect.objectContaining({ name: "consultar_danos_portfolio", timedOut: false, codigo: null }),
    ]);
    expect(typeof turn["knowledgeMs"]).toBe("number");
    // sem conteúdo da conversa no rastro
    expect(JSON.stringify(turn)).not.toContain("pendências");
  });

  it("resposta vazia do modelo vira estado partial", async () => {
    runAgent.mockResolvedValue({
      text: "",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 0, costUsd: 0 },
      model: "m",
      steps: 12,
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({
      supabase: db,
      userId: "u",
      data: { message: "x", threadId: "th-1" } as never,
    });
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect(((a["meta"] as Row)["turn"] as Row)["state"]).toBe("partial");
  });
});

describe("7.2.1-C: turno que falha fica registrado", () => {
  it("prazo esgotado: mensagem de falha com motivo, sem texto do provedor, e custo não precificado", async () => {
    runAgent.mockImplementation(async (p: { onModelCall: (c: unknown) => void }) => {
      p.onModelCall({
        step: 1,
        final: false,
        model: "m",
        ms: 290_000,
        ok: true,
        inputTokens: 900,
        outputTokens: 10,
      });
      p.onModelCall({
        step: 2,
        final: false,
        model: "m",
        ms: 10_000,
        ok: false,
        inputTokens: null,
        outputTokens: null,
      });
      const e = new Error("The operation was aborted due to timeout: segredo do provedor");
      e.name = "TimeoutError";
      throw e;
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await expect(
      runAssistantTurn({
        supabase: db,
        userId: "u",
        data: { message: "x", threadId: "th-1" } as never,
      }),
    ).rejects.toThrow();
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    const meta = a["meta"] as Row;
    expect(meta["failed"]).toBe(true);
    expect(meta["turn"]).toMatchObject({ state: "failed", reason: "tempo_esgotado" });
    expect(JSON.stringify(meta)).not.toContain("segredo");
    expect(recordAssistantTurnCost).toHaveBeenCalledTimes(1);
    expect(recordAssistantTurnCost.mock.calls[0]![0]).toMatchObject({
      modelId: null,
      steps: 2,
      inputTokens: 900,
      outputTokens: 10,
      accountId: "acc-1",
      threadId: "th-1",
    });
  });

  it("falha do registro de custo não troca o erro original", async () => {
    runAgent.mockRejectedValue(Object.assign(new Error("x"), { status: 503 }));
    recordAssistantTurnCost.mockRejectedValueOnce(new Error("banco fora"));
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await expect(
      runAssistantTurn({
        supabase: db,
        userId: "u",
        data: { message: "x", threadId: "th-1" } as never,
      }),
    ).rejects.toThrow("x");
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect(((a["meta"] as Row)["turn"] as Row)["reason"]).toBe("servico_externo_503");
  });
});

describe("estado do turno pela leitura (interrompido sem atualização em massa)", () => {
  const NOW = Date.parse("2026-12-15T16:40:00Z");
  const q = (msAgo: number) => ({ meta: startedTurnMeta(NOW - msAgo) });
  it("sem resposta: running dentro do prazo, interrupted depois", () => {
    expect(turnStatus(q(60_000), null, NOW)).toBe("running");
    expect(turnStatus(q(TURN_STALE_MS + 1), null, NOW)).toBe("interrupted");
  });
  it("com resposta: estado gravado; legado sem rastro conta pelo failed", () => {
    expect(turnStatus(q(1), { meta: { turn: { state: "partial" } } }, NOW)).toBe("partial");
    expect(turnStatus(q(1), { meta: { failed: true } }, NOW)).toBe("failed");
    expect(turnStatus(q(1), { meta: {} }, NOW)).toBe("completed");
  });
  it("pergunta antiga sem rastro e sem resposta: desconhecido (não inventa falha)", () => {
    expect(turnStatus({ meta: {} }, null, NOW)).toBe("unknown");
  });
});

describe("motivo técnico da falha", () => {
  it.each([
    [Object.assign(new Error("a"), { name: "TimeoutError" }), "tempo_esgotado"],
    [Object.assign(new Error("a"), { name: "AbortError" }), "tempo_esgotado"],
    [Object.assign(new Error("a"), { name: "AiCostLedgerError" }), "registro_de_custo"],
    [Object.assign(new Error("a"), { status: 429 }), "servico_externo_429"],
    [Object.assign(new Error("a"), { name: "AiGatewayError" }), "servico_externo"],
    [new Error("qualquer coisa"), "indeterminado"],
    [null, "indeterminado"],
  ])("%s ⇒ %s", (e, code) => expect(turnFailureReason(e)).toBe(code));
});

describe("7.2.7: ordem estável do histórico", () => {
  it("par gravado no mesmo instante (caso real de 12/12): pergunta antes da resposta", () => {
    const ts = "2026-12-12T17:00:04.491999+00:00";
    const rows = [
      { id: "b", role: "assistant", created_at: ts },
      { id: "a", role: "user", created_at: ts },
    ];
    expect(sortAssistantMessages(rows).map((r) => r.role)).toEqual(["user", "assistant"]);
  });
  it("microssegundos desempatam quando o milissegundo é o mesmo", () => {
    const rows = [
      { id: "z", role: "user", created_at: "2026-12-14T13:56:36.1229+00:00" },
      { id: "y", role: "assistant", created_at: "2026-12-14T13:56:36.122266+00:00" },
    ];
    expect(sortAssistantMessages(rows).map((r) => r.id)).toEqual(["y", "z"]);
  });
  it("horários diferentes mandam; id é o último desempate; não altera os horários", () => {
    const rows = [
      { id: "2", role: "user", created_at: "2026-12-14T13:56:37Z" },
      { id: "1", role: "assistant", created_at: "2026-12-14T13:56:36Z" },
      { id: "c", role: "assistant", created_at: "2026-12-14T13:56:38Z" },
      { id: "b", role: "assistant", created_at: "2026-12-14T13:56:38Z" },
    ];
    const before = JSON.stringify(rows);
    expect(sortAssistantMessages(rows).map((r) => r.id)).toEqual(["1", "2", "b", "c"]);
    expect(JSON.stringify(rows)).toBe(before);
    expect(compareAssistantMessages(rows[0]!, rows[0]!)).toBe(0);
  });

  it("o histórico enviado ao modelo segue a ordem estável mesmo com o banco devolvendo o par trocado", async () => {
    runAgent.mockResolvedValue({
      text: "ok",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      model: "m",
      steps: 1,
    });
    const ts = "2026-12-12T17:00:04.491999+00:00";
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db } = fakeDb([
      {
        id: "r1",
        thread_id: "th-1",
        user_id: "u",
        role: "assistant",
        content: "resposta",
        created_at: ts,
      },
      {
        id: "q1",
        thread_id: "th-1",
        user_id: "u",
        role: "user",
        content: "pergunta",
        created_at: ts,
      },
    ]);
    await runAssistantTurn({
      supabase: db,
      userId: "u",
      data: { message: "E então?", threadId: "th-1" } as never,
    });
    const input = runAgent.mock.calls[0]![0].input as Array<{ role: string; content: unknown }>;
    expect(input.map((m) => m.content).slice(0, 2)).toEqual(["pergunta", "resposta"]);
  });
});

describe("TurnTrace", () => {
  it("limita listas e soma só tokens informados", () => {
    const t = new TurnTrace(() => 1000);
    for (let i = 0; i < 60; i++)
      t.modelCall({
        step: i,
        final: false,
        ms: 1,
        ok: true,
        inputTokens: i % 2 ? null : 10,
        outputTokens: 1,
      });
    expect(t.modelCalls).toHaveLength(40);
    expect(t.knownTokens()).toEqual({ inputTokens: 200, outputTokens: 40 });
  });
});
