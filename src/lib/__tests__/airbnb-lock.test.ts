/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** UMA ALTERAÇÃO POR VEZ (M3.39, A5): banco com chave única de verdade e um Airbnb que substitui o bloco inteiro. */
const h = vi.hoisted(() => ({
  locks: new Map<string, string>(),
  dbDown: false,
  listing: {} as any,
  channelUnits: [] as string[],
  raw: {} as any,
  restored: vi.fn(async (_a: any) => ({})),
  request: vi.fn(),
}));
/** O segundo pedido começa com o primeiro ainda no meio (o simulador de módulos não aceita imports no mesmo instante). */
const midway = <T>(fn: () => Promise<T>) => later(10).then(fn);
const later = (ms = 100) => new Promise((r) => setTimeout(r, ms));

function builder(table: string) {
  let op = "select";
  let payload: any;
  const eq: Record<string, any> = {};
  const run = () => {
    if (table !== "channex_unit_locks")
      return {
        data: table === "property_listing_raw_data" && op === "select" ? h.raw : [],
        error: null,
      };
    if (h.dbDown) return { data: null, error: { code: "57P01", message: "banco fora" } };
    const id = eq["property_id"];
    const held = h.locks.get(id);
    const mine = held !== undefined && (eq["locked_at"] === undefined || eq["locked_at"] === held);
    if (op === "insert") {
      if (h.locks.has(payload.property_id))
        return { data: null, error: { code: "23505", message: "repetido" } };
      h.locks.set(payload.property_id, payload.locked_at);
      return { data: null, error: null };
    }
    if (op === "select") return { data: held ? { locked_at: held } : null, error: null };
    if (mine && op === "update") h.locks.set(id, payload.locked_at);
    if (mine && op === "delete") h.locks.delete(id);
    return { data: mine ? [{ property_id: id }] : [], error: null };
  };
  const b: any = {
    select: () => b,
    insert: (p: any) => ((op = "insert"), (payload = p), b),
    update: (p: any) => ((op = "update"), (payload = p), b),
    delete: () => ((op = "delete"), b),
    eq: (k: string, v: any) => ((eq[k] = v), b),
    maybeSingle: () => b,
    then: (a: any, z: any) => Promise.resolve().then(run).then(a, z),
  };
  return b;
}
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => builder(t) },
}));
vi.mock("@/lib/channex-channel-cache.server", () => ({
  getChannelCached: async () => ({
    data: { attributes: { rate_plans: [{ id: "M", rate_plan_id: "RP" }] } },
  }),
}));
vi.mock("@/lib/channex-listing.server", () => ({
  applyListingToProperty: (a: any) => h.restored(a),
  fetchChannexListingDetails: async () => (await later(), structuredClone(h.listing)),
  normalizeListing: () => [],
  publicFacts: () => [],
}));
vi.mock("@/lib/channex-ari.server", () => ({
  channexRequest: async (c: any) => {
    h.request(c);
    await later();
    h.listing.pricing_settings = { ...c.body.pricing_settings, listing_currency: "BRL" };
    return { ok: true, status: 200, json: {}, error: null };
  },
}));

import {
  LockBusyError,
  LockNotAcquiredError,
  lockIdOf,
  withAirbnbLock,
} from "@/lib/airbnb-lock.server";
import { pushListingSettings, pushOrRestore } from "@/lib/listing-writeback.server";
import { addUnitToChannel } from "@/lib/channex-twins.server";

beforeEach(() => {
  h.locks.clear();
  h.dbDown = false;
  h.restored.mockClear();
  h.request.mockReset();
  vi.useFakeTimers();
  vi.stubEnv("CHANNEX_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
/** Relógio simulado a passos, com uma folga real para os módulos carregados no meio do caminho. */
const realTimeout = globalThis.setTimeout;
async function run<T>(p: Promise<T>): Promise<T> {
  let done = false;
  const g = p.then(
    (v) => ({ v }),
    (e) => ({ e }),
  ) as Promise<any>;
  void g.then(() => (done = true));
  while (!done) {
    await vi.advanceTimersByTimeAsync(100);
    await new Promise((r) => realTimeout(r, 3));
  }
  const r = await g;
  if ("e" in r) throw r.e;
  return r.v;
}

describe("withAirbnbLock", () => {
  it("a segunda espera a primeira; chaves diferentes não se esperam", async () => {
    const log: string[] = [];
    const job = (key: string, name: string) =>
      withAirbnbLock(
        key,
        10_000,
        async () => (log.push(`${name}+`), await later(1000), log.push(`${name}-`)),
      );
    await run(
      Promise.all([job("a", "1"), midway(() => job("a", "2")), midway(() => job("b", "3"))]),
    );
    expect(log.indexOf("2+")).toBeGreaterThan(log.indexOf("1-"));
    expect(log.indexOf("3+")).toBeLessThan(log.indexOf("1-"));
    expect(h.locks.size).toBe(0);
  });
  it("ocupada além da espera: não roda e avisa em linguagem simples", async () => {
    h.locks.set(await lockIdOf("a"), new Date().toISOString());
    const fn = vi.fn();
    await expect(run(withAirbnbLock("a", 1000, fn))).rejects.toBeInstanceOf(LockBusyError);
    expect(fn).not.toHaveBeenCalled();
  });
  it("trava esquecida vence e é assumida; o dono antigo não solta a do novo", async () => {
    const old = new Date(Date.now() - 6 * 60_000).toISOString();
    h.locks.set(await lockIdOf("a"), old);
    expect(
      await run(withAirbnbLock("a", 0, async () => h.locks.get(await lockIdOf("a")) !== old)),
    ).toBe(true);
    await run(
      withAirbnbLock("a", 0, async () => void h.locks.set(await lockIdOf("a"), "de-outro")),
    );
    expect(h.locks.get(await lockIdOf("a"))).toBe("de-outro");
  });
  it("erro dentro da trava a solta; banco fora não deixa passar sem trava", async () => {
    await expect(
      run(withAirbnbLock("a", 0, async () => Promise.reject(new Error("x")))),
    ).rejects.toThrow("x");
    expect(h.locks.size).toBe(0);
    h.dbDown = true;
    const fn = vi.fn();
    await expect(run(withAirbnbLock("a", 0, fn))).rejects.toBeInstanceOf(LockNotAcquiredError);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("alterações simultâneas", () => {
  const fee = (fee_type: string, amount: number) => ({
    fee_type,
    amount,
    amount_type: "flat",
    offline: false,
    charge_type: "PER_GROUP",
    charge_period: "PER_BOOKING",
  });
  const listed = () => {
    h.raw = {
      owner_id: "O",
      airbnb_listing_id: "123456",
      channex_channel_id: "C",
      channex_rate_plan_id: "RP",
      raw_settings: {},
      normalized: {},
    };
    h.listing = {
      pricing_settings: {
        listing_currency: "BRL",
        default_daily_price: 290,
        guests_included: 4,
        price_per_extra_person: 90,
        standard_fees: [fee("PASS_THROUGH_CLEANING_FEE", 200), fee("PASS_THROUGH_LINEN_FEE", 50)],
      },
      availability_rules: { default_min_nights: 1 },
      booking_settings: { guest_controls: {} },
    };
  };
  it("duas taxas editadas ao mesmo tempo: as duas ficam no Airbnb", async () => {
    listed();
    const edit = (fee_type: string, amount: number) =>
      pushListingSettings({
        propertyId: "P",
        userId: "U",
        patch: { fees: [{ fee_type, amount }] },
      });
    const r = await run(
      Promise.all([
        edit("PASS_THROUGH_CLEANING_FEE", 300),
        midway(() => edit("PASS_THROUGH_LINEN_FEE", 80)),
      ]),
    );
    expect(r.map((x) => x.errors)).toEqual([[], []]);
    expect(h.listing.pricing_settings.standard_fees.map((f: any) => f.amount)).toEqual([300, 80]);
  });
  const cleaning = {
    propertyId: "P",
    userId: "U",
    source: "dossie",
    patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] },
  };
  it("trava indisponível por falha do banco: recusa simples, nada enviado e o sistema volta ao valor do Airbnb", async () => {
    listed();
    h.dbDown = true;
    const r = await run(pushOrRestore(cleaning));
    expect(r).toMatchObject({ ok: false, sent: [] });
    expect(r.errors).toEqual([
      "Não foi possível começar esta alteração agora. Nada foi alterado. Tente de novo em instantes.",
    ]);
    expect(h.request).not.toHaveBeenCalled();
    expect(h.restored).toHaveBeenCalledWith(
      expect.objectContaining({ propertyId: "P", listingId: "123456" }),
    );
  });
  it("erro no meio da alteração não vira 'nada foi alterado'", async () => {
    listed();
    h.request.mockImplementation(() => {
      throw new Error("conexão caiu durante o envio");
    });
    const r = await run(pushOrRestore(cleaning));
    expect(r).toMatchObject({ ok: false, errors: [expect.stringContaining("não consegui confirmar o envio")] });
    expect(h.locks.size).toBe(0);
  });
  it("duas unidades incluídas na mesma conta ao mesmo tempo: nenhuma some da lista", async () => {
    h.channelUnits = ["U0"];
    vi.stubGlobal("fetch", async (_u: string, init?: any) => {
      await later();
      if (init?.method === "PUT") h.channelUnits = JSON.parse(init.body).channel.properties;
      return new Response(JSON.stringify({ data: { attributes: { properties: h.channelUnits } } }));
    });
    await run(
      Promise.all([addUnitToChannel("C", "U1"), midway(() => addUnitToChannel("C", "U2"))]),
    );
    expect(h.channelUnits).toEqual(["U0", "U1", "U2"]);
    expect(await run(addUnitToChannel("C", "U1"))).toBe(false);
  });
  it("conta sem lista na resposta: nada é gravado", async () => {
    const put = vi.fn();
    vi.stubGlobal(
      "fetch",
      async (_u: string, init?: any) => (init?.method === "PUT" && put(), new Response("<html>")),
    );
    await expect(run(addUnitToChannel("C", "U1"))).rejects.toThrow("Nada foi alterado");
    expect(put).not.toHaveBeenCalled();
  });
});
