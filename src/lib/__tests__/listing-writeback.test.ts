import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildWriteback, coerceDynamic, diffBidirectional, dynamicListingFields, effectiveListingSettings, hourOf, mergeIntoSettings, withLiveListing, withLivePricing } from "@/lib/listing-writeback";

const current = {
  booking_setting: {
    instant_booking_allowed_category: "everyone",
    check_in_time_start: "14",
    cancellation_policy_settings: { cancellation_policy_category: "moderate", non_refundable_price_factor: 0.9 },
    guest_controls: { allows_pets_as_host: true, pet_capacity: 2 },
  },
  pricing_setting: { currency: "BRL", default_daily_price: 300, guests_included: 2, price_per_extra_person: 30 },
};

describe("envio de volta ao Airbnb", () => {
  it("horário só em hora cheia", () => {
    expect(hourOf("15:00")).toEqual({ ok: true, hour: "15" });
    expect(hourOf("15:30").ok).toBe(false);
  });
  it("monta update_booking_setting no formato da Channex", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { checkin_time: "15:00", checkout_time: "11:00", cancellation_category: "firm" } });
    expect(r.errors).toEqual([]);
    expect(r.requests).toHaveLength(1);
    const q = r.requests[0]!;
    expect(q.path).toBe("/channels/c1/execute/update_booking_setting");
    expect((q.body as any).channel_rate_plan_id).toBe("m1");
    expect((q.body as any).data).toMatchObject({ instant_booking_allowed_category: "everyone", check_in_time_start: "15", check_out_time: 11 });
    expect((q.body as any).data.cancellation_policy_settings).toEqual({ cancellation_policy_category: "firm", non_refundable_price_factor: 0.9 });
  });
  it("não desliga reserva instantânea nem aceita minutos", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { instant_booking: false, checkin_time: "15:30" } });
    expect(r.requests).toHaveLength(0);
    expect(r.errors).toHaveLength(2);
  });
  it("preço respeita os limites e mescla o que já existe", () => {
    const ok = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { pricing: { default_daily_price: 350 } } });
    expect(ok.requests[0]!.isPricing).toBe(true);
    expect((ok.requests[0]!.body as any).pricing_settings).toMatchObject({ currency: "BRL", default_daily_price: 350, guests_included: 2, price_per_extra_person: 30 });
    const bad = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { pricing: { default_daily_price: 5 } } });
    expect(bad.requests).toHaveLength(0);
  });
  it("estadia mínima/máxima vai em availability_settings", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { availability: { default_min_nights: 2 } } });
    expect(r.requests[0]!.path).toBe("/channels/c1/mappings/m1/availability_settings");
  });
  it("publicar e despublicar dizem QUAL é o anúncio (corpo inteiro)", () => {
    const build = (patch: Record<string, unknown>) => buildWriteback({ channelId: "c1", mappingId: "m1", listingId: "123", current, patch });
    expect(build({ published: true }).requests).toMatchObject([{ method: "PUT", path: "/channels/c1/execute/publish" }]);
    expect(build({ published: true }).requests[0]!.body).toEqual({ listing_id: "123" });
    expect(build({ published: false }).requests).toMatchObject([{ method: "PUT", path: "/channels/c1/execute/unpublish" }]);
    expect(build({ published: false }).requests[0]!.body).toEqual({ listing_id: "123", deactivation_details: "Alterado pelo ConciergeIA" });
    expect(build({ published: false, unpublish_reason: "Motivo" }).requests[0]!.body).toEqual({ listing_id: "123", deactivation_reason: "Motivo", deactivation_details: "Alterado pelo ConciergeIA" });
  });
  it.each([true, false])("sem o código do anúncio nada é enviado (published=%s)", (published) => {
    for (const listingId of [undefined, null, " "]) {
      const r = buildWriteback({ channelId: "c1", mappingId: "m1", listingId, current, patch: { published } });
      expect(r.requests).toEqual([]);
      expect(r.errors).toHaveLength(1);
    }
  });
  it("diff só pega o que mudou no imóvel", () => {
    const before = { checkin_time: "14:00:00", checkin_time_max: "23:00:00", checkout_time: "11:00:00", airbnb_cancellation_category: "moderate" };
    expect(diffBidirectional(before, { checkin_time: "14:00", checkout_time: "11:00" })).toEqual({});
    expect(diffBidirectional(before, { checkin_time: "15:00", airbnb_cancellation_category: "firm" })).toEqual({ checkin_time: "15:00", cancellation_category: "firm" });
  });
  it("reflete o enviado em raw_settings", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { checkout_time: "10:00" } });
    const next = mergeIntoSettings(current, r.requests[0]!);
    expect(next.booking_setting.check_out_time).toBe(10);
    expect(next.booking_setting.check_in_time_start).toBe("14");
  });
  it("não reenvia horários, política e regras iguais à fonte", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { checkin_time: "14:00", cancellation_category: "moderate", guest_controls: { allows_pets_as_host: true, pet_capacity: 2 } } });
    expect(r.errors).toEqual([]);
    expect(r.requests).toEqual([]);
  });
  it("envia proibição de pets sem perder controles não editados", () => {
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current, patch: { guest_controls: { allows_pets_as_host: false } } });
    expect(r.requests[0]?.merge.values.guest_controls).toEqual({ allows_pets_as_host: false, pet_capacity: 2 });
  });
  it("não reenvia restrições iguais, mesmo com objetos em outra ordem", () => {
    const availability = { default_min_nights: 2, seasonal_min_nights: [{ start_date: "2026-12-01", end_date: "2026-12-31", min_nights: 3 }] };
    const r = buildWriteback({ channelId: "c1", mappingId: "m1", current: { ...current, availability_rule: availability }, patch: { availability: { seasonal_min_nights: [{ min_nights: 3, end_date: "2026-12-31", start_date: "2026-12-01" }], default_min_nights: 2 } } });
    expect(r.requests).toEqual([]);
  });
});

describe("bloco de preços: o que o anúncio já tem volta no mesmo pedido (incidente de 15/12/2026)", () => {
  const fee = (fee_type: string, amount: number) => ({ amount, offline: false, fee_type, amount_type: "flat", charge_type: "PER_GROUP", charge_period: "PER_BOOKING" });
  const CLEAN = fee("PASS_THROUGH_CLEANING_FEE", 260);
  const SHORT = fee("PASS_THROUGH_SHORT_TERM_CLEANING_FEE", 170);
  const PET = fee("PASS_THROUGH_PET_FEE", 90);
  const build = (pricing: Record<string, unknown>, pets: boolean | undefined) =>
    (buildWriteback({
      channelId: "c1",
      mappingId: "m1",
      current: { booking_setting: { guest_controls: pets === undefined ? {} : { allows_pets_as_host: pets } }, pricing_setting: { listing_currency: "BRL", default_daily_price: 300, guests_included: 4, price_per_extra_person: 90, ...pricing } },
      patch: { pricing: { default_daily_price: 250 } },
    }).requests[0]!.body as { pricing_settings: Record<string, unknown> }).pricing_settings;

  it("limpeza, estadia curta e pet são reenviados sem alteração quando só o Preço Básico muda", () => {
    expect(build({ standard_fees: [CLEAN, PET, SHORT] }, true)).toMatchObject({ default_daily_price: 250, standard_fees: [CLEAN, PET, SHORT] });
  });

  it("taxa de pet fica de fora quando o anúncio não aceita pets (o Airbnb recusaria o pedido inteiro)", () => {
    expect(build({ standard_fees: [CLEAN, PET] }, false)["standard_fees"]).toEqual([CLEAN]);
    expect(build({ standard_fees: [PET] }, undefined)).not.toHaveProperty("standard_fees");
  });

  it("taxa de valor zero não é enviada", () => {
    expect(build({ standard_fees: [fee("PASS_THROUGH_MANAGEMENT_FEE", 0), CLEAN] }, true)["standard_fees"]).toEqual([CLEAN]);
  });

  it("caução, descontos e impostos repassados acompanham o pedido", () => {
    const taxes = [{ tax_type: "pass_through_hotel_tax", amount: 5 }];
    expect(build({ security_deposit: 500, weekly_price_factor: 0.9, monthly_price_factor: 0, pass_through_taxes: taxes }, true)).toMatchObject({ security_deposit: 500, weekly_price_factor: 0.9, pass_through_taxes: taxes });
    expect(build({ monthly_price_factor: 0 }, true)).not.toHaveProperty("monthly_price_factor");
  });
});

describe("importação já nasce com o Airbnb ao vivo (16/12/2026)", () => {
  const COPY = { listing_id: "L1", pricing_setting: { default_daily_price: 250, standard_fees: [] }, availability_rule: { booking_lead_time: 24 } };
  const LIVE = { pricing_settings: { default_daily_price: 250, standard_fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 260 }] }, availability_rules: { booking_lead_time: 1 } };

  it("a leitura ao vivo entra em raw_settings e vence a cópia da Channex", () => {
    const raw = withLiveListing(COPY, LIVE);
    expect(raw["live_listing"]).toEqual(LIVE);
    const eff = effectiveListingSettings(raw);
    expect(eff["pricing_setting"].standard_fees).toEqual(LIVE.pricing_settings.standard_fees);
    expect(eff["availability_rule"].booking_lead_time).toBe(1);
  });

  it("sem leitura nova, a guardada é mantida; sem nenhuma, nada é inventado", () => {
    expect(withLiveListing(COPY, null, { live_listing: LIVE })["live_listing"]).toEqual(LIVE);
    expect(withLiveListing(COPY, null, null)).toEqual(COPY);
    expect(withLiveListing(COPY, null, null)).not.toHaveProperty("live_listing");
  });

  it("withLivePricing troca só o bloco de preços", () => {
    const raw = withLivePricing({ ...COPY, live_listing: LIVE }, { default_daily_price: 300 });
    expect(raw["live_listing"]).toEqual({ pricing_settings: { default_daily_price: 300 }, availability_rules: LIVE.availability_rules });
  });

  it("a importação grava a leitura ao vivo e usa as configurações vigentes no imóvel", () => {
    const s = readFileSync(resolve(process.cwd(), "src/lib/channex-listing.server.ts"), "utf8");
    const fn = s.slice(s.indexOf("export async function syncAccountListing"), s.indexOf("export async function scrapePublicListingForProperty"));
    expect(fn).toContain("withLiveListing(rp.settings, fresh.live, prevRow?.raw_settings)");
    expect(fn).toContain("raw_settings: rawSettings");
    expect(fn).toContain("settings: effective,");
    expect(fn).not.toContain("raw_settings: rp.settings");
  });
});

describe("reimportar não apaga as tarefas de check-out (16/12/2026)", () => {
  const TASKS = { return_keys: { is_present: true, task_detail: "No cofre" } };
  it("a cópia do canal não traz tarefas: as guardadas são mantidas", () => {
    expect(withLiveListing({ listing_id: "L1" }, null, { checkout_tasks: TASKS })["checkout_tasks"]).toEqual(TASKS);
  });
  it("sem tarefas guardadas, nada é inventado", () => {
    expect(withLiveListing({ listing_id: "L1" }, null, {})).not.toHaveProperty("checkout_tasks");
  });
  it("a importação lê as tarefas oficiais no mesmo ato", () => {
    const s = readFileSync(resolve(process.cwd(), "src/lib/channex-listing.server.ts"), "utf8");
    const fn = s.slice(s.indexOf("export async function syncAccountListing"), s.indexOf("export async function scrapePublicListingForProperty"));
    expect(fn).toContain("fetchChannexCheckoutTasks(args.channelId, args.listingId)");
    expect(fn).toContain('rawSettings["checkout_tasks"] = tasks.raw');
  });
});

describe("campos dinâmicos do anúncio (16/12/2026)", () => {
  const cur = {
    pricing_setting: { listing_currency: "BRL", default_daily_price: 290, weekend_price: 1000, guests_included: 4, price_per_extra_person: 90, standard_fees: [], weekly_price_factor: 0, novo_campo: null, host_token: "x" },
    availability_rule: { booking_lead_time: 1, max_days_notice: 270, default_min_nights: 2, default_max_nights: 360, turnover_days: 0, allow_rtb_above_max_nights: false, seasonal_min_nights: [] },
    booking_setting: { instant_booking_allowed_category: "everyone", regra_nova: "abc", guest_controls: { allows_pets_as_host: true, children_not_allowed_details: null } },
  };
  const keys = () => dynamicListingFields(cur).map((f) => `${f.block}.${f.key}`);

  it("descobre só campos simples, sem os que já têm linha, os da ferramenta de preços e os sensíveis", () => {
    expect(keys()).toEqual(["pricing.novo_campo", "pricing.weekly_price_factor", "availability.allow_rtb_above_max_nights", "booking.regra_nova", "guest.children_not_allowed_details"]);
  });
  it("campo novo entra sozinho e sai sozinho", () => {
    const more = { ...cur, availability_rule: { ...cur.availability_rule, campo_inedito: 3 } };
    expect(dynamicListingFields(more).some((f) => f.key === "campo_inedito")).toBe(true);
    expect(dynamicListingFields(cur).some((f) => f.key === "campo_inedito")).toBe(false);
  });
  it("converte para o tipo que o campo tem no anúncio", () => {
    expect(coerceDynamic(false, "true")).toEqual({ ok: true, value: true });
    expect(coerceDynamic(false, "talvez").ok).toBe(false);
    expect(coerceDynamic(0, "0.9")).toEqual({ ok: true, value: 0.9 });
    expect(coerceDynamic(0, "abc").ok).toBe(false);
    expect(coerceDynamic(null, "")).toEqual({ ok: true, value: null });
    expect(coerceDynamic(null, "12")).toEqual({ ok: true, value: 12 });
    expect(coerceDynamic("a", "12")).toEqual({ ok: true, value: "12" });
  });
  it("disponibilidade: o campo dinâmico vai com o bloco inteiro", () => {
    const r = buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { dynamic: [{ block: "availability", key: "allow_rtb_above_max_nights", value: "true" }] } });
    expect(r.errors).toEqual([]);
    expect((r.requests[0]!.body as any).availability_settings).toMatchObject({ allow_rtb_above_max_nights: true, booking_lead_time: 1, max_days_notice: 270, default_min_nights: 2, seasonal_min_nights: [] });
  });
  it("preços: o campo dinâmico vai junto do bloco inteiro, sem tocar o Preço Básico", () => {
    const r = buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { dynamic: [{ block: "pricing", key: "weekly_price_factor", value: "0.9" }] } });
    expect(r.errors).toEqual([]);
    expect(r.requests[0]!.operation).toBe("listing_fee_settings");
    expect((r.requests[0]!.body as any).pricing_settings).toMatchObject({ weekly_price_factor: 0.9, default_daily_price: 290, guests_included: 4 });
  });
  it("regras e controles de hóspedes: só a chave editada muda", () => {
    const r = buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { dynamic: [{ block: "booking", key: "regra_nova", value: "xyz" }, { block: "guest", key: "children_not_allowed_details", value: "Escada sem proteção" }] } });
    expect(r.errors).toEqual([]);
    expect((r.requests[0]!.body as any).data).toEqual({ instant_booking_allowed_category: "everyone", regra_nova: "xyz", guest_controls: { allows_pets_as_host: true, children_not_allowed_details: "Escada sem proteção" } });
  });
  it("chave que o anúncio não expõe, reservada ou sensível é recusada", () => {
    for (const d of [{ block: "pricing", key: "default_daily_price", value: "10" }, { block: "pricing", key: "inexistente", value: "1" }, { block: "pricing", key: "host_token", value: "y" }] as const) {
      const r = buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { dynamic: [d] } });
      expect(r.requests, d.key).toEqual([]);
      expect(r.errors.length, d.key).toBe(1);
    }
  });
  it("valor igual não gera envio", () => {
    expect(buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { dynamic: [{ block: "availability", key: "allow_rtb_above_max_nights", value: "false" }] } })).toEqual({ requests: [], errors: [] });
  });
  it("taxa de tipo novo só é editável quando o anúncio já a tem", () => {
    const withFee = { ...cur, pricing_setting: { ...cur.pricing_setting, standard_fees: [{ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 40, amount_type: "flat", charge_type: "PER_GROUP", charge_period: "PER_BOOKING", offline: false }] } };
    const ok = buildWriteback({ channelId: "c", mappingId: "m", current: withFee, patch: { fees: [{ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 55 }] } });
    expect(ok.errors).toEqual([]);
    expect((ok.requests[0]!.body as any).pricing_settings.standard_fees[0]).toMatchObject({ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 55 });
    expect(buildWriteback({ channelId: "c", mappingId: "m", current: cur, patch: { fees: [{ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 55 }] } }).errors[0]).toMatch(/desconhecida/);
  });
});
