/** M7.5.69: a hora do disparo viaja com o turno e a chegada é tomada antes de qualquer preparo. Rota e disparo reais. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_DISPATCH_AGE_MS, readDispatchedAt, readWaits, startWaitLog, type TurnWait } from "../turn-queue-metric.server";

type Row = Record<string, unknown>;
const ID = "a0000000-0000-4000-8000-0000000000d1";
const T0 = Date.parse("2026-12-27T12:00:00.000Z");
const h = vi.hoisted(() => ({ events: [] as Array<Record<string, unknown>>, sent: [] as Array<Record<string, unknown>>, run: async (_onWait?: (w: unknown) => void) => {}, insertFails: false }));

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (o: unknown) => ({ options: o }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      insert: async (r: Row) => {
        if (h.insertFails) throw new Error("x");
        h.events.push(r);
        return { error: null };
      },
    }),
    rpc: async (_: string, a: { p_turn: Row }) => (h.sent.push(a.p_turn), { data: 1, error: null }),
  },
}));
vi.mock("@/lib/channex-messages.server", async (orig) => ({ ...(await orig<Row>()), runAirbnbAiTurn: (_: unknown, __: unknown, o: { onWait?: (w: unknown) => void }) => h.run(o.onWait) }));
vi.mock("@/lib/guide-turn.server", async (orig) => ({ ...(await orig<Row>()), runGuideResumeTurn: () => h.run().then(() => "done") }));

async function dispatch(surface: "airbnb" | "guide_chat", waits?: TurnWait[]) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  if (surface === "airbnb") {
    const { dispatchAirbnbAiTurn } = await import("../channex-messages.server");
    await dispatchAirbnbAiTurn(db, { convId: ID, threadId: "t", guestName: null, guestContent: "segredo do hóspede", propertyId: ID, ownerId: ID, propertyName: "Casa", guestMessageId: ID, guestCreatedAt: null, waits }, {});
  } else {
    const { dispatchGuideResume } = await import("../guide-turn.server");
    await dispatchGuideResume(db, { conversationId: ID, messageId: ID, prop: { id: ID, name: "Casa", owner_id: ID }, guestName: null, guestMessage: "segredo do hóspede" }, {});
  }
  return h.sent.at(-1)!;
}
async function receive(body: Row): Promise<number> {
  const { Route } = await import("@/routes/api/public/ia.turno");
  const { POST } = (Route as unknown as { options: { server: { handlers: { POST: (a: unknown) => Promise<Response> } } } }).options.server.handlers;
  const request = new Request("https://x/api/public/ia/turno", { method: "POST", headers: { "x-cron-secret": "s" }, body: JSON.stringify(body) });
  return (await POST({ request })).status;
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("CRON_SECRET", "s");
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, { events: [], sent: [], insertFails: false, run: async () => void vi.setSystemTime(T0 + 30_000) });
});

describe.each(["airbnb", "guide_chat"] as const)("tempo na fila · %s", (surface) => {
  it("registra chegada e saída, sem texto do hóspede", async () => {
    const body = await dispatch(surface);
    vi.setSystemTime(T0 + 12_000);
    expect(await receive(body)).toBe(200);
    expect(h.events.map((e) => [e["event_type"], e["metadata"]])).toEqual([
      ["guest_ai.turn_arrived", { dispatched_ms: T0, arrived_ms: T0 + 12_000, wait_ms: 12_000 }],
      ["guest_ai.turn_left", { dispatched_ms: T0, arrived_ms: T0 + 12_000, wait_ms: 12_000, left_ms: T0 + 30_000 }],
    ]);
    expect(h.events[0]).toMatchObject({ conversation_id: ID, entity_id: ID, channel: surface });
    expect(JSON.stringify(h.events)).not.toContain("segredo");
  });

  it("turno que falha também registra a saída", async () => {
    h.run = async () => { throw new Error("x"); };
    expect(await receive(await dispatch(surface))).toBe(500);
    expect(h.events).toHaveLength(2);
  });

  it("sem a hora do disparo, ou com o registro fora do ar, o turno roda igual", async () => {
    const { dispatchedAt: _, ...old } = await dispatch(surface);
    expect(await receive(old)).toBe(200);
    expect(h.events).toHaveLength(0);
    h.insertFails = true;
    expect(await receive(await dispatch(surface))).toBe(200);
  });
});

it("hora inválida, no futuro ou velha demais não vira espera", () => {
  const at = (ms: number) => ({ dispatchedAt: String(ms) });
  expect(readDispatchedAt(at(T0), T0 + 5)).toBe(T0);
  expect(readDispatchedAt(at(T0 + 900), T0)).toBe(T0 + 900);
  for (const b of [null, {}, { dispatchedAt: T0 }, { dispatchedAt: "ontem" }, at(T0 + 5_000), at(T0 - MAX_DISPATCH_AGE_MS - 1)]) expect(readDispatchedAt(b, T0)).toBeNull();
});

describe("motivo da espera", () => {
  const before: TurnWait[] = [{ reason: "reservation_code", ms: 20_010, found: false }, { reason: "burst", ms: 4_002 }, { reason: "other", ms: 900 }];
  const metadata = () => h.events.map((e) => (e["metadata"] as Row)["waits"]);

  it("as esperas de antes do disparo saem na chegada; as do turno, também na saída", async () => {
    const booking = { reason: "booking_link", ms: 45_100, found: false };
    h.run = async (onWait) => onWait?.(booking);
    expect(await receive(await dispatch("airbnb", before))).toBe(200);
    expect(metadata()).toEqual([before, [...before, booking]]);
  });

  it("turno que falha depois de esperar também diz por que esperou", async () => {
    const booking = { reason: "booking_link", ms: 9_000, found: true };
    h.run = async (onWait) => { onWait?.(booking); throw new Error("x"); };
    expect(await receive(await dispatch("airbnb"))).toBe(500);
    expect(metadata()).toEqual([undefined, [booking]]);
  });

  it("o cronômetro separa cada espera, se a reserva chegou e o resto do tempo", async () => {
    let t = 1_000;
    const log = startWaitLog(() => t);
    t += 300;
    expect(await log.time("reservation_code", async () => ((t += 7_500), "COD"), (c) => c !== null)).toBe("COD");
    t += 200;
    await log.time("burst", async () => void (t += 4_000));
    expect(log.close()).toEqual([{ reason: "reservation_code", ms: 7_500, found: true }, { reason: "burst", ms: 4_000 }, { reason: "other", ms: 500 }]);
  });

  it("nada além de código conhecido, duração e sim ou não passa do corpo para o registro", () => {
    const ok = { reason: "burst", ms: 4_000 };
    expect(readWaits({ waits: [{ ...ok, text: "segredo", found: "segredo" }, { reason: "segredo", ms: 1 }, { reason: "burst", ms: "1" }, { reason: "burst", ms: -1 }, null] })).toEqual([ok]);
    for (const b of [null, {}, { waits: "burst" }]) expect(readWaits(b)).toEqual([]);
  });

  it("o webhook mede as duas esperas dele e as manda com o disparo", () => {
    const src = readFileSync("src/lib/channex-messages.server.ts", "utf8");
    const at = ["startWaitLog()", 'waitLog.time("reservation_code", () => waitForReservationCode(', 'waitLog.time("burst", ', "waits: waitLog.close()"].map((x) => src.indexOf(x));
    expect(at[0]).toBeGreaterThan(0);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
});
