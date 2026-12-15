/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mapped: false, pending: false, persistFails: false, twins: [] as any[], dates: {} as any, align: { updated: true } as any, calls: [] as string[] }));
const database = {
  from(table: string) {
    let kind = "";
    const result = () => {
      if (table === "channex_account_settings") return { data: { operation_mode: "full" }, error: null };
      if (table === "channex_twin_links") return { data: state.twins, error: null };
      if (table === "channex_raw_records") return { data: state.pending ? [{ property_id: "P", payload: { pending: true } }] : [], error: null };
      const row = { property_id: "P", channex_channel_id: "C", airbnb_listing_id: "L", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", properties: { name: "Teste" } };
      return { data: kind === "single" ? row : [row], error: null };
    };
    const q: any = { select: () => q, eq: () => q, is: () => q, not: () => q, in: () => q, maybeSingle: () => { kind = "single"; return Promise.resolve(result()); }, single: () => { kind = "single"; return Promise.resolve(result()); }, then: (f: any) => Promise.resolve(result()).then(f) };
    return q;
  },
};
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database }));
vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: async () => ({ data: { attributes: { rate_plans: state.mapped ? [{ settings: { listing_id: "L", availability_rule: { max_days_notice: 30 } } }] : [] } } }), refreshChannel: vi.fn() }));
vi.mock("@/lib/channex-mapping.server", () => ({ todayLocalIso: () => "2026-12-15", safeMapAirbnbListing: async () => { state.calls.push("map"); state.mapped = true; } }));
vi.mock("@/lib/channex-ari.server", () => ({ applyCalendarChanges: async () => { state.calls.push("heal"); }, flushAriOutbox: async () => ({ batches: [{ kind: "restrictions", ok: false }] }) }));
vi.mock("@/lib/channex-pricing-align.server", () => ({
  setFullConnectPending: async () => { state.calls.push("persist"); if (state.persistFails) throw new Error("storage"); state.pending = true; },
  syncListingBasePriceToMinRate: async () => { state.calls.push("align"); return state.align; },
  alignmentSucceeded: (r: any) => (r.updated || r.reason === "already_aligned") && !r.twinFailures?.length,
}));
vi.mock("@/lib/channex-listing.server", () => ({ scrapePublicListingForProperty: async () => { state.calls.push("scrape"); } }));

import { confirmFullConnection } from "@/lib/channex-full-connect.server";

beforeEach(() => {
  state.mapped = false; state.pending = false; state.persistFails = false; state.twins = []; state.calls = []; state.align = { updated: true };
  state.dates = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [new Date(Date.UTC(2026, 11, 15 + i)).toISOString().slice(0, 10), { rate: 250, min_stay_arrival: 2 }]));
  process.env["CHANNEX_API_KEY"] = "test";
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("CP-TWIN")) { state.calls.push("twin-read"); return new Response(JSON.stringify({ data: { "RP-TWIN": state.dates } })); }
    const query = new URL(url).searchParams;
    const from = query.get("filter[date][gte]") ?? "";
    const to = query.get("filter[date][lte]") ?? "9999";
    const days = Object.fromEntries(Object.entries(state.dates).filter(([date]) => date >= from && date <= to));
    return new Response(JSON.stringify({ data: { RP: days } }));
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Ativação Full resistente a falhas", () => {
  it("protege gêmeos antes de mapear e espera o alinhamento antes do sucesso", async () => {
    state.twins = [{ twin_channex_property_id: "CP-TWIN", twin_room_type_id: "RT-TWIN", twin_rate_plan_id: "RP-TWIN" }];
    expect(await confirmFullConnection("O", "P", "U")).toMatchObject({ ok: true, already: false });
    expect(state.calls).toEqual(["twin-read", "persist", "map", "align", "scrape"]);
  });
  it("gêmeo incompleto barra o mapeamento", async () => {
    state.twins = [{ twin_channex_property_id: "CP-TWIN" }];
    expect(await confirmFullConnection("O", "P", "U")).toEqual({ ok: false, reason: "twin_no_rates" });
    expect(state.calls).not.toContain("map");
  });
  it("não perde falha de alinhamento depois do mapping e permite nova tentativa", async () => {
    state.align = { updated: false, reason: "channex_rejected" };
    expect(await confirmFullConnection("O", "P", "U")).toEqual({ ok: false, reason: "alignment_pending" });
    expect(state.pending).toBe(true);
    state.calls = []; state.align = { updated: true };
    expect(await confirmFullConnection("O", "P", "U")).toMatchObject({ ok: true, already: false });
    expect(state.calls).toContain("align");
  });
  it("falha ao persistir impede mapping e evita pendência perdida", async () => {
    state.persistFails = true;
    await expect(confirmFullConnection("O", "P", "U")).rejects.toThrow("storage");
    expect(state.calls).not.toContain("map");
  });
  it("retorna contagem e primeira data ausente", async () => {
    delete state.dates["2026-12-17"];
    expect(await confirmFullConnection("O", "P", "U")).toEqual({ ok: false, reason: "no_rates", progress: { priced: 29, required: 30, firstMissing: "2026-12-17" } });
    expect(state.calls).not.toContain("map");
  });
  it("falha no envio da cura D+0 impede mapping", async () => {
    state.dates["2026-12-15"] = { rate: 100 };
    expect(await confirmFullConnection("O", "P", "U")).toEqual({ ok: false, reason: "no_rates" });
    expect(state.calls).toEqual(["heal"]);
  });
});