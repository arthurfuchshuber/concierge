/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Fase 41 — imóvel só é unidade faturável com AO MENOS UM canal conectado e não pausado (ou gêmeo ativo de
 * imóvel que conta). Imóvel sem nenhum anúncio = rascunho/não conectado = não fatura.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { monthlyTotalCents } from "../listing-billing";

const tables = vi.hoisted(() => ({ value: {} as Record<string, any[]> }));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => (filters.push([k, v]), b),
      is: (k: string, v: unknown) => (filters.push([k, v]), b),
      then: (ok: any, ko: any) =>
        Promise.resolve({ data: (tables.value[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v)), error: null }).then(ok, ko),
    };
    return b;
  };
  return { supabaseAdmin: { from } };
});

import { loadConnectedListings } from "../connected-listings.server";

const load = async () => loadConnectedListings((await import("@/integrations/supabase/client.server")).supabaseAdmin, "o1");
const prop = { id: "p1", name: "Casa", owner_id: "o1", archived_at: null, created_at: "2026-12-01", activated_at: "2026-12-02" };
const listing = (id: string, paused: string | null = null) => ({ property_id: "p1", owner_id: "o1", airbnb_listing_id: id, sync_paused_at: paused });

beforeEach(() => {
  tables.value = { properties: [prop], property_listing_raw_data: [], channex_twin_links: [] };
});

describe("Fase 41 — só unidades com canal conectado", () => {
  it("imóvel sem nenhuma linha em property_listing_raw_data = 0 unidades (e nada a cobrar)", async () => {
    const units = await load();
    expect(units).toHaveLength(0);
    expect(monthlyTotalCents(units.length)).toBe(0);
  });

  it("imóvel com um anúncio ativo = 1 unidade", async () => {
    tables.value.property_listing_raw_data = [listing("AIR1")];
    const units = await load();
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({ unitKey: "p:p1", kind: "primary", listingId: "AIR1" });
  });

  it("vários anúncios do mesmo imóvel = 1 unidade (mesmo com um deles pausado)", async () => {
    tables.value.property_listing_raw_data = [listing("AIR1"), listing("BKG1"), listing("VRBO1", "2026-12-05")];
    expect(await load()).toHaveLength(1);
  });

  it("pausar o(s) anúncio(s) zera as unidades, inclusive o gêmeo", async () => {
    tables.value.property_listing_raw_data = [listing("AIR1")];
    tables.value.channex_twin_links = [{ id: "tl1", property_id: "p1", owner_id: "o1", status: "active", twin_listing_id: "AIR2", created_at: "2026-12-02" }];
    expect((await load()).map((u) => u.kind)).toEqual(["primary", "twin"]);
    tables.value.property_listing_raw_data = [listing("AIR1", "2026-12-10")];
    expect(await load()).toHaveLength(0);
  });

  it("gêmeo de imóvel sem canal não conta", async () => {
    tables.value.channex_twin_links = [{ id: "tl1", property_id: "p1", owner_id: "o1", status: "active", twin_listing_id: "AIR2", created_at: "2026-12-02" }];
    expect(await load()).toHaveLength(0);
  });

  it("jornada (13/12/2026): imóvel importado e ainda não ativado não conta, nem o gêmeo dele", async () => {
    tables.value.properties = [{ ...prop, activated_at: null }];
    tables.value.property_listing_raw_data = [listing("AIR1")];
    tables.value.channex_twin_links = [{ id: "tl1", property_id: "p1", owner_id: "o1", status: "active", twin_listing_id: "AIR2", created_at: "2026-12-02" }];
    expect(await load()).toHaveLength(0);
    tables.value.properties = [prop];
    expect((await load()).map((u) => u.kind)).toEqual(["primary", "twin"]);
  });
});
