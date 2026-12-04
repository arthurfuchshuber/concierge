import { beforeEach, describe, expect, it, vi } from "vitest";
import { pushListingSettings } from "@/lib/listing-writeback.server";

const mocks = vi.hoisted(() => ({
  target: {} as Record<string, unknown>,
  updateError: null as unknown,
  update: vi.fn(),
  request: vi.fn(),
  apply: vi.fn(),
  cache: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.target, error: null }) }) }),
    insert: async () => ({ error: null }),
    update: (value: unknown) => { mocks.update(value); return { eq: async () => ({ error: mocks.updateError }) }; },
  }),
} }));
vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: mocks.cache }));
vi.mock("@/lib/channex-ari.server", () => ({ channexRequest: mocks.request }));
vi.mock("@/lib/channex-listing.server", () => ({
  applyListingToProperty: mocks.apply,
  normalizeListing: (meta: Record<string, unknown>, settings: Record<string, any>) => [{ key: "identificacao", title: "Identificação", content: meta["title"] }, { key: "horarios", title: "Horários", content: settings["booking_setting"]?.check_in_time_start }],
  publicFacts: () => [],
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateError = null;
  mocks.target = { owner_id: "owner", airbnb_listing_id: "123456", channex_channel_id: "channel", channex_rate_plan_id: "rate", sync_paused_at: null, listing_meta: { title: "Imóvel" }, raw_settings: { booking_setting: { instant_booking_allowed_category: "everyone", check_in_time_start: "14" } }, normalized: {} };
  mocks.cache.mockResolvedValue({ data: { attributes: { rate_plans: [{ id: "mapping", rate_plan_id: "rate" }] } } });
  mocks.request.mockResolvedValue({ ok: true, status: 200, json: {}, error: null });
  mocks.apply.mockResolvedValue({ title: "Imóvel" });
});

describe("envio e reflexo local do anúncio", () => {
  it("envia horário, recalcula fatos e preserva identificação", async () => {
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } });
    expect(r.ok).toBe(true);
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ body: { channel_rate_plan_id: "mapping", data: { instant_booking_allowed_category: "everyone", check_in_time_start: "15" } } }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ normalized: expect.objectContaining({ facts: [{ key: "identificacao", title: "Identificação", content: "Imóvel" }, { key: "horarios", title: "Horários", content: "15" }] }) }));
    expect(mocks.apply).toHaveBeenCalledWith(expect.objectContaining({ meta: { title: "Imóvel" } }));
  });
  it("não envia para anúncio pausado", async () => {
    mocks.target["sync_paused_at"] = "2026-12-04T00:00:00Z";
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkout_time: "10:00" } })).ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("conexão incompleta não é sucesso", async () => {
    mocks.target["channex_rate_plan_id"] = null;
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkout_time: "10:00" } })).ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("pedido inválido não aplica parcialmente os outros campos", async () => {
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:30", checkout_time: "10:00" } })).ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("preço permanece sob controle externo", async () => {
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { pricing: { default_daily_price: 350 } } })).ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("pedido igual não gera envio", async () => {
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "14:00" } })).ok).toBe(true);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("falha ao persistir o reflexo não é sucesso", async () => {
    mocks.updateError = { message: "failure" };
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } });
    expect(r.ok).toBe(false);
    expect(r.sent).toEqual(["listing_booking_settings"]);
    expect(mocks.apply).not.toHaveBeenCalled();
  });
});