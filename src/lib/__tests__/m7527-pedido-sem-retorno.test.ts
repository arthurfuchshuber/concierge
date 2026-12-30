import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifyLastReply,
  countUnansweredHandoffs,
  HANDOFF_UNANSWERED_EVENT,
  unansweredEventId,
} from "@/lib/handoff-unanswered-count.server";
import { runHandoffWatchdog, type WatchdogRow } from "@/lib/handoff-watchdog.server";

const NOW = Date.parse("2026-12-26T20:00:00Z");
const ago = (m: number) => new Date(NOW - m * 60_000).toISOString();
const REPLY = "Vou confirmar com a equipe e já te retorno.";
const conv = (minAgo: number, over: Partial<WatchdogRow> = {}): WatchdogRow => ({
  id: "c1",
  property_id: "p1",
  status: "needs_human",
  handoff_at: ago(minAgo),
  handoff_reason: "Vaga",
  guest_name: "Ana",
  handoff_reminded_at: null,
  handoff_escalated_at: null,
  ...over,
});

type Row = Record<string, unknown>;
/** Banco em memória que aplica os filtros de verdade e guarda toda escrita. */
function memoryDb(tables: Record<string, Row[]>, broken: string[] = []) {
  const writes: Array<{ table: string; op: string; row: Row }> = [];
  const db = {
    from: (table: string) => {
      const tests: Array<(r: Row) => boolean> = [];
      let sort: { col: string; asc: boolean } | null = null;
      let max = Infinity;
      const at = (v: unknown) =>
        (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : v) as number;
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
        in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
        not: (c: string) => (tests.push((r) => r[c] != null), q),
        lte: (c: string, v: unknown) => (tests.push((r) => r[c] != null && at(r[c]) <= at(v)), q),
        gte: (c: string, v: unknown) => (tests.push((r) => r[c] != null && at(r[c]) >= at(v)), q),
        order: (col: string, o: { ascending: boolean }) => ((sort = { col, asc: o.ascending }), q),
        limit: (n: number) => ((max = n), q),
        insert: async (row: Row) => {
          writes.push({ table, op: "insert", row });
          (tables[table] ??= []).push(row);
          return { error: null };
        },
        update: (row: Row) => ({
          eq: async () => (writes.push({ table, op: "update", row }), { error: null }),
        }),
        then: (res: (v: unknown) => unknown) => {
          if (broken.includes(table)) return res({ data: [], error: { message: "falhou" } });
          const rows = (tables[table] ?? []).filter((r) => tests.every((t) => t(r)));
          const s = sort;
          if (s) rows.sort((a, b) => (at(a[s.col]) - at(b[s.col])) * (s.asc ? 1 : -1));
          return res({ data: rows.slice(0, max), error: null });
        },
      };
      return q;
    },
  };
  return {
    db,
    writes,
    events: () => writes.filter((w) => w.table === "ai_system_events").map((w) => w.row),
  };
}

const base = (handoffMin: number): Record<string, Row[]> => ({
  property_chat_conversations: [conv(handoffMin) as unknown as Row],
  property_chat_messages: [
    {
      id: "g0",
      conversation_id: "c1",
      role: "user",
      sender_type: "guest",
      content: "Oi",
      is_internal_note: false,
      created_at: ago(handoffMin + 60),
    },
    {
      id: "g1",
      conversation_id: "c1",
      role: "user",
      sender_type: "guest",
      content: "SEGREDO DO HOSPEDE",
      is_internal_note: false,
      created_at: ago(handoffMin + 1),
    },
    {
      id: "a1",
      conversation_id: "c1",
      role: "assistant",
      sender_type: "ai",
      content: REPLY,
      is_internal_note: false,
      created_at: ago(handoffMin),
    },
  ],
  guest_ai_turns: [
    {
      id: "t0",
      trigger_message_id: "g0",
      created_at: ago(handoffMin + 60),
      handoff_needed: false,
      suggested_text: "Olá",
    },
    {
      id: "t1",
      trigger_message_id: "g1",
      created_at: ago(handoffMin + 1),
      handoff_needed: true,
      suggested_text: REPLY,
    },
  ],
  guest_ai_human_decisions: [],
  properties: [{ id: "p1", owner_id: "dono" }],
  ai_system_events: [],
});
const run = async (tables: Record<string, Row[]>, broken: string[] = [], nowMs = NOW) => {
  const m = memoryDb(tables, broken);
  const push = vi.fn(async () => {});
  const result = await runHandoffWatchdog({ db: m.db, now: () => nowMs, env: {}, push });
  return { ...m, push, result };
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("M7.5.27 etapa 2 · pedido à equipe sem retorno", () => {
  it("decisão: só o turno que pediu a equipe, sem decisão humana, conta", () => {
    const t = { id: "t", created_at: ago(1), handoff_needed: true, suggested_text: null };
    expect(classifyLastReply(t, false)).toBe("handoff_requested");
    expect(classifyLastReply(t, true)).toBeNull();
    expect(classifyLastReply({ ...t, handoff_needed: false }, false)).toBeNull();
    expect(classifyLastReply(null, false)).toBe("turn_missing");
  });

  it("conta e avisa uma vez, sem marcar a conversa e sem mudar o retorno do vigia", async () => {
    const r = await run(base(12));
    expect(r.push).toHaveBeenCalledTimes(1);
    expect(r.push).toHaveBeenCalledWith(r.db, {
      propertyId: "p1",
      conversationId: "c1",
      guestName: "Ana",
      reason: "Pedido à equipe sem retorno há mais de 10 min. Vaga",
      urgency: "high",
    });
    expect(r.result).toEqual({ checked: 1, reminded: 0, escalated: 0 });
    expect(r.writes.map((w) => `${w.op}:${w.table}`)).toEqual(["insert:ai_system_events"]);
    expect(r.events()[0]).toMatchObject({
      event_type: HANDOFF_UNANSWERED_EVENT,
      tenant_id: "dono",
      conversation_id: "c1",
      property_id: "p1",
      entity_id: "a1",
      correlation_id: "t1",
      metadata: {
        stage: "remind",
        outcome: "handoff_requested",
        waited_min: 12,
        own_turn_text: true,
      },
    });
  });

  it("o evento não leva texto nem nome", async () => {
    const saved = JSON.stringify((await run(base(12))).events());
    for (const text of ["SEGREDO", REPLY, "Ana", "Vaga"]) expect(saved).not.toContain(text);
  });

  it("mesmos prazos do vigia: nada antes de 10 min; um registro por prazo, sem repetir", async () => {
    expect((await run(base(5))).events()).toEqual([]);
    const tables = base(12);
    await run(tables);
    expect((await run(tables, [], NOW + 5 * 60_000)).events()).toEqual([]);
    expect((await run(tables, [], NOW + 20 * 60_000)).events()).toMatchObject([
      { metadata: { stage: "escalate", waited_min: 32 } },
    ]);
    expect((await run(tables, [], NOW + 25 * 60_000)).events()).toEqual([]);
    expect(tables["ai_system_events"]).toHaveLength(2);
  });

  it("prazo em que a equipe já foi avisada neste encaminhamento não conta", async () => {
    const tables = base(20);
    tables["property_chat_conversations"] = [
      conv(20, { handoff_reminded_at: ago(8) }) as unknown as Row,
    ];
    expect((await run(tables)).events()).toEqual([]);
  });

  it("outro encaminhamento da mesma conversa conta de novo", () => {
    expect(unansweredEventId(conv(12), "remind")).not.toBe(unansweredEventId(conv(50), "remind"));
    expect(unansweredEventId(conv(12), "remind")).toBe(
      unansweredEventId(conv(12, { handoff_at: ago(12).replace("Z", "+00:00") }), "remind"),
    );
  });

  it("não conta quando a última fala é de uma pessoa ou mensagem automática", async () => {
    for (const sender of ["human", "system"]) {
      const tables = base(12);
      tables["property_chat_messages"]!.push({
        id: "x",
        conversation_id: "c1",
        role: "assistant",
        sender_type: sender,
        content: "x",
        is_internal_note: false,
        created_at: ago(2),
      });
      expect((await run(tables)).events()).toEqual([]);
    }
  });

  it("nota interna não encobre o pedido", async () => {
    const tables = base(12);
    tables["property_chat_messages"]!.push({
      id: "n",
      conversation_id: "c1",
      role: "assistant",
      sender_type: "human",
      content: "nota",
      is_internal_note: true,
      created_at: ago(2),
    });
    expect((await run(tables)).events()).toHaveLength(1);
  });

  it("vale o turno da própria última fala, não um pedido de equipe anterior", async () => {
    const tables = base(12);
    tables["property_chat_messages"]!.push(
      {
        id: "g2",
        conversation_id: "c1",
        role: "user",
        sender_type: "guest",
        content: "Qual o wifi?",
        is_internal_note: false,
        created_at: ago(4),
      },
      {
        id: "a2",
        conversation_id: "c1",
        role: "assistant",
        sender_type: "ai",
        content: "É este",
        is_internal_note: false,
        created_at: ago(3),
      },
    );
    tables["guest_ai_turns"]!.push({
      id: "t2",
      trigger_message_id: "g2",
      created_at: ago(4),
      handoff_needed: false,
      suggested_text: "É este",
    });
    expect((await run(tables)).events()).toEqual([]);
  });

  it("decisão humana depois do turno encerra o pedido; decisão antiga ou pendente, não", async () => {
    const decided = async (decided_at: string | null) => {
      const tables = base(12);
      tables["guest_ai_human_decisions"] = [{ id: "d", conversation_id: "c1", decided_at }];
      return (await run(tables)).events().length;
    };
    expect(await decided(ago(5))).toBe(0);
    expect(await decided(ago(300))).toBe(1);
    expect(await decided(null)).toBe(1);
  });

  it("sem turno: mantém o de hoje e fica registrado à parte", async () => {
    const tables = base(12);
    tables["guest_ai_turns"] = [];
    const r = await run(tables);
    expect(r.push).not.toHaveBeenCalled();
    expect(r.events()).toMatchObject([
      { correlation_id: null, metadata: { outcome: "turn_missing", own_turn_text: null } },
    ]);
    expect((await run(tables)).events()).toEqual([]);
  });

  it("um só registro por prazo quando o turno aparece ou some depois do primeiro", async () => {
    const late = base(12);
    const turns = late["guest_ai_turns"]!;
    late["guest_ai_turns"] = [];
    await run(late);
    late["guest_ai_turns"] = turns;
    expect((await run(late)).events()).toEqual([]);
    expect(late["ai_system_events"]).toMatchObject([{ metadata: { outcome: "turn_missing" } }]);

    const gone = base(12);
    await run(gone);
    gone["guest_ai_turns"] = [];
    expect((await run(gone)).events()).toEqual([]);
    expect(gone["ai_system_events"]).toMatchObject([
      { metadata: { outcome: "handoff_requested" } },
    ]);
  });

  it("falha em qualquer leitura não conta, não avisa e vai ao log", async () => {
    for (const t of [
      "ai_system_events",
      "guest_ai_turns",
      "guest_ai_human_decisions",
      "properties",
    ]) {
      const r = await run(base(12), [t]);
      expect(r.events(), t).toEqual([]);
      expect(r.push).not.toHaveBeenCalled();
      expect(r.result).toEqual({ checked: 1, reminded: 0, escalated: 0 });
    }
    expect(console.error).toHaveBeenCalledWith(
      "[handoff-watchdog] contagem de pedido à equipe sem retorno incompleta",
      1,
    );
  });

  it("recusa do banco ao gravar vai ao log e não interrompe as demais", async () => {
    const { db } = memoryDb(base(12));
    const record = vi.fn(async () => "failed" as const);
    const notify = vi.fn(async () => {});
    await countUnansweredHandoffs(
      db,
      [
        { row: conv(12), stage: "remind" },
        { row: conv(12), stage: "remind" },
      ],
      NOW,
      notify,
      record,
    );
    expect(notify).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalledWith(
      "[handoff-watchdog] contagem de pedido à equipe sem retorno incompleta",
      2,
    );
  });

  it("avisa de novo aos 30 min, sem repetir entre um prazo e outro", async () => {
    const tables = base(12);
    expect((await run(tables)).push).toHaveBeenCalledTimes(1);
    expect((await run(tables, [], NOW + 5 * 60_000)).push).not.toHaveBeenCalled();
    const late = await run(tables, [], NOW + 20 * 60_000);
    expect(late.push).toHaveBeenCalledWith(
      late.db,
      expect.objectContaining({ reason: "Pedido à equipe sem retorno há mais de 30 min (escalonamento). Vaga" }),
    );
    expect((await run(tables, [], NOW + 25 * 60_000)).push).not.toHaveBeenCalled();
  });

  it("quem perde a vez de gravar não avisa", async () => {
    const notify = vi.fn(async () => {});
    const { db } = memoryDb(base(12));
    await countUnansweredHandoffs(db, [{ row: conv(12), stage: "remind" }], NOW, notify, async () => "exists");
    expect(notify).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("sem o turno que prove o pedido, só conta", async () => {
    const tables = base(12);
    tables["guest_ai_turns"] = [];
    const r = await run(tables);
    expect(r.events()).toMatchObject([{ metadata: { outcome: "turn_missing" } }]);
    expect(r.push).not.toHaveBeenCalled();
  });

  it("equipe já falou depois do pedido: nem conta nem avisa", async () => {
    const tables = base(12);
    tables["property_chat_messages"]!.push({
      id: "h1", conversation_id: "c1", role: "assistant", sender_type: "human", content: "Já vi",
      is_internal_note: false, created_at: ago(12.5),
    });
    const r = await run(tables);
    expect(r.events()).toEqual([]);
    expect(r.push).not.toHaveBeenCalled();
  });

  it("aviso que falha vai ao log e não derruba o vigia", async () => {
    const m = memoryDb(base(12));
    const result = await runHandoffWatchdog({
      db: m.db, now: () => NOW, env: {},
      push: vi.fn(async () => {
        throw new Error("fora");
      }),
    });
    expect(result).toEqual({ checked: 1, reminded: 0, escalated: 0 });
    expect(console.error).toHaveBeenCalledWith("[handoff-watchdog] aviso de pedido sem retorno falhou", 1);
  });

  it("hóspede sem resposta segue avisado como hoje, e não entra na contagem", async () => {
    const tables = base(12);
    tables["property_chat_messages"] = tables["property_chat_messages"]!.slice(0, 2);
    const r = await run(tables);
    expect(r.push).toHaveBeenCalledTimes(1);
    expect(r.result).toEqual({ checked: 1, reminded: 1, escalated: 0 });
    expect(r.events()).toEqual([]);
  });
});
