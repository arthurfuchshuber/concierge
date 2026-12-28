/**
 * M7.5.99 (27/12/2026): o hóspede perguntou 0,9 s antes de a resposta à mensagem anterior ser gravada, e a resposta à
 * pergunta nova foi segurada como "já respondida". Montagem de produção: só são falsos o cliente do banco, o provedor do
 * modelo, o push e a rede.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "./helpers/montagem-real";
import { v6 } from "./helpers/b23-chain";

type Request = { messages: Array<{ role: string; content: unknown }> };
const edge = vi.hoisted(() => ({ client: null as unknown, answers: [] as Array<unknown>, requests: [] as unknown[] }));
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () => new Proxy({}, { get: (_t, k) => (edge.client as Record<PropertyKey, unknown>)[k] }),
}));
const isTurn = (r: unknown) => (r as Request).messages.some((m) => String(m.content).includes("<dossies"));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: unknown) => {
      edge.requests.push(r);
      const base = { kind: "ok", finishReason: "stop", usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 }, requestId: "r" };
      if (!isTurn(r)) return { ...base, text: '{"action":"none"}' };
      const next = edge.answers.length > 1 ? edge.answers.shift() : edge.answers[0];
      return { ...base, text: JSON.stringify(typeof next === "function" ? next() : next) };
    },
  }),
}));
vi.mock("@/lib/handoff.server", () => ({ getPropertyNotifiableUsers: async () => ["u1"], sendHandoffPush: async () => ({ sent: 1, failed: 0 }) }));

import { runAirbnbAiTurn } from "@/lib/channex-messages.server";
import { sendVerdict } from "@/lib/guest-ai/crossed-reply.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { completeGuideTurn } from "@/lib/guide-turn.server";
import { sentData } from "./helpers/turn-provider";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), A = id("e", 1), B = id("e", 2), SAID = id("9"), PROP = id("b"), OWNER = id("a"), RES = id("d");
const at = (s: string) => `2026-12-27T20:${s}Z`;
const B_AT = at("39:05.537");
const msg = (over: Row): Row => ({ conversation_id: CONV, channel: "airbnb", is_internal_note: false, delivery_status: "sent", ...over });
const guest = (mid: string, content: string, created_at: string) => msg({ id: mid, role: "user", sender_type: "guest", content, created_at });
const FIRST = "O café fica na *mesma* rua.\n\nÉ só virar à direita.";
/** A resposta à mensagem A, gravada 0,9 s depois de B, como sai no Airbnb. */
const crossed = (over: Row = {}) => msg({ id: SAID, role: "assistant", sender_type: "ai", content: "O café fica na mesma rua.\nÉ só virar à direita.", created_at: at("39:06.402"), ...over });
/** O turno que escreveu a resposta à mensagem A. */
const origin = (over: Row = {}): Row => ({ id: id("7"), conversation_id: CONV, trigger_message_id: A, suggested_text: FIRST, generation_started_at: at("38:40.737"), generation_finished_at: at("38:50.390"), created_at: at("38:40.737"), state: "superseded", ...over });

const world = (surface: "airbnb" | "guide" = "airbnb"): Tables => {
  const t: Tables = {
    properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkout_time: "11:00", address: "Rua Um, 60", lat: -25.5, lng: -54.5, published: true, slug: "um" }],
    property_listing_raw_data: [{ property_id: PROP, normalized: {} }],
    property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: surface === "airbnb" ? "airbnb:t1" : "aparelho1", guest_name: "Pessoa Teste", status: "ai", assigned_to: null, ai_paused: false, created_at: "2026-12-20T10:00:00Z", properties: { owner_id: OWNER } }],
    property_chat_messages: [guest(A, "Onde tem café?", at("38:35.454")), guest(B, "E que horas é a saída?", B_AT), crossed()],
    property_reservations: [{ id: RES, property_id: PROP, source: "channex", external_uid: "bk1", status: "confirmed", checkin_date: "2026-12-27", checkout_date: "2026-12-30", created_at: "2026-12-10T10:00:00Z", occupancy: { adults: 1, children: 0, infants: 0 } }],
    guest_ai_turns: [origin()],
  };
  if (surface === "guide") for (const m of t["property_chat_messages"]!) m["channel"] = "web";
  return t;
};
const ANSWER = "A saída é até as 11h.";
const REPLY = v6({ reply: ANSWER, groundedOn: ["ctx:checkout_oficial"] });

/** `reads` = quantas vezes a origem da fala foi procurada. */
const mount = (t: Tables, answers: unknown[] = [REPLY]) => {
  const db = assemblyDb(t, turnRpcs());
  const real = db.client as unknown as { from: (table: string) => { select: (c: string) => unknown } };
  let reads = 0;
  const client = new Proxy(real, {
    get: (o, k) => {
      if (k !== "from") return Reflect.get(o, k);
      return (table: string) => {
        const q = o.from(table);
        const select = q.select;
        q.select = (c: string) => {
          if (table === "guest_ai_turns" && String(c).includes("generation_finished_at")) reads += 1;
          return select(c);
        };
        return q;
      };
    },
  });
  Object.assign(edge, { client, answers, requests: [] });
  return { client, reads: () => reads, turns: () => (edge.requests as Request[]).filter(isTurn).map((r) => sentData(r.messages)) };
};
const airbnb = (client: unknown) =>
  runAirbnbAiTurn(client, { convId: CONV, threadId: "t1", guestName: "Pessoa Teste", guestContent: "E que horas é a saída?", propertyId: PROP, ownerId: OWNER, propertyName: "Studio Um", guestMessageId: B, guestCreatedAt: B_AT }, { longTurn: true });
const guide = async (client: unknown) => {
  const said: string[] = [];
  const ai = await requestGuestAiReply({ surface: "guide_chat", conversationId: CONV, messageId: B, expectedOwnerId: OWNER, longTurn: true });
  await completeGuideTurn(client, {
    ai, prop: { id: PROP, name: "Studio Um", owner_id: OWNER }, conversationId: CONV, trigger: { id: B, created_at: B_AT }, assigneeAtStart: null,
    guestName: "Pessoa Teste", guestMessage: "E que horas é a saída?", notifiedUserIds: [], deliver: async (x) => (said.push(x), true),
  });
  return said;
};
const said = (t: Tables) => t["property_chat_messages"]!.filter((m) => m["sender_type"] === "ai" && m["id"] !== SAID).map((m) => m["content"]);

beforeEach(() => {
  for (const [k, v] of Object.entries({ SUPABASE_URL: "http://banco.teste", SUPABASE_SERVICE_ROLE_KEY: "teste", GUEST_AI_AUTONOMOUS: "on" })) vi.stubEnv(k, v);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(at("39:10.700")) });
  for (const m of ["info", "log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("o hóspede pergunta enquanto a resposta anterior está saindo", () => {
  it("Airbnb: a resposta à pergunta nova sai, numa geração só e já sabendo da fala anterior", async () => {
    const t = world();
    const a = mount(t);
    await airbnb(a.client);
    expect(said(t)).toEqual([ANSWER]);
    expect(a.turns()).toHaveLength(1);
    expect(a.turns()[0]).toContain("virar à direita");
  });

  it("chat do guia: a mesma leitura", async () => {
    const a = mount(world("guide"));
    expect(await guide(a.client)).toEqual([ANSWER]);
  });

  it("sem fala cruzada, a origem nem é consultada", async () => {
    const t = world();
    t["property_chat_messages"]!.pop();
    const a = mount(t);
    await airbnb(a.client);
    expect([said(t), a.reads()]).toEqual([[ANSWER], 0]);
  });

  it("a fala chega durante a geração (não vista) ⇒ não sai, e a origem nem é consultada", async () => {
    const t = world();
    const late = t["property_chat_messages"]!.pop()!;
    const a = mount(t, [() => (t["property_chat_messages"]!.push(late), REPLY)]);
    await airbnb(a.client);
    expect([said(t), a.reads()]).toEqual([[], 0]);
  });

  it("só uma das tentativas viu a fala ⇒ não sai", async () => {
    const t = world();
    const late = t["property_chat_messages"]!.pop()!;
    const refused = v6({ reply: "A senha do wifi é 12345678.", groundedOn: ["ctx:inexistente"] });
    const a = mount(t, [() => (t["property_chat_messages"]!.push(late), refused), REPLY]);
    await airbnb(a.client);
    expect(a.turns()).toHaveLength(2);
    expect(a.turns()[1]).toContain("virar à direita");
    expect(said(t)).toEqual([]);
  });

  it.each([
    ["a equipe falou", (t: Tables) => t["property_chat_messages"]!.push(msg({ id: id("8"), role: "assistant", sender_type: "human", content: "Oi", created_at: at("39:20.000") }))],
    ["alguém assumiu", (t: Tables) => Object.assign(t["property_chat_conversations"]![0]!, { status: "assigned", assigned_to: "u1" })],
    ["o hóspede escreveu de novo", (t: Tables) => t["property_chat_messages"]!.push(guest(id("e", 3), "Outra coisa", at("39:20.000")))],
  ])("%s durante a geração ⇒ não sai, mesmo com fala cruzada", async (_n, change) => {
    const t = world();
    const a = mount(t, [() => (change(t), REPLY)]);
    await airbnb(a.client);
    expect(said(t)).toEqual([]);
  });
});

describe("prova da origem", () => {
  const verdict = (turns: Row[], rows: Row[] = [crossed()], seen: string[] = rows.map((r) => String(r["id"]))) => {
    const t: Tables = { guest_ai_turns: turns, property_chat_messages: rows };
    return sendVerdict(assemblyDb(t).client, CONV, {
      triggerId: B, triggerCreatedAt: B_AT, rowsAfter: rows as never, conversation: { status: "ai" }, pausedNow: false,
    }, seen);
  };
  const barred = { abort: true, reason: "newer_ai_message" };

  it("texto pronto antes de a mensagem existir ⇒ segue", async () => {
    expect(await verdict([origin()])).toEqual({ abort: false });
  });

  it.each([
    ["sem turno de origem", []],
    ["texto de outra fala", [origin({ suggested_text: "Outra coisa" })]],
    ["origem de outra conversa", [origin({ conversation_id: id("c", 2) })]],
    ["começou antes, foi refeito depois e respondeu à mensagem nova", [origin({ generation_finished_at: at("39:06.000") })]],
    ["sem hora de término", [origin({ generation_finished_at: null })]],
    ["resposta a esta mesma mensagem", [origin({ trigger_message_id: B })]],
    ["duas origens possíveis, uma delas posterior", [origin(), origin({ id: id("7", 2), generation_finished_at: at("39:06.000") })]],
  ])("%s ⇒ barra como hoje", async (_n, turns) => {
    expect(await verdict(turns as Row[])).toEqual(barred);
  });

  it("duas falas e só uma provada ⇒ barra; fala sem letra nem número não prova nada", async () => {
    expect(await verdict([origin()], [crossed(), crossed({ id: id("9", 2), content: "Combinado com a equipe" })])).toEqual(barred);
    expect(await verdict([origin({ suggested_text: "😊" })], [crossed({ content: "🙏" })])).toEqual(barred);
  });

  const others = (n: number) => Array.from({ length: n }, (_, i) => origin({ id: `outro-${i}`, suggested_text: `Outra ${i}`, created_at: at("45:00.000") }));

  it("conversa longa: sem conflito segue; conflito em geração antiga ⇒ barra; leitura cheia não prova nada", async () => {
    expect(await verdict([...others(40), origin()])).toEqual({ abort: false });
    const conflict = origin({ id: id("7", 2), generation_finished_at: at("39:06.000"), created_at: at("30:00.000") });
    expect(await verdict([...others(40), origin({ created_at: at("46:00.000") }), conflict])).toEqual(barred);
    expect(await verdict([...others(999), origin({ created_at: at("46:00.000") })])).toEqual(barred);
    expect(await verdict([...others(998), origin()])).toEqual({ abort: false });
  });

  it("uma fala vista e outra não ⇒ barra", async () => {
    expect(await verdict([origin(), origin({ id: id("7", 2), suggested_text: "Segunda" })], [crossed(), crossed({ id: id("9", 2), content: "Segunda" })], [SAID])).toEqual(barred);
  });

  it.each(["property_chat_messages", "guest_ai_turns"])("leitura de %s com erro, ou que lança ⇒ barra", async (broken) => {
    const input = { triggerId: B, triggerCreatedAt: B_AT, rowsAfter: [crossed()] as never, conversation: { status: "ai" }, pausedNow: false };
    const good = assemblyDb({ guest_ai_turns: [origin()], property_chat_messages: [crossed()] }).client as unknown as { from: (t: string) => unknown };
    const failing: Record<string, unknown> = new Proxy({}, { get: (_o, k) => (k === "then" ? (ok: (v: unknown) => void) => ok({ data: [origin(), crossed()], error: { message: "x" } }) : () => failing) });
    expect(await sendVerdict({ from: (t: string) => (t === broken ? failing : good.from(t)) }, CONV, input, [SAID])).toEqual(barred);
    expect(await sendVerdict({ from: () => { throw new Error("rede"); } }, CONV, input, [SAID])).toEqual(barred);
  });
});
