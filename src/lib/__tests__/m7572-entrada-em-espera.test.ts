/**
 * M7.5.72 — ENTRADA EM ESPERA: a IA reconheceu a entrada, mas a limpeza (ou a saída) da estadia anterior está aberta e o
 * painel recusa. A entrada fica em espera e é baixada quando a limpeza termina. `applyOpsAction`, a espera e o avanço do
 * painel são REAIS, sobre um banco em memória.
 */
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  events: [] as Array<{ eventType: string; metadata: Record<string, unknown> }>,
  /** Ganchos: rodam uma vez, logo antes da escrita ou da leitura que casa. */
  before: [] as Array<{ op: string; table: string; when?: (body: Record<string, unknown>) => boolean; run: () => void }>,
  fail: null as string | null,
  writes: [] as string[],
  admin: null as unknown,
}));

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return h.admin; } }));
vi.mock("@/lib/audit/events.server", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  recordSystemEvent: async (_db: unknown, e: { eventType: string; metadata: Record<string, unknown> }) => void h.events.push(e),
}));

import { applyOpsAction } from "@/lib/guest-ai-ops-apply.server";
import { runAdvanceArrival } from "@/lib/dashboard.functions";
import { HOST_CHECKIN_STANDBY_NOTE, aiStandbyNote, recognizedAtOf, standbyOf } from "@/lib/host-milestone/standby-note";
import { holdAiEntry, markCheckinStandby, releaseStandbyCheckins, sweepAiEntryHolds, undoAiEntryHold } from "@/lib/host-milestone/standby.server";
import { readGuestFacts, type SilentPorts } from "@/lib/guest-silent-facts.server";
import { runOps } from "@/lib/guest-ai/ops/executor.server";
import { fetchOpsState, type OpsState } from "@/lib/guest-ai/data/ops-state.server";

import { OPS_CARD_COLUMNS } from "@/lib/guest-ai/data/projections";
import { turn } from "@/lib/guest-ai/__tests__/helpers/b23-chain";

const TZ = "America/Sao_Paulo";
const RECOGNIZED = "2026-11-14T18:44:00.000Z"; // 15h44 no imóvel
const LATER = "2026-11-14T21:10:00.000Z";

function memoryDb() {
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let body: Row = {};
    const rows = () => (h.tables[table] ??= []);
    const eq = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q);
    const run = () => {
      const i = h.before.findIndex((b) => b.op === op && b.table === table && (!b.when || b.when(body)));
      if (i >= 0) h.before.splice(i, 1)[0]!.run();
      if (h.fail === table) return { data: null, error: { message: "x" } };
      if (op === "insert" || op === "upsert") {
        const same = rows().find((r) => table === "guest_arrival_status" && r.reservation_id === body.reservation_id && r.kind === body.kind);
        if (same && op === "insert") return { data: null, error: { code: "23505", message: "dup" } };
        if (same) Object.assign(same, body);
        else rows().push({ id: `n${rows().length}`, status: "pending", done_at: null, concluded_at: null, note: null, ...body });
        h.writes.push(`${table}:${op}`);
        return { data: [{ id: "x" }], error: null };
      }
      const hit = rows().filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        for (const r of hit) Object.assign(r, body);
        if (hit.length) h.writes.push(`${table}:update`);
      }
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const one = async () => {
      const r = run();
      return { data: r.data?.[0] ?? null, error: r.error };
    };
    const q: Record<string, unknown> = {
      eq,
      is: eq,
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      not: (c: string, _o: string, v: unknown) => (filters.push((r) => (r[c] ?? null) !== v), q),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
      like: (c: string, v: string) => (filters.push((r) => typeof r[c] === "string" && (r[c] as string).startsWith(v.replace(/%$/, ""))), q),
      maybeSingle: one,
      single: one,
      update: (b: Row) => ((op = "update"), (body = b), q),
      insert: (b: Row) => ((op = "insert"), (body = b), q),
      upsert: (b: Row) => ((op = "upsert"), (body = b), q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    for (const k of ["select", "or", "order", "limit", "gte", "lte", "gt", "lt"]) q[k] = () => q;
    return q;
  };
  return { from, rpc: async () => ({ data: null, error: null }) };
}

const card = () => h.tables.guest_arrival_status!.find((r) => r.reservation_id === "novo" && r.kind === "checkin");
const cleaning = () => h.tables.guest_arrival_status!.find((r) => r.reservation_id === "antigo")!;
const finishCleaning = () => void Object.assign(cleaning(), { status: "done", concluded_at: LATER });
const stay = () => h.tables.property_reservations!.find((r) => r.id === "novo")!;
const recognize = () => applyOpsAction({ action: "checkin_done", propertyId: "p1", reservationId: "novo" }, { holdEntry: true });
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const events = () => h.events.map((e) => e.eventType);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(RECOGNIZED);
  h.admin = memoryDb();
  Object.assign(h, { events: [], before: [], fail: null, writes: [] });
  h.tables = {
    properties: [{ id: "p1", city: "São Paulo", country: "BR" }],
    property_reservations: [
      { id: "novo", property_id: "p1", status: "confirmed", checkin_date: "2026-11-14", checkout_date: "2026-11-16" },
      { id: "antigo", property_id: "p1", status: "confirmed", checkin_date: "2026-11-10", checkout_date: "2026-11-14" },
    ],
    guest_arrival_status: [
      { id: "c1", property_id: "p1", reservation_id: "novo", kind: "checkin", status: "pending", done_at: null, concluded_at: null, note: null },
      { id: "c2", property_id: "p1", reservation_id: "antigo", kind: "checkout", status: "done", done_at: "2026-11-14T14:00:00Z", concluded_at: null, note: null },
    ],
  };
});
afterEach(() => vi.useRealTimers());

describe("a nota da espera", () => {
  it("guarda a hora do reconhecimento no fuso do imóvel e volta ao mesmo instante", () => {
    const note = aiStandbyNote(new Date(RECOGNIZED), TZ);
    expect(note).toBe("Entrada reconhecida pela IA às 15:44 de 14/11/2026 — aguardando a limpeza do imóvel");
    expect(recognizedAtOf(note, TZ)?.toISOString()).toBe(RECOGNIZED);
    expect([standbyOf(note), standbyOf(HOST_CHECKIN_STANDBY_NOTE), standbyOf("Cliente pediu berço"), standbyOf(null)]).toEqual(["ai", "host", null, null]);
  });
});

describe("a entrada reconhecida com a limpeza anterior aberta", () => {
  it("fica em espera, pendente, e é baixada ao fim da limpeza com a hora em que foi reconhecida", async () => {
    expect(await recognize()).toEqual({ ok: false, code: "entry_waiting_previous_stay" });
    expect(card()).toMatchObject({ status: "pending", done_at: null });
    expect(standbyOf(card()!.note as string)).toBe("ai");
    at(LATER);
    finishCleaning();
    expect(await releaseStandbyCheckins("p1")).toBe(1);
    expect(card()).toMatchObject({ status: "done", done_at: RECOGNIZED, note: "Confirmado pela IA a partir da mensagem do hóspede" });
    expect(events()).toEqual(["guest_ai.entry_hold", "guest_ai.entry_hold_released"]);
    expect(h.events[1]!.metadata).toMatchObject({ recognized_at: RECOGNIZED, released_at: LATER, done_at: RECOGNIZED });
  });
  it("o executor da IA do hóspede é quem pede a espera (porta de escrita padrão)", async () => {
    const quote = "Já estamos dentro do apartamento";
    const decision = { hospitalityMilestone: { kind: "checkin_confirmed", evidence: ["hist:guest:m"] }, milestoneQuote: quote, guestEtas: [] };
    const state = {
      conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
      reservation: { id: "novo", status: "confirmed", checkinDate: "2026-11-14", checkoutDate: "2026-11-16" },
      cards: { checkin: { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null }, checkout: null },
      property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
    } as unknown as OpsState;
    const entry = { ref: "hist:guest:m", messageId: "m", speaker: "guest", text: quote, channel: "airbnb", at: RECOGNIZED, media: null, delivery: "delivered", current: true };
    await runOps(
      { turn: { surface: "airbnb", conversationId: "c", messageId: "m", propertyId: "p1", reservationId: "novo", ownerId: "t" }, decision, history: { status: "available", entries: [entry] }, phase: "in_stay", timezone: TZ, suggestionId: null } as never,
      {
        env: { GUEST_AI_OPS_MODE: "live" },
        loadState: async () => state,
        now: () => new Date(RECOGNIZED),
        rpc: { call: async (fn: string) => ({ data: fn === "guest_ai_ops_claim" ? { result: "claimed", id: "x" } : { result: "finished" }, error: null }) },
      } as never,
    );
    expect(standbyOf(card()!.note as string)).toBe("ai");
  });
  it("saída anterior ainda pendente ou hóspede anterior no imóvel ⇒ também espera", async () => {
    Object.assign(cleaning(), { status: "pending", done_at: null });
    await recognize();
    expect(standbyOf(card()!.note as string)).toBe("ai");
    Object.assign(card()!, { note: null });
    Object.assign(cleaning(), { kind: "checkin", status: "done", done_at: "2026-11-10T18:00:00Z" });
    await recognize();
    expect(standbyOf(card()!.note as string)).toBe("ai");
  });
  it("card que ainda não existe ⇒ nasce em espera", async () => {
    h.tables.guest_arrival_status = [cleaning()];
    await recognize();
    expect(card()).toMatchObject({ status: "pending", property_id: "p1" });
    expect(standbyOf(card()!.note as string)).toBe("ai");
  });
  it("imóvel livre ⇒ baixa na hora, como sempre, sem espera", async () => {
    finishCleaning();
    expect(await recognize()).toMatchObject({ ok: true });
    expect(card()).toMatchObject({ status: "done" });
    expect(events()).toEqual([]);
  });
  it("recusa por outro motivo não vira espera", async () => {
    finishCleaning();
    h.tables.guest_arrival_status!.push({ id: "c3", property_id: "p1", reservation_id: "falta", kind: "checkin", status: "no_show", done_at: null, concluded_at: "2026-11-13T00:00:00Z", note: null });
    h.tables.property_reservations!.push({ id: "falta", property_id: "p1", status: "confirmed", checkin_date: "2026-11-13", checkout_date: "2026-11-15" });
    expect(await recognize()).toEqual({ ok: false, code: "panel_refused" });
    expect(card()!.note).toBeNull();
  });
  it("só a IA do hóspede cria a espera por aqui: sem a opção, e na saída, nada muda", async () => {
    expect(await applyOpsAction({ action: "checkin_done", propertyId: "p1", reservationId: "novo" })).toEqual({ ok: false, code: "panel_refused" });
    expect(card()!.note).toBeNull();
    await recognize();
    finishCleaning();
    expect(await applyOpsAction({ action: "checkout_done", propertyId: "p1", reservationId: "novo" }, { holdEntry: true })).toMatchObject({ ok: true });
    expect(h.tables.guest_arrival_status!.find((r) => r.reservation_id === "novo" && r.kind === "checkout")).toMatchObject({ status: "done" });
  });
});

describe("corridas", () => {
  it("a limpeza termina logo antes de a espera ser gravada ⇒ libera na hora", async () => {
    h.before.push({ op: "update", table: "guest_arrival_status", when: (b) => "note" in b, run: finishCleaning });
    expect(await recognize()).toMatchObject({ ok: true, cardAfter: { status: "done" } });
    expect(card()).toMatchObject({ status: "done", done_at: RECOGNIZED });
  });
  it("a equipe resolve o card entre a leitura e a gravação ⇒ a espera não nasce nem o reabre", async () => {
    const byTeam = { status: "done", done_at: "2026-11-14T18:43:59Z", note: "Confirmado pela equipe" };
    h.before.push({ op: "update", table: "guest_arrival_status", when: (b) => "note" in b, run: () => Object.assign(card()!, byTeam) });
    expect(await recognize()).toEqual({ ok: false, code: "card_done" });
    expect(card()).toMatchObject(byTeam);
    Object.assign(card()!, { status: "pending", done_at: null, note: null });
    h.before.push({ op: "update", table: "guest_arrival_status", when: (b) => "note" in b, run: () => Object.assign(card()!, { status: "no_show" }) });
    expect(await holdAiEntry("p1", "novo")).toBe("not_pending");
    expect(card()).toMatchObject({ status: "no_show", note: null });
  });
  it("outra nota aparece no meio ⇒ lê de novo antes de gravar; a espera do anfitrião nunca é trocada", async () => {
    h.before.push({ op: "update", table: "guest_arrival_status", when: (b) => "note" in b, run: () => Object.assign(card()!, { note: HOST_CHECKIN_STANDBY_NOTE }) });
    expect(await holdAiEntry("p1", "novo")).toBe("waiting");
    expect(card()!.note).toBe(HOST_CHECKIN_STANDBY_NOTE);
    expect(events()).toEqual([]);
  });
  it("reconhecida de novo ⇒ mantém a primeira hora", async () => {
    await recognize();
    const first = card()!.note;
    at(LATER);
    await recognize();
    expect(card()!.note).toBe(first);
    expect(events()).toEqual(["guest_ai.entry_hold"]);
  });
  it("duas liberações ao mesmo tempo ⇒ uma baixa só", async () => {
    await recognize();
    finishCleaning();
    const n = await Promise.all([releaseStandbyCheckins("p1"), releaseStandbyCheckins("p1")]);
    expect(n.sort()).toEqual([0, 1]);
    expect(events().filter((t) => t === "guest_ai.entry_hold_released")).toHaveLength(1);
  });
  it("a espera é desfeita durante a liberação ⇒ não baixa", async () => {
    await recognize();
    finishCleaning();
    h.before.push({ op: "update", table: "guest_arrival_status", when: (b) => b.status === "done", run: () => Object.assign(card()!, { note: null }) });
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    expect(card()).toMatchObject({ status: "pending", done_at: null });
  });
  it("em espera e o imóvel já livre, uma nova leitura baixa com a hora do primeiro reconhecimento", async () => {
    await recognize();
    finishCleaning();
    at(LATER);
    expect(await recognize()).toMatchObject({ ok: true });
    expect(card()).toMatchObject({ done_at: RECOGNIZED });
  });
});

describe("na liberação, os fatos valem de novo", () => {
  const cases: Array<[string, () => void]> = [
    ["reserva cancelada", () => Object.assign(stay(), { status: "cancelled" })],
    ["reserva movida para outro imóvel", () => Object.assign(stay(), { property_id: "p2" })],
    ["entrada remarcada para depois", () => Object.assign(stay(), { checkin_date: "2026-11-20", checkout_date: "2026-11-22" })],
    ["estadia já terminada", () => Object.assign(stay(), { checkin_date: "2026-11-11", checkout_date: "2026-11-13" })],
    ["reserva apagada", () => (h.tables.property_reservations = h.tables.property_reservations!.filter((r) => r.id !== "novo"))],
  ];
  it.each(cases)("%s ⇒ a espera da IA sai, sem check-in", async (_n, change) => {
    await recognize();
    finishCleaning();
    change();
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    expect(card()).toMatchObject({ status: "pending", done_at: null, note: null });
    expect(events()).toEqual(["guest_ai.entry_hold", "guest_ai.entry_hold_undone"]);
  });
  it("a do anfitrião, no mesmo caso, não baixa e não é tocada", async () => {
    await markCheckinStandby("p1", "novo");
    finishCleaning();
    Object.assign(stay(), { status: "cancelled" });
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    expect(card()).toMatchObject({ status: "pending", note: HOST_CHECKIN_STANDBY_NOTE });
  });
  it("não compareceu ⇒ não baixa", async () => {
    await recognize();
    finishCleaning();
    Object.assign(card()!, { status: "no_show" });
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    expect(card()!.status).toBe("no_show");
  });
  it("reserva que não pôde ser lida ⇒ não baixa e não desfaz", async () => {
    await recognize();
    finishCleaning();
    h.fail = "property_reservations";
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    h.fail = null;
    expect(standbyOf(card()!.note as string)).toBe("ai");
    expect(await releaseStandbyCheckins("p1")).toBe(1);
  });
  it("limpeza ainda aberta ⇒ continua em espera", async () => {
    await recognize();
    expect(await releaseStandbyCheckins("p1")).toBe(0);
    expect(standbyOf(card()!.note as string)).toBe("ai");
  });
});

describe("espera confirmada pelo anfitrião (sem regressão)", () => {
  it("baixa ao fim da limpeza, com a hora da baixa e sem registro da IA", async () => {
    expect(await markCheckinStandby("p1", "novo")).toBe(true);
    at(LATER);
    finishCleaning();
    expect(await releaseStandbyCheckins("p1")).toBe(1);
    expect(card()).toMatchObject({ status: "done", done_at: LATER });
    expect(events()).toEqual([]);
  });
  it("card já concluído não é reaberto", async () => {
    Object.assign(card()!, { status: "done", done_at: RECOGNIZED, note: "Confirmado pela equipe" });
    expect(await markCheckinStandby("p1", "novo")).toBe(false);
    expect(card()).toMatchObject({ status: "done", note: "Confirmado pela equipe" });
  });
  it("card concluído entre a leitura e a gravação também não é reaberto", async () => {
    const byTeam = { status: "done", done_at: RECOGNIZED };
    h.before.push({ op: "update", table: "guest_arrival_status", run: () => Object.assign(card()!, byTeam) });
    expect(await markCheckinStandby("p1", "novo")).toBe(false);
    expect(card()).toMatchObject({ ...byTeam, note: null });
  });
  it("card concluído por outra rotina antes de existir linha ⇒ a gravação perde a corrida e respeita", async () => {
    h.tables.guest_arrival_status = [cleaning()];
    h.before.push({ op: "insert", table: "guest_arrival_status", run: () => void h.tables.guest_arrival_status!.push({ id: "c9", property_id: "p1", reservation_id: "novo", kind: "checkin", status: "done", done_at: RECOGNIZED, concluded_at: null, note: null }) });
    expect(await markCheckinStandby("p1", "novo")).toBe(false);
    expect(card()).toMatchObject({ status: "done", note: null });
  });
  it("o anfitrião confirma o que a IA já tinha reconhecido ⇒ a espera passa a ser dele", async () => {
    await recognize();
    expect(await markCheckinStandby("p1", "novo")).toBe(true);
    expect(card()!.note).toBe(HOST_CHECKIN_STANDBY_NOTE);
  });
});

it("'Limpeza não será realizada' também encerra a estadia anterior ⇒ libera", async () => {
  await recognize();
  await runAdvanceArrival(h.admin as never, { reservationId: "antigo", from: "cleaning", skipCleaning: true } as never, { origin: "staff", skipPropertyLock: true } as never);
  expect(card()).toMatchObject({ status: "done", done_at: RECOGNIZED });
});

describe("varredura periódica", () => {
  const nextDay = "2026-11-15T12:00:00.000Z";
  it("ninguém concluiu a limpeza e a saída anterior ficou para trás ⇒ baixa, com a hora do reconhecimento", async () => {
    await recognize();
    expect(await sweepAiEntryHolds()).toBe(0);
    expect(standbyOf(card()!.note as string)).toBe("ai");
    at(nextDay);
    expect(await sweepAiEntryHolds()).toBe(1);
    expect(card()).toMatchObject({ status: "done", done_at: RECOGNIZED });
    expect(await sweepAiEntryHolds()).toBe(0);
  });
  it("não mexe na espera do anfitrião nem em nota parecida", async () => {
    at(nextDay);
    for (const note of [HOST_CHECKIN_STANDBY_NOTE, "Entrada reconhecida pela IA às pressas"]) {
      Object.assign(card()!, { note });
      expect(await sweepAiEntryHolds()).toBe(0);
      expect(card()).toMatchObject({ status: "pending", note });
    }
  });
  it("com a espera do anfitrião em outra reserva do mesmo imóvel, só a da IA é conferida", async () => {
    await recognize();
    at(nextDay);
    h.tables.property_reservations!.push({ id: "outra", property_id: "p1", status: "confirmed", checkin_date: "2026-11-15", checkout_date: "2026-11-17" });
    h.tables.guest_arrival_status!.unshift({ id: "c5", property_id: "p1", reservation_id: "outra", kind: "checkin", status: "pending", done_at: null, concluded_at: null, note: HOST_CHECKIN_STANDBY_NOTE });
    expect(await sweepAiEntryHolds()).toBe(1);
    expect(h.tables.guest_arrival_status!.find((x) => x.id === "c5")).toMatchObject({ status: "pending", note: HOST_CHECKIN_STANDBY_NOTE });
  });
  it("o anfitrião confirma entre a seleção e a liberação ⇒ a espera passou a ser dele e a varredura não toca", async () => {
    await recognize();
    at(nextDay);
    // a primeira leitura é a seleção; a troca acontece logo antes da segunda, a da liberação
    h.before.push({ op: "select", table: "guest_arrival_status", run: () => h.before.push({ op: "select", table: "guest_arrival_status", run: () => Object.assign(card()!, { note: HOST_CHECKIN_STANDBY_NOTE }) }) });
    expect(await sweepAiEntryHolds()).toBe(0);
    expect(card()).toMatchObject({ status: "pending", done_at: null, note: HOST_CHECKIN_STANDBY_NOTE });
  });
  it("falha de leitura não derruba a rotina de saída", async () => {
    h.fail = "guest_arrival_status";
    expect(await sweepAiEntryHolds()).toBe(0);
  });
  it("roda na rotina de 5 minutos do auto-checkout, depois das saídas", () => {
    const route = readFileSync("src/routes/api/public/cron.auto-checkout.ts", "utf8");
    expect(route).toMatch(/await runAutoCheckoutScan[\s\S]*await closePendenciesAtCheckout[\s\S]*await sweepAiEntryHolds\(\)/);
  });
});

it("o estado do card diz quem reconheceu a entrada em espera", async () => {
  const t = turn();
  Object.assign(card()!, { reservation_id: t.reservationId });
  Object.assign(stay(), { id: t.reservationId, property_id: t.propertyId });
  const read = async (note: string | null) => {
    Object.assign(h.tables.guest_arrival_status![0]!, { note });
    return (await fetchOpsState(t, { db: h.admin as never })).cards?.checkin?.standby;
  };
  expect(OPS_CARD_COLUMNS).toContain("note");
  expect([await read(aiStandbyNote(new Date(RECOGNIZED), TZ)), await read(HOST_CHECKIN_STANDBY_NOTE), await read(null)]).toEqual(["ai", "host", null]);
});

describe("desfazer pela conversa", () => {
  it("só a espera da IA sai; a do anfitrião e uma nota comum ficam", async () => {
    await recognize();
    expect(await undoAiEntryHold("p1", "novo")).toBe(true);
    expect(card()).toMatchObject({ status: "pending", note: null });
    for (const note of [HOST_CHECKIN_STANDBY_NOTE, "Cliente pediu berço"]) {
      Object.assign(card()!, { note });
      expect(await undoAiEntryHold("p1", "novo")).toBe(false);
      expect(card()!.note).toBe(note);
    }
  });

  const TURN = { surface: "airbnb", conversationId: "c", messageId: "m", propertyId: "p1", reservationId: "novo" };
  async function silent(standby: "ai" | "host" | null, read: () => Promise<unknown>) {
    const log = { undone: 0, reads: 0, runs: 0 };
    const state = {
      conversation: { status: "human", assignedTo: null, aiPaused: true, pausedUntil: "2099-01-01T00:00:00Z" },
      reservation: { id: "novo", status: "confirmed", checkinDate: "2026-11-14", checkoutDate: "2026-11-16" },
      cards: { checkin: { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null, standby }, checkout: null },
      property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
    } as unknown as OpsState;
    const ports = {
      enabled: () => true,
      validate: async () => TURN,
      newerGuestMessage: async () => "none",
      loadState: async () => state,
      loadContext: async () => ({ phase: "in_stay", timezone: TZ, checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => null }),
      loadHistory: async () => ({ status: "available", entries: [{ ref: "hist:guest:m", messageId: "m", speaker: "guest", text: "A porta não abre", channel: "airbnb", at: RECOGNIZED, media: null, delivery: "delivered", current: true }] }),
      claimRead: async () => "claimed",
      read: () => (log.reads++, read()),
      run: async () => (log.runs++, { status: "done", applied: 0, failed: 1 }),
      undoEntryHold: async () => void log.undone++,
      record: async () => {},
    } as unknown as SilentPorts;
    const outcome = await readGuestFacts({ surface: "airbnb", conversationId: "c", messageId: "m", expectedOwnerId: "t" }, ports, { now: () => Date.parse(RECOGNIZED), quiet: async () => {}, schedule: () => () => {} });
    return { outcome, ...log };
  }
  const reason = (r: string) => async () => ({ signals: null, reason: r });

  it("o leitor diz que o acesso não se resolveu ⇒ desfaz a da IA", async () => {
    expect(await silent("ai", reason("reader_abstain_access_unresolved"))).toEqual({ outcome: "no_milestone", undone: 1, reads: 1, runs: 0 });
    expect((await silent(null, reason("reader_abstain_access_unresolved"))).undone).toBe(0);
  });
  it("prazo estourado, falha técnica, erro e falta de sinal nunca desfazem", async () => {
    for (const r of ["reader_timeout", "reader_model_failed", "reader_no_signal", "reader_abstain_not_entry"]) expect((await silent("ai", reason(r))).undone, r).toBe(0);
    expect((await silent("ai", async () => { throw new Error("x"); })).undone).toBe(0);
  });
  it("com a espera do anfitrião, a IA nem lê a entrada", async () => {
    expect(await silent("host", reason("reader_abstain_access_unresolved"))).toMatchObject({ outcome: "not_eligible", undone: 0, reads: 0 });
  });
});
