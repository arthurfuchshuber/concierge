import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * M8 (26/12/2026): `syncChannexEntities` segue em frente quando um canal não responde. `listingsRead` diz quais anúncios
 * foram lidos de fato, para a rotina 4x/dia não renovar a marca de leitura dos demais.
 */
type Result = { data: unknown; error: null | { message: string } };
const st = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  selectError: false,
  failUpdateNumber: 0,
  updates: 0,
  brokenChannel: "",
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    let isUpdate = false;
    let single = false;
    let property = "";
    const run = (): Result => {
      if (table !== "property_listing_raw_data") return { data: single ? null : [], error: null };
      if (isUpdate) {
        st.updates++;
        return { data: null, error: st.updates === st.failUpdateNumber ? { message: "recusado" } : null };
      }
      if (single) return { data: st.rows.find((r) => r.property_id === property) ?? null, error: null };
      return st.selectError ? { data: null, error: { message: "fora do ar" } } : { data: st.rows, error: null };
    };
    const q = {
      select: () => q, not: () => q, is: () => q, in: () => q,
      eq: (c: string, v: string) => { if (c === "property_id") property = v; return q; },
      update: () => { isUpdate = true; return q; },
      maybeSingle: () => { single = true; return q; },
      then: (ok: (v: Result) => unknown, ko: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
    };
    return q;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/channex-raw.server", () => ({ saveRawRecords: vi.fn(async () => undefined), channexPropertyOf: () => null }));
vi.mock("@/lib/channex-messages-app.server", () => ({ healMissingMessagesApps: vi.fn(async () => undefined) }));
vi.mock("@/lib/channex-listing.server", () => ({
  PILOT_LISTING_CONFIG: {}, LISTING_ALIASES: {}, fetchChannexCheckoutTasks: vi.fn(async () => null),
  applyListingToProperty: vi.fn(async () => ({ title: "" })), normalizeListing: vi.fn(), buildListingFacts: () => [],
}));

import { syncChannexEntities } from "@/lib/channex-entity-sync.server";

const settings = (id: string) => ({ listing_id: id, instant_booking: true });
const channel = (id: string, listing: string) => ({
  id, attributes: { channel: "Airbnb", settings: { cohost_payout_calculations: true, allow_payout_update: true }, properties: [], rate_plans: [{ settings: settings(listing) }] },
});

beforeEach(() => {
  vi.stubEnv("CHANNEX_API_KEY", "chave-de-teste");
  st.rows = [
    { property_id: "p1", airbnb_listing_id: "111", raw_settings: settings("111"), normalized: {} },
    { property_id: "p2", airbnb_listing_id: "222", raw_settings: settings("222"), normalized: {} },
  ];
  st.selectError = false;
  st.failUpdateNumber = 0;
  st.updates = 0;
  st.brokenChannel = "";
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const catalog = /channels\/(\w+)\/action\/listings/.exec(url)?.[1];
    if (catalog) {
      if (catalog === st.brokenChannel) return new Response("{}", { status: 503 });
      return Response.json({ data: { listing_id_dictionary: { values: [{ id: catalog === "c1" ? "111" : "222", title: "Casa" }] } } });
    }
    return Response.json({ data: url.includes("/channels?") ? [channel("c1", "111"), channel("c2", "222")] : [] });
  }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); };
});

/** O 1º anúncio ganhou configuração nova: há o que gravar (1ª gravação = cabeçalho, 2ª = configurações). */
const changeFirst = () => { st.rows[0].raw_settings = { listing_id: "111", instant_booking: false }; };

describe("anúncios lidos sem falha na rodada", () => {
  it("tudo lido e gravado: os anúncios de todos os canais lidos entram", async () => {
    // Sem versão anterior no banco simulado, o catálogo conta como novo e as gravações dão certo.
    expect((await syncChannexEntities()).listingsRead).toEqual(["111", "222"]);
  });

  it("um canal não responde: a rodada segue e só o anúncio dele fica de fora", async () => {
    st.brokenChannel = "c2";
    expect((await syncChannexEntities()).listingsRead).toEqual(["111"]);
  });

  it.each([1, 2])("gravação %i recusada: o anúncio alterado fica de fora", async (n) => {
    changeFirst();
    st.failUpdateNumber = n;
    expect((await syncChannexEntities()).listingsRead).toEqual(["222"]);
  });

  it("anúncios gravados ilegíveis: nada foi comparado, nenhum entra", async () => {
    st.selectError = true;
    expect((await syncChannexEntities()).listingsRead).toEqual([]);
  });
});
