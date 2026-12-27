/**
 * M7.5.84: o horário que o hóspede disse antes de a reserva ser ligada à conversa chega ao card quando o vínculo é
 * gravado. Montagem de produção, do vínculo ao card: só são falsos o cliente do banco e a rede (que ninguém pode usar).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "./helpers/montagem-real";

const edge = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () => new Proxy({}, { get: (_t, k) => (edge.client as Record<PropertyKey, unknown>)[k] }),
}));
import { linkConversationByCode } from "@/lib/chat/conversation-link.server";
import { ETA_AFTER_LINK_EVENT } from "@/lib/guest-eta-after-link.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const OWNER = id("a"), PROP = id("b"), CONV = id("c"), RES = id("d");
const CODE = "HMTESTE123";
// 21/12, 09:00 de Brasília: a reserva entra horas depois da fala, no próprio dia da chegada
const NOW = "2026-12-21T12:00:00.000Z";

const message = (n: number, at: string, over: Row = {}): Row => ({
  id: id("e", n), conversation_id: CONV, property_id: PROP, role: "user", sender_type: "guest", channel: "airbnb",
  is_internal_note: false, content: "Texto de teste", created_at: at, ...over,
});
const reading = (n: number, over: Row = {}): Row => ({
  id: id("9", n), conversation_id: CONV, action: "eta_checkin", mode: "live", outcome: "refused", code: "no_reservation",
  trigger_message_id: id("e"), evidence_message_id: id("e"), proposed_date: "2026-12-21", proposed_time: "22:00",
  madrugada: false, created_at: `2026-12-21T03:3${n}:00.000Z`, ...over,
});
const card = (over: Row = {}): Row => ({
  id: id("7"), property_id: PROP, reservation_id: RES, kind: "checkin", status: "pending", done_at: null, muted_until: null,
  arrival_time_override: null, arrival_time_source: null, late_checkout_time: null, late_checkout_approved_at: null, note: null, ...over,
});

interface Bench {
  tables?: Tables;
  prop?: Row;
  res?: Row;
  /** Roda no meio do caminho, antes da consulta indicada. */
  before?: { table: string; nth: number; act: (t: Tables) => void };
  fail?: string;
}
function bench(o: Bench = {}) {
  const db = assemblyDb(
    {
      properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um", timezone: "America/Sao_Paulo", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkin_time_max: null, checkout_time: "11:00", checkout_time_min: null, ...o.prop }],
      property_chat_conversations: [{ id: CONV, property_id: PROP, guest_session_id: "airbnb:t1", reservation_id: null, status: "open", ai_paused: false }],
      property_reservations: [{ id: RES, property_id: PROP, status: "confirmed", source: "airbnb", checkin_date: "2026-12-21", checkout_date: "2026-12-23", guest_contacts: { code: CODE }, guest_hint: null, ...o.res }],
      property_chat_messages: [message(1, "2026-12-21T03:30:00.000Z")],
      guest_ai_ops_actions: [reading(1)],
      guest_ai_turns: [],
      guest_arrival_status: [card()],
      ai_system_events: [],
      ...o.tables,
    },
    turnRpcs(),
  );
  const seen: Record<string, number> = {};
  const base = db.client["from"] as (t: string) => Record<string, (...a: unknown[]) => unknown>;
  db.client["from"] = (table: string) => {
    seen[table] = (seen[table] ?? 0) + 1;
    if (o.before?.table === table && o.before.nth === seen[table]) o.before.act(db.tables);
    if (o.fail === table) throw new Error("banco fora");
    const q = base(table);
    if (table !== "guest_arrival_status") return q;
    // a chave única do banco: um card por reserva e tipo
    return new Proxy(q, {
      get: (t, k: string) =>
        k !== "insert"
          ? t[k]
          : (row: Row) =>
              db.tables["guest_arrival_status"]!.some((c) => c["reservation_id"] === row["reservation_id"] && c["kind"] === row["kind"])
                ? Promise.resolve({ data: null, error: { code: "23505" } })
                : t["insert"]!(row),
    });
  };
  edge.client = db.client;
  const link = () => linkConversationByCode(db.client as never, { conversationId: CONV, propertyId: PROP, code: CODE });
  return {
    db,
    link,
    linked: () => db.tables["property_chat_conversations"]![0]!["reservation_id"],
    cards: () => db.tables["guest_arrival_status"]!.map((c) => [c["kind"], c["arrival_time_override"], c["arrival_time_source"]]),
    cardWrites: () => db.writes.filter((w) => w.table === "guest_arrival_status").length,
    events: () => db.tables["ai_system_events"]!.filter((e) => e["event_type"] === ETA_AFTER_LINK_EVENT).map((e) => (e["metadata"] as Row)["outcome"]),
  };
}
const EMPTY = [["checkin", null, null]];
const FILLED = [["checkin", "22:00", "guest_ai"]];

const network = vi.fn(async () => new Response("{}", { status: 503 }));
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "http://banco.teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "teste");
  vi.stubEnv("GUEST_AI_AUTONOMOUS", "on");
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  network.mockClear();
  vi.stubGlobal("fetch", network);
  for (const m of ["info", "log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});
afterEach(() => {
  // nenhum caso pode chamar modelo nem qualquer serviço
  expect(network).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("M7.5.84 · o horário dito antes do vínculo chega ao card", () => {
  it("preenche o card, registra e mantém a recusa como história", async () => {
    const b = bench();
    expect(await b.link()).toBe(RES);
    expect(b.cards()).toEqual(FILLED);
    expect(b.events()).toEqual(["filled"]);
    expect(b.db.tables["guest_ai_ops_actions"]).toEqual([reading(1)]);
    expect([...b.db.gaps]).toEqual([]);
  });
  it("sem card ainda, cria um", async () => {
    const b = bench({ tables: { guest_arrival_status: [] } });
    await b.link();
    expect(b.cards()).toEqual(FILLED);
  });
  it("a previsão de saída também vale", async () => {
    const b = bench({ tables: { guest_ai_ops_actions: [reading(1, { action: "eta_checkout", proposed_date: "2026-12-23", proposed_time: "06:00" })], guest_arrival_status: [card({ kind: "checkout" })] } });
    await b.link();
    expect(b.cards()).toEqual([["checkout", "06:00", "guest_ai"]]);
  });
  it("duas leituras: vale a última, com uma só escrita", async () => {
    const b = bench({ tables: { guest_ai_ops_actions: [reading(1, { proposed_time: "18:00" }), reading(2)] } });
    await b.link();
    expect(b.cards()).toEqual(FILLED);
    expect(b.cardWrites()).toBe(1);
  });
  it("chegada de madrugada fica na noite da entrada", async () => {
    const b = bench({ prop: { checkin_time_max: "02:00" }, tables: { guest_ai_ops_actions: [reading(1, { proposed_date: "2026-12-22", proposed_time: "01:00" })], property_chat_messages: [message(1, "2026-12-18T12:00:00.000Z")] } });
    await b.link();
    expect(b.cards()).toEqual([["checkin", "01:00", "guest_ai"]]);
  });
});

describe("M7.5.84 · informação mais nova sempre vence", () => {
  it.each([
    ["recusada por outro motivo", { outcome: "refused", code: "eta_out_of_bounds" }],
    ["aplicada", { outcome: "applied", code: null }],
  ])("leitura posterior %s não deixa a antiga voltar", async (_n, over) => {
    const b = bench({ tables: { guest_ai_ops_actions: [reading(1), reading(2, over)] } });
    await b.link();
    expect(b.cards()).toEqual(EMPTY);
    expect(b.events()).toEqual([]);
  });
  it("card com horário da equipe fica como está", async () => {
    const b = bench({ tables: { guest_arrival_status: [card({ arrival_time_override: "19:00", arrival_time_source: "staff" })] } });
    await b.link();
    expect(b.cards()).toEqual([["checkin", "19:00", "staff"]]);
    expect(b.events()).toEqual(["already_filled"]);
  });
  it("horário gravado por outra pessoa no último instante vence: a condição está na escrita", async () => {
    // 1ª consulta ao card = leitura do estado (contexto e política); a escrita vem depois
    const probe = bench();
    let reads = 0;
    const from = probe.db.client["from"] as (t: string) => unknown;
    probe.db.client["from"] = (t: string) => (t === "guest_arrival_status" && reads++, from(t));
    await probe.link();
    const b = bench({ before: { table: "guest_arrival_status", nth: reads - 1, act: (t) => Object.assign(t["guest_arrival_status"]![0]!, { arrival_time_override: "19:00", arrival_time_source: "guest" }) } });
    await b.link();
    expect(b.cards()).toEqual([["checkin", "19:00", "guest"]]);
    expect(b.events()).toEqual(["already_filled"]);
  });
  it("mensagem que a IA ainda não leu impede a gravação", async () => {
    const b = bench({ tables: { property_chat_messages: [message(1, "2026-12-21T03:30:00.000Z"), message(2, "2026-12-21T11:59:00.000Z")] } });
    await b.link();
    expect(b.cards()).toEqual(EMPTY);
    expect(b.events()).toEqual(["unread_guest_message"]);
  });
  it.each([
    ["respondida", { outcome_kind: "reply", outcome_code: null }, FILLED],
    ["lida e calada", { outcome_kind: "silence", outcome_code: "silence" }, FILLED],
    ["com turno em curso", { outcome_kind: null, outcome_code: null }, EMPTY],
    ["com turno que falhou", { outcome_kind: "technical_error", outcome_code: "model_call_failed" }, EMPTY],
  ])("mensagem posterior %s", async (_n, turn, expected) => {
    const b = bench({
      tables: {
        property_chat_messages: [message(1, "2026-12-21T03:30:00.000Z"), message(2, "2026-12-21T04:00:00.000Z")],
        guest_ai_turns: [{ id: id("5"), conversation_id: CONV, trigger_message_id: id("e", 2), ...turn }],
      },
    });
    await b.link();
    expect(b.cards()).toEqual(expected);
  });
  it("mensagem que chega durante a releitura também impede", async () => {
    const b = bench({ before: { table: "guest_arrival_status", nth: 1, act: (t) => void t["property_chat_messages"]!.push(message(2, "2026-12-21T12:00:00.000Z")) } });
    await b.link();
    expect(b.cards()).toEqual(EMPTY);
    expect(b.events()).toEqual(["unread_guest_message"]);
  });
});

describe("M7.5.84 · a mesma política do turno decide", () => {
  it.each<[string, Bench, string]>([
    ["data diferente da reserva", { res: { checkin_date: "2026-12-22" } }, "eta_date_mismatch"],
    ["fora do limite do imóvel", { prop: { checkin_time_max: "20:00" } }, "eta_out_of_bounds"],
    ["card já concluído", { tables: { guest_arrival_status: [card({ status: "done", done_at: NOW })] } }, "card_done"],
    ["prazo vencido", { res: { checkin_date: "2026-12-20", checkout_date: "2026-12-23" }, tables: { guest_ai_ops_actions: [reading(1, { proposed_date: "2026-12-20" })] } }, "eta_phase_mismatch"],
  ])("%s não aplica", async (_n, o, outcome) => {
    const b = bench(o);
    await b.link();
    expect(b.cardWrites()).toBe(0);
    expect(b.events()).toEqual([outcome]);
  });
  it.each<[string, Record<string, string>]>([
    ["IA desligada", { GUEST_AI_AUTONOMOUS: "off" }],
    ["ações só em observação", { GUEST_AI_OPS_MODE: "shadow" }],
  ])("%s: nada acontece", async (_n, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const b = bench();
    await b.link();
    expect(b.cards()).toEqual(EMPTY);
    expect(b.linked()).toBe(RES);
  });
});

describe("M7.5.84 · o vínculo", () => {
  it("dois avisos ao mesmo tempo: um só vínculo, uma só gravação, um só evento", async () => {
    const b = bench();
    expect(await Promise.all([b.link(), b.link()])).toEqual([RES, RES]);
    expect(b.db.writes.filter((w) => w.table === "property_chat_conversations")).toHaveLength(1);
    expect(b.cardWrites()).toBe(1);
    expect(b.events()).toEqual(["filled"]);
  });
  it("turno da própria mensagem ainda aberto, com a leitura já gravada: preenche uma única vez", async () => {
    const b = bench({ tables: { guest_ai_turns: [{ id: id("5"), conversation_id: CONV, trigger_message_id: id("e"), state: "generating", outcome_kind: null, outcome_code: null }] } });
    await b.link();
    await b.link();
    expect(b.cards()).toEqual(FILLED);
    expect(b.cardWrites()).toBe(1);
    expect(b.events()).toEqual(["filled"]);
  });
  it("conversa já ligada não relê nada", async () => {
    const b = bench();
    b.db.tables["property_chat_conversations"]![0]!["reservation_id"] = RES;
    await b.link();
    expect(b.cards()).toEqual(EMPTY);
    expect(b.events()).toEqual([]);
  });
  it.each(["guest_ai_ops_actions", "guest_ai_turns", "guest_arrival_status", "ai_system_events"])("falha em %s nunca desfaz o vínculo", async (fail) => {
    const b = bench({ fail, tables: { property_chat_messages: [message(1, "2026-12-21T03:30:00.000Z"), message(2, "2026-12-21T04:00:00.000Z")] } });
    expect(await b.link()).toBe(RES);
    expect(b.linked()).toBe(RES);
  });
});
