import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TURN_STALE_MS,
  TurnTrace,
  compareAssistantMessages,
  sortAssistantMessages,
  turnFailureReason,
  turnStatus,
} from "@/lib/assistant/turn-trace";

/** Pergunta anterior à 7.2.3: só o início, sem sinal de vida. */
const startedTurnMeta = (ms: number) => ({
  turn: { v: 1, state: "running", startedAt: new Date(ms).toISOString() },
});

const runAgent = vi.fn();
const recordAssistantTurnCost = vi.fn(async (_i: unknown) => true);
const buildAssistantTools = vi.fn((_p: unknown): unknown[] => []);
const writeAssistantAudit = vi.fn(async (..._a: unknown[]) => true);
vi.mock("@/lib/audit-log.server", () => ({ writeAssistantAudit: (...a: unknown[]) => writeAssistantAudit(...a) }));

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

// As chaves da IA podem estar ligadas no ambiente de quem roda a suíte: cada cenário declara as suas.
const AI_FLAGS = ["ASSISTANT_AI_CORE", "ASSISTANT_AI_ROUTER", "ASSISTANT_AI_ELASTIC"] as const;
const aiFlagsOff = () => AI_FLAGS.forEach((k) => vi.stubEnv(k, "off"));
beforeEach(aiFlagsOff);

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
    // M8: a versão da IA vai no rastro da resposta
    const version = { code: expect.stringMatching(/^[0-9a-f]{12}$/), build: "dev" };
    expect(turn["version"]).toMatchObject(version);
    expect(turn["modelCalls"]).toHaveLength(2);
    expect(turn["tools"]).toEqual([
      expect.objectContaining({ name: "consultar_danos_portfolio", timedOut: false, codigo: null }),
    ]);
    expect(typeof turn["knowledgeMs"]).toBe("number");
    // sem conteúdo da conversa no rastro
    expect(JSON.stringify(turn)).not.toContain("pendências");
  });

  it("M8: sem conseguir calcular a versão, a resposta sai igual, só sem a marca", async () => {
    vi.doMock("@/lib/assistant/version-mark.server", () => ({
      assistantVersion: async () => Promise.reject(new Error("x")),
    }));
    runAgent.mockResolvedValue({
      text: "Pronto.",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      model: "m",
      steps: 1,
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({ supabase: db, userId: "u", data: { message: "oi", threadId: "th-1" } as never });
    vi.doUnmock("@/lib/assistant/version-mark.server");
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect(a["content"]).toBe("Pronto.");
    expect((a["meta"] as Row)["turn"]).toMatchObject({ state: "completed" });
    expect((a["meta"] as Row)["turn"]).not.toHaveProperty("version");
  });

  it("F6: o turno entrega ao modelo a releitura da conversa e o aviso do que ele não está vendo", async () => {
    runAgent.mockResolvedValue({ text: "Pronto.", toolCalls: [], usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 }, model: "m", steps: 1 });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const past = (id: string, account: string) => ({ id, thread_id: "th-1", role: "user", content: `dito em ${account}`, meta: { account }, created_at: "2026-12-01T10:00:00+00:00" });
    const { db } = fakeDb([past("a", "u"), past("b", "outra-conta")]);
    await runAssistantTurn({ supabase: db, userId: "u", data: { message: "e aquilo que combinamos?", threadId: "th-1" } as never });
    const call = runAgent.mock.calls[0]![0] as { instructions: string; input: unknown; tools: Array<{ name: string }> };
    expect(JSON.stringify(call.input)).toContain("dito em u");
    expect(JSON.stringify(call.input)).not.toContain("outra-conta");
    expect(call.tools.map((t) => t.name)).toContain("relembrar_conversa");
    expect(call.instructions).toContain("MEMÓRIA DA CONVERSA");
  });

  it("M5.7: consulta de senha deixa registro com o imóvel, sem o valor; recusa não registra", async () => {
    writeAssistantAudit.mockClear();
    let ok = true;
    buildAssistantTools.mockImplementation(() => [
      {
        name: "consultar_credenciais_imovel",
        description: "",
        parameters: {},
        execute: async () => (ok ? { ok: true, imovel: "Casa", dados: { lock_code: "valor-ficticio" } } : { ok: false, erro: "Sem acesso." }),
      },
    ]);
    runAgent.mockImplementation(async (p: { tools: Array<{ execute: (a: object) => Promise<unknown> }> }) => {
      await p.tools[0]!.execute({ imovel_id: "p1" });
      return { text: "Pronto.", toolCalls: [], usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 }, model: "m", steps: 1 };
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const ask = async () => {
      const { db, inserts } = fakeDb();
      await runAssistantTurn({ supabase: db, userId: "u", data: { message: "qual a senha?", threadId: "th-1" } as never });
      return JSON.stringify(msgRows(inserts).map((r) => (r["meta"] as Row)["turn"]));
    };
    const turn = await ask();
    expect(turn).toContain('"source":"credenciais"');
    expect(turn).not.toContain("valor-ficticio");
    expect(writeAssistantAudit).toHaveBeenCalledTimes(1);
    expect(writeAssistantAudit.mock.calls[0]![2]).toMatchObject({ action: "assistant_credentials_viewed", table_name: "properties", record_id: "p1", metadata: { thread_id: "th-1" } });
    expect(JSON.stringify(writeAssistantAudit.mock.calls)).not.toContain("valor-ficticio");
    ok = false;
    await ask();
    expect(writeAssistantAudit).toHaveBeenCalledTimes(1);
  });

  it("resposta vazia do modelo vira estado empty (não é parcial)", async () => {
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
    expect(((a["meta"] as Row)["turn"] as Row)["state"]).toBe("empty");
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
    expect(t.knownTokens()).toEqual({
      inputTokens: 200,
      outputTokens: 40,
      complete: false,
      callsWithoutUsage: 20,
    });
  });
});

/* ─────────── rodada 2 (parecer GPT, PR #430) ─────────── */
import { findAnswerFor } from "@/lib/assistant/turn-trace";
import { buildHistoryPage, type HistoryRow } from "@/lib/assistant/history-page";

describe("A2: retomada pareada com a pergunta certa", () => {
  const q = { id: "q1", role: "user", meta: {} };
  it("resposta com questionId só vale para a sua pergunta", () => {
    const other = { id: "a0", role: "assistant", meta: { turn: { questionId: "q0" } } };
    const mine = { id: "a1", role: "assistant", meta: { turn: { questionId: "q1" } } };
    expect(findAnswerFor("q1", [q, other, mine])).toBe(mine);
    expect(findAnswerFor("q1", [q, other])).toBeNull();
  });
  it("resposta antiga (sem questionId) só vale se vier logo depois, sem outra pergunta no meio", () => {
    const legacy = { id: "a", role: "assistant", meta: {} };
    expect(findAnswerFor("q1", [q, legacy])).toBe(legacy);
    expect(findAnswerFor("q1", [q, { id: "q2", role: "user", meta: {} }, legacy])).toBeNull();
  });
  it("outra pergunta gravada antes da resposta pareada não atrapalha o pareamento explícito", () => {
    const mine = { id: "a1", role: "assistant", meta: { turn: { questionId: "q1" } } };
    expect(findAnswerFor("q1", [q, { id: "q2", role: "user", meta: {} }, mine])).toBe(mine);
  });
  it("o turno grava o questionId na resposta", async () => {
    runAgent.mockResolvedValue({
      text: "ok",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
      model: "m",
      steps: 1,
    });
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({
      supabase: db,
      userId: "u",
      data: { message: "x", threadId: "th-1" } as never,
    });
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect(((a["meta"] as Row)["turn"] as Row)["questionId"]).toBe("new-id");
  });
});

describe("A3: token desconhecido ≠ zero", () => {
  it("o rastro diz quantas chamadas ficaram sem dado", () => {
    const t = new TurnTrace(() => 0);
    t.modelCall({ step: 1, final: false, ms: 1, ok: true, inputTokens: 0, outputTokens: 0 });
    expect(t.toMeta("completed")).toMatchObject({ tokensComplete: true, callsWithoutUsage: 0 });
    t.modelCall({ step: 2, final: false, ms: 1, ok: false, inputTokens: null, outputTokens: null });
    expect(t.toMeta("failed")).toMatchObject({ tokensComplete: false, callsWithoutUsage: 1 });
  });
});

describe("A5: estados do fim do turno", () => {
  // 7.2.4 (M7.2): "parcial" é o que o agente orquestrado declara (`stop`/`partial`), não mais a conta de passos.
  const run = (text: string, steps: number, stop: string | null) => ({
    text,
    toolCalls: [],
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    model: "m",
    steps,
    stop,
    partial: stop !== null,
    synthesis: null,
  });
  it.each([
    ["Resposta.", 3, null, "completed"],
    ["Confirmado: X. Pendente: Y. Indisponível: nada.", 9, "passos", "partial"],
    ["Confirmado: X.", 4, "sem_tempo", "partial"],
    ["", 8, null, "empty"],
  ])("texto %j em %i passos (parada %s) ⇒ %s", async (text, steps, stop, state) => {
    runAgent.mockResolvedValue(run(text, steps, stop));
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({
      supabase: db,
      userId: "u",
      data: { message: "resumo detalhado", threadId: "th-1" } as never,
    });
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect(((a["meta"] as Row)["turn"] as Row)["state"]).toBe(state);
  });
});

describe("A6: falha antes do modelo", () => {
  it("erro antes de chamar o agente: falha registrada sem chamadas ao modelo nem tokens inventados", async () => {
    buildAssistantTools.mockImplementation(() => {
      throw new Error("permissão");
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
    expect(runAgent).not.toHaveBeenCalled();
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    expect((a["meta"] as Row)["turn"]).toMatchObject({
      state: "failed",
      reason: "indeterminado",
      modelCalls: [],
      tokensComplete: true,
    });
    expect(recordAssistantTurnCost.mock.calls[0]![0]).toMatchObject({
      steps: 0,
      inputTokens: 0,
      outputTokens: 0,
      modelId: null,
    });
  });
});

describe("A1/A4: página do histórico", () => {
  const row = (
    id: string,
    role: string,
    ts: string,
    meta: Record<string, unknown> | null = null,
  ): HistoryRow => ({
    id,
    thread_id: "th",
    role,
    content: id,
    meta,
    created_at: ts,
  });
  const T = (s: number) => `2026-12-12T17:00:${String(s).padStart(2, "0")}.491999+00:00`;

  it("página que termina no meio de um grupo empatado carrega o grupo inteiro", async () => {
    const raw = [
      row("a3", "assistant", T(9)),
      row("q3", "user", T(8)),
      row("a2", "assistant", T(5)),
      row("q2", "user", T(5)),
    ];
    const all = [...raw, row("x2", "assistant", T(5))];
    const built = await buildHistoryPage({
      raw,
      pageSize: 3,
      before: null,
      nowMs: 0,
      loadTie: async (ts) => all.filter((r) => r.created_at === ts),
    });
    expect(built.hasMore).toBe(true);
    expect(built.rows.map((r) => r.id)).toEqual(["q2", "a2", "x2", "q3", "a3"]);
  });

  it("sem empate na borda, nada é carregado a mais", async () => {
    let called = false;
    const raw = [row("a", "assistant", T(9)), row("q", "user", T(8)), row("z", "assistant", T(1))];
    const built = await buildHistoryPage({
      raw,
      pageSize: 2,
      before: null,
      nowMs: 0,
      loadTie: async () => {
        called = true;
        return [];
      },
    });
    expect(called).toBe(false);
    expect(built.rows.map((r) => r.id)).toEqual(["q", "a"]);
  });

  it("pergunta sem resposta: running dentro do prazo, interrupted depois (caso de 14/12)", async () => {
    const started = Date.parse("2026-12-14T14:31:49Z");
    const raw = [row("q", "user", "2026-12-14T14:31:49.683967+00:00", startedTurnMeta(started))];
    const mk = (nowMs: number) =>
      buildHistoryPage({ raw, pageSize: 10, before: null, nowMs, loadTie: async () => [] });
    expect((await mk(started + 60_000)).turnStatusById.get("q")).toBe("running");
    expect((await mk(started + TURN_STALE_MS + 1)).turnStatusById.get("q")).toBe("interrupted");
  });

  it("pergunta respondida ou antiga sem rastro não recebe estado", async () => {
    const raw = [
      row("a", "assistant", T(9), { turn: { state: "completed" } }),
      row("q", "user", T(8), startedTurnMeta(0)),
      row("old", "user", T(1)),
    ];
    const built = await buildHistoryPage({
      raw,
      pageSize: 10,
      before: null,
      nowMs: 10 ** 13,
      loadTie: async () => [],
    });
    expect(built.turnStatusById.size).toBe(0);
  });

  it("página antiga: a última pergunta não é julgada (a resposta pode estar na página mais nova)", async () => {
    const raw = [row("q", "user", T(8), startedTurnMeta(0))];
    const built = await buildHistoryPage({
      raw,
      pageSize: 10,
      before: T(30),
      nowMs: 10 ** 13,
      loadTie: async () => [],
    });
    expect(built.turnStatusById.size).toBe(0);
  });
});

describe("A4 rodada 3: estado no histórico usa o mesmo pareamento da retomada", () => {
  const row = (
    id: string,
    role: string,
    ts: string,
    meta: Record<string, unknown> | null = null,
  ): HistoryRow => ({
    id,
    thread_id: "th",
    role,
    content: id,
    meta,
    created_at: ts,
  });
  it("Q1, Q2, A1(Q1), A2(Q2): nenhuma pergunta fica como interrompida", async () => {
    const T = (s: number) => `2026-12-15T16:00:0${s}.000001+00:00`;
    const raw = [
      row("A2", "assistant", T(4), { turn: { state: "completed", questionId: "Q2" } }),
      row("A1", "assistant", T(3), { turn: { state: "completed", questionId: "Q1" } }),
      row("Q2", "user", T(2), startedTurnMeta(0)),
      row("Q1", "user", T(1), startedTurnMeta(0)),
    ];
    const built = await buildHistoryPage({
      raw,
      pageSize: 10,
      before: null,
      nowMs: 10 ** 13,
      loadTie: async () => [],
    });
    expect(built.turnStatusById.size).toBe(0);
  });
  it("Q1, Q2, A2(Q2): só Q1 fica interrompida", async () => {
    const T = (s: number) => `2026-12-15T16:00:0${s}.000001+00:00`;
    const raw = [
      row("A2", "assistant", T(3), { turn: { state: "completed", questionId: "Q2" } }),
      row("Q2", "user", T(2), startedTurnMeta(0)),
      row("Q1", "user", T(1), startedTurnMeta(0)),
    ];
    const built = await buildHistoryPage({
      raw,
      pageSize: 10,
      before: null,
      nowMs: 10 ** 13,
      loadTie: async () => [],
    });
    expect([...built.turnStatusById.entries()]).toEqual([["Q1", "interrupted"]]);
  });
});

describe("7.2.10-A2: chave ASSISTANT_AI_CORE no turno do Assistente", () => {
  const answer = {
    text: "ok",
    toolCalls: [],
    usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    model: "m",
    steps: 1,
  };
  async function turnWith(flag: string | undefined) {
    aiFlagsOff();
    if (flag !== undefined) vi.stubEnv("ASSISTANT_AI_CORE", flag);
    runAgent.mockReset();
    runAgent.mockResolvedValue(answer);
    const { runAssistantTurn } = await import("@/lib/assistant-run.server");
    const { db, inserts } = fakeDb();
    await runAssistantTurn({ supabase: db, userId: "u", data: { message: "quantas reservas hoje?", threadId: "th-a2" } as never });
    const a = msgRows(inserts).find((r) => r["role"] === "assistant")!;
    return { params: runAgent.mock.calls[0]![0] as Record<string, unknown>, turn: (a["meta"] as Row)["turn"] as Row };
  }
  afterEach(() => vi.unstubAllEnvs());

  it("desligada (padrão): laço antigo e nada novo no rastro", async () => {
    const { params, turn } = await turnWith(undefined);
    expect(params["engine"]).toBe("legacy");
    expect(turn).not.toHaveProperty("engine");
  });

  it("ligada: mesmo pedido ao agente (instruções, entrada, ferramentas, esforço, orçamento), só o motor muda", async () => {
    const off = await turnWith(undefined);
    const on = await turnWith("on");
    expect(on.params["engine"]).toBe("ai-core");
    const same = (p: Record<string, unknown>) => ({
      task: p["task"],
      instructions: p["instructions"],
      input: p["input"],
      tools: (p["tools"] as Array<{ name: string }>).map((t) => t.name),
      maxSteps: p["maxSteps"],
      reasoningEffort: p["reasoningEffort"],
      cost: p["cost"],
    });
    expect(same(on.params)).toEqual(same(off.params));
    expect(on.turn).toMatchObject({ engine: "ai-core", state: "completed" });
  });
});

describe("7.2.3 · sinal de vida e falha ultrapassada no histórico", () => {
  const T0 = Date.parse("2026-12-25T12:00:00Z");
  const live = (beatMsAgo: number, startedMsAgo = beatMsAgo) => ({
    turn: {
      state: "running",
      startedAt: new Date(T0 - startedMsAgo).toISOString(),
      runId: "r",
      beatAt: new Date(T0 - beatMsAgo).toISOString(),
    },
  });
  it("com sinal, vale o sinal, não o tempo desde o início", () => {
    expect(turnStatus({ meta: live(44_000, 500_000) }, null, T0)).toBe("running");
    expect(turnStatus({ meta: live(46_000) }, null, T0)).toBe("interrupted");
  });
  it("falha de uma execução some quando outra respondeu; sem resposta, continua aparecendo", async () => {
    const { buildHistoryPage } = await import("@/lib/assistant/history-page");
    const m = (id: string, role: string, s: number, meta: Record<string, unknown>) => ({
      id,
      thread_id: "th",
      role,
      content: id,
      meta,
      created_at: new Date(T0 + s * 1000).toISOString(),
    });
    const q = m("q", "user", 0, live(60_000));
    const falha = m("f", "assistant", 1, { failed: true, turn: { questionId: "q" } });
    const outra = m("f2", "assistant", 3, { failed: true, turn: { questionId: "q2" } });
    const resposta = m("a", "assistant", 2, { turn: { questionId: "q", state: "completed" } });
    const page = async (raw: ReturnType<typeof m>[]) =>
      (
        await buildHistoryPage({ raw, pageSize: 10, before: null, nowMs: T0, loadTie: async () => [] })
      ).rows.map((r) => r.id);
    expect(await page([outra, resposta, falha, q])).toEqual(["q", "a", "f2"]);
    expect(await page([falha, q])).toEqual(["q", "f"]);
  });
});

describe("fim da síntese no rastro", () => {
  it("cada fim tem o seu motivo, e a chamada sem texto guarda como o provedor terminou", async () => {
    const { SYNTHESIS_REASON, TurnTrace: Trace } = await import("@/lib/assistant/turn-trace");
    expect(new Set(Object.values(SYNTHESIS_REASON)).size).toBe(4);
    const t = new Trace(() => 0);
    const call = { step: 4, final: true, ms: 2_007, ok: true, inputTokens: 8_417, outputTokens: 59 };
    t.modelCall({ ...call, emptyFinish: "other" });
    t.modelCall(call);
    const meta = t.toMeta("completed", { reason: SYNTHESIS_REASON.empty }) as { reason: string; modelCalls: object[] };
    expect(meta.reason).toBe("sintese_vazia");
    expect(meta.modelCalls[0]).toMatchObject({ emptyFinish: "other" });
    expect(meta.modelCalls[1]).not.toHaveProperty("emptyFinish");
  });
});
