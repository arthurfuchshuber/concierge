import { beforeEach, describe, expect, it, vi } from "vitest";

const llm = vi.hoisted(() => ({
  out: null as unknown,
  asked: [] as Array<{ messages: Array<{ content: string }>; opts: unknown }>,
}));
vi.mock("@/lib/llm/gateway.server", () => ({
  chatJson: async (_k: string, messages: Array<{ content: string }>, opts: unknown) => {
    llm.asked.push({ messages, opts });
    if (llm.out instanceof Error) throw llm.out;
    return { data: llm.out };
  },
}));
import { eventIdOf } from "@/lib/audit/events.server";
import { airbnbTurnPayload, parseAirbnbTurnPayload } from "@/lib/channex-messages.server";
import { evaluateSendBarrier } from "@/lib/guest-ai/send-barrier";
import {
  FORGOTTEN_CHECK_EVENT,
  FORGOTTEN_MONTHLY,
  FORGOTTEN_READ_EVENT,
  forgottenEnabled,
  parseForgotten,
  planForgotten,
  readForgottenReserve,
  withinMonthlyCap,
} from "../forgotten-question.server";
import { runPostPauseSweep, sweepConfig, type SweepMessage } from "../post-pause-sweep.server";

const CFG = sweepConfig({});
const T0 = Date.parse("2026-12-27T14:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const msg = (
  id: string,
  who: "guest" | "human" | "ai" | "system",
  min: number,
  content = "",
  extra: Partial<SweepMessage> = {},
) => ({
  id,
  role: who === "guest" ? "user" : "assistant",
  sender_type: who,
  created_at: at(min),
  content,
  is_internal_note: false,
  ...extra,
});
const ASKED = [
  msg("a0", "ai", -30, "Bom dia!"),
  msg("g1", "guest", 0, "Tem roupa de cama? E que horas é a saída? A senha 7391 é a certa?"),
  msg("h1", "human", 1, "A saída é até as 11h."),
];

describe("quando a leitura cabe", () => {
  const plan = (list: SweepMessage[], min: number) => planForgotten(list, T0 + min * 60_000, CFG);
  it("a equipe falou por último, a espera acabou e o hóspede tinha escrito antes", () => {
    expect(plan(ASKED, 12)).toEqual({
      triggerId: "g1",
      triggerCreatedAt: at(0),
      pauseEndsAt: at(11),
      teamUntil: at(1),
      guestIds: ["g1"],
    });
    expect(plan([...ASKED, msg("s", "system", 2)], 12)?.triggerId).toBe("g1");
    expect(
      plan([...ASKED, msg("n", "human", 5, "", { is_internal_note: true })], 12)?.pauseEndsAt,
    ).toBe(at(11));
  });
  it.each([
    ["espera em curso", ASKED, 9],
    ["passou tempo demais", ASKED, 11 + CFG.maxAgeMs / 60_000 + 1],
    ["o hóspede falou por último (é da volta comum)", [...ASKED, msg("g2", "guest", 3)], 20],
    ["a IA falou por último", [...ASKED, msg("a", "ai", 3)], 20],
    ["a IA já tinha respondido o hóspede", [ASKED[1]!, msg("a", "ai", 0.5), ASKED[2]!], 12],
    ["a equipe escreveu sem o hóspede ter dito nada", [msg("h", "human", 1)], 12],
  ])("não cabe: %s", (_n, list, min) => expect(plan(list, min)).toBeNull());
  it("o bloco junta as mensagens do hóspede desde a última resposta da IA", () => {
    const p = plan(
      [
        msg("g0", "guest", -40),
        ASKED[0]!,
        ASKED[1]!,
        ASKED[2]!,
        msg("g2", "guest", 2),
        msg("h2", "human", 4),
      ],
      15,
    );
    expect(p).toMatchObject({ triggerId: "g2", guestIds: ["g1", "g2"], teamUntil: at(4) });
  });
});

it("a leitura só vale com trecho que o hóspede escreveu", () => {
  const said = ["Tem roupa de cama?"];
  expect(parseForgotten({ forgotten: true, quote: "roupa de cama" }, said)).toBe(true);
  expect(parseForgotten({ forgotten: false, quote: null }, said)).toBe(false);
  for (const bad of [
    null,
    "x",
    [],
    {},
    { forgotten: null },
    { forgotten: true },
    { forgotten: true, quote: "tem garagem" },
  ])
    expect(parseForgotten(bad, said)).toBeNull();
});

it("teto do mês: leituras e respostas contam em separado, e a conta cabe em US$ 1", () => {
  const n = (k: number, type: string, forgotten?: boolean) =>
    Array.from({ length: k }, () => ({ event_type: type, metadata: { forgotten } }));
  expect(
    withinMonthlyCap([
      ...n(FORGOTTEN_MONTHLY.reads - 1, FORGOTTEN_CHECK_EVENT),
      ...n(90, FORGOTTEN_READ_EVENT, false),
    ]),
  ).toBe(true);
  expect(withinMonthlyCap(n(FORGOTTEN_MONTHLY.reads, FORGOTTEN_CHECK_EVENT))).toBe(false);
  expect(withinMonthlyCap(n(FORGOTTEN_MONTHLY.turns, FORGOTTEN_READ_EVENT, true))).toBe(false);
  expect(FORGOTTEN_MONTHLY.reads * 0.0022 + FORGOTTEN_MONTHLY.turns * 0.1).toBeLessThanOrEqual(1);
  expect(forgottenEnabled({})).toBe(true);
  expect(forgottenEnabled({ GUEST_AI_FORGOTTEN_CHECK: " OFF " })).toBe(false);
});

// ── a varredura com banco de mentira que filtra de verdade ───────────────────────────────────────────────────
type Row = Record<string, unknown>;
function fakeDb(data: Record<string, Row[]>, broken: string[] = []) {
  const from = (table: string) => {
    const tests: Array<(r: Row) => boolean> = [];
    let sort: ((a: Row, b: Row) => number) | null = null;
    const run = () => {
      if (broken.includes(table) && tests.length === 2)
        return { data: [], error: { message: "fora" } }; // só a conta do mês
      const rows = (data[table] ?? []).filter((r) => tests.every((t) => t(r)));
      return { data: sort ? [...rows].sort(sort) : rows, error: null };
    };
    const q: Row = {};
    const where = (n: string, f: (r: Row, k: string, v: never) => boolean) =>
      (q[n] = (k: string, v: never) => (tests.push((r) => !(k in r) || f(r, k, v)), q));
    where("eq", (r, k, v) => r[k] === v);
    where("in", (r, k, v) => (v as unknown[]).includes(r[k]));
    where("gte", (r, k, v) => String(r[k]) >= String(v));
    for (const n of ["select", "like", "is", "limit", "update", "neq"]) q[n] = () => q;
    q["order"] = (k: string, o: { ascending: boolean }) => (
      (sort = (a, b) => (o.ascending ? 1 : -1) * String(a[k]).localeCompare(String(b[k]))),
      q
    );
    q["insert"] = async (r: Row) => {
      const rows = (data[table] ??= []);
      if (rows.some((x) => x["id"] === r["id"])) return { error: { code: "23505" } };
      rows.push({ created_at: new Date(clock).toISOString(), ...r });
      return { error: null };
    };
    q["maybeSingle"] = async () => ({ ...run(), data: run().data?.[0] ?? null });
    q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok);
    return q;
  };
  return { from, rpc: async () => ({ data: 1, error: null }) };
}
let clock = 0;
const world = (over: Record<string, Row[]> = {}): Record<string, Row[]> => ({
  property_chat_conversations: [
    {
      id: "c1",
      property_id: "p1",
      reservation_id: "r1",
      status: "ai",
      assigned_to: null,
      guest_name: "Pessoa",
      guest_session_id: "airbnb:t1",
      ai_paused: false,
      paused_until: null,
      last_message_at: at(1),
    },
  ],
  property_chat_messages: ASKED.map((m) => ({ conversation_id: "c1", ...m })),
  guest_ai_incidents: [{ conversation_id: "c1", status: "open", summary: "Chuveiro frio" }],
  guest_ai_human_decisions: [
    {
      conversation_id: "c1",
      status: "pending",
      options: [{ meta: { subject: "other", ask: "Tem berço?" } }],
    },
    {
      conversation_id: "c1",
      status: "answered",
      options: [{ meta: { subject: "other", ask: "Tem garagem?" } }],
    },
  ],
  property_reservations: [
    { id: "r1", status: "confirmed", checkin_date: "2026-12-27", checkout_date: "2026-12-30" },
  ],
  guest_arrival_status: [{ reservation_id: "r1", kind: "checkin", status: "done" }],
  properties: [
    {
      id: "p1",
      name: "Studio",
      owner_id: "o1",
      city: "Foz do Iguaçu",
      country: "Brasil",
      checkin_time: "15:00",
      checkout_time: "11:00",
    },
  ],
  property_listing_raw_data: [{ property_id: "p1", airbnb_ai_enabled: true }],
  ...over,
});
const sweep = async (
  data: Record<string, Row[]>,
  min: number,
  o: { env?: Record<string, string>; broken?: string[]; fails?: boolean } = {},
) => {
  clock = T0 + min * 60_000;
  const turns: Row[] = [];
  const runTurn = async (_d: unknown, t: unknown) => {
    if (o.fails) throw new Error("fora");
    turns.push(t as Row);
  };
  const r = await runPostPauseSweep({
    db: fakeDb(data, o.broken),
    now: () => clock,
    env: o.env ?? {},
    runTurn,
  });
  return { r, turns };
};
const events = (data: Record<string, Row[]>, type: string) =>
  (data["ai_system_events"] ?? []).filter((e) => e["event_type"] === type);

describe("a volta com pergunta esquecida", () => {
  beforeEach(() => {
    llm.asked = [];
    llm.out = { forgotten: true, quote: "Tem roupa de cama?" };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("achou ⇒ a IA recebe a vez uma vez só, com a reserva no turno", async () => {
    const d = world();
    const a = await sweep(d, 12);
    expect(a.turns).toMatchObject([
      {
        guestMessageId: "g1",
        convId: "c1",
        afterTeam: eventIdOf(FORGOTTEN_CHECK_EVENT, `g1:${at(11)}:1`),
      },
    ]);
    expect(events(d, FORGOTTEN_READ_EVENT)).toMatchObject([{ metadata: { forgotten: true } }]);
    expect(events(d, FORGOTTEN_CHECK_EVENT)[0]).toMatchObject({
      id: a.turns[0]!["afterTeam"],
      metadata: { team_until: at(1) },
    });
    expect((await sweep(d, 30)).turns).toEqual([]);
    expect(llm.asked).toHaveLength(1);
  });

  it("a leitura vê a conversa sem os códigos e o que já está com a equipe", async () => {
    await sweep(world(), 12);
    const text = llm.asked[0]!.messages.map((m) => m.content).join("\n");
    expect(text).toContain("EQUIPE (27/12/2026, 11:01): A saída é até as 11h.");
    expect(text).toContain("(não contam): Chuveiro frio; Tem berço?\n");
    expect(text).not.toContain("7391");
    expect(llm.asked[0]!.opts).toEqual({
      cost: { origin: "ops.host_milestone", conversationId: "c1" },
    });
  });

  it("a leitura sabe em que ponto da estadia a pessoa está; sem saber, não lê", async () => {
    const ask = async (over: Record<string, Row[]>, broken?: string[]) => {
      llm.asked = [];
      const { turns } = await sweep(world(over), 12, broken ? { broken } : {});
      return { turns, text: llm.asked[0]?.messages[1]!.content.split("\n")[1] };
    };
    expect((await ask({})).text).toBe(
      "Agora: 27/12/2026, 11:12. Reserva (confirmed): entrada em 2026-12-27 a partir das 15:00, já registrada; saída em 2026-12-30 até as 11:00.",
    );
    expect((await ask({ guest_arrival_status: [] })).text).not.toContain("já registrada");
    const inquiry = { ...world()["property_chat_conversations"]![0]!, reservation_id: null };
    expect((await ask({ property_chat_conversations: [inquiry] })).text).toBe(
      "Agora: 27/12/2026, 11:12. A pessoa ainda não tem reserva.",
    );
    expect(await ask({ property_reservations: [] })).toEqual({ turns: [], text: undefined });
  });

  it("cartão antigo chega pela pergunta gravada; sem conseguir ler os cartões, nenhum modelo é chamado", async () => {
    const card = {
      conversation_id: "c1",
      status: "pending",
      options: [],
      question_text: "Pode levar gato?",
    };
    llm.out = { forgotten: false, quote: null };
    expect((await sweep(world({ guest_ai_human_decisions: [card] }), 12)).turns).toEqual([]);
    expect(llm.asked[0]!.messages[1]!.content).toContain("Pode levar gato?");
    llm.asked = [];
    await sweep(world(), 12, { broken: ["guest_ai_human_decisions"] });
    expect(llm.asked).toEqual([]);
  });

  it("a hora é a do imóvel; sem fuso comprovado, nenhum modelo é chamado nem tentativa é gasta", async () => {
    const at = (over: Row) => world({ properties: [{ ...world()["properties"]![0]!, ...over }] });
    await sweep(at({ city: "Lisboa", country: "Portugal" }), 12);
    expect(llm.asked[0]!.messages[1]!.content).toContain("Agora: 27/12/2026, 14:12.");
    expect(llm.asked[0]!.messages[1]!.content).toContain("EQUIPE (27/12/2026, 14:01)");
    llm.asked = [];
    const d = at({ city: "Lugar Nenhum", country: null });
    expect((await sweep(d, 12)).turns).toEqual([]);
    expect(llm.asked).toEqual([]);
    expect(events(d, FORGOTTEN_CHECK_EVENT)).toEqual([]);
  });

  it("nada esquecido ⇒ registra e não volta a ler", async () => {
    llm.out = { forgotten: false, quote: null };
    const d = world();
    expect((await sweep(d, 12)).turns).toEqual([]);
    await sweep(d, 30);
    expect(llm.asked).toHaveLength(1);
    expect(events(d, FORGOTTEN_READ_EVENT)).toMatchObject([{ metadata: { forgotten: false } }]);
  });

  it.each([
    ["em dúvida", { forgotten: null }],
    ["fora do ar", new Error("fora")],
  ])("leitura %s ⇒ tenta de novo com recuo, até três vezes, e não fala", async (_n, out) => {
    llm.out = out;
    const d = world();
    const seen: number[] = [];
    for (const min of [12, 13, 18, 20, 30, 45]) {
      expect((await sweep(d, min)).turns).toEqual([]);
      seen.push(llm.asked.length);
    }
    expect(seen).toEqual([1, 1, 2, 2, 3, 3]);
    expect(events(d, FORGOTTEN_READ_EVENT)).toEqual([]);
  });

  it("o disparo falhou ⇒ a tentativa seguinte ainda dá a vez", async () => {
    const d = world();
    await sweep(d, 12, { fails: true });
    expect(events(d, FORGOTTEN_READ_EVENT)).toEqual([]);
    expect((await sweep(d, 18)).turns).toHaveLength(1);
  });

  it.each<[string, Record<string, Row[]>, { env?: Record<string, string>; broken?: string[] }]>([
    ["desligada", {}, { env: { GUEST_AI_FORGOTTEN_CHECK: "off" } }],
    [
      "IA desligada no anúncio",
      { property_listing_raw_data: [{ property_id: "p1", airbnb_ai_enabled: false }] },
      {},
    ],
    ["não deu para conferir o gasto do mês", {}, { broken: ["ai_system_events"] }],
    [
      "teto do mês",
      {
        ai_system_events: Array.from({ length: 7 }, (_, i) => ({
          id: `e${i}`,
          event_type: FORGOTTEN_READ_EVENT,
          metadata: { forgotten: true },
          created_at: at(-60),
        })),
      },
      {},
    ],
    [
      "conversa assumida por uma pessoa",
      {
        property_chat_conversations: [
          { ...world()["property_chat_conversations"]![0], status: "assigned", assigned_to: "u1" },
        ],
      },
      {},
    ],
  ])("nem lê: %s", async (_n, over, o) => {
    expect((await sweep(world(over), 12, o)).turns).toEqual([]);
    expect(llm.asked).toEqual([]);
  });

  it("três leituras mais recentes não adiam o hóspede que espera, e só duas cabem por execução", async () => {
    llm.out = { forgotten: null };
    const d = world();
    const base = d["property_chat_conversations"]![0]!;
    d["property_chat_conversations"] = ["c1", "c2", "c3", "c4"].map((id, i) => ({
      ...base,
      id,
      guest_session_id: `airbnb:${id}`,
      last_message_at: at(4 - i),
    }));
    d["property_chat_messages"] = ["c1", "c2", "c3", "c4"].flatMap((c) =>
      [...ASKED, ...(c === "c4" ? [msg("g2", "guest", 3, "Alguém?")] : [])].map((m) => ({
        ...m,
        conversation_id: c,
        id: `${c}-${m.id}`,
      })),
    );
    expect((await sweep(d, 12)).turns).toMatchObject([{ convId: "c4", guestMessageId: "c4-g2" }]);
    expect(llm.asked).toHaveLength(2);
  });

  it("gasto do mês passado não conta", async () => {
    const old = Array.from({ length: 7 }, (_, i) => ({
      id: `e${i}`,
      event_type: FORGOTTEN_READ_EVENT,
      metadata: { forgotten: true },
      created_at: "2026-11-30T10:00:00.000Z",
    }));
    expect((await sweep(world({ ai_system_events: old }), 12)).turns).toHaveLength(1);
  });
});

describe("a barreira", () => {
  const go = (rows: SweepMessage[], teamRepliesUntil: string | null) =>
    evaluateSendBarrier({
      triggerId: "g1",
      triggerCreatedAt: at(0),
      rowsAfter: rows,
      conversation: { status: "ai" },
      pausedNow: false,
      teamRepliesUntil,
    });
  it("só a fala da equipe já conhecida deixa de barrar", () => {
    expect(go([ASKED[2]!], null)).toEqual({ abort: true, reason: "human_message" });
    expect(go([ASKED[2]!], at(1))).toEqual({ abort: false });
    expect(go([ASKED[2]!, msg("h2", "human", 12)], at(1))).toEqual({
      abort: true,
      reason: "human_message",
    });
    expect(go([ASKED[2]!, msg("g2", "guest", 12)], at(1))).toEqual({
      abort: true,
      reason: "newer_guest_message",
    });
    expect(go([ASKED[2]!, msg("a2", "ai", 12)], at(1))).toEqual({
      abort: true,
      reason: "newer_ai_message",
    });
    expect(go([{ ...ASKED[2]!, created_at: null }], at(1))).toEqual({
      abort: true,
      reason: "human_message",
    });
  });

  it("a reserva vale só para a mesma mensagem e conversa, e por oito minutos", async () => {
    const reserve = (age: number, over: Row = {}) =>
      readForgottenReserve(
        fakeDb({
          ai_system_events: [
            {
              id: "r1",
              event_type: FORGOTTEN_CHECK_EVENT,
              conversation_id: "c1",
              entity_id: "g1",
              metadata: { team_until: at(1) },
              created_at: new Date(Date.now() - age * 60_000).toISOString(),
              ...over,
            },
          ],
        }),
        { reserveId: "r1", conversationId: "c1", messageId: "g1" },
      );
    expect(await reserve(7)).toBe(at(1));
    expect(await reserve(9)).toBeNull();
    expect(await reserve(-20 / 60)).toBe(at(1));
    expect(await reserve(-10)).toBeNull();
    for (const over of [
      { entity_id: "g2" },
      { conversation_id: "c2" },
      { event_type: "x" },
      { id: "r2" },
      { metadata: {} },
    ])
      expect(await reserve(1, over)).toBeNull();
  });

  it("a reserva atravessa o disparo e só entra como id", () => {
    const u = "a0000000-0000-4000-8000-000000000001";
    const turn = {
      convId: u,
      threadId: "t",
      guestName: "P",
      guestContent: "x",
      propertyId: u,
      ownerId: u,
      propertyName: "S",
      guestMessageId: u,
      guestCreatedAt: at(0),
      afterTeam: u,
    } as never;
    const sent = airbnbTurnPayload(turn);
    expect(parseAirbnbTurnPayload(sent)).toMatchObject({ afterTeam: u });
    expect(parseAirbnbTurnPayload({ ...sent, afterTeam: "x" })).toBeNull();
  });
});
