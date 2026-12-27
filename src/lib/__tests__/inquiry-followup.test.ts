/**
 * M7.5.97, regra do titular (27/12): a IA volta uma única vez a quem consultou e não reservou, 3 h depois da nossa última
 * fala, entre 8h e 22h, só com o período livre. Aqui roda o módulo inteiro sobre um banco em memória; o modelo e a entrega
 * são simulados, e nenhuma condição barrada chega ao modelo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eventIdOf } from "@/lib/audit/events.server";
import { airbnbTurnPayload, parseAirbnbTurnPayload, runAirbnbAiTurn, type AirbnbAiTurn } from "@/lib/channex-messages.server";
import { assemblyDb, type Row, type Tables } from "@/lib/guest-ai/__tests__/helpers/montagem-real";
import {
  FOLLOWUP_TRIAL,
  INQUIRY_FOLLOWUP_DONE_EVENT,
  INQUIRY_FOLLOWUP_EVENT,
  localClock,
  planInquiryFollowUp,
  runInquiryFollowUps,
  runInquiryFollowUpTurn,
  trialSpentUsd,
  type FollowUpMessage,
} from "../inquiry-followup.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), PROP = id("b"), OTHER = id("b", 2), OWNER = id("a"), THREAD = id("f"), G1 = id("e"), A1 = id("e", 2);
const NOW = Date.parse("2027-02-08T18:00:00.000Z"); // 15h em Foz
const iso = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const RESERVE = eventIdOf(INQUIRY_FOLLOWUP_EVENT, CONV);

const msg = (mid: string, who: string, hoursAgo: number, over: Row = {}): Row => ({
  id: mid, conversation_id: CONV, role: who === "guest" ? "user" : "assistant", sender_type: who, content: "texto",
  created_at: iso(hoursAgo), is_internal_note: false, delivery_status: "delivered", ...over,
});
const day = (date: string, over: Row = {}): Row => ({
  property_id: PROP, rate_plan_id: "r", date, min_stay: 1, closed_to_arrival: false, closed_to_departure: false, stop_sell: false, synced_at: iso(1), ...over,
});
const inquiry = (over: Row = {}): Row => ({
  id: "i1", entity_type: "webhook:inquiry", first_seen_at: iso(5),
  payload: { payload: { message_thread_id: THREAD, status: "active", booking_details: { checkin_date: "2027-03-10", checkout_date: "2027-03-12", nights: 2, number_of_guests: 2, ...over } } },
});
const request = (): Row => ({
  id: "i2", entity_type: "webhook:reservation_request", first_seen_at: iso(4),
  payload: { payload: { message_thread_id: THREAD, resolved: false, bms: { arrival_date: "2027-03-10", departure_date: "2027-03-12", raw_message: { reservation: { status_type: "pending" } } } } },
});
const scene = (over: Tables = {}): Tables => ({
  properties: [{ id: PROP, owner_id: OWNER, name: "Studio", country: "BR", state: "PR" }],
  property_chat_conversations: [
    { id: CONV, property_id: PROP, reservation_id: null, guest_session_id: `airbnb:${THREAD}`, guest_name: "Ana", status: "ai", assigned_to: null, ai_paused: false, paused_until: null, last_message_at: iso(3.5) },
  ],
  property_chat_messages: [msg(G1, "guest", 3.6), msg(A1, "ai", 3.5)],
  property_listing_raw_data: [{ property_id: PROP, airbnb_ai_enabled: true, airbnb_listing_id: "1", raw_settings: { availability_rule: { default_min_nights: 1 } } }],
  channex_calendar_import: [day("2027-03-10"), day("2027-03-11"), day("2027-03-12")],
  channex_raw_records: [inquiry()],
  guest_ai_turns: [{ conversation_id: CONV, trigger_message_id: G1, state: "available", handoff_needed: false, internal_question: null }],
  property_reservations: [], guest_ai_human_decisions: [], guest_ai_incidents: [], ai_system_events: [], ai_cost_ledger: [],
  ...over,
});
const conv = (t: Tables, over: Row) => (Object.assign(t["property_chat_conversations"]![0]!, over), t);
const booking = (over: Row = {}): Row => ({
  id: "r1", property_id: PROP, status: "confirmed", checkin_date: "2027-03-11", checkout_date: "2027-03-13", created_at: iso(2), guest_contacts: { names: ["Outra Pessoa"] }, properties: { owner_id: OWNER }, "properties.owner_id": OWNER, ...over,
});

async function sweep(t: Tables, o: { now?: number; env?: Record<string, string>; dispatch?: () => Promise<unknown> } = {}) {
  const db = assemblyDb(t, { guest_ai_release_unsent_turn: () => 1 });
  const turns: AirbnbAiTurn[] = [];
  const res = await runInquiryFollowUps({ db: db.client, now: () => o.now ?? NOW, env: o.env ?? {}, dispatch: o.dispatch ?? (async (_d, turn) => turns.push(turn)) });
  return { res, turns, db, reserves: () => t["ai_system_events"]!.filter((e) => e["event_type"] === INQUIRY_FOLLOWUP_EVENT), done: () => t["ai_system_events"]!.filter((e) => e["event_type"] === INQUIRY_FOLLOWUP_DONE_EVENT).map((e) => e["metadata"]) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

describe("quando a última fala é nossa", () => {
  const plan = (rows: Row[]) => planInquiryFollowUp(rows as unknown as FollowUpMessage[], NOW);
  it("3 horas depois da fala da IA ou da equipe, pela última mensagem da pessoa", () => {
    expect(plan([msg(G1, "guest", 3.6), msg(A1, "ai", 3)])).toEqual({ triggerId: G1, triggerCreatedAt: iso(3.6), ourLastAt: iso(3) });
    expect(plan([msg(G1, "guest", 3.6), msg(A1, "human", 3)])?.triggerId).toBe(G1);
    expect(plan([msg(G1, "guest", 3.6), msg(A1, "ai", 3, { delivery_status: "sent" })])?.triggerId).toBe(G1);
    expect(plan([msg(G1, "guest", 3.6), msg(A1, "ai", 3), msg("s", "system", 1), msg("n", "human", 1, { is_internal_note: true })])?.ourLastAt).toBe(iso(3));
  });
  it.each([
    ["ainda não deu 3 horas", [msg(G1, "guest", 3.6), msg(A1, "ai", 2.99)]],
    ["passou de um dia", [msg(G1, "guest", 26), msg(A1, "ai", 24.1)]],
    ["a pessoa falou por último", [msg(A1, "ai", 4), msg(G1, "guest", 3.5)]],
    ["a nossa fala não chegou", [msg(G1, "guest", 3.6), msg(A1, "ai", 3.5, { delivery_status: "failed" })]],
    ["a nossa fala ainda está na fila", [msg(G1, "guest", 3.6), msg(A1, "ai", 3.5, { delivery_status: "queued" })]],
    ["não se sabe se a nossa fala chegou", [msg(G1, "guest", 3.6), msg(A1, "ai", 3.5, { delivery_status: null })]],
    ["só há mensagem programada nossa", [msg(G1, "guest", 3.6), msg(A1, "system", 3.5)]],
    ["a pessoa nunca escreveu", [msg(A1, "ai", 3.5)]],
  ])("não cabe: %s", (_n, rows) => expect(plan(rows)).toBeNull());
  it("a hora é a do imóvel", () => {
    expect(localClock(Date.parse("2027-02-08T01:30:00Z"), "America/Sao_Paulo")).toEqual({ today: "2027-02-07", hour: 22 });
    expect(localClock(Date.parse("2027-02-08T03:30:00Z"), "America/Sao_Paulo")).toEqual({ today: "2027-02-08", hour: 0 });
  });
});

describe("a varredura", () => {
  it("consulta parada com o período livre: reserva a vez, libera o turno respondido e dispara um só", async () => {
    const t = scene();
    const a = await sweep(t);
    expect(a.turns).toHaveLength(1);
    expect(a.turns[0]).toMatchObject({ convId: CONV, threadId: THREAD, guestMessageId: G1, inquiryFollowUp: RESERVE });
    expect(a.reserves()[0]).toMatchObject({ id: RESERVE, entity_id: G1, metadata: { checkin: "2027-03-10", checkout: "2027-03-12", our_last_at: iso(3.5) } });
    expect(a.db.calls.filter((c) => c.fn === "guest_ai_release_unsent_turn")).toHaveLength(1);
    expect([...a.db.gaps]).toEqual([]);
    expect((await sweep(t)).turns).toHaveLength(0); // uma vez para sempre
    conv(t, { last_message_at: iso(3.2) });
    t["channex_raw_records"] = [inquiry({ checkin_date: "2027-04-01", checkout_date: "2027-04-03" })];
    expect((await sweep(t)).turns).toHaveLength(0); // outras datas na mesma conversa também não
  });
  it("duas passadas ao mesmo tempo disparam uma vez", async () => {
    const t = scene();
    const [a, b] = await Promise.all([sweep(t), sweep(t)]);
    expect(a.turns.length + b.turns.length).toBe(1);
  });
  // A ficou com pergunta à equipe; B, a última mensagem, foi respondida sem pergunta
  const earlier = (...team: Row[]) => {
    const t = scene();
    t["guest_ai_turns"]!.push({ conversation_id: CONV, trigger_message_id: "g0", state: "available", handoff_needed: true, internal_question: "tem berço?", created_at: iso(6) });
    t["property_chat_messages"]!.push(msg("g0", "guest", 6.1), ...team);
    return t;
  };
  it("pergunta que a equipe já respondeu não impede", async () => {
    expect((await sweep(earlier(msg("h1", "human", 4)))).turns).toHaveLength(1);
  });
  const barred: Array<[string, () => Tables]> = [
    ["já reservou", () => conv(scene(), { reservation_id: "r" })],
    ["conversa com a equipe", () => conv(scene(), { status: "assigned" })],
    ["pausada pela equipe", () => conv(scene(), { ai_paused: true, paused_until: new Date(NOW + 60_000).toISOString() })],
    ["IA desligada no anúncio", () => ((t) => ((t["property_listing_raw_data"]![0]!["airbnb_ai_enabled"] = false), t))(scene())],
    ["pergunta pendente com a equipe", () => scene({ guest_ai_human_decisions: [{ id: "d", conversation_id: CONV, status: "pending" }] })],
    ["ocorrência aberta", () => scene({ guest_ai_incidents: [{ id: "o", conversation_id: CONV, status: "open" }] })],
    ["o turno respondido encaminhou à equipe", () => scene({ guest_ai_turns: [{ conversation_id: CONV, trigger_message_id: G1, state: "available", handoff_needed: true, internal_question: null }] })],
    ["o turno respondido guarda pergunta à equipe", () => scene({ guest_ai_turns: [{ conversation_id: CONV, trigger_message_id: G1, state: "available", handoff_needed: false, internal_question: "tem berço?", created_at: iso(3.6) }] })],
    ["um turno anterior guarda pergunta que a equipe não respondeu", () => earlier()],
    ["a equipe só falou antes da pergunta", () => earlier(msg("h1", "human", 7))],
    ["a equipe só deixou nota interna depois da pergunta", () => earlier(msg("h1", "human", 4, { is_internal_note: true }))],
    ["a fala da equipe depois da pergunta não chegou", () => earlier(msg("h1", "human", 4, { delivery_status: "failed" }))],
    ["sem consulta registrada", () => scene({ channex_raw_records: [] })],
    ["pedido de reserva, não consulta", () => scene({ channex_raw_records: [request()] })],
    ["a entrada já passou", () => scene({ channex_raw_records: [inquiry({ checkin_date: "2027-02-07", checkout_date: "2027-02-10" })] })],
    ["uma das noites foi reservada", () => scene({ property_reservations: [booking()] })],
    ["uma das noites foi bloqueada", () => scene({ property_reservations: [booking({ status: "blocked", source: "manual" })] })],
    ["venda fechada numa noite", () => scene({ channex_calendar_import: [day("2027-03-10"), day("2027-03-11", { stop_sell: true })] })],
    ["chegada fechada no dia", () => scene({ channex_calendar_import: [day("2027-03-10", { closed_to_arrival: true })] })],
    ["calendário velho", () => scene({ channex_calendar_import: [day("2027-03-10", { synced_at: iso(100) })] })],
    ["calendário nunca lido", () => scene({ channex_calendar_import: [] })],
    ["reservou outro imóvel da conta para as mesmas datas", () => scene({ property_reservations: [booking({ property_id: OTHER, guest_contacts: { names: ["ANA Souza"] } })] })],
    ["fuso desconhecido", () => ((t) => (Object.assign(t["properties"]![0]!, { country: null, state: null }), t))(scene())],
  ];
  it.each(barred)("não dispara nem reserva: %s", async (_n, make) => {
    const a = await sweep(make());
    expect(a.turns).toHaveLength(0);
    expect(a.reserves()).toHaveLength(0);
    expect(a.db.calls).toEqual([]);
  });
  it("reserva de outro imóvel por outra pessoa, ou antes da consulta, não impede", async () => {
    expect((await sweep(scene({ property_reservations: [booking({ property_id: OTHER })] }))).turns).toHaveLength(1);
    expect((await sweep(scene({ property_reservations: [booking({ property_id: OTHER, created_at: iso(50), guest_contacts: { names: ["Ana"] } })] }))).turns).toHaveLength(1);
  });
  it("só das 8h às 22h do imóvel, e desligada não faz nada", async () => {
    const atHour = async (h: string) => {
      const now = Date.parse(h);
      vi.setSystemTime(now);
      const t = conv(scene(), { last_message_at: new Date(now - 3.5 * 3_600_000).toISOString() });
      t["property_chat_messages"] = [msg(G1, "guest", 0, { created_at: new Date(now - 3.6 * 3_600_000).toISOString() }), msg(A1, "ai", 0, { created_at: new Date(now - 3.5 * 3_600_000).toISOString() })];
      t["channex_calendar_import"]!.forEach((r) => (r["synced_at"] = new Date(now).toISOString()));
      return (await sweep(t, { now })).turns.length;
    };
    expect(await atHour("2027-02-08T10:59:00Z")).toBe(0);
    expect(await atHour("2027-02-08T11:00:00Z")).toBe(1);
    expect(await atHour("2027-02-09T00:59:00Z")).toBe(1);
    expect(await atHour("2027-02-09T01:00:00Z")).toBe(0);
    vi.setSystemTime(NOW);
    expect((await sweep(scene(), { env: { GUEST_AI_INQUIRY_FOLLOWUP: "off" } })).turns).toHaveLength(0);
  });
});

describe("o teto do teste", () => {
  const past = (n: number, o: { hoursAgo?: number; cost?: number | null; done?: boolean } = {}) => {
    const cid = `velha-${n}`;
    const when = iso(o.hoursAgo ?? 48);
    const events: Row[] = [{ id: `v${n}`, event_type: INQUIRY_FOLLOWUP_EVENT, conversation_id: cid, created_at: when }];
    if (o.done !== false) events.push({ id: `w${n}`, event_type: INQUIRY_FOLLOWUP_DONE_EVENT, conversation_id: cid, created_at: when });
    const ledger: Row[] = [{ event: "attempt_open", attempt_id: `t${n}`, conversation_id: cid, occurred_at: when, reserved_cost_usd: 0.2 }];
    if (o.cost !== null) ledger.push({ event: "attempt_settled", attempt_id: `t${n}`, conversation_id: null, occurred_at: when, calculated_cost_usd: String(o.cost ?? 0.04) });
    return { events, ledger };
  };
  const merged = (list: ReturnType<typeof past>[]) => scene({ ai_system_events: list.flatMap((x) => x.events), ai_cost_ledger: list.flatMap((x) => x.ledger) });
  const spent = (t: Tables) => trialSpentUsd(assemblyDb(t).client, NOW);
  it("soma o que foi cobrado; sem o valor vale o reservado, e a vez em aberto vale o teto do turno", async () => {
    expect(await spent(scene())).toBe(0);
    expect(await spent(merged([past(1), past(2)]))).toBeCloseTo(0.08);
    expect(await spent(merged([past(1, { cost: null })]))).toBeCloseTo(0.2);
    expect(await spent(merged([past(1, { done: false })]))).toBeCloseTo(FOLLOWUP_TRIAL.turnMaxUsd);
    const adjusted = merged([past(1), past(2)]);
    for (const [k, v] of [["t1", "0.05"], ["t1", "0.01"], ["t2", "-0.03"]])
      adjusted["ai_cost_ledger"]!.push({ event: "adjustment", attempt_id: k, conversation_id: null, occurred_at: iso(1), calculated_cost_usd: v });
    expect(await spent(adjusted)).toBeCloseTo(0.11);
    const later = merged([past(1)]);
    later["ai_cost_ledger"]!.push({ event: "attempt_open", attempt_id: "fora", conversation_id: "velha-1", occurred_at: iso(40), reserved_cost_usd: 1 });
    expect(await spent(later)).toBeCloseTo(0.04); // conversa normal de depois não é do teste
  });
  it("só começa outra vez se o pior caso dela couber em US$ 2", async () => {
    expect((await sweep(merged([past(1, { cost: 1.7 })]))).turns).toHaveLength(1);
    const full = await sweep(merged([past(1, { cost: 1.71 })]));
    expect(full.turns).toHaveLength(0);
    expect(full.reserves()).toHaveLength(1); // sem teto, a consulta não perde a vez dela
  });
  it("acaba sozinho 30 dias depois da primeira", async () => {
    expect((await sweep(merged([past(1, { hoursAgo: 24 * 30 - 1 })]))).turns).toHaveLength(1);
    expect(await spent(merged([past(1, { hoursAgo: 24 * 30 })]))).toBeNull();
    const t = merged([past(1, { hoursAgo: 24 * 30 })]);
    expect((await sweep(t)).turns).toHaveLength(0);
  });
  it("outra vez reservada no mesmo instante conta: a que estoura o teto não dispara", async () => {
    const t = merged([past(1, { cost: 1.7 })]);
    const db = assemblyDb(t, { guest_ai_release_unsent_turn: () => 1 });
    const client = db.client as { from: (x: string) => unknown };
    const from = client.from;
    // a outra passada reserva entre a conta e a nossa reserva
    client.from = (x: string) => {
      if (x === "channex_raw_records" && !t["ai_system_events"]!.some((e) => e["id"] === "rival"))
        t["ai_system_events"]!.push({ id: "rival", event_type: INQUIRY_FOLLOWUP_EVENT, conversation_id: "rival", created_at: iso(0) });
      return from(x);
    };
    const turns: unknown[] = [];
    await runInquiryFollowUps({ db: client, now: () => NOW, env: {}, dispatch: async (_d, x) => turns.push(x) });
    expect(turns).toHaveLength(0);
    expect(t["ai_system_events"]!.at(-1)).toMatchObject({ event_type: INQUIRY_FOLLOWUP_DONE_EVENT, metadata: { result: "held", reason: "trial_cap" } });
  });
});

describe("o turno", () => {
  const good = { text: "Se ajudar a decidir, o ponto de ônibus fica na esquina.", handoffNeeded: false, internalQuestion: null, promisesReturn: false, formalChangeRequests: [], teamDecision: null, problemTransfer: null };
  async function run(t: Tables, o: { result?: Row; state?: string; status?: string; writing?: () => void; turn?: Partial<AirbnbAiTurn>; send?: Row; env?: Record<string, string>; skipSweep?: boolean } = {}) {
    let turn: AirbnbAiTurn | null = null;
    if (!o.skipSweep) turn = (await sweep(t)).turns[0] ?? null;
    const db = assemblyDb(t);
    const asked: Array<[Row, Row]> = [];
    const sent: Row[] = [];
    await runInquiryFollowUpTurn(
      db.client,
      { ...(turn as AirbnbAiTurn), ...o.turn },
      { longTurn: true, sendUntil: NOW + 1000 },
      {
        now: () => Date.now(),
        env: o.env ?? {},
        generate: (async (req: Row, deps: Row) => {
          asked.push([req, deps]);
          o.writing?.();
          return { status: o.status ?? "stored", state: o.state ?? "available", suggestionId: "s", result: { ...good, ...o.result } };
        }) as never,
        deliver: (async (_d: unknown, p: Row) => (sent.push(p), { ok: true, externalId: "x", text: "", ...o.send })) as never,
      },
    );
    const done = t["ai_system_events"]!.filter((e) => e["event_type"] === INQUIRY_FOLLOWUP_DONE_EVENT).map((e) => e["metadata"] as Row);
    return { asked, sent, done };
  }
  it("escreve com os fatos da vez, sem modelo maior nem efeito operacional, e registra o envio", async () => {
    const a = await run(scene());
    expect(a.sent.map((s) => s["text"])).toEqual([good.text]);
    const [req, deps] = a.asked[0]!;
    expect(req).toMatchObject({ messageId: G1, inquiryFollowUp: { hoursSince: 3 } });
    expect(deps).toMatchObject({ maxTurnCostUsd: FOLLOWUP_TRIAL.turnMaxUsd, env: { GUEST_AI_ELASTIC: "off" } });
    expect(await (deps["ops"] as () => Promise<unknown>)()).toBeUndefined();
    expect(a.done).toEqual([{ result: "sent", reason: null, contract_version: 1 }]);
  });
  it("a IA cala: nada sai e a vez fica encerrada", async () => {
    const a = await run(scene(), { state: "no_suggestion", result: { text: null } });
    expect(a.sent).toHaveLength(0);
    expect(a.done).toMatchObject([{ result: "silent" }]);
  });
  it.each([
    ["encaminhamento", { handoffNeeded: true }],
    ["aviso de assunto que já está com a equipe", { internalQuestion: "O hóspede voltou ao assunto" }],
    ["promessa de retorno", { promisesReturn: true }],
    ["pedido formal", { formalChangeRequests: ["early_checkin"] }],
    ["declaração ilegível", { formalChangeRequests: undefined }],
    ["pergunta à equipe", { teamDecision: { subject: "x" } }],
    ["problema", { problemTransfer: { relatedCaseId: null } }],
    ["credencial", { text: "O código é [[CREDENCIAIS]]" }],
    ["texto vazio", { text: " " }],
  ])("resposta que não se basta não sai: %s", async (_n, result) => {
    const a = await run(scene(), { result });
    expect(a.sent).toHaveLength(0);
    expect(a.done).toMatchObject([{ result: "held", reason: "not_self_sufficient" }]);
  });
  it("falha da geração: silêncio, sem aviso a ninguém", async () => {
    expect((await run(scene(), { state: "generation_failed" })).done).toMatchObject([{ result: "held", reason: "generation_failed" }]);
    expect((await run(scene(), { status: "skipped" })).done).toMatchObject([{ result: "held", reason: "generation_failed" }]);
    expect((await run(scene(), { status: "exists" })).done).toEqual([]);
  });
  const during: Array<[string, (t: Tables) => void, string]> = [
    ["a pessoa escreve", (t) => t["property_chat_messages"]!.push(msg("g9", "guest", 0)), "newer_guest_message"],
    ["a equipe escreve", (t) => t["property_chat_messages"]!.push(msg("h9", "human", 0)), "human_message"],
    ["outra resposta da IA sai", (t) => t["property_chat_messages"]!.push(msg("a9", "ai", 0)), "newer_ai_message"],
    ["a reserva chega", (t) => conv(t, { reservation_id: "r" }), "booked"],
    ["a noite é ocupada", (t) => t["property_reservations"]!.push(booking()), "period_not_free"],
    ["a consulta muda de datas", (t) => (t["channex_raw_records"] = [inquiry({ checkin_date: "2027-03-11" })]), "period_changed"],
    ["a equipe abre uma pergunta", (t) => t["guest_ai_human_decisions"]!.push({ id: "d", conversation_id: CONV, status: "pending" }), "with_team"],
    ["dá 22h", () => vi.setSystemTime(Date.parse("2027-02-09T01:00:00Z")), "out_of_hours"],
  ];
  it.each(during)("enquanto a IA escreve, %s: não sai", async (_n, change, reason) => {
    const t = scene();
    const a = await run(t, { writing: () => change(t) });
    expect(a.asked).toHaveLength(1);
    expect(a.sent).toHaveLength(0);
    expect(a.done).toMatchObject([{ result: "held", reason }]);
  });
  it.each(during)("antes de a IA escrever, %s: nem chama o modelo", async (_n, change, reason) => {
    const t = scene();
    const turn = (await sweep(t)).turns[0]!;
    if (reason === "out_of_hours") {
      Object.assign(t["ai_system_events"]![0]!, { created_at: "2027-02-09T00:59:00.000Z" });
    }
    change(t);
    const a = await run(t, { skipSweep: true, turn });
    expect(a.asked).toHaveLength(0);
    expect(a.done).toMatchObject([{ result: "held", reason }]);
  });
  it("no reenvio a conferência é refeita e a mudança vira o motivo", async () => {
    const t = scene();
    const turn = (await sweep(t)).turns[0]!;
    await runInquiryFollowUpTurn(assemblyDb(t).client, turn, { longTurn: true, sendUntil: NOW + 1000 }, {
      env: {},
      generate: (async () => ({ status: "stored", state: "available", suggestionId: "s", result: good })) as never,
      deliver: (async (_d: unknown, p: { resend: { allowed: (x: string | null) => Promise<boolean> } }) => {
        t["property_chat_messages"]!.push(msg("propria", "ai", 0));
        expect(await p.resend.allowed("propria")).toBe(true);
        t["property_chat_messages"]!.push(msg("g9", "guest", 0));
        expect(await p.resend.allowed("propria")).toBe(false);
        return { ok: false, externalId: null, text: "", failure: "superseded" };
      }) as never,
    });
    expect(t["ai_system_events"]!.at(-1)).toMatchObject({ metadata: { result: "held", reason: "newer_guest_message" } });
  });
  it("sem a reserva conferida não roda: vencida, de outra mensagem, de outra conversa ou já encerrada", async () => {
    const attempt = async (change: (t: Tables, turn: AirbnbAiTurn) => void) => {
      const t = scene();
      const turn = (await sweep(t)).turns[0]!;
      change(t, turn);
      const before = t["ai_system_events"]!.length;
      const a = await run(t, { skipSweep: true, turn });
      if (a.asked.length === 0) expect(t["ai_system_events"]).toHaveLength(before); // nem o desfecho é gravado
      return a.asked.length;
    };
    expect(await attempt(() => undefined)).toBe(1);
    expect(await attempt((t) => (t["ai_system_events"]![0]!["created_at"] = iso(0.2)))).toBe(0);
    expect(await attempt((_t, turn) => (turn.guestMessageId = A1))).toBe(0);
    expect(await attempt((_t, turn) => (turn.convId = id("c", 2)))).toBe(0);
    expect(await attempt((t) => t["ai_system_events"]!.push({ id: eventIdOf(INQUIRY_FOLLOWUP_DONE_EVENT, CONV), event_type: INQUIRY_FOLLOWUP_DONE_EVENT }))).toBe(0);
  });
  it("desligada depois de reservar: não escreve", async () => {
    expect((await run(scene(), { env: { GUEST_AI_INQUIRY_FOLLOWUP: "off" } })).done).toMatchObject([{ reason: "switched_off" }]);
  });
  it("a reserva atravessa a fila, e o canal segue pelo caminho próprio", async () => {
    const turn = (await sweep(scene())).turns[0]!;
    expect(parseAirbnbTurnPayload(airbnbTurnPayload(turn))).toMatchObject({ inquiryFollowUp: RESERVE });
    expect(parseAirbnbTurnPayload({ ...airbnbTurnPayload(turn), inquiryFollowUp: "x" })).toBeNull();
    // sem a reserva no banco, o turno normal responderia de novo a mensagem antiga: aqui ele nem começa
    const db = assemblyDb(scene());
    await runAirbnbAiTurn(db.client, turn, { longTurn: true });
    expect(db.calls).toEqual([]);
    expect(db.writes).toEqual([]);
  });
});
