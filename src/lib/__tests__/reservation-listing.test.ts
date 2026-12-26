import { describe, expect, it } from "vitest";
import { consolidateFinance } from "@/lib/assistant/portfolio-360";
import {
  groupByListing,
  reservationOrigin,
  twinListingName,
  type ReservationListingRow,
  type TwinLink,
} from "@/lib/reservation-listing";

/** Regra do titular (26/12/2026): o que é do anúncio aparece no anúncio; gêmeos só se unem no total. Dados fictícios. */
const TWINS: TwinLink[] = [
  { property_id: "casa", twin_listing_id: "9", twin_room_type_id: "r9", twin_title: "Casa Gêmea" },
];

describe("anúncio da reserva", () => {
  it("lê a marca do canal nos dois formatos e nunca chuta", () => {
    expect(
      reservationOrigin({
        attributes: { meta: { listing_id: 9 }, rooms: [{ room_type_id: "r9" }] },
      }),
    ).toEqual({ listingId: "9", roomTypeId: "r9" });
    expect(reservationOrigin({ ota_listing_id: "1" })).toEqual({
      listingId: "1",
      roomTypeId: null,
    });
    expect(reservationOrigin(null)).toEqual({ listingId: null, roomTypeId: null });
  });

  it("mostra o nome do gêmeo só quando a reserva é dele", () => {
    expect(twinListingName("casa", { meta: { listing_id: "9" } }, TWINS)).toBe("Casa Gêmea");
    expect(twinListingName("casa", { rooms: [{ room_type_id: "r9" }] }, TWINS)).toBe("Casa Gêmea");
    expect(twinListingName("casa", { meta: { listing_id: "1" } }, TWINS)).toBeNull();
    expect(twinListingName("casa", null, TWINS)).toBeNull();
    expect(twinListingName("outra", { meta: { listing_id: "9" } }, TWINS)).toBeNull();
  });

  it("agrupa com o principal primeiro e deixa à parte a reserva sem prova", () => {
    const l = (
      id: string,
      listing: string | null,
      twin = false,
    ): [string, ReservationListingRow] => [
      id,
      {
        reservation_id: id,
        property_id: "casa",
        listing_id: listing,
        listing_title: listing && `Anúncio ${listing}`,
        is_twin: twin,
      },
    ];
    const out = groupByListing(
      [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
      new Map([l("a", "9", true), l("b", "1"), l("c", null)]),
    );
    expect(out.map((g) => [g.listing.title, g.listing.is_twin, g.rows.length])).toEqual([
      ["Anúncio 1", false, 1],
      ["Anúncio 9", true, 1],
      [null, false, 2],
    ]);
  });
});

describe("assistente: financeiro de vários imóveis", () => {
  const r = (id: string, property_id: string, net_total: number) => ({
    id,
    property_id,
    checkin_date: "2026-12-05",
    checkout_date: "2026-12-07",
    status: "confirmed",
    source: "channex",
    amount: net_total,
    net_total,
    ota_commission: 0,
    cleaning_fee: 0,
    cohost_payout: 0,
    host_net_payout: net_total,
  });
  const args = {
    reservations: [r("a", "casa", 100), r("b", "casa", 50), r("c", "outra", 120)],
    ledger: [],
    names: new Map([
      ["casa", "Casa Principal"],
      ["outra", "Outra Casa"],
    ]),
    taxaGestaoPct: 0,
  };
  const row = (
    id: string,
    listing_id: string,
    listing_title: string,
    is_twin: boolean,
  ): [string, ReservationListingRow] => [
    id,
    { reservation_id: id, property_id: "casa", listing_id, listing_title, is_twin },
  ];

  it("ranking de receita por anúncio isolado; o total continua contando cada reserva uma vez", () => {
    const out = consolidateFinance({
      ...args,
      listings: new Map([
        row("a", "1", "Casa Principal", false),
        row("b", "9", "Casa Gêmea", true),
      ]),
    });
    // Somada com o gêmeo a casa daria 150 e passaria à frente; isolada, fica atrás da outra.
    expect(
      out.rankingMaiorReceita.map((x) => [
        ("anuncio" in x && x.anuncio) || x.imovel,
        x.receitaBruta,
      ]),
    ).toEqual([
      ["Outra Casa", 120],
      ["Casa Principal", 100],
      ["Casa Gêmea", 50],
    ]);
    expect(out.anunciosGemeos?.reduce((s, x) => s + x.receitaBruta, 0)).toBe(150);
    expect(out.totais.faturamentoBruto).toBe(270);
    expect(out.imoveisConsiderados).toBe(2);
  });

  it("sem gêmeo a resposta é a mesma de antes", () => {
    const out = consolidateFinance(args);
    expect(out).toEqual(consolidateFinance({ ...args, listings: new Map() }));
    expect(out).not.toHaveProperty("anunciosGemeos");
    expect(out.rankingMaiorReceita[0]).toMatchObject({
      imovel: "Casa Principal",
      receitaBruta: 150,
    });
  });
});
