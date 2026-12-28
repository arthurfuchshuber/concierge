/**
 * M7.5.86 (27/12/2026): o Airbnb aceitou a alteração enquanto a IA escrevia, e ela disse que o pedido seguia em análise.
 * Montagem de produção: só são falsos o cliente do banco, o provedor do modelo, o push e a rede.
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
vi.mock("@/lib/booking-notifications.server", () => ({ notifyBookingEvent: async () => undefined, conversationOfThread: async () => null, requestAlreadyAccepted: async () => false }));
vi.mock("@/lib/channex-mapping.server", () => ({ syncPilotAvailability: async () => undefined }));
vi.mock("@/lib/stay-dedup.server", () => ({ reconcileIcalForProperty: async () => undefined }));

import { runAirbnbAiTurn } from "@/lib/channex-messages.server";
import { proposalApplied } from "@/lib/channex-platform-events";
import { applyAlterationRequest } from "@/lib/channex-platform-events.server";
import { puxarFeedReservas } from "@/lib/channex-webhook.server";
import { PLATFORM_CHANGE_REASON } from "@/lib/guest-ai-incidents/contracts";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { sentData } from "./helpers/turn-provider";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), MSG = id("e"), PROP = id("b"), OWNER = id("a"), RES = id("d"), ROOM = id("f");
const NOW = "2026-12-27T21:00:00.000Z";
const BMS = { booking_id: "bk1", arrival_date: "2026-12-27", departure_date: "2026-12-30", occ_adults: 2, occ_children: 1, occ_infants: 0, raw_message: { reservation: { initiated_by: "guest" } } };
const raw = (entity: string, channexId: string, seen: string, payload: Row): Row => ({ id: channexId, entity_type: entity, channex_id: channexId, first_seen_at: seen, payload: { payload } });
const REQUEST = raw("webhook:alteration_request", "al1", "2026-12-27T20:58:30.000Z", { id: "al1", resolved: false, bms: BMS });
const system = (n: number, content: string, at: string): Row => ({ id: id("9", n), conversation_id: CONV, role: "assistant", sender_type: "system", channel: "airbnb", content, is_internal_note: false, created_at: at });

const world = (over: Tables = {}, conv: Row = {}): Tables => ({
  properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkout_time: "11:00", address: "Rua Um, 60", lat: -25.5, lng: -54.5, published: true, slug: "um" }],
  property_listing_raw_data: [{ property_id: PROP, channex_room_type_id: ROOM, normalized: {} }],
  property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: "airbnb:t1", guest_name: "Pessoa Teste", status: "needs_human", assigned_to: null, handoff_reason: PLATFORM_CHANGE_REASON, handoff_urgency: "normal", handoff_at: "2026-12-27T20:58:30Z", ai_paused: false, created_at: "2026-12-20T10:00:00Z", properties: { owner_id: OWNER }, ...conv }],
  property_chat_messages: [
    system(1, "Pedido de alteração da reserva enviado pelo Airbnb, em análise por nossa equipe interna na plataforma: hóspedes 1 → 3.", "2026-12-27T20:58:31.000Z"),
    { id: MSG, conversation_id: CONV, role: "user", sender_type: "guest", channel: "airbnb", content: "Feito", is_internal_note: false, created_at: "2026-12-27T20:59:00.000Z" },
  ],
  property_reservations: [{ id: RES, property_id: PROP, source: "channex", external_uid: "bk1", status: "confirmed", checkin_date: "2026-12-27", checkout_date: "2026-12-30", created_at: "2026-12-10T10:00:00Z", occupancy: { adults: 1, children: 0, infants: 0 } }],
  channex_raw_records: [REQUEST],
  ...over,
});
/** O aceite chegando: revisão bruta, reserva atualizada e o registro na conversa. */
const accept = (t: Tables) => {
  t["channex_raw_records"]!.push(raw("webhook:booking_modification", "rv1", "2026-12-27T20:59:20.000Z", { booking_id: "bk1" }));
  t["property_reservations"]![0]!["occupancy"] = { adults: 2, children: 1, infants: 0 };
  t["property_chat_messages"]!.push(system(2, "Reserva alterada na plataforma: hóspedes de 1 para 3.", "2026-12-27T20:59:21.000Z"));
};
const STALE = v6({ reply: "Seu pedido ainda está em análise pela equipe.", groundedOn: ["ctx:checkout_oficial"] });
const FRESH = v6({ reply: "Tudo certo, a reserva já está para 3 hóspedes.", groundedOn: ["ctx:checkout_oficial"] });

const mount = (t: Tables, answers: unknown[], rpcs: Parameters<typeof turnRpcs>[0] = {}) => {
  const db = assemblyDb(t, turnRpcs({ guest_ai_release_unsent_turn: () => 1, ...rpcs }));
  Object.assign(edge, { client: db.client, answers, requests: [] });
  return { db, turns: () => (edge.requests as Request[]).filter(isTurn).map((r) => sentData(r.messages)) };
};
const reply = () => requestGuestAiReply({ surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER, longTurn: true });
const channel = async (client: unknown) => {
  await runAirbnbAiTurn(client, { convId: CONV, threadId: "t1", guestName: "Pessoa Teste", guestContent: "Feito", propertyId: PROP, ownerId: OWNER, propertyName: "Studio Um", guestMessageId: MSG, guestCreatedAt: "2026-12-27T20:59:00.000Z" }, { longTurn: true });
};
const said = (t: Tables) => t["property_chat_messages"]!.filter((m) => m["sender_type"] === "ai").map((m) => m["content"]);

beforeEach(() => {
  for (const [k, v] of Object.entries({ SUPABASE_URL: "http://banco.teste", SUPABASE_SERVICE_ROLE_KEY: "teste", GUEST_AI_AUTONOMOUS: "on", GUEST_AI_OPS_MODE: "live", GUEST_AI_STAY_CLAIMS: "on" })) vi.stubEnv(k, v);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  for (const m of ["info", "log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a reserva muda enquanto a IA escreve", () => {
  it("o aceite chega durante a geração ⇒ a IA relê e responde com o fato novo", async () => {
    const t = world();
    const a = mount(t, [() => (accept(t), STALE), FRESH]);
    expect((await reply())?.reply).toBe("Tudo certo, a reserva já está para 3 hóspedes.");
    const [before, after] = a.turns();
    expect(before).not.toContain("alteracao_aplicada");
    expect(after).toContain("alteracao_aplicada");
    expect(after).toContain("os hospedes atuais da reserva ja sao os do pedido");
    expect(after).toContain("hóspedes de 1 para 3");
    expect(JSON.stringify(a.db.calls.filter((c) => c.fn === "guest_ai_record_trace"))).toContain("fato_novo:relido");
  });

  it("o próprio pedido chega durante a geração ⇒ a IA também relê", async () => {
    const t = world({ channex_raw_records: [] });
    const a = mount(t, [() => (t["channex_raw_records"]!.push(REQUEST), STALE), FRESH]);
    await reply();
    expect(a.turns()).toHaveLength(2);
    expect(a.turns()[1]).toContain('"al');
  });

  it("nada mudou, ou só outra coisa do sistema entrou ⇒ uma chamada só", async () => {
    const t = world();
    const a = mount(t, [() => (t["property_chat_messages"]!.push(system(3, "Lembrete de check-in.", "2026-12-27T20:59:20.000Z")), STALE)]);
    expect((await reply())?.reply).toBe("Seu pedido ainda está em análise pela equipe.");
    expect(a.turns()).toHaveLength(1);
  });

  it("muda de novo na releitura ⇒ não entra em ciclo", async () => {
    const t = world();
    const a = mount(t, [() => (accept(t), STALE), () => ((t["property_reservations"]![0]!["checkout_date"] = "2026-12-31"), FRESH)]);
    expect((await reply())?.reply).toContain("3 hóspedes");
    expect(a.turns()).toHaveLength(2);
  });
});

describe("a reserva muda entre a resposta pronta e o envio", () => {
  it("a resposta vencida não sai: é descartada e refeita uma vez", async () => {
    const t = world();
    let done = false;
    const a = mount(t, [STALE, FRESH], { guest_ai_store_turn: () => (done || (accept(t), (done = true)), { result: "stored" }) });
    await channel(a.db.client);
    expect(said(t)).toEqual(["Tudo certo, a reserva já está para 3 hóspedes."]);
    expect(a.db.calls.filter((c) => c.fn === "guest_ai_release_unsent_turn")).toHaveLength(1);
  });

  it("não deu para descartar ⇒ o hóspede não fica sem resposta", async () => {
    const t = world();
    const a = mount(t, [STALE], { guest_ai_store_turn: () => (accept(t), { result: "stored" }), guest_ai_release_unsent_turn: () => 0 });
    await channel(a.db.client);
    expect(said(t)).toHaveLength(1);
  });

  it("a primeira resposta já deixou efeito (marco gravado ou pergunta à equipe) ⇒ não refaz, e nada fica em dobro", async () => {
    const milestone = v6({ reply: "Que bom, aproveitem!", groundedOn: [], intents: ["arrival_confirmation"], hospitalityMilestone: { kind: "checkin_confirmed", evidence: ["hist:guest:h2"] }, milestoneQuote: "Já entramos no apartamento" });
    const question = v6({ reply: "Vou confirmar com a equipe e já te digo.", groundedOn: [], formalChangeRequests: ["late_checkout"], intents: ["formal_change_request"], handoff: { needed: true, question: "Hóspede pede sair às 14h", urgency: "normal" } });
    for (const [first, effect] of [[milestone, "guest_ai_ops_claim"], [question, "guest_ai_decision_open"]] as const) {
      const t = world();
      t["property_chat_messages"]!.at(-1)!["content"] = first === milestone ? "Já entramos no apartamento, tudo certo" : "Posso sair às 14h na quarta?";
      const a = mount(t, [first, FRESH], { guest_ai_store_turn: () => (accept(t), { result: "stored" }), guest_ai_decision_open: () => ({ result: "opened", id: "q1" }) });
      await channel(a.db.client);
      expect(a.db.calls.filter((c) => c.fn === effect)).toHaveLength(1);
      expect(a.db.calls.filter((c) => c.fn === "guest_ai_release_unsent_turn")).toHaveLength(0);
      expect(said(t)).toHaveLength(1);
    }
  });

  it("nada mudou ⇒ envia sem gerar de novo", async () => {
    const t = world();
    const a = mount(t, [FRESH]);
    await channel(a.db.client);
    expect([said(t).length, a.turns().length]).toEqual([1, 1]);
  });
});

describe("a fila depois do desfecho do pedido", () => {
  const revision = (over: Row = {}) => ({
    data: [{ id: "rv1", type: "booking_revision", attributes: { booking_id: "bk1", status: "modified", arrival_date: "2026-12-27", departure_date: "2026-12-30", ota_reservation_code: "COD1", property_id: "ch1", occupancy: { adults: 2, children: 1, infants: 0 }, rooms: [{ room_type_id: ROOM }], customer: { name: "Pessoa" }, ...over } }],
  });
  const arrives = async (t: Tables, over: Row = {}) => {
    mount(t, []);
    vi.stubEnv("CHANNEX_API_KEY", "teste");
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(String(u).includes("/feed") ? revision(over) : {}), { status: 200 })));
    await puxarFeedReservas();
    return t["property_chat_conversations"]![0]!;
  };

  it("a reserva ficou como o pedido propôs ⇒ a conversa volta à IA", async () => {
    const t = world();
    expect(await arrives(t)).toMatchObject({ status: "ai", handoff_reason: null });
    expect(t["property_chat_messages"]!.at(-1)).toMatchObject({ content: "Reserva alterada na plataforma: hóspedes de 1 para 3." });
  });

  it("mudou, mas não para o que foi pedido ⇒ fica com a equipe", async () => {
    expect(await arrives(world(), { occupancy: { adults: 2, children: 0, infants: 0 } })).toMatchObject({ status: "needs_human" });
  });

  it("outro motivo junto, ou alguém assumiu ⇒ fica", async () => {
    expect(await arrives(world({}, { handoff_reason: `Cofre vazio. ${PLATFORM_CHANGE_REASON}` }))).toMatchObject({ status: "needs_human" });
    expect(await arrives(world({}, { status: "assigned", assigned_to: OWNER }))).toMatchObject({ status: "assigned", assigned_to: OWNER });
  });

  it("ocorrência aberta da estadia ⇒ fica", async () => {
    const open = { id: id("7"), property_id: PROP, conversation_id: CONV, reservation_id: RES, status: "open", summary: "Chuveiro sem água", severity: "high", category: "water", opened_at: "2026-12-27T20:00:00Z", opened_message_id: MSG };
    expect(await arrives(world({ guest_ai_incidents: [open] }))).toMatchObject({ status: "needs_human" });
  });

  it("o Airbnb avisa que o pedido foi resolvido ⇒ a conversa volta à IA", async () => {
    const t = world();
    await applyAlterationRequest(mount(t, []).db.client, { payload: { id: "al1", resolved: true, bms: BMS } });
    expect(t["property_chat_conversations"]![0]).toMatchObject({ status: "ai", handoff_reason: null });
  });

  it("resolvido de um pedido antigo não tira da equipe o pedido mais novo; na dúvida, fica", async () => {
    const newer = raw("webhook:alteration_request", "ev2", "2026-12-27T20:58:50.000Z", { id: "al2", resolved: false, bms: BMS });
    const done = raw("webhook:alteration_request", "ev3", "2026-12-27T20:59:10.000Z", { id: "al1", resolved: true, bms: BMS });
    const settle = async (rows: Row[], resolvedId: string | undefined) => {
      const t = world({ channex_raw_records: rows });
      await applyAlterationRequest(mount(t, []).db.client, { payload: { id: resolvedId, resolved: true, bms: BMS } });
      return t["property_chat_conversations"]![0]!["status"];
    };
    expect(await settle([REQUEST, newer, done], "al1")).toBe("needs_human");
    expect(await settle([REQUEST, newer, done], "al2")).toBe("ai");
    expect(await settle([REQUEST, done], "al1")).toBe("ai");
    expect(await settle([REQUEST, done], "desconhecido")).toBe("needs_human");
    expect(await settle([REQUEST, done], undefined)).toBe("needs_human");
    expect(await settle([], "al1")).toBe("needs_human");
    expect(await settle([], undefined)).toBe("needs_human");
    expect(await settle([done], "al1")).toBe("needs_human");
  });

  it("pedido novo não apaga o motivo que já esperava a equipe", async () => {
    const t = world({ property_chat_messages: [] }, { handoff_reason: "Cofre vazio." });
    const { client } = mount(t, []).db;
    await applyAlterationRequest(client, { payload: { id: "al1", resolved: false, bms: BMS } });
    expect(t["property_chat_conversations"]![0]).toMatchObject({ status: "needs_human", handoff_reason: `Cofre vazio. ${PLATFORM_CHANGE_REASON}` });
  });

  it("proposta só conta como aplicada quando datas e hóspedes batem por inteiro", () => {
    const now = { checkin: "2026-12-27", checkout: "2026-12-30", occupancy: { adults: 2, children: 1 } };
    const asked = { arrival: "2026-12-27", departure: "2026-12-30", adults: "2", children: "1", infants: null };
    expect(proposalApplied(now, asked)).toBe(true);
    expect(proposalApplied(now, { ...asked, children: "0", infants: "1" })).toBe(false);
    expect(proposalApplied(now, { ...asked, departure: "2026-12-31" })).toBe(false);
    expect(proposalApplied(now, { ...asked, adults: null })).toBe(false);
    expect(proposalApplied({ ...now, occupancy: null }, asked)).toBe(false);
  });
});
