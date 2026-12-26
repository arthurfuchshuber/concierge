/** M7.5.58: a fala da equipe que a IA não conseguiu ler não se perde, não vira regra de palavra e não baixa duas vezes. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOST_REREAD_WAIT_MS, planRereads, type MilestoneEvent } from "../unread";

const MIN = 60_000;
const T0 = Date.parse("2026-11-14T17:00:00Z");
const h = vi.hoisted(() => ({
  mode: "live",
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  now: 0,
}));

/** Banco em memória com chave única em `id` (é ela que impede a tentativa repetida). */
function db() {
  return {
    from(name: string) {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let slice: [number, number] | null = null;
      const rows = () => {
        const all = (h.tables[name] ?? []).filter((r) => filters.every((f) => f(r)));
        return slice ? all.slice(slice[0], slice[1] + 1) : all;
      };
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        limit: () => q,
        range: (a: number, b: number) => ((slice = [a, b]), q),
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
        gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), q),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        insert: async (row: Record<string, unknown>) => {
          const t = (h.tables[name] ??= []);
          if (t.some((r) => r["id"] === row["id"])) return { error: { code: "23505" } };
          t.push({ ...row, created_at: new Date(h.now).toISOString() });
          return { error: null };
        },
        then: (res: (v: unknown) => unknown) => res({ data: rows(), error: null }),
      };
      return q;
    },
  };
}

const chatJson = vi.fn(async (..._: unknown[]): Promise<{ data: unknown }> => ({ data: null }));
const applyOpsAction = vi.fn(async (..._: unknown[]) => {
  h.tables["guest_arrival_status"]!.push({
    reservation_id: "r2",
    kind: "checkin",
    status: "done",
    done_at: "x",
  });
  return { ok: true, code: null };
});
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (n: string) => db().from(n) },
}));
vi.mock("@/lib/guest-ai/ops/executor.server", () => ({ opsMode: () => h.mode }));
vi.mock("@/lib/property-timezone", () => ({ propertyTimeZoneOrNull: () => "America/Sao_Paulo" }));
vi.mock("@/lib/guest-ai-ops-apply.server", () => ({ applyOpsAction }));
vi.mock("@/lib/llm/gateway.server", () => ({ chatJson }));

const TEXT = "Check-in confirmado, ela já está no apartamento.";
const READ = { data: { milestone: "checkin_done", confidence: 0.95 } };
const at = (min: number) => {
  h.now = T0 + min * MIN;
  vi.setSystemTime(h.now);
};
const events = () =>
  (h.tables["ai_system_events"] ?? []).map(
    (e) => `${String(e["event_type"]).replace("guest_ai.host_milestone_", "")}:${e["result"]}`,
  );
const speak = async () =>
  (await import("../host-milestone.server")).processHostMilestone({
    conversationId: "c1",
    hostText: TEXT,
    automated: false,
  });
const cron = async () => (await import("../unread.server")).runHostMilestoneRereads();

beforeEach(() => {
  vi.useFakeTimers();
  h.mode = "live";
  h.tables = {
    property_chat_conversations: [{ id: "c1", property_id: "p1", reservation_id: "r2" }],
    property_reservations: [
      {
        id: "r2",
        property_id: "p1",
        status: "confirmed",
        checkin_date: "2026-11-14",
        checkout_date: "2026-11-16",
      },
    ],
    properties: [{ id: "p1", owner_id: "dono", city: "São Paulo", country: "BR" }],
    guest_arrival_status: [],
    property_chat_messages: [
      {
        id: "m9",
        conversation_id: "c1",
        role: "assistant",
        sender_type: "human",
        content: TEXT,
        created_at: "2026-11-14T16:59:00Z",
      },
    ],
    ai_system_events: [],
  };
  chatJson.mockReset().mockResolvedValue({ data: null });
  applyOpsAction.mockClear();
  at(0);
});

describe("fala da equipe sem leitura", () => {
  it.each([
    [
      "resposta inválida duas vezes",
      () => chatJson.mockResolvedValue({ data: "sim" }),
      "reading_unavailable",
    ],
    ["provedor fora do ar", () => chatJson.mockRejectedValue(new Error("503")), "failed"],
  ])("%s: registra a mensagem, sem o texto, e não baixa por palavra", async (_, arrange, code) => {
    arrange();
    expect(await speak()).toBe(code);
    expect(applyOpsAction).not.toHaveBeenCalled();
    expect(h.tables["ai_system_events"]).toHaveLength(1);
    expect(h.tables["ai_system_events"]![0]).toMatchObject({
      event_type: "guest_ai.host_milestone_unread",
      entity_id: "m9",
      tenant_id: "dono",
      property_id: "p1",
      result: "pending",
      reason: code,
    });
    expect(JSON.stringify(h.tables["ai_system_events"])).not.toContain("apartamento");
  });

  it("a rotina relê a mesma mensagem, dá a baixa e encerra; rodar de novo não baixa outra vez", async () => {
    await speak();
    at(4);
    expect(await cron()).toEqual({ due: 0, read: 0, exhausted: 0 });
    at(5);
    chatJson.mockResolvedValue(READ);
    expect(await cron()).toEqual({ due: 1, read: 1, exhausted: 0 });
    expect(JSON.stringify(chatJson.mock.lastCall)).toContain(TEXT);
    expect(applyOpsAction).toHaveBeenCalledTimes(1);
    expect(events()).toEqual(["unread:pending", "reread:success", "read_closed:success"]);
    at(300);
    expect((await cron()).due).toBe(0);
    expect(applyOpsAction).toHaveBeenCalledTimes(1);
  });

  it("card já baixado por outra via: a releitura encerra sem baixar nem chamar a IA", async () => {
    await speak();
    h.tables["guest_arrival_status"]!.push(
      { reservation_id: "r2", kind: "checkin", status: "done", done_at: "x" },
      { reservation_id: "r2", kind: "checkout", status: "done", done_at: "x" },
    );
    chatJson.mockClear();
    at(6);
    await cron();
    expect(chatJson).not.toHaveBeenCalled();
    expect(applyOpsAction).not.toHaveBeenCalled();
    expect(h.tables["ai_system_events"]!.at(-1)).toMatchObject({
      result: "success",
      reason: "outside_window",
    });
  });

  it("dia que já passou: não baixa", async () => {
    await speak();
    at(6);
    h.tables["property_reservations"]![0]!["checkin_date"] = "2026-11-10";
    h.tables["property_reservations"]![0]!["checkout_date"] = "2026-11-12";
    chatJson.mockResolvedValue(READ);
    await cron();
    expect(applyOpsAction).not.toHaveBeenCalled();
  });

  it("esgota em quatro releituras: o card segue pendente e o evento mostra", async () => {
    await speak();
    for (let min = 5; min <= 1000; min += 5) {
      at(min);
      await cron();
    }
    expect(events()).toEqual([
      "unread:pending",
      "reread:success",
      "reread:success",
      "reread:success",
      "reread:success",
      "read_closed:failure",
    ]);
    expect(h.tables["ai_system_events"]!.at(-1)).toMatchObject({
      severity: "error",
      reason: "leitura_esgotada_card_pendente",
    });
    expect(h.tables["guest_arrival_status"]).toHaveLength(0);
  });

  const closedPair = (n: number) =>
    ["host_milestone_unread", "host_milestone_read_closed"].map((t) => ({
      id: `${t}-${n}`,
      event_type: `guest_ai.${t}`,
      entity_id: `outra-${n}`,
      conversation_id: "c1",
      created_at: new Date(T0 - 60 * MIN).toISOString(),
    }));

  it("mais de 500 eventos na janela: a pendência depois deles também é lida", async () => {
    h.tables["ai_system_events"] = Array.from({ length: 600 }, (_, i) => closedPair(i)).flat();
    await speak();
    at(5);
    chatJson.mockResolvedValue(READ);
    expect(await cron()).toEqual({ due: 1, read: 1, exhausted: 0 });
    expect(applyOpsAction).toHaveBeenCalledTimes(1);
  });

  it("três por rodada; as demais ficam para a seguinte", async () => {
    h.tables["ai_system_events"] = Array.from({ length: 5 }, (_, i) => ({
      ...closedPair(i)[0]!,
      entity_id: `m-${i}`,
    }));
    h.tables["property_chat_messages"] = Array.from({ length: 5 }, (_, i) => ({
      ...h.tables["property_chat_messages"]![0]!,
      id: `m-${i}`,
    }));
    chatJson.mockResolvedValue({ data: { milestone: "none", confidence: 0.9 } });
    expect(await cron()).toMatchObject({ due: 5, read: 3 });
    expect(await cron()).toMatchObject({ due: 2, read: 2 });
  });

  it("rotina parada por mais de um dia: não lê fora do prazo e fecha com falha, uma vez só", async () => {
    await speak();
    chatJson.mockClear().mockResolvedValue(READ);
    at(25 * 60);
    expect(await cron()).toEqual({ due: 0, read: 0, exhausted: 1 });
    expect(chatJson).not.toHaveBeenCalled();
    expect(h.tables["ai_system_events"]!.at(-1)).toMatchObject({
      result: "failure",
      reason: "prazo_vencido_card_pendente",
      entity_id: "m9",
    });
    expect(await cron()).toEqual({ due: 0, read: 0, exhausted: 0 });
  });

  it("queda no meio da última tentativa: também fecha com falha", async () => {
    await speak();
    for (const [i, min] of [5, 20, 80, 320].entries())
      h.tables["ai_system_events"]!.push({
        ...closedPair(i)[0]!,
        event_type: "guest_ai.host_milestone_reread",
        entity_id: "m9",
        created_at: new Date(T0 + min * MIN).toISOString(),
      });
    at(23 * 60);
    expect((await cron()).exhausted).toBe(0);
    at(24 * 60);
    expect((await cron()).exhausted).toBe(1);
  });

  it("duas execuções ao mesmo tempo: uma só lê", async () => {
    await speak();
    at(5);
    chatJson.mockClear().mockResolvedValue(READ);
    await Promise.all([cron(), cron()]);
    expect(applyOpsAction).toHaveBeenCalledTimes(1);
  });

  it("bastidores desligados: nada é relido", async () => {
    await speak();
    h.mode = "off";
    at(5);
    expect((await cron()).due).toBe(0);
  });

  it("leitura boa na hora não registra nada", async () => {
    chatJson.mockResolvedValue(READ);
    await speak();
    expect(events()).toEqual([]);
  });
});

describe("quando reler", () => {
  const ev = (event_type: string, min: number, entity_id = "m1"): MilestoneEvent => ({
    event_type,
    entity_id,
    conversation_id: "c",
    created_at: new Date(T0 + min * MIN).toISOString(),
  });
  const U = "guest_ai.host_milestone_unread";
  const R = "guest_ai.host_milestone_reread";
  it("a espera cresce e conta da última tentativa", () => {
    expect(HOST_REREAD_WAIT_MS.map((x) => x / MIN)).toEqual([5, 15, 60, 240]);
    const two = [ev(U, 0), ev(R, 5)];
    expect(planRereads(two, T0 + 19 * MIN)).toEqual([]);
    expect(planRereads(two, T0 + 20 * MIN)).toEqual([
      { messageId: "m1", conversationId: "c", attempt: 2, last: false },
    ]);
  });
  it("a mais antiga vem primeiro; releitura sem registro de origem é ignorada", () => {
    expect(
      planRereads([ev(U, 3, "b"), ev(U, 1, "a"), ev(R, 0, "x")], T0 + 60 * MIN).map(
        (p) => p.messageId,
      ),
    ).toEqual(["a", "b"]);
  });
});
