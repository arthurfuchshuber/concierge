import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import quality from "./fixtures/airbnb-quality.json";

// M7.1-RATINGS: a nota do anúncio chega ao imóvel, e nenhuma coluna `airbnb_*` lida pelo Dossiê fica sem rota de escrita.

const db = vi.hoisted(() => ({
  updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
  rows: {} as Record<string, unknown>,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "is", "in", "insert"]) q[m] = () => q;
    q["update"] = (values: Record<string, unknown>) => (db.updates.push({ table, values }), q);
    q["maybeSingle"] = async () => ({ data: db.rows[table] ?? null, error: null });
    q["then"] = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/property-sync-pipeline.server", () => ({ runPropertyDataPipeline: vi.fn(async () => undefined) }));
vi.mock("@/lib/airbnb-cover.server", () => ({ fetchListingCover: vi.fn(async () => null) }));

import { hostListingFromChannexDetails } from "@/lib/airbnb-host-api";
import { parsePublicListingHtml, type PublicListing } from "@/lib/airbnb-public-parse";
import { applyListingToProperty, publicFacts, scrapePublicListingForProperty } from "@/lib/channex-listing.server";

const LISTING = "861064410587298479";
const pageHtml = (pdp: unknown) =>
  `<script id="data-deferred-state-0" type="application/json">${JSON.stringify({ a: [{ data: { node: { pdpPresentation: pdp } } }] })}</script>`;
const parse = (pdp: unknown) => parsePublicListingHtml(pageHtml(pdp))!;
const propertyPatch = () => Object.assign({}, ...db.updates.filter((u) => u.table === "properties").map((u) => u.values)) as Record<string, unknown>;
const apply = (pub: PublicListing | null) => applyListingToProperty({ propertyId: "p1", listingId: LISTING, meta: {}, settings: {}, pub });

beforeEach(() => {
  db.updates = [];
  db.rows = {};
  vi.unstubAllGlobals();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
});

describe("extração da nota (JSON real da página pública)", () => {
  it("nota média, total de avaliações e distribuição por estrela", () => {
    const p = parse({ quality: quality.comAvaliacoes });
    expect(p.rating).toBe(4.96);
    expect(p.reviewCount).toBe(97);
    expect(p.ratingDistribution).toEqual([
      { stars: 5, percentage: 95.88, label: "5" },
      { stars: 4, percentage: 4.12, label: "4" },
      { stars: 3, percentage: 0, label: "3" },
      { stars: 2, percentage: 0, label: "2" },
      { stars: 1, percentage: 0, label: "1" },
    ]);
    expect(p.categoryRatings?.length).toBeGreaterThan(0);
  });

  it("anúncio sem avaliações (Airbnb manda 0) vira nulo, nunca nota zero", () => {
    const p = parse({ quality: quality.semAvaliacoes });
    expect([p.rating, p.reviewCount, p.ratingDistribution]).toEqual([null, null, []]);
  });

  it("valor fora de 1 a 5 é recusado; 2 casas; `reviews.overallRating` é a reserva", () => {
    const stats = (ratingAverage: unknown) => ({ quality: { listingRatingStats: { overallRatingStats: { ratingAverage } } } });
    expect(parse(stats(5.1)).rating).toBeNull();
    expect(parse(stats("Novo")).rating).toBeNull();
    expect(parse(stats(4.8567)).rating).toBe(4.86);
    expect(parse({ reviews: { overallRating: 4.7 } }).rating).toBe(4.7);
    expect(parse({}).rating).toBeNull();
  });

  it("o Dossiê recebe nota geral, total e distribuição junto das notas por quesito", () => {
    const selos = publicFacts(parse({ quality: quality.comAvaliacoes })).find((f) => f.key === "selos_anuncio")!.content;
    expect(selos).toContain("Nota média geral: 4,96 de 5");
    expect(selos).toContain("Total de avaliações: 97");
    expect(selos).toContain("Avaliações com 5 estrelas: 96%");
    expect(selos).toContain("Avaliações com 1 estrela: 0%");
  });
});

describe("gravação no imóvel", () => {
  it("applyListingToProperty grava `airbnb_rating`", async () => {
    await apply(parse({ quality: quality.comAvaliacoes }));
    expect(propertyPatch()["airbnb_rating"]).toBe(4.96);
  });

  it("sem nota na página, a nota histórica não é tocada", async () => {
    await apply(parse({ quality: quality.semAvaliacoes }));
    expect(propertyPatch()).not.toHaveProperty("airbnb_rating");
    await apply(null);
    expect(propertyPatch()).not.toHaveProperty("airbnb_rating");
  });

  it("a releitura (rotina retroativa) grava a nota na coluna e o objeto enriquecido em `public_listing`", async () => {
    db.rows["property_listing_raw_data"] = { airbnb_listing_id: LISTING, listing_meta: {}, raw_settings: {}, normalized: { reviews: [{ id: "r1" }] } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(pageHtml({ quality: quality.comAvaliacoes }))));
    expect(await scrapePublicListingForProperty("p1", { onlyIfChanged: false })).toEqual({ ok: true, changed: true });
    expect(propertyPatch()["airbnb_rating"]).toBe(4.96);
    const raw = db.updates.find((u) => u.table === "property_listing_raw_data")!.values["normalized"] as { public_listing: PublicListing; reviews: unknown };
    expect(raw["public_listing"]).toMatchObject({ rating: 4.96, reviewCount: 97 });
    expect(raw["public_listing"].ratingDistribution).toHaveLength(5);
    expect(raw["reviews"]).toEqual([{ id: "r1" }]);
  });

  it("página fora do ar não grava nada", async () => {
    db.rows["property_listing_raw_data"] = { airbnb_listing_id: LISTING, normalized: {} };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    expect((await scrapePublicListingForProperty("p1", { onlyIfChanged: false })).ok).toBe(false);
    expect(db.updates).toEqual([]);
  });
});

describe("sentinela: colunas `airbnb_*` do Dossiê", () => {
  it("toda coluna lida pelo Dossiê é gravada pela ingestão do anúncio", async () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/playbook.functions.ts"), "utf-8");
    const block = /const PROPERTY_COLUMNS =([\s\S]*?);\n/.exec(src)![1]!;
    const columns = [...new Set(block.match(/\bairbnb_[a-z_]+/g))];
    expect(columns).toContain("airbnb_rating");
    expect(columns.length).toBeGreaterThanOrEqual(12);

    const pub = parse({
      quality: quality.comAvaliacoes,
      overview: { title: "Espaço inteiro: casa", items: ["6 hóspedes", "3 quartos", "4 camas", "2 banheiros"] },
      sleepingArrangements: { stops: [{ name: "Quarto 1", description: { descriptions: [{ text: "1 cama queen" }] } }] },
      amenities: { seeAllAmenitiesGroups: [{ title: "Banheiro", amenities: [{ title: "Xampu", available: true }] }] },
      rules: { groupItems: [{ title: "Durante a estadia", items: [{ title: "Proibido fumar" }] }] },
      safetyAndProperty: { groupItems: [{ title: "Segurança", items: [{ title: "Alarme de fumaça" }] }] },
    });
    await applyListingToProperty({
      propertyId: "p1",
      listingId: LISTING,
      meta: { title: "Casa", occupancies: [6] },
      settings: {
        booking_setting: { cancellation_policy_settings: { cancellation_policy_category: "moderate" } },
        availability_rule: { instant_booking_allowed_category: "everyone" },
      },
      pub,
      host: hostListingFromChannexDetails(LISTING, { data: { listing: { id: LISTING, name: "Casa" } } }),
    });
    const written = propertyPatch();
    expect(columns.filter((c) => written[c] === undefined || written[c] === null)).toEqual([]);
  });
});
