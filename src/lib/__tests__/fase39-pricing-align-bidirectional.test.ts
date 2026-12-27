/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fase 39 — Preço Básico do Airbnb = menor diária da ferramenta de preços, nos dois sentidos, só em anúncio
 * mapeado de conta em Modo Full. Cobre o alinhador e os quatro gatilhos (conexão Full, `price_too_low`,
 * webhook ARI e cron) e trava as invariantes do onboarding.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  row: null as any,
  mode: "full" as string | null,
  lastAlign: null as string | null,
  channel: null as any,
  rates: {} as Record<string, { rate?: number | string }>,
  inserts: [] as Array<{ table: string; values: any }>,
  updates: [] as Array<{ table: string; values: any }>,
  propertyRows: [] as Array<{ property_id: string }>,
  recentAlerts: [] as any[],
  twins: [] as any[],
  pendingAlign: false,
  liveFees: {} as Record<string, any[]>,
  liveUnavailable: false,
}));

const channexRequest = vi.hoisted(() => vi.fn(async (_req: any) => ({ ok: true, status: 200, json: {}, error: null as string | null })));
const refreshChannel = vi.hoisted(() => vi.fn(async () => {
  const req = channexRequest.mock.calls.at(-1)?.[0] as any;
  const listing = state.channel?.data?.attributes?.rate_plans?.find((r: any) => req?.path.includes(`/mappings/${r.id}/`));
  if (listing && req?.body?.pricing_settings) Object.assign(listing.settings.pricing_setting, req.body.pricing_settings);
  return state.channel?.data;
}));
const saveRawRecords = vi.hoisted(() => vi.fn(async () => 1));
const notifySaasAdmins = vi.hoisted(() => vi.fn(async () => undefined));

/** Banco falso encadeável: cada tabela devolve o que o estado do teste mandar. */
function fakeDb() {
  return {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const result = () => {
        if (table === "property_listing_raw_data") {
          return "channex_property_id" in filters ? { data: state.propertyRows, error: null } : { data: state.row, error: null };
        }
        if (table === "channex_account_settings") return { data: state.mode ? { operation_mode: state.mode, owner_id: "owner-1" } : null, error: null };
        if (table === "channex_raw_records") {
          if (filters["entity_type"] === "sync:base_price_align") return { data: state.lastAlign ? { last_synced_at: state.lastAlign } : null, error: null };
          if (filters["entity_type"] === "sync:full_connect_pending") return { data: { payload: { pending: state.pendingAlign } }, error: null };
          return { data: null, error: null };
        }
        if (table === "ai_alerts") return { data: state.recentAlerts, error: null };
        if (table === "channex_twin_links") return { data: state.twins, error: null };
        return { data: null, error: null };
      };
      const b: any = {
        select: () => b,
        eq: (k: string, v: unknown) => ((filters[k] = v), b),
        in: () => b,
        is: () => b,
        not: () => b,
        gte: () => b,
        limit: () => b,
        contains: () => b,
        maybeSingle: async () => result(),
        single: async () => result(),
        then: (ok: any, ko: any) => Promise.resolve(result()).then(ok, ko),
        update: (values: any) => {
          state.updates.push({ table, values });
          return b;
        },
        insert: (values: any) => {
          state.inserts.push({ table, values });
          return Promise.resolve({ data: null, error: null });
        },
      };
      return b;
    },
  };
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeDb() }));
vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: vi.fn(async () => state.channel), refreshChannel }));
vi.mock("@/lib/channex-ari.server", () => ({ channexRequest }));
vi.mock("@/lib/channex-raw.server", () => ({ saveRawRecords, channexPropertyOf: () => null }));
vi.mock("@/lib/saas-admin-push.server", () => ({ notifySaasAdmins }));

import { alignmentSucceeded, healRatePlanDefaults, minPublishedRate, ratePlanDefaultNeedsRaise, syncListingBasePriceToMinRate } from "@/lib/channex-pricing-align.server";
import { alertRateError } from "@/lib/channex-platform-events.server";
import { SAME_DAY_HEAL_SOURCE, SEED_BASE_RATE, pricingProgress, sameDaySeedDecision } from "@/lib/channex-full-connect.server";

const RP = "rp-1";
const src = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

function setup(defaultPrice: number, rates: number[]) {
  state.row = {
    owner_id: "owner-1",
    airbnb_listing_id: "L1",
    channex_channel_id: "ch-1",
    channex_property_id: "cp-1",
    channex_rate_plan_id: RP,
    sync_paused_at: null,
  };
  state.channel = {
    data: {
      attributes: {
        rate_plans: [
          {
            id: "map-1",
            rate_plan_id: RP,
            settings: {
              listing_id: "L1",
              availability_rule: { max_days_notice: 30 },
              pricing_setting: { currency: "BRL", default_daily_price: defaultPrice, guests_included: 2, price_per_extra_person: 0 },
            },
          },
        ],
      },
    },
  };
  state.rates = Object.fromEntries(rates.map((r, i) => [`2027-01-${String(i + 1).padStart(2, "0")}`, { rate: r }]));
}

/** Rede falsa: diárias do rate plan e, para `listing_details`, o bloco de preços AO VIVO do anúncio (com as taxas). */
function stubFetch(rates: () => Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const u = String(url);
      const m = /listing_details\?listing_id=([^&]+)/.exec(u);
      if (!m) return new Response(JSON.stringify({ data: rates() }), { status: 200, headers: { "content-type": "application/json" } });
      if (state.liveUnavailable) return new Response("{}", { status: 200 });
      const rp = state.channel?.data?.attributes?.rate_plans?.find((r: any) => r.settings.listing_id === m[1]);
      const pricing_settings = { ...(rp?.settings?.pricing_setting ?? {}), standard_fees: state.liveFees[m[1]!] ?? [] };
      return new Response(JSON.stringify({ data: { listing: { id: m[1], pricing_settings } } }), { status: 200 });
    }),
  );
}

const sentPrice = () => (channexRequest.mock.calls.at(-1)?.[0] as any)?.body?.pricing_settings?.default_daily_price;

beforeEach(() => {
  process.env["CHANNEX_API_KEY"] = "test-key";
  state.mode = "full";
  state.lastAlign = null;
  state.inserts = [];
  state.updates = [];
  state.propertyRows = [{ property_id: "prop-1" }];
  state.recentAlerts = [];
  state.twins = [];
  state.pendingAlign = false;
  channexRequest.mockClear();
  refreshChannel.mockClear();
  saveRawRecords.mockClear();
  notifySaasAdmins.mockClear();
  state.liveFees = {};
  state.liveUnavailable = false;
  stubFetch(() => ({ [RP]: state.rates }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Fase 39 — alinhador do Preço Básico", () => {
  it("1. para baixo: 330 → 260 envia PUT de 260", async () => {
    setup(330, [300, 260, 410]);
    const r = await syncListingBasePriceToMinRate("prop-1");
    expect(r).toMatchObject({ updated: true, oldPrice: 330, newPrice: 260 });
    expect(channexRequest).toHaveBeenCalledTimes(1);
    const req = channexRequest.mock.calls[0]![0] as any;
    expect(req.method).toBe("PUT");
    expect(req.path).toBe("/channels/ch-1/mappings/map-1/pricing_settings");
    expect(sentPrice()).toBe(260);
    // bloco de preços inteiro: só o Preço Básico muda
    expect(req.body.pricing_settings).toMatchObject({ currency: "BRL", guests_included: 2 });
    expect(refreshChannel).toHaveBeenCalledWith("ch-1");
    expect(state.inserts.find((i) => i.table === "channex_writeback_log")?.values).toMatchObject({ operation: "listing_base_price_align", status: "sent" });
  });

  it("2. para cima: 260 → 350 envia PUT de 350", async () => {
    setup(260, [350, 420, 380]);
    const r = await syncListingBasePriceToMinRate("prop-1");
    expect(r).toMatchObject({ updated: true, oldPrice: 260, newPrice: 350 });
    expect(sentPrice()).toBe(350);
  });

  it("3. valor igual: nenhuma chamada de escrita", async () => {
    setup(280, [280, 300]);
    const r = await syncListingBasePriceToMinRate("prop-1");
    expect(r).toMatchObject({ updated: false, reason: "already_aligned" });
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("3b. force reenvia mesmo igual (onboarding e autocura)", async () => {
    setup(280, [280, 300]);
    const r = await syncListingBasePriceToMinRate("prop-1", { force: true });
    expect(r.updated).toBe(true);
    expect(sentPrice()).toBe(280);
  });

  it("4. tarifa-semente e valores <= 0 são ignorados", async () => {
    expect(SEED_BASE_RATE).toBe(100);
    setup(330, [SEED_BASE_RATE, 0, -5, 270]);
    await syncListingBasePriceToMinRate("prop-1");
    expect(sentPrice()).toBe(270);
    expect(minPublishedRate({ a: { rate: SEED_BASE_RATE }, b: { rate: 0 }, c: { rate: -1 }, d: { rate: "abc" } })).toBeNull();
    setup(330, [SEED_BASE_RATE, 0]);
    channexRequest.mockClear();
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "invalid_min_rate" });
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("5. valores fora de 50–50.000 são ignorados", async () => {
    setup(330, [10, 49, 60_000, 290]);
    await syncListingBasePriceToMinRate("prop-1");
    expect(sentPrice()).toBe(290);
    setup(330, [10, 49, 60_000]);
    channexRequest.mockClear();
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "invalid_min_rate" });
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("escopo: fora do Modo Full, sem mapeamento ou pausado não envia nada", async () => {
    setup(330, [260]);
    state.mode = "channel";
    expect((await syncListingBasePriceToMinRate("prop-1")).reason).toBe("not_full_mode");
    state.mode = "full";
    state.channel.data.attributes.rate_plans[0].settings.listing_id = "OUTRO";
    expect((await syncListingBasePriceToMinRate("prop-1")).reason).toBe("not_mapped");
    setup(330, [260]);
    state.row.sync_paused_at = "2026-12-01T00:00:00Z";
    expect((await syncListingBasePriceToMinRate("prop-1")).reason).toBe("sync_paused");
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("trava por imóvel: conferência recente pula a nova", async () => {
    setup(330, [260]);
    state.lastAlign = new Date().toISOString();
    expect((await syncListingBasePriceToMinRate("prop-1", { minIntervalMs: 60_000 })).reason).toBe("throttled");
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("Channex recusa ou cai: não lança e devolve o motivo", async () => {
    setup(330, [260]);
    channexRequest.mockResolvedValueOnce({ ok: false, status: 422, json: {}, error: "invalid" });
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "channex_rejected" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("rede");
    }));
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "error" });
  });
});

describe("Taxas do anúncio sobrevivem ao alinhamento do Preço Básico (incidente de 15/12/2026)", () => {
  const CLEAN = { amount: 160, offline: false, fee_type: "PASS_THROUGH_CLEANING_FEE", amount_type: "flat", charge_type: "PER_GROUP", charge_period: "PER_BOOKING" };
  const SHORT = { ...CLEAN, amount: 130, fee_type: "PASS_THROUGH_SHORT_TERM_CLEANING_FEE" };
  const sentBlock = () => (channexRequest.mock.calls.at(-1)?.[0] as any)?.body?.pricing_settings;

  it("o pedido reenvia a taxa de limpeza e a de estadia curta junto com o Preço Básico novo", async () => {
    setup(330, [260]);
    state.liveFees["L1"] = [CLEAN, SHORT];
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: true, newPrice: 260 });
    expect(sentBlock()).toMatchObject({ default_daily_price: 260, standard_fees: [CLEAN, SHORT] });
  });

  it("vale a taxa lida AGORA do Airbnb, não a cópia antiga do canal", async () => {
    setup(330, [260]);
    state.channel.data.attributes.rate_plans[0].settings.pricing_setting.standard_fees = [CLEAN];
    state.liveFees["L1"] = [{ ...CLEAN, amount: 200 }];
    await syncListingBasePriceToMinRate("prop-1");
    expect(sentBlock().standard_fees).toEqual([{ ...CLEAN, amount: 200 }]);
  });

  it("sem conseguir ler o anúncio ao vivo, nada é enviado", async () => {
    setup(330, [260]);
    state.liveUnavailable = true;
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "fresh_pricing_unavailable" });
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("taxa que some depois do envio não conta como alinhado", async () => {
    setup(330, [260]);
    state.liveFees["L1"] = [CLEAN];
    refreshChannel.mockImplementationOnce(async () => {
      const rp = state.channel.data.attributes.rate_plans[0];
      Object.assign(rp.settings.pricing_setting, { default_daily_price: 260, standard_fees: [] });
      state.liveFees["L1"] = [];
      return state.channel.data;
    });
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "fees_not_confirmed" });
  });
});

describe("Fase 39 — gatilhos", () => {
  it("6. price_too_low em alertRateError dispara a autocura e registra no alerta", async () => {
    setup(330, [260, 300]);
    const ok = await alertRateError(fakeDb(), { event: "rate_error", payload: { error_type: "price_too_low", property_id: "cp-1" } });
    expect(ok).toBe(true);
    expect(sentPrice()).toBe(260);
    expect((channexRequest.mock.calls[0]![0] as any).operation).toBe("listing_base_price_align");
    const alert = state.inserts.find((i) => i.table === "ai_alerts")!.values;
    expect(alert.detail).toMatch(/Autocura: Preço Básico ajustado de R\$ 330 para R\$ 260/);
    expect(alert.metadata.base_price_align).toMatchObject({ updated: true, old_price: 330, new_price: 260 });
  });

  it("6b. outro tipo de erro de tarifa não mexe no Preço Básico", async () => {
    setup(330, [260]);
    await alertRateError(fakeDb(), { event: "rate_error", payload: { error_type: "invalid_restriction", property_id: "cp-1" } });
    expect(channexRequest).not.toHaveBeenCalled();
  });

  it("6c. autocura roda mesmo quando o alerta é deduplicado", async () => {
    setup(330, [260]);
    state.recentAlerts = [{ id: "a1" }];
    expect(await alertRateError(fakeDb(), { event: "rate_error", payload: { error_type: "price_too_low", property_id: "cp-1" } })).toBe(false);
    expect(sentPrice()).toBe(260);
  });

  it("7. confirmFullConnection dispara o alinhamento forçado logo após safeMapAirbnbListing", () => {
    const s = src("channex-full-connect.server.ts");
    const fn = s.slice(s.indexOf("export async function confirmFullConnection"));
    const map = fn.indexOf("await safeMapAirbnbListing(");
    const align = fn.indexOf('syncListingBasePriceToMinRate(propertyId, { force: true, source: "full_connect" })');
    const scrap = fn.indexOf("scrapePublicListingForProperty(propertyId)");
    expect(map).toBeGreaterThan(-1);
    expect(align).toBeGreaterThan(map);
    expect(align).toBeLessThan(scrap);
    expect(fn.slice(map, align)).not.toMatch(/runInBackground/);
  });

  it("webhook ARI confere com trava de 10 min; cron confere todos (dois sentidos)", () => {
    const wh = src("channex-webhook.server.ts");
    expect(wh).toMatch(/await importAriWebhook\(item\.payload\);\s*\/\/[^\n]*\n[^\n]*\n\s*await alignBasePriceAfterAri\(item\.payload\);/);
    expect(wh).toMatch(/minIntervalMs: ARI_ALIGN_MIN_INTERVAL_MS, source: "webhook:ari"/);
    const es = src("channex-entity-sync.server.ts");
    expect(es).toMatch(/if \(opts\.force\) \{[\s\S]*?alignAllFullModeListings\(opts\.source \?\? "cron"\)/);
  });
});

describe("Fase 39 — invariantes do onboarding", () => {
  it("SEED_BASE_RATE, 30 dias de diárias e disponibilidade real intactos", () => {
    const s = src("channex-full-connect.server.ts");
    expect(s).toMatch(/export const SEED_BASE_RATE = 100;/);
    expect(s).toMatch(/if \(progress\.priced < progress\.required\)/);
    expect(src("channex-pricing-align.server.ts")).not.toMatch(/syncRealAvailability/);
  });

  it("trava de listing-writeback.server.ts continua recusando preço manual", () => {
    const s = src("listing-writeback.server.ts");
    expect(s).toMatch(/if \(args\.patch\.pricing\) \{\s*return refuse\(args, t\?\.owner_id \?\? null, \["Preço não é enviado ao Airbnb/);
  });
});

/** Moeda como a Channex realmente devolve: só `listing_currency`, sem `currency` (caso Magda, 15/12/2026). */
function setupListingCurrency(defaultPrice: number, rates: number[], currency: string | null = "BRL") {
  setup(defaultPrice, rates);
  const ps = state.channel.data.attributes.rate_plans[0].settings.pricing_setting;
  delete ps.currency;
  if (currency) ps.listing_currency = currency;
}

describe("Preço Básico com a moeda em listing_currency (15/12/2026)", () => {
  it("sobe: precificador de 200 para 300 leva o Preço Básico a 300", async () => {
    setupListingCurrency(200, [300, 340, 410]);
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: true, oldPrice: 200, newPrice: 300 });
    expect(sentPrice()).toBe(300);
    expect((channexRequest.mock.calls[0]![0] as any).body.pricing_settings.currency).toBe("BRL");
  });

  it("desce: precificador de 300 para 200 leva o Preço Básico a 200", async () => {
    setupListingCurrency(300, [200, 260, 410]);
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: true, oldPrice: 300, newPrice: 200 });
    expect(sentPrice()).toBe(200);
    expect((channexRequest.mock.calls[0]![0] as any).body.pricing_settings.currency).toBe("BRL");
  });

  it("usa a moeda do próprio anúncio, sem presumir real", async () => {
    setupListingCurrency(300, [200], "USD");
    await syncListingBasePriceToMinRate("prop-1");
    expect((channexRequest.mock.calls[0]![0] as any).body.pricing_settings.currency).toBe("USD");
  });

  it("sem moeda nenhuma não envia", async () => {
    setupListingCurrency(300, [200], null);
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "invalid_pricing_settings" });
    expect(channexRequest).not.toHaveBeenCalled();
  });
});

describe("Noite de hoje nunca vai ao Airbnb com a tarifa-semente (15/12/2026)", () => {
  it("hoje na semente herda a diária e a estadia mínima de amanhã", () => {
    expect(sameDaySeedDecision({ rate: "100.00", min_stay_arrival: 1 }, { rate: "250.00", min_stay_arrival: 2 })).toEqual({ kind: "heal", rate: 250, minStay: 2 });
    expect(sameDaySeedDecision({ rate: 0 }, { rate: 260 })).toEqual({ kind: "heal", rate: 260, minStay: null });
    expect(sameDaySeedDecision(undefined, { rate: 260, min_stay_arrival: 3 })).toEqual({ kind: "heal", rate: 260, minStay: 3 });
  });

  it("hoje já precificado pela ferramenta fica como está", () => {
    expect(sameDaySeedDecision({ rate: "230.00", min_stay_arrival: 1 }, { rate: "250.00", min_stay_arrival: 2 })).toEqual({ kind: "ok" });
  });

  it("amanhã sem diária da ferramenta: não mapeia", () => {
    expect(sameDaySeedDecision({ rate: SEED_BASE_RATE }, { rate: SEED_BASE_RATE })).toEqual({ kind: "blocked" });
    expect(sameDaySeedDecision({ rate: SEED_BASE_RATE }, undefined)).toEqual({ kind: "blocked" });
  });

  it("a conferência roda antes de mapear, relê a Channex e barra o mapeamento sem confirmação", () => {
    const s = src("channex-full-connect.server.ts");
    const fn = s.slice(s.indexOf("export async function confirmFullConnection"));
    const heal = fn.indexOf("await healSameDaySeed(");
    const map = fn.indexOf("await safeMapAirbnbListing(");
    expect(heal).toBeGreaterThan(-1);
    expect(heal).toBeLessThan(map);
    expect(fn.slice(heal, map)).toMatch(/if \(!sameDay\.ok\) return \{ ok: false as const, reason: "no_rates" as const \};/);
    expect(fn).toMatch(/const today = todayLocalIso\(\);/);
    expect(SAME_DAY_HEAL_SOURCE).toBe("full_connect_same_day_heal");
    const helper = s.slice(s.indexOf("export async function healSameDaySeed"), s.indexOf("export async function confirmFullConnection"));
    expect(helper).toMatch(/applyCalendarChanges\(/);
    expect(helper).toMatch(/Number\(confirmed\?\.rate\) === decision\.rate/);
  });
});

describe("Unidade do anúncio gêmeo resolve o imóvel (17/12/2026)", () => {
  it("unidade que só existe no par ativo de gêmeos devolve o imóvel do par", async () => {
    const { propertyIdByChannexProperty } = await import("@/lib/channex-pricing-align.server");
    setup(330, [330]);
    state.propertyRows = [];
    state.twins = [{ property_id: "prop-1" }];
    expect(await propertyIdByChannexProperty("cp-twin")).toBe("prop-1");
    state.twins = [{ property_id: "prop-1" }, { property_id: "prop-2" }];
    expect(await propertyIdByChannexProperty("cp-twin")).toBeNull();
    state.twins = [];
    expect(await propertyIdByChannexProperty("cp-twin")).toBeNull();
    state.propertyRows = [{ property_id: "prop-9" }];
    state.twins = [{ property_id: "prop-1" }];
    expect(await propertyIdByChannexProperty("cp-main")).toBe("prop-9");
  });
});

describe("Anúncio gêmeo acompanha a menor diária do próprio rate plan (15/12/2026)", () => {
  it("alinha o principal e o gêmeo, cada um com as suas diárias", async () => {
    setup(1000, [260, 300]);
    state.twins = [{ channel_id: "ch-1", twin_listing_id: "L2", twin_channex_property_id: "cp-2", twin_rate_plan_id: "rp-2" }];
    state.channel.data.attributes.rate_plans.push({
      id: "map-2",
      rate_plan_id: "rp-2",
      settings: { listing_id: "L2", availability_rule: { max_days_notice: 30 }, pricing_setting: { listing_currency: "BRL", default_daily_price: 1000, guests_included: 2, price_per_extra_person: 0 } },
    });
    stubFetch(() => ({ [RP]: state.rates, "rp-2": { "2027-01-01": { rate: 190 }, "2027-01-02": { rate: 240 } } }));
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: true, oldPrice: 1000, newPrice: 260 });
    const calls = channexRequest.mock.calls.map((c) => c[0] as any);
    expect(calls.map((c) => [c.path, c.body.pricing_settings.default_daily_price])).toEqual([
      ["/channels/ch-1/mappings/map-1/pricing_settings", 260],
      ["/channels/ch-1/mappings/map-2/pricing_settings", 190],
    ]);
  });

  it("gêmeo recusado pelo Airbnb não muda o resultado do principal", async () => {
    setup(1000, [260]);
    state.twins = [{ channel_id: "ch-1", twin_listing_id: "L2", twin_channex_property_id: "cp-2", twin_rate_plan_id: "rp-2" }];
    state.channel.data.attributes.rate_plans.push({
      id: "map-2",
      rate_plan_id: "rp-2",
      settings: { listing_id: "L2", availability_rule: { max_days_notice: 30 }, pricing_setting: { listing_currency: "BRL", default_daily_price: 1000, guests_included: 2, price_per_extra_person: 0 } },
    });
    stubFetch(() => ({ [RP]: state.rates, "rp-2": { "2027-01-01": { rate: 190 } } }));
    channexRequest.mockResolvedValueOnce({ ok: true, status: 200, json: {}, error: null }).mockResolvedValueOnce({ ok: false, status: 422, json: {}, error: "invalid" });
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: true, newPrice: 260 });
  });
});


describe("Blindagem da ativação — confirmação e taxas", () => {
  it("mapeamento para outro rate plan não recebe preço nem libera ativação", async () => {
    setup(1000, [260]);
    state.channel.data.attributes.rate_plans[0].rate_plan_id = "wrong";
    const result = await syncListingBasePriceToMinRate("prop-1");
    expect(result.reason).toBe("mapping_mismatch");
    expect(alignmentSucceeded(result)).toBe(false);
    expect(channexRequest).not.toHaveBeenCalled();
  });
  it("recuperação confirma preço e limpa a pendência durável", async () => {
    setup(1000, [260]);
    state.pendingAlign = true;
    expect(alignmentSucceeded(await syncListingBasePriceToMinRate("prop-1"))).toBe(true);
    expect(saveRawRecords).toHaveBeenCalledWith([expect.objectContaining({ entity_type: "sync:full_connect_pending", payload: { pending: false, reason: null } })]);
  });
  it("não considera sucesso quando o readback diverge", async () => {
    setup(1000, [260]);
    refreshChannel.mockResolvedValueOnce({ attributes: { rate_plans: [{ settings: { listing_id: "L1", pricing_setting: { default_daily_price: 1000 } } }] } } as any);
    const result = await syncListingBasePriceToMinRate("prop-1");
    expect(result).toMatchObject({ updated: false, reason: "readback_pending" });
    expect(alignmentSucceeded(result)).toBe(false);
  });

  it("a cópia do canal mostra o preço novo, mas o anúncio no Airbnb não: não conta como alinhado", async () => {
    setup(1000, [260]);
    const channel = state.channel.data;
    refreshChannel.mockImplementationOnce(async () => ({ attributes: { rate_plans: [{ settings: { listing_id: "L1", pricing_setting: { default_daily_price: 260 } } }] } }) as any);
    expect(channel.attributes.rate_plans[0].settings.pricing_setting.default_daily_price).toBe(1000); // o que o Airbnb segue mostrando
    expect(await syncListingBasePriceToMinRate("prop-1")).toMatchObject({ updated: false, reason: "readback_pending" });
  });

  it("normaliza taxa BRL 28 para 29 mesmo quando o Preço Básico já está certo", async () => {
    setup(260, [260]);
    state.channel.data.attributes.rate_plans[0].settings.pricing_setting.price_per_extra_person = 28;
    expect((await syncListingBasePriceToMinRate("prop-1")).updated).toBe(true);
    expect((channexRequest.mock.calls[0]![0] as any).body.pricing_settings.price_per_extra_person).toBe(29);
  });

  it("taxa zero e moeda diferente de BRL não são normalizadas", async () => {
    setupListingCurrency(300, [200], "USD");
    state.channel.data.attributes.rate_plans[0].settings.pricing_setting.price_per_extra_person = 7;
    await syncListingBasePriceToMinRate("prop-1");
    expect((channexRequest.mock.calls[0]![0] as any).body.pricing_settings.price_per_extra_person).toBe(7);
    setup(300, [200]);
    await syncListingBasePriceToMinRate("prop-1");
    expect((channexRequest.mock.calls.at(-1)![0] as any).body.pricing_settings.price_per_extra_person).toBe(0);
  });

  it("gêmeo incompleto não permite concluir a ativação do grupo", async () => {
    setup(300, [200]);
    state.twins = [{ twin_listing_id: "L2" }];
    const result = await syncListingBasePriceToMinRate("prop-1");
    expect(result.twinFailures).toEqual(["L2"]);
    expect(alignmentSucceeded(result)).toBe(false);
  });

  it("conta as datas exigidas, não aceita dias extras nem a semente", () => {
    expect(pricingProgress({ "2026-12-16": { rate: 200 }, "2026-12-17": { rate: 100 }, "2026-12-20": { rate: 300 } }, "2026-12-16", 3)).toEqual({ priced: 1, required: 3, firstMissing: "2026-12-17" });
    expect(pricingProgress({ "2026-12-31": { rate: 200 }, "2027-01-01": { rate: 220 } }, "2026-12-31", 2)).toEqual({ priced: 2, required: 2, firstMissing: null });
  });
});

describe("leitura ao vivo guardada acompanha o envio (16/12/2026)", () => {
  const CLEAN = { fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 260, amount_type: "flat", charge_period: "PER_BOOKING" };
  const saved = () => state.updates.find((u) => u.table === "property_listing_raw_data")?.values;

  it("depois do envio confirmado, o bloco de preços guardado tem o Preço Básico novo e as taxas, e os fatos são refeitos", async () => {
    setup(330, [300, 260, 410]);
    state.liveFees = { L1: [CLEAN] };
    state.row = { ...state.row, listing_meta: {}, normalized: { facts: [] }, raw_settings: { live_listing: { pricing_settings: { default_daily_price: 330, standard_fees: [CLEAN] }, availability_rules: { turnover_days: 1 } } } };
    expect((await syncListingBasePriceToMinRate("prop-1")).updated).toBe(true);
    const live = saved()?.raw_settings?.live_listing;
    expect(live?.pricing_settings).toMatchObject({ default_daily_price: 260, standard_fees: [CLEAN] });
    expect(live?.availability_rules).toEqual({ turnover_days: 1 });
    const precos = (saved()?.normalized?.facts as Array<{ key: string; content: string }>).find((f) => f.key === "precos")?.content ?? "";
    expect(precos).toContain("260");
    expect(precos).not.toContain("330");
  });

  it("envio recusado não toca a leitura guardada", async () => {
    setup(330, [300, 260, 410]);
    channexRequest.mockResolvedValueOnce({ ok: false, status: 422, json: {}, error: "recusado" });
    expect((await syncListingBasePriceToMinRate("prop-1")).updated).toBe(false);
    expect(saved()).toBeUndefined();
  });
});

describe("Tarifa padrão da unidade acompanha a menor diária do precificador (17/12/2026, caso Belíssima Casa)", () => {
  /** Rede falsa com o rate plan da Channex (tarifa padrão em `options`) além das diárias. */
  function stubWithDefault(defaultRate: string) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        if (u.includes("/rate_plans/")) {
          return new Response(JSON.stringify({ data: { attributes: { options: [{ occupancy: 7, is_primary: true, rate: defaultRate }] } } }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: { [RP]: state.rates } }), { status: 200 });
      }),
    );
  }
  const sentDefault = () => channexRequest.mock.calls.map((c) => c[0] as any).find((r) => r.operation === "rate_plan_default_rate");

  it("só sobe: abaixo da menor diária sobe, zerada ou já acima fica como está", () => {
    expect(ratePlanDefaultNeedsRaise("3.60", 330)).toBe(true);
    expect(ratePlanDefaultNeedsRaise("3.30", 330)).toBe(true);
    expect(ratePlanDefaultNeedsRaise("0.00", 330)).toBe(false);
    expect(ratePlanDefaultNeedsRaise("330.00", 330)).toBe(false);
    expect(ratePlanDefaultNeedsRaise("1000.00", 330)).toBe(false);
    expect(ratePlanDefaultNeedsRaise(undefined, 330)).toBe(false);
    expect(ratePlanDefaultNeedsRaise("3.60", 20)).toBe(false);
  });

  it("tarifa padrão de R$ 3,60 sobe para a menor diária, enviada como texto em reais (número viraria centavos)", async () => {
    setup(330, [385, 330, 424]);
    stubWithDefault("3.60");
    const out = await healRatePlanDefaults("prop-1");
    expect(out).toEqual([{ listingId: "L1", raised: true, oldRate: 3.6, newRate: 330 }]);
    const req = sentDefault();
    expect(req).toMatchObject({ method: "PUT", path: `/rate_plans/${RP}` });
    expect(req.body).toEqual({ rate_plan: { options: [{ occupancy: 7, is_primary: true, rate: "330.00" }] } });
    expect(state.inserts.find((i) => i.table === "channex_writeback_log")?.values).toMatchObject({ operation: "rate_plan_default_rate", before: { rate: 3.6 }, after: { rate: "330.00" } });
    // Não toca o Preço Básico do Airbnb.
    expect(channexRequest.mock.calls.every((c) => (c[0] as any).operation !== "listing_base_price_align")).toBe(true);
  });

  it("tarifa padrão já acima da menor diária, ou zerada, não é enviada; Modo Leve nunca", async () => {
    setup(330, [385, 330]);
    stubWithDefault("1000.00");
    expect(await healRatePlanDefaults("prop-1")).toEqual([{ listingId: "L1", raised: false, oldRate: 1000, reason: "default_ok" }]);
    stubWithDefault("0.00");
    expect((await healRatePlanDefaults("prop-1"))[0]).toMatchObject({ raised: false, reason: "default_ok" });
    state.mode = "light";
    stubWithDefault("3.60");
    expect(await healRatePlanDefaults("prop-1")).toEqual([]);
    expect(sentDefault()).toBeUndefined();
  });

  it("a autocura do erro de tarifa abaixo do mínimo também sobe a tarifa padrão", async () => {
    setup(330, [385, 330]);
    stubWithDefault("3.60");
    await syncListingBasePriceToMinRate("prop-1", { force: true, source: "rate_error:price_too_low" });
    expect(sentDefault()?.body?.rate_plan?.options?.[0]?.rate).toBe("330.00");
  });

  it("a unidade nova do gêmeo copia a tarifa padrão como texto, nunca como número", () => {
    const code = src("channex-twins.server.ts");
    expect(code).toContain("oldRate.toFixed(2)");
    expect(code).not.toMatch(/options\?\.\[0\]\?\.rate \?\? 0\) \|\| 1/);
  });
});
