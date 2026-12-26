/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pushListingSettings } from "@/lib/listing-writeback.server";

const mocks = vi.hoisted(() => ({
  target: {} as Record<string, unknown>,
  updateError: null as unknown,
  update: vi.fn(),
  request: vi.fn(),
  apply: vi.fn(),
  cache: vi.fn(),
  details: vi.fn(),
  twins: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => ({
    select: () => {
      // Consulta encadeável: `.eq().maybeSingle()` (anúncio) ou `.eq().eq()` aguardado (gêmeos).
      const chain: Record<string, unknown> = {
        eq: () => chain,
        maybeSingle: async () => ({ data: mocks.target, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "channex_twin_links" ? mocks.twins : [], error: null }).then(ok),
      };
      return chain;
    },
    insert: async () => ({ error: null }),
    delete: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
    update: (value: unknown) => { mocks.update(value); return { eq: async () => ({ error: mocks.updateError }) }; },
  }),
} }));
vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: mocks.cache }));
vi.mock("@/lib/channex-ari.server", () => ({ channexRequest: mocks.request }));
vi.mock("@/lib/channex-listing.server", () => ({
  applyListingToProperty: mocks.apply,
  fetchChannexListingDetails: mocks.details,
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
  mocks.details.mockResolvedValue(null);
  mocks.twins = [];
});

/** Leitura ao vivo com as regras do anúncio; `start` é a hora de check-in que o Airbnb mostra. */
const rules = (start: string) => ({ booking_settings: { instant_booking_allowed_category: "everyone", check_in_time_start: start, check_out_time: 11, guest_controls: { allows_pets_as_host: false, pet_capacity: null } } });

describe("envio e reflexo local do anúncio", () => {
  it("envia horário, recalcula fatos e preserva identificação", async () => {
    mocks.details.mockResolvedValueOnce(rules("14")).mockResolvedValueOnce(rules("15"));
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
  it("publicar leva o código do anúncio; sem ele nada sai", async () => {
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { published: true } })).ok).toBe(true);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ method: "PUT", path: "/channels/channel/execute/publish", body: { listing_id: "123456" } }));
    mocks.request.mockClear();
    mocks.target["airbnb_listing_id"] = null;
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { published: false } })).ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("pedido igual não gera envio", async () => {
    mocks.details.mockResolvedValue(rules("14"));
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "14:00" } })).ok).toBe(true);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("regras do anúncio: sem a leitura ao vivo, nada é enviado", async () => {
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } });
    expect(r).toMatchObject({ ok: false, sent: [] });
    expect(r.errors[0]).toMatch(/nada foi alterado/);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("política e controles partem do que o Airbnb tem agora, não da cópia guardada", async () => {
    mocks.target["raw_settings"] = { booking_setting: { instant_booking_allowed_category: "everyone", guest_controls: { allows_pets_as_host: true, allows_events_as_host: true } } };
    const now = { ...rules("14").booking_settings, guest_controls: { allows_pets_as_host: false, allows_events_as_host: false, allows_smoking_as_host: false } };
    mocks.details.mockResolvedValueOnce({ booking_settings: now }).mockResolvedValueOnce({ booking_settings: { ...now, guest_controls: { ...now.guest_controls, allows_smoking_as_host: true } } });
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { guest_controls: { allows_smoking_as_host: true } } });
    expect(r.ok).toBe(true);
    expect((mocks.request.mock.calls[0]![0].body as any).data.guest_controls).toEqual({ allows_pets_as_host: false, allows_events_as_host: false, allows_smoking_as_host: true });
  });
  it("o Airbnb não mostrou a regra depois do envio ⇒ não é sucesso, e fica guardado o que vale lá", async () => {
    mocks.details.mockResolvedValue(rules("14"));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } });
    expect(r).toMatchObject({ ok: false, sent: ["listing_booking_settings"] });
    expect(r.errors.join(" ")).toMatch(/não confirmou/);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ raw_settings: expect.objectContaining({ live_listing: expect.objectContaining({ booking_settings: expect.objectContaining({ check_in_time_start: "14" }) }) }) }));
  });
  it("releitura indisponível: avisa que não conferiu", async () => {
    mocks.details.mockResolvedValueOnce(rules("14")).mockResolvedValue(null);
    expect((await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } })).errors.join(" ")).toMatch(/não consegui conferir/);
  });
  it("falha ao persistir o reflexo não é sucesso", async () => {
    mocks.updateError = { message: "failure" };
    mocks.details.mockResolvedValueOnce(rules("14")).mockResolvedValueOnce(rules("15"));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { checkin_time: "15:00" } });
    expect(r.ok).toBe(false);
    expect(r.sent).toEqual(["listing_booking_settings"]);
    expect(mocks.apply).not.toHaveBeenCalled();
  });
});
describe("taxas do anúncio pelo Dossiê (15/12/2026)", () => {
  const fee = (fee_type: string, amount: number, extra: Record<string, unknown> = {}) => ({ fee_type, amount, amount_type: "flat", offline: false, charge_type: "PER_GROUP", charge_period: "PER_BOOKING", ...extra });
  const CLEAN = fee("PASS_THROUGH_CLEANING_FEE", 260);
  const SHORT = fee("PASS_THROUGH_SHORT_TERM_CLEANING_FEE", 170);
  const live = (fees: unknown[], pets = true) => ({
    pricing_settings: { listing_currency: "BRL", default_daily_price: 290, guests_included: 4, price_per_extra_person: 90, standard_fees: fees },
    availability_rules: { booking_lead_time: 1, max_days_notice: 270, default_min_nights: 2, default_max_nights: 360, turnover_days: 0, seasonal_min_nights: [{ start_date: "2026-12-23", end_date: "2026-12-28", min_nights: 4 }] },
    booking_settings: { guest_controls: { allows_pets_as_host: pets } },
  });
  const sentBody = () => mocks.request.mock.calls[0]![0].body as Record<string, any>;

  it("sem a leitura ao vivo do anúncio, nada é enviado", async () => {
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/nada foi alterado/);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("troca só a taxa editada; as demais, o Preço Básico e os hóspedes voltam idênticos", async () => {
    mocks.details.mockResolvedValueOnce(live([CLEAN, SHORT])).mockResolvedValueOnce(live([{ ...CLEAN, amount: 300 }, SHORT]));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r).toMatchObject({ ok: true, sent: ["listing_fee_settings"] });
    expect(sentBody()).toEqual({ pricing_settings: { currency: "BRL", default_daily_price: 290, guests_included: 4, price_per_extra_person: 90, standard_fees: [{ ...CLEAN, amount: 300 }, SHORT] } });
    // O que o Airbnb mostrou depois do envio é o que fica guardado para o Dossiê.
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ raw_settings: expect.objectContaining({ live_listing: expect.objectContaining({ pricing_settings: expect.objectContaining({ standard_fees: [{ ...CLEAN, amount: 300 }, SHORT] }) }) }) }));
  });

  it("zero remove só aquela taxa", async () => {
    mocks.details.mockResolvedValueOnce(live([CLEAN, SHORT])).mockResolvedValueOnce(live([CLEAN]));
    await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_SHORT_TERM_CLEANING_FEE", amount: 0 }] } });
    expect(sentBody().pricing_settings.standard_fees).toEqual([CLEAN]);
  });

  it("taxa de pet é recusada aqui quando o anúncio não aceita animais", async () => {
    mocks.details.mockResolvedValue(live([CLEAN], false));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_PET_FEE", amount: 90 }] } });
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/Animais de estimação/);
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("Airbnb mostra outra coisa depois do envio ⇒ não é sucesso", async () => {
    mocks.details.mockResolvedValueOnce(live([CLEAN])).mockResolvedValueOnce(live([CLEAN]));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/não confirmou/);
  });

  it("anúncio gêmeo recebe a mesma taxa a partir da própria leitura", async () => {
    mocks.twins = [{ channel_id: "channel", twin_listing_id: "999999", twin_rate_plan_id: "twin-rate" }];
    mocks.cache.mockResolvedValue({ data: { attributes: { rate_plans: [{ id: "mapping", rate_plan_id: "rate" }, { id: "twin-mapping", rate_plan_id: "twin-rate" }] } } });
    mocks.details
      .mockResolvedValueOnce(live([CLEAN, SHORT]))
      .mockResolvedValueOnce(live([{ ...CLEAN, amount: 300 }, SHORT]))
      .mockResolvedValueOnce({ ...live([{ ...CLEAN, amount: 160 }]), pricing_settings: { listing_currency: "BRL", default_daily_price: 220, guests_included: 2, price_per_extra_person: 29, standard_fees: [{ ...CLEAN, amount: 160 }] } })
      .mockResolvedValueOnce(live([{ ...CLEAN, amount: 300 }]));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r.ok).toBe(true);
    const twin = mocks.request.mock.calls[1]![0];
    expect(twin.path).toBe("/channels/channel/mappings/twin-mapping/pricing_settings");
    expect(twin.body.pricing_settings).toEqual({ currency: "BRL", default_daily_price: 220, guests_included: 2, price_per_extra_person: 29, standard_fees: [{ ...CLEAN, amount: 300 }] });
  });

  it("gêmeo que não mostra a taxa depois do envio vira aviso", async () => {
    mocks.twins = [{ channel_id: "channel", twin_listing_id: "999999", twin_rate_plan_id: "twin-rate" }];
    mocks.cache.mockResolvedValue({ data: { attributes: { rate_plans: [{ id: "mapping", rate_plan_id: "rate" }, { id: "twin-mapping", rate_plan_id: "twin-rate" }] } } });
    mocks.details.mockResolvedValueOnce(live([CLEAN])).mockResolvedValueOnce(live([{ ...CLEAN, amount: 300 }])).mockResolvedValue(live([CLEAN]));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r.errors.join(" ")).toMatch(/anúncio gêmeo/);
  });

  it("regra de estadia vai com o bloco inteiro lido do Airbnb (noites mínimas por data intactas)", async () => {
    mocks.details.mockResolvedValueOnce(live([CLEAN])).mockResolvedValue({ ...live([CLEAN]), availability_rules: { ...live([CLEAN]).availability_rules, turnover_days: 1 } });
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { availability: { turnover_days: 1 } } });
    expect(r.ok).toBe(true);
    expect(sentBody()).toEqual({ availability_settings: { booking_lead_time: 1, max_days_notice: 270, default_min_nights: 2, default_max_nights: 360, turnover_days: 1, seasonal_min_nights: [{ start_date: "2026-12-23", end_date: "2026-12-28", min_nights: 4 }] } });
  });

  it("Preço Básico continua recusado mesmo junto de uma taxa", async () => {
    mocks.details.mockResolvedValue(live([CLEAN]));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch: { pricing: { default_daily_price: 350 }, fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 300 }] } });
    expect(r.ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});

describe("campo dinâmico do anúncio (16/12/2026)", () => {
  const live = (flag: boolean) => ({
    pricing_settings: { listing_currency: "BRL", default_daily_price: 290, guests_included: 4, price_per_extra_person: 90, standard_fees: [] },
    availability_rules: { booking_lead_time: 1, max_days_notice: 270, default_min_nights: 2, default_max_nights: 360, turnover_days: 0, allow_rtb_above_max_nights: flag },
    booking_settings: { guest_controls: { allows_pets_as_host: true } },
  });
  const patch = { dynamic: [{ block: "availability" as const, key: "allow_rtb_above_max_nights", value: "true" }] };

  it("sem a leitura ao vivo, nada é enviado", async () => {
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch });
    expect(r.ok).toBe(false);
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("envia e só vale depois de o Airbnb confirmar", async () => {
    mocks.details.mockResolvedValueOnce(live(false)).mockResolvedValueOnce(live(true));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch });
    expect(r).toMatchObject({ ok: true, sent: ["listing_availability_settings"] });
    expect((mocks.request.mock.calls[0]![0].body as Record<string, any>)["availability_settings"]).toMatchObject({ allow_rtb_above_max_nights: true, default_min_nights: 2 });
  });
  it("Airbnb não refletiu o campo ⇒ não é sucesso, e o Dossiê guarda o que está valendo", async () => {
    mocks.details.mockResolvedValueOnce(live(false)).mockResolvedValueOnce(live(false));
    const r = await pushListingSettings({ propertyId: "property", userId: "user", patch });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/não confirmou/);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ raw_settings: expect.objectContaining({ live_listing: expect.objectContaining({ availability_rules: expect.objectContaining({ allow_rtb_above_max_nights: false }) }) }) }));
  });
});
