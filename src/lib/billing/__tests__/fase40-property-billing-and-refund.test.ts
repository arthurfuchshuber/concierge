/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fase 40 — cobrança por IMÓVEL FÍSICO (+ gêmeos), ativação com pró-rata até o dia 25 e estorno automático de
 * 7 dias só na 1ª ativação histórica.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  billedUnits,
  calculatePropertyActivationCharge,
  countManagedUnits,
  evaluatePropertyRefund,
  monthlyTotalCents,
  nextBillingAnchor,
  previousBillingAnchor,
} from "../listing-billing";

const db = vi.hoisted(() => ({
  tables: {} as Record<string, any[]>,
  inserts: [] as Array<{ table: string; row: any }>,
  updates: [] as Array<{ table: string; patch: any; id: unknown }>,
}));
const stripeCalls = vi.hoisted(() => [] as Array<{ method: string; path: string; params: any; key?: string }>);

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    const rows = () => (db.tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v));
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => (filters.push([k, v]), b),
      is: (k: string, v: unknown) => (filters.push([k, v]), b),
      order: () => b,
      then: (ok: any, ko: any) => Promise.resolve({ data: rows(), error: null }).then(ok, ko),
      insert: async (row: any) => (db.inserts.push({ table, row }), { error: null }),
      update: (patch: any) => ({ eq: async (_k: string, id: unknown) => (db.updates.push({ table, patch, id }), { error: null }) }),
    };
    return b;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/billing/stripe.server", () => ({
  stripeRequest: vi.fn(async (method: string, path: string, params: any, opts?: { idempotencyKey?: string }) => {
    stripeCalls.push({ method, path, params, key: opts?.idempotencyKey });
    if (path === "/invoices" && method === "POST") return { id: "in_1" };
    if (path.startsWith("/invoices/in_1") && method === "GET") {
      return { id: "in_1", payments: { data: [{ payment: { payment_intent: { id: "pi_1", latest_charge: "ch_1" } } }] } };
    }
    if (path === "/refunds") return { id: "re_1" };
    return {};
  }),
}));
const audit = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit }));

import { loadConnectedListings } from "../connected-listings.server";
import { recordPropertyActivation, recordPropertyDeactivation } from "../property-activation.server";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-11T15:00:00Z");

beforeEach(() => {
  db.tables = {};
  db.inserts = [];
  db.updates = [];
  stripeCalls.length = 0;
  audit.mockClear();
});

describe("Fase 40 — unidade faturável = imóvel físico (+ gêmeos)", () => {
  it("1. um imóvel conectado a 3 plataformas é cobrado como 1 unidade", async () => {
    db.tables.properties = [{ id: "p1", name: "Casa", owner_id: "o1", archived_at: null, created_at: "2026-12-01" }];
    db.tables.property_listing_raw_data = [
      { property_id: "p1", owner_id: "o1", airbnb_listing_id: "AIR1", sync_paused_at: null },
      { property_id: "p1", owner_id: "o1", airbnb_listing_id: "BKG1", sync_paused_at: null },
      { property_id: "p1", owner_id: "o1", airbnb_listing_id: "VRBO1", sync_paused_at: null },
    ];
    db.tables.channex_twin_links = [];
    const units = await loadConnectedListings((await import("@/integrations/supabase/client.server")).supabaseAdmin, "o1");
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({ kind: "primary", propertyId: "p1", unitKey: "p:p1" });
    expect(countManagedUnits([
      { kind: "primary", propertyId: "p1" },
      { kind: "primary", propertyId: "p1" },
      { kind: "primary", propertyId: "p1" },
    ])).toBe(1);
    expect(monthlyTotalCents(units.length)).toBe(35_700); // piso de 3
  });

  it("2. imóvel principal + 1 gêmeo = 2 unidades", async () => {
    db.tables.properties = [{ id: "p1", name: "Casa", owner_id: "o1", archived_at: null, created_at: "2026-12-01" }];
    db.tables.property_listing_raw_data = [{ property_id: "p1", owner_id: "o1", airbnb_listing_id: "AIR1", sync_paused_at: null }];
    db.tables.channex_twin_links = [{ id: "tl1", property_id: "p1", owner_id: "o1", status: "active", twin_listing_id: "AIR2", twin_title: "Gêmeo", created_at: "2026-12-02" }];
    const units = await loadConnectedListings((await import("@/integrations/supabase/client.server")).supabaseAdmin, "o1");
    expect(units.map((u) => u.kind)).toEqual(["primary", "twin"]);
    expect(countManagedUnits(units)).toBe(2);
    expect(billedUnits(units.length)).toBe(3);
  });

  it("imóvel sem anúncio (Fase 41) e imóvel com todos os anúncios pausados, com seu gêmeo, não contam", async () => {
    db.tables.properties = [
      { id: "p1", name: "Manual", owner_id: "o1", archived_at: null, created_at: "2026-12-01" },
      { id: "p2", name: "Pausado", owner_id: "o1", archived_at: null, created_at: "2026-12-01" },
    ];
    db.tables.property_listing_raw_data = [{ property_id: "p2", owner_id: "o1", airbnb_listing_id: "AIR9", sync_paused_at: "2026-12-05" }];
    db.tables.channex_twin_links = [{ id: "tl9", property_id: "p2", owner_id: "o1", status: "active", twin_listing_id: "AIR10", created_at: "2026-12-02" }];
    const units = await loadConnectedListings((await import("@/integrations/supabase/client.server")).supabaseAdmin, "o1");
    expect(units.map((u) => u.unitKey)).toEqual([]);
  });
});

describe("Fase 40 — ativação instantânea com pró-rata até o dia 25", () => {
  it("3. 5º imóvel ativado em 11/12: proporcional exato da diferença mensal até 25/12", () => {
    const now = T0 / 1000;
    const end = nextBillingAnchor(now);
    const start = previousBillingAnchor(now);
    expect(new Date(end * 1000).toISOString()).toBe("2026-12-25T03:00:00.000Z");
    expect(new Date(start * 1000).toISOString()).toBe("2026-11-25T03:00:00.000Z");
    const r = calculatePropertyActivationCharge({ paidUnits: 4, activeUnitsAfter: 5, nowSeconds: now });
    const expected = Math.round((11_900 * (end - now)) / (end - start));
    expect(r.chargeCents).toBe(expected);
    expect(r.perUnitCents).toEqual([expected]);
    expect(r.nextBillingAnchor).toBe(end);
    expect(r.daysRemaining).toBe(14);
    // dentro do já pago (piso de 3) não cobra nada
    expect(calculatePropertyActivationCharge({ paidUnits: 3, activeUnitsAfter: 3, nowSeconds: now }).chargeCents).toBe(0);
    expect(calculatePropertyActivationCharge({ paidUnits: 1, activeUnitsAfter: 3, nowSeconds: now }).perUnitCents).toEqual([0, 0]);
  });

  it("ativação cobra numa fatura avulsa da unidade e marca a 1ª ativação", async () => {
    db.tables.property_activation_ledger = [];
    const r = await recordPropertyActivation("o1", "p5", "primary", null, "Casa 5", {
      subscriptionId: "sub_1",
      customerId: "cus_1",
      periodStart: Date.parse("2026-11-25T03:00:00Z") / 1000,
      periodEnd: Date.parse("2026-12-25T03:00:00Z") / 1000,
      chargeCents: 5_553,
    }, T0 / 1000);
    expect(r).toMatchObject({ recorded: true, isFirstActivation: true, chargeCents: 5_553, stripeInvoiceId: "in_1", stripeChargeId: "ch_1" });
    expect(stripeCalls.find((c) => c.path === "/invoiceitems")?.params.amount).toBe(5_553);
    expect(stripeCalls.every((c) => c.method === "GET" || !!c.key)).toBe(true);
    expect(db.inserts[0]!.row).toMatchObject({ property_id: "p5", is_first_activation: true, charge_cents: 5_553, stripe_charge_id: "ch_1" });
  });
});

describe("Fase 40 — estorno automático de 7 dias", () => {
  const base = { activatedAt: new Date(T0), isFirstActivation: true, hasPreviousRefund: false, chargeCents: 5_553 };

  it("4. desativado no 5º dia da 1ª ativação: estorno integral", async () => {
    expect(evaluatePropertyRefund({ ...base, deactivatedAt: new Date(T0 + 5 * DAY) })).toEqual({
      eligible: true,
      refundCents: 5_553,
      reason: "first_activation_7_day_window",
    });
    db.tables.property_activation_ledger = [
      { id: "L1", owner_id: "o1", property_id: "p5", unit_kind: "primary", twin_link_id: null, activated_at: new Date(T0).toISOString(), deactivated_at: null, is_first_activation: true, charge_cents: 5_553, stripe_charge_id: "ch_1", refunded_at: null },
    ];
    const r = await recordPropertyDeactivation("o1", "p5", "primary", null, { nowMs: T0 + 5 * DAY });
    expect(r).toMatchObject({ refunded: true, refundCents: 5_553, reason: "first_activation_7_day_window" });
    expect(stripeCalls.find((c) => c.path === "/refunds")?.params).toMatchObject({ charge: "ch_1", amount: 5_553 });
    expect(db.updates[0]!.patch).toMatchObject({ refund_eligible: true, stripe_refund_id: "re_1" });
    expect(audit).toHaveBeenCalledWith("billing:activation", expect.objectContaining({ action: "property_activation_refunded" }));
  });

  it("5. desativado no 9º dia: janela expirada, sem estorno", async () => {
    expect(evaluatePropertyRefund({ ...base, deactivatedAt: new Date(T0 + 9 * DAY) })).toEqual({ eligible: false, refundCents: 0, reason: "past_7_days" });
    db.tables.property_activation_ledger = [
      { id: "L1", owner_id: "o1", property_id: "p5", unit_kind: "primary", activated_at: new Date(T0).toISOString(), deactivated_at: null, is_first_activation: true, charge_cents: 5_553, stripe_charge_id: "ch_1", refunded_at: null },
    ];
    const r = await recordPropertyDeactivation("o1", "p5", "primary", null, { nowMs: T0 + 9 * DAY });
    expect(r).toMatchObject({ refunded: false, reason: "past_7_days" });
    expect(stripeCalls.some((c) => c.path === "/refunds")).toBe(false);
    expect(db.updates[0]!.patch).toMatchObject({ refund_eligible: false, refund_reason: "past_7_days" });
  });

  it("6. 2ª ativação do mesmo imóvel: sem estorno", async () => {
    expect(evaluatePropertyRefund({ ...base, isFirstActivation: false, deactivatedAt: new Date(T0 + 2 * DAY) })).toMatchObject({
      eligible: false,
      reason: "subsequent_activation",
    });
    db.tables.property_activation_ledger = [];
    db.tables.property_activation_ledger.push(
      { id: "L0", owner_id: "o1", property_id: "p5", unit_kind: "primary", activated_at: "2026-10-01T00:00:00Z", deactivated_at: "2026-10-20T00:00:00Z", is_first_activation: true, charge_cents: 0, refunded_at: null },
    );
    const r = await recordPropertyActivation("o1", "p5", "primary", null, "Casa 5", undefined, T0 / 1000);
    expect(r.isFirstActivation).toBe(false);
    expect(db.inserts[0]!.row.is_first_activation).toBe(false);
  });

  it("7. imóvel com estorno histórico prévio: sem novo estorno", () => {
    expect(evaluatePropertyRefund({ ...base, hasPreviousRefund: true, deactivatedAt: new Date(T0 + DAY) })).toEqual({
      eligible: false,
      refundCents: 0,
      reason: "already_refunded_once",
    });
    expect(evaluatePropertyRefund({ ...base, chargeCents: 0, deactivatedAt: new Date(T0 + DAY) }).reason).toBe("no_charge");
    expect(evaluatePropertyRefund({ ...base, deactivatedAt: new Date(T0 - DAY) }).reason).toBe("invalid_dates");
    // limite exato: 7 dias ainda vale
    expect(evaluatePropertyRefund({ ...base, deactivatedAt: new Date(T0 + 7 * DAY) }).eligible).toBe(true);
  });
});

describe("Fase 40 — orquestração e telas", () => {
  const src = (p: string) => readFileSync(resolve(__dirname, "../../../", p), "utf8");

  it("sincronização desativa/estorna antes de decidir e não cobra duas vezes (proporcional da Stripe vira none)", () => {
    const s = src("lib/billing/billing-sync.server.ts");
    expect(s.indexOf("recordPropertyDeactivation")).toBeLessThan(s.indexOf("decideBillingAction("));
    expect(s).toMatch(/st\.prorationBehavior === "always_invoice"\) st\.prorationBehavior = "none"/);
  });

  it("textos da jornada: cadastro, checkout, painel zerado e simulador", () => {
    const auth = src("routes/auth.tsx");
    expect(auth).toContain('"Crie sua conta" : "Entre"');
    expect(auth).toContain("Garantia de 7 dias:");
    const co = src("components/OnboardingCheckout.tsx");
    expect(co).toContain("Cobrado por imóvel físico gerenciado.");
    expect(co).toContain("Conecte quantas plataformas quiser (Airbnb, Booking, etc.) sem custo adicional por canal. Unidades gêmeas contam como imóvel adicional.");
    expect(co).toContain("qualquer imóvel desativado em até 7 dias da sua 1ª ativação é estornado automaticamente no seu cartão.");
    expect(src("components/dashboard/OperationWorkspace.tsx")).toContain("Cadastre seu primeiro imóvel ou conecte sua conta do Airbnb");
    const sim = src("routes/_authenticated/admin.jornada-onboarding.tsx");
    for (const l of ["Cadastro", "Documento/Plano", "Aguardando Stripe", "Painel Zerado", "Conexão Concluída"]) expect(sim).toContain(`"${l}"`);
    expect(sim).not.toMatch(/stripeRequest|useServerFn|createCheckoutSession/);
  });
});
