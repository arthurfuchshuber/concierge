import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseStayRules } from "@/lib/guest-ai/calendar-occupancy";
import { normalizeListing } from "@/lib/channex-listing.server";
import { effectiveListingSettings } from "@/lib/listing-writeback";
import { listingBookingRules } from "../booking-rules";
import { listingPricing } from "../pricing";
import type { ContractFact, ListingReading } from "../contract";

type Row = Record<string, unknown>;
const NOW = new Date("2026-12-25T12:00:00Z");
const SYNCED = "2026-12-25T06:00:00Z";
const WEEK = [true, true, true, true, true, true, true];
const NO_WEEKDAY = [-1, -1, -1, -1, -1, -1, -1];
const cleaning = (over: Row = {}) => ({
  fee_type: "PASS_THROUGH_CLEANING_FEE",
  amount: 200,
  amount_type: "flat",
  charge_type: "PER_GROUP",
  charge_period: "PER_BOOKING",
  offline: false,
  ...over,
});
const availability = (over: Row = {}) => ({
  default_min_nights: 2,
  default_max_nights: 365,
  booking_lead_time: 48,
  max_days_notice: 270,
  turnover_days: 0,
  seasonal_min_nights: [],
  day_of_week_min_nights: NO_WEEKDAY,
  day_of_week_check_in: WEEK,
  day_of_week_check_out: WEEK,
  ...over,
});
const pricing = (over: Row = {}) => ({
  listing_currency: "BRL",
  standard_fees: [cleaning()],
  guests_included: 4,
  price_per_extra_person: 90,
  default_daily_price: 250,
  ...over,
});
const booking = (over: Row = {}) => ({
  instant_booking_allowed_category: "well_reviewed_guests",
  guest_controls: { allows_pets_as_host: false },
  ...over,
});
const reading = (
  blocks: { a?: Row; p?: Row; b?: Row; live?: Row } = {},
  over: Partial<ListingReading> = {},
): ListingReading => ({
  rawSettings: {
    availability_rule: availability(blocks.a),
    pricing_setting: pricing(blocks.p),
    booking_setting: booking(blocks.b),
    ...(blocks.live ? { live_listing: blocks.live } : {}),
  },
  syncedAt: SYNCED,
  now: NOW,
  ...over,
});
const fee = (r: ListingReading, type = "PASS_THROUGH_CLEANING_FEE") =>
  listingPricing(r).fees.find((f) => f.feeType === type)!.fact;
const factsOf = (r: ListingReading): Array<ContractFact<unknown>> => {
  const { contract: _c, ...rules } = listingBookingRules(r);
  const { contract: _p, fees, feesReading: _f, ...prices } = listingPricing(r);
  return [...Object.values(rules), ...Object.values(prices), ...fees.map((f) => f.fact)];
};

describe("listing.booking_rules.v1", () => {
  it("anúncio completo: cada regra na unidade da fonte", () => {
    const r = listingBookingRules(reading());
    expect(r).toMatchObject({
      contract: "listing.booking_rules.v1",
      minNights: { state: "confirmed", value: 2 },
      maxNights: { state: "confirmed", value: 365 },
      seasonalMinNights: { state: "absent" },
      weekdayMinNights: { state: "absent" },
      leadTimeHours: { state: "confirmed", value: 48 },
      bookingWindow: { state: "confirmed", value: { kind: "days", days: 270 } },
      turnoverDays: { state: "confirmed", value: 0 },
      checkInWeekdays: { state: "confirmed", value: [0, 1, 2, 3, 4, 5, 6] },
      instantBooking: { state: "confirmed", value: "well_reviewed_guests" },
      petsAllowed: { state: "confirmed", value: false },
    });
    expect(r.leadTimeHours).toMatchObject({
      source: "raw_settings.availability_rule.booking_lead_time",
      observedAt: SYNCED,
    });
  });

  it("a leitura ao vivo do Airbnb vale por cima da cópia, e a procedência diz qual foi", () => {
    const r = listingBookingRules(
      reading({ live: { availability_rules: { default_min_nights: 5 } } }),
    );
    expect(r.minNights).toMatchObject({
      value: 5,
      source: "raw_settings.live_listing.availability_rules.default_min_nights",
    });
    expect(r.maxNights.source).toBe("raw_settings.availability_rule.default_max_nights");
  });

  it("campo faltando, nulo ou inválido é desconhecido: nunca zero, nunca ausência", () => {
    for (const bad of [undefined, null, "2", -3, 1.5, Number.NaN, {}]) {
      const r = listingBookingRules(
        reading({
          a: {
            default_min_nights: bad,
            booking_lead_time: bad,
            seasonal_min_nights: bad,
            day_of_week_min_nights: bad,
            turnover_days: bad,
            max_days_notice: bad,
          },
        }),
      );
      for (const f of [
        r.minNights,
        r.leadTimeHours,
        r.seasonalMinNights,
        r.weekdayMinNights,
        r.turnoverDays,
        r.bookingWindow,
      ]) {
        expect(f.state).toBe("unknown");
        expect(f).not.toHaveProperty("value");
      }
    }
  });

  it("janela de reservas: sem limite, fechada e em dias são três respostas", () => {
    const w = (max_days_notice: number) =>
      listingBookingRules(reading({ a: { max_days_notice } })).bookingWindow;
    expect(w(-1)).toMatchObject({ value: { kind: "unlimited" } });
    expect(w(0)).toMatchObject({ value: { kind: "closed" } });
    expect(w(365)).toMatchObject({ value: { kind: "days", days: 365 } });
  });

  it("temporadas: ordenadas; parcial guarda as provadas; sobreposição divergente é conflito", () => {
    const s = (start_date: string, end_date: string, min_nights: unknown) => ({
      start_date,
      end_date,
      min_nights,
    });
    const read = (seasonal_min_nights: unknown) =>
      listingBookingRules(reading({ a: { seasonal_min_nights } })).seasonalMinNights;
    const jan = { start: "2027-01-04", end: "2027-02-04", minNights: 3 };
    const feb = { start: "2027-02-05", end: "2027-02-28", minNights: 4 };
    expect(
      read([s("2027-02-05", "2027-02-28", 4), s("2027-01-04", "2027-02-04", 3)]),
    ).toMatchObject({ state: "confirmed", value: [jan, feb] });
    for (const bad of [s("2027-02-30", "2027-03-01", 2), s("2027-03-02", "2027-03-01", 2), null]) {
      const partial = read([s("2027-01-04", "2027-02-04", 3), bad]);
      expect(partial).toMatchObject({ state: "unknown", proven: [jan] });
      expect(partial).not.toHaveProperty("value");
    }
    expect(
      read([
        s("2027-01-04", "2027-02-04", 3),
        s("2027-02-05", "2027-02-28", 4),
        s("2027-02-28", "2027-03-05", 2),
      ]),
    ).toMatchObject({ state: "conflict", proven: [jan] });
  });

  it("mínimo por dia da semana: a mesma ordem de parseStayRules (0 = domingo)", () => {
    const raw = [-1, -1, -1, -1, -1, 3, 0];
    const f = listingBookingRules(reading({ a: { day_of_week_min_nights: raw } })).weekdayMinNights;
    expect(f).toMatchObject({ state: "confirmed", value: [{ weekday: 5, minNights: 3 }] });
    expect(parseStayRules(availability({ day_of_week_min_nights: raw }))!.dayOfWeekMin![5]).toBe(3);
    expect(
      listingBookingRules(reading({ a: { day_of_week_min_nights: [2, -1, -1, null, -1, -1, -1] } }))
        .weekdayMinNights,
    ).toMatchObject({ state: "unknown", proven: [{ weekday: 0, minNights: 2 }] });
  });

  it("reserva instantânea: só o bloco de reserva decide; categoria nova é desconhecida", () => {
    const a = { instant_booking_allowed_category: "everyone" };
    const cat = (v: unknown) =>
      listingBookingRules(reading({ a, b: { instant_booking_allowed_category: v } }))
        .instantBooking;
    expect(cat("well_reviewed_guests")).toMatchObject({ value: "well_reviewed_guests" });
    expect(cat("off")).toMatchObject({ value: "off" });
    expect(cat(undefined).state).toBe("unknown");
    expect(cat("nova_categoria").state).toBe("unknown");
  });

  it("animais: indicador e taxa que se contradizem são conflito, nunca 'não aceita'", () => {
    const f = listingBookingRules(
      reading({ b: { guest_controls: { allows_pets_as_host: true } } }),
    ).petsAllowed;
    expect(f.state).toBe("conflict");
    expect(listingBookingRules(reading({ b: { guest_controls: {} } })).petsAllowed.state).toBe(
      "unknown",
    );
  });
});

describe("listing.pricing.v1", () => {
  it("valor, zero declarado, ausente, inválida, sem moeda e vencida: seis resultados distintos", () => {
    expect(fee(reading())).toMatchObject({
      state: "confirmed",
      value: { amount: 200, currency: "BRL", chargePeriod: "PER_BOOKING", chargeType: "PER_GROUP" },
    });
    expect(fee(reading({ p: { standard_fees: [cleaning({ amount: 0 })] } }))).toMatchObject({
      state: "confirmed",
      value: { amount: 0 },
      evidence: ["amount_zero"],
    });
    expect(fee(reading({ p: { standard_fees: [] } }))).toMatchObject({
      state: "absent",
      evidence: ["modality_not_in_complete_array"],
    });
    expect(fee(reading({ p: { standard_fees: [cleaning({ amount: "200" })] } }))).toMatchObject({
      state: "unknown",
      evidence: ["amount_invalid"],
    });
    expect(fee(reading({ p: { listing_currency: null } }))).toMatchObject({
      state: "unknown",
      evidence: ["missing_currency"],
    });
    expect(fee(reading({}, { syncedAt: "2026-12-20T06:00:00Z" })).state).toBe("stale");
  });

  it("lista incompleta: guarda a taxa provada, não afirma ausência, e o conjunto é desconhecido", () => {
    const r = reading({ p: { standard_fees: [cleaning(), { amount: 10 }] } });
    expect(listingPricing(r).feesReading).toEqual({
      state: "unknown",
      evidence: ["incomplete_read"],
    });
    expect(fee(r).state).toBe("confirmed");
    expect(fee(r, "PASS_THROUGH_PET_FEE").state).toBe("unknown");
  });

  it("taxa nula ao vivo não volta pela cópia; modalidade repetida é conflito", () => {
    const live = { pricing_settings: { standard_fees: null } };
    expect(fee(reading({ live })).state).toBe("unknown");
    expect(fee(reading({ p: { standard_fees: [cleaning(), cleaning()] } })).state).toBe("conflict");
  });

  it("campos legados cleaning_fee e security_deposit não entram", () => {
    const legacy = { cleaning_fee: 777, security_deposit: 888, standard_fees: [] };
    expect(listingPricing(reading({ p: legacy }))).toEqual(
      listingPricing(reading({ p: { standard_fees: [] } })),
    );
  });

  it("hóspede extra zero é zero declarado; diária base é só referência; sem moeda não há valor", () => {
    const r = listingPricing(reading({ p: { price_per_extra_person: 0 } }));
    expect(r.extraGuestPerNight).toMatchObject({ state: "confirmed", value: { amount: 0 } });
    expect(r.guestsIncluded).toMatchObject({ state: "confirmed", value: 4 });
    expect(r.baseNightlyReference).toMatchObject({
      value: { amount: 250, currency: "BRL", usage: "reference_only" },
    });
    const noCurrency = listingPricing(reading({ p: { listing_currency: "real" } }));
    expect(noCurrency.currency.state).toBe("unknown");
    expect(noCurrency.extraGuestPerNight).toMatchObject({
      state: "unknown",
      evidence: ["missing_currency"],
    });
  });
});

describe("leitura que não permite afirmar", () => {
  it.each([
    ["sem acesso", { notVisible: true, rawSettings: null }, "not_visible"],
    ["falha de leitura", { readFailed: true }, "unknown"],
    ["sem anúncio", { rawSettings: null }, "unknown"],
    ["removido", { removed: true }, "stale"],
    ["pausado", { syncPaused: true }, "stale"],
    ["sem data de sincronização", { syncedAt: null }, "stale"],
    ["um instante além de 72 h", { syncedAt: "2026-12-22T11:59:59.999Z" }, "stale"],
  ] as const)("%s: todos os fatos, nenhum valor", (_n, over, state) => {
    const facts = factsOf(reading({}, over as Partial<ListingReading>));
    expect(facts.length).toBeGreaterThan(15);
    for (const f of facts) {
      expect(f.state).toBe(state);
      expect(f).not.toHaveProperty("value");
      expect(f).not.toHaveProperty("proven");
    }
  });

  it("exatamente 72 h ainda vale; observedAt é a sincronização, não a hora da leitura", () => {
    const r = listingBookingRules(reading({}, { syncedAt: "2026-12-22T12:00:00.000Z" }));
    expect(r.minNights).toMatchObject({
      state: "confirmed",
      observedAt: "2026-12-22T12:00:00.000Z",
    });
  });

  it("não altera a leitura recebida", () => {
    const r = reading({ live: { pricing_settings: { guests_included: 2 } } });
    const before = JSON.stringify(r);
    factsOf(r);
    expect(JSON.stringify(r)).toBe(before);
  });
});

it("M7.6.5: a IA de hóspedes (texto do Dossiê e regras do calendário) e o contrato dizem o mesmo", () => {
  const seasonal_min_nights = [
    { start_date: "2027-02-05", end_date: "2027-02-28", min_nights: 4 },
    { start_date: "2027-01-04", end_date: "2027-02-04", min_nights: 3 },
  ];
  const r = reading({
    live: { availability_rules: availability({ default_min_nights: 5, seasonal_min_nights }) },
  });
  const c = listingBookingRules(r);
  const stay = parseStayRules(
    (effectiveListingSettings(r.rawSettings) as Row)["availability_rule"],
  )!;
  expect(c.minNights).toMatchObject({ value: stay.defaultMinNights });
  expect(c.bookingWindow).toMatchObject({ value: { days: stay.maxDaysNotice } });
  expect(c.seasonalMinNights).toMatchObject({
    value: [...stay.seasonal].sort((a, b) => a.start.localeCompare(b.start)),
  });
  const text = JSON.stringify(normalizeListing({}, r.rawSettings as never));
  expect(text).toContain("Mínimo padrão: 5 noite(s)");
  expect(text).toContain("Antecedência mínima: 2 dia(s)"); // 48 h no contrato
  expect(c.leadTimeHours).toMatchObject({ value: 48 });
});

it("núcleo puro: sem banco, rede, relógio próprio, prompt ou módulo das IAs", () => {
  const dir = join(process.cwd(), "src/lib/property-facts");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts"))) {
    const src = readFileSync(join(dir, f), "utf8");
    expect(src).not.toMatch(/\.server"|supabase|fetch\(|Date\.now|new Date\(\)|process\.env/);
    expect(src).not.toMatch(/@\/lib\/(guest-ai|assistant|llm|ai-)/);
  }
});
