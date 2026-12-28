import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * M8 (26/12/2026): a marca de leitura do anúncio (`synced_at`) é renovada quando a leitura foi confirmada, mude algo ou
 * não. Antes só mudava com alteração, e após 72 h taxas e regras corretas eram tratadas como vencidas.
 */
type Row = Record<string, unknown>;
const st = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  patches: [] as Record<string, unknown>[],
  updateError: null as null | { message: string },
  pauseDuringRead: false,
  details: vi.fn(),
  direct: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const listing = () => {
    let patch: Record<string, unknown> | null = null;
    let onlyActive = false;
    const run = () => {
      const blocked = onlyActive && st.row.sync_paused_at != null;
      if (!patch) return { data: blocked ? [] : [structuredClone(st.row)], error: null };
      if (st.updateError) return { data: null, error: st.updateError };
      if (blocked) return { data: [], error: null };
      st.patches.push(patch);
      Object.assign(st.row, patch);
      return { data: [{ property_id: st.row.property_id }], error: null };
    };
    const q = {
      select: () => q, not: () => q, eq: () => q, in: () => q,
      is: (col: string) => { if (col === "sync_paused_at") onlyActive = true; return q; },
      update: (p: Record<string, unknown>) => { patch = p; return q; },
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
    };
    return q;
  };
  const other = (): unknown => {
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) : () => q),
    });
    return q;
  };
  return { supabaseAdmin: { from: (t: string) => (t === "property_listing_raw_data" ? listing() : other()) } };
});
vi.mock("@/lib/channex-raw.server", () => ({ saveRawRecords: vi.fn(async () => undefined), channexPropertyOf: () => null }));
vi.mock("@/lib/airbnb-host-api.server", () => ({ fetchAirbnbHostListingData: st.direct }));

import { backfillHostListings } from "@/lib/channex-listing.server";
import { hostListingFromChannexDetails } from "@/lib/airbnb-host-api";
import { isCompleteLiveListing } from "@/lib/listing-writeback";

const LISTING = "123456789";
const OLD = "2026-12-24T14:00:00.000Z";
const NOW = new Date("2026-12-27T09:00:00.000Z");
const BLOCKS = {
  pricing_settings: { listing_currency: "BRL", default_daily_price: 200 },
  availability_rules: { default_min_nights: 2 },
  booking_settings: { check_in_time_start: "15", check_out_time: "11" },
};
const details = (over: Row = {}): Row => ({ id: LISTING, name: "Casa Teste", ...BLOCKS, ...over });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("CHANNEX_API_KEY", "chave-de-teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
  st.row = {
    property_id: "p1", airbnb_listing_id: LISTING, channex_channel_id: "0a1b2c3d-0000-4000-8000-000000000001",
    listing_meta: { title: "Casa Teste" }, raw_settings: { live_listing: structuredClone(BLOCKS) }, normalized: {},
    synced_at: OLD, sync_paused_at: null,
  };
  st.patches = [];
  st.updateError = null;
  st.pauseDuringRead = false;
  st.details.mockReset().mockResolvedValue(details());
  st.direct.mockReset().mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn(async () => {
    const listing = await st.details();
    if (st.pauseDuringRead) st.row.sync_paused_at = NOW.toISOString();
    return listing
      ? new Response(JSON.stringify({ data: { listing } }), { status: 200, headers: { "content-type": "application/json" } })
      : new Response("{}", { status: 503 });
  }));
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); };
});

const round = () => backfillHostListings({ channelListingsRead: [LISTING] });

describe("marca de leitura do anúncio", () => {
  it("leitura completa e IGUAL à guardada renova, sem regravar as configurações", async () => {
    expect(await round()).toEqual({ checked: 1, updated: 1, failed: 0 });
    expect(st.row.synced_at).toBe(NOW.toISOString());
    expect(st.patches[0]).not.toHaveProperty("raw_settings");
  });

  it("leitura completa e DIFERENTE renova e grava as configurações novas na mesma gravação", async () => {
    st.details.mockResolvedValue(details({ pricing_settings: { default_daily_price: 250 } }));
    await round();
    expect(st.patches).toHaveLength(1);
    expect(st.patches[0]).toMatchObject({ synced_at: NOW.toISOString(), raw_settings: { live_listing: { pricing_settings: { default_daily_price: 250 } } } });
  });

  for (const block of ["pricing_settings", "availability_rules", "booking_settings"] as const) {
    for (const [label, value] of [["ausente", undefined], ["vazio", {}]] as const) {
      it(`bloco ${block} ${label}: grava o que leu e não renova`, async () => {
        st.details.mockResolvedValue(details({ [block]: value }));
        expect((await round()).updated).toBe(1);
        expect(st.row.synced_at).toBe(OLD);
      });
    }
  }

  it("leitura reserva (API direta do Airbnb) não renova", async () => {
    st.details.mockResolvedValue(null);
    st.direct.mockResolvedValue(hostListingFromChannexDetails(LISTING, { data: { listing: details() } }));
    expect((await round()).updated).toBe(1);
    expect(st.row.synced_at).toBe(OLD);
  });

  it("sem nenhuma leitura não grava e conta como falha", async () => {
    st.details.mockResolvedValue(null);
    expect(await round()).toEqual({ checked: 1, updated: 0, failed: 1 });
    expect(st.patches).toHaveLength(0);
  });

  it("anúncio pausado nem é lido", async () => {
    st.row.sync_paused_at = OLD;
    expect((await round()).checked).toBe(0);
    expect(st.row.synced_at).toBe(OLD);
  });

  it("anúncio pausado DURANTE a leitura não é gravado nem conta como atualizado", async () => {
    st.pauseDuringRead = true;
    expect(await round()).toEqual({ checked: 1, updated: 0, failed: 1 });
    expect(st.row.synced_at).toBe(OLD);
  });

  it("canal não lido, ou só outro anúncio lido, não renova", async () => {
    await backfillHostListings({ channelListingsRead: [] });
    await backfillHostListings({ channelListingsRead: ["987654321"] });
    expect(st.patches).toHaveLength(2);
    expect(st.row.synced_at).toBe(OLD);
  });

  it("chamada avulsa, sem o resultado da leitura do canal, não renova", async () => {
    await backfillHostListings();
    expect(st.patches).toHaveLength(1);
    expect(st.row.synced_at).toBe(OLD);
  });

  it("gravação recusada pelo banco conta como falha, não como sucesso", async () => {
    st.updateError = { message: "recusado" };
    expect(await round()).toEqual({ checked: 1, updated: 0, failed: 1 });
    expect(st.row.synced_at).toBe(OLD);
  });

  it("leitura completa exige os três blocos com conteúdo", () => {
    expect(isCompleteLiveListing(BLOCKS)).toBe(true);
    expect(isCompleteLiveListing(null)).toBe(false);
  });
});
