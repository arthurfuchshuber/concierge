import { describe, expect, it } from "vitest";
import { richReservationFields } from "@/lib/reservation-rich";

const res = { instant_booked: true, cancellation_policy_category: "tiered_pricing_non_refundable", cancellation_policy_id: "CANCEL_TIERED_PRICING_NON_REFUNDABLE", is_airbnborg_stay: false, host_fee_base: "211.84", host_fee_vat: "29.30" };
const notes = "Listing Base Price: 1134.00\nListing Cancellation Host Fee: 241.14\nCohost Payout: N/A\nCleaning Fee: 190.00\n";

describe("campos ricos da reserva", () => {
  it("lê raw_message como TEXTO JSON (como está no banco)", () => {
    const f = richReservationFields({ raw_message: JSON.stringify({ reservation: res }), notes });
    expect(f.booking_modality).toBe("instant_book");
    expect(f.is_non_refundable).toBe(true);
    expect(f.cancellation_policy_id).toBe("CANCEL_TIERED_PRICING_NON_REFUNDABLE");
    expect(f.listing_base_price).toBe(1134);
    expect(f.cleaning_fee).toBe(190);
    expect(f.channel_host_fee).toBe(241.14);
    expect(f.cohost_payout).toBeNull();
  });
  it("lê raw_message como objeto e pedido de reserva", () => {
    const f = richReservationFields({ raw_message: { reservation: { ...res, instant_booked: false, cancellation_policy_category: "moderate" } } });
    expect(f.booking_modality).toBe("request_to_book");
    expect(f.is_non_refundable).toBe(false);
  });
  it("sem raw_message: tudo nulo, nada presumido", () => {
    const f = richReservationFields({});
    expect(f.booking_modality).toBeNull();
    expect(f.cancellation_policy_category).toBeNull();
    expect(f.is_non_refundable).toBe(false);
  });
  it("calcula total líquido e líquido do anfitrião (menos o co-anfitrião)", () => {
    const f = richReservationFields({ amount: "1134.38", notes: "Cohost Payout: 654.07\nCleaning Fee: 200.00\n" });
    expect(f.net_total).toBe(1134.38);
    expect(f.host_net_payout).toBe(480.31);
    const g = richReservationFields({ amount: "900", notes: "Cohost Payout: N/A\n" });
    expect(g.host_net_payout).toBe(900);
    expect(richReservationFields({ amount: "0", notes: "" }).net_total).toBeNull();
  });

  it("payload pós-16/11 (notes mascaradas \"***\"): lê limpeza, co-anfitrião e diárias do JSON", () => {
    const f = richReservationFields({
      notes: "***",
      amount: "341.86",
      ota_commission: "76.14",
      meta: { amount_type: "Payout Amount", cohost_payout: "113.30" },
      rooms: [{ amount: "341.86", days: { "2026-12-03": "161.86" }, services: [{ type: "Cleaning Fee", name: "Cleaning Fee", total_price: "180.00", price_per_unit: "180.00" }] }],
    });
    expect(f.cleaning_fee).toBe(180);
    expect(f.cohost_payout).toBe(113.3);
    expect(f.host_net_payout).toBe(228.56);
    expect(f.net_total).toBe(341.86);
    expect(f.channel_host_fee).toBe(76.14);
    // Mesmo significado do antigo "Listing Base Price": diárias líquidas + taxa do canal.
    expect(f.listing_base_price).toBe(238);
    expect(f.financial_breakdown?.["Cleaning Fee"]).toBe(180);
  });
  it("diária-base estruturada bate com a das notes em reserva real anterior ao mascaramento", () => {
    const f = richReservationFields({
      notes: "Listing Base Price: 460.00\nListing Cancellation Host Fee: 107.46\nCohost Payout: 211.09\nCleaning Fee: 130.00\n",
      amount: "482.54",
      ota_commission: "107.46",
      meta: { cohost_payout: "211.09" },
      rooms: [{ days: { a: "176.27", b: "176.27" }, services: [{ type: "Cleaning Fee", total_price: "130.00" }] }],
    });
    expect(f.listing_base_price).toBe(460);
    expect(f.cleaning_fee).toBe(130);
    expect(f.cohost_payout).toBe(211.09);
    expect(f.host_net_payout).toBe(271.45);
  });
  it("só price_per_unit na limpeza e sem days: usa os fallbacks", () => {
    const f = richReservationFields({ notes: "***", amount: "300", ota_commission: "50", rooms: [{ services: [{ name: "Cleaning Fee", price_per_unit: "100" }] }] });
    expect(f.cleaning_fee).toBe(100);
    expect(f.listing_base_price).toBe(250);
    expect(f.cohost_payout).toBeNull();
    expect(f.host_net_payout).toBe(300);
  });
});
