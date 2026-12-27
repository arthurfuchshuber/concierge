import { describe, expect, it } from "vitest";
import { noticeTotal, richReservationFields } from "@/lib/reservation-rich";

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

  // Regressão 16/12/2026 (reserva real 6c4fbc09…, check-in 14/12): repasse já notificado pelo Airbnb.
  const paidOut = {
    amount: "246.28",
    ota_commission: "100.16",
    notes:
      "Listing Base Price: 420.00\nListing Cancellation Payout: 449.84\nListing Cancellation Host Fee: 100.16\nCohost Payout: 203.56\nCleaning Fee: 130.00\n",
    meta: { amount_type: "Payout Amount", cohost_payout: "203.56", paid_out_amount: "246.28", payout_notification: true },
    rooms: [
      {
        amount: "246.28",
        days: { "2026-12-14": "58.14", "2026-12-15": "58.14" },
        services: [{ type: "Cleaning Fee", name: "Cleaning Fee", total_price: "130.00" }],
      },
    ],
  };
  it("repasse notificado: amount é só o anfitrião, o total soma anfitrião + coanfitrião sem descontar de novo", () => {
    const f = richReservationFields(paidOut);
    expect(f.net_total).toBe(449.84);
    expect(f.host_net_payout).toBe(246.28);
    expect(f.cohost_payout).toBe(203.56);
    expect(f.listing_base_price).toBe(420);
    expect(f.host_net_payout! + f.cohost_payout!).toBeCloseTo(f.net_total!, 2);
  });
  it("repasse notificado com notes mascaradas: total = amount + coanfitrião e diárias somam a parte do coanfitrião", () => {
    const f = richReservationFields({ ...paidOut, notes: "***" });
    expect(f.net_total).toBe(449.84);
    expect(f.host_net_payout).toBe(246.28);
    // diárias 116,28 + comissão 100,16 + coanfitrião 203,56 = 420,00 (o antigo "Listing Base Price")
    expect(f.listing_base_price).toBe(420);
    expect(f.financial_breakdown?.["Listing Cancellation Payout"]).toBe(449.84);
    expect(f.financial_breakdown?.["Listing Base Price"]).toBe(420);
  });
  it("só payout_notification sem paid_out_amount: nada muda (não presume)", () => {
    const { paid_out_amount: _p, ...meta } = paidOut.meta;
    void _p;
    const f = richReservationFields({ ...paidOut, notes: "***", meta });
    expect(f.net_total).toBe(246.28);
    expect(f.host_net_payout).toBe(42.72);
  });
  it("sem payout_update (amount já é o total): comportamento idêntico ao de antes", () => {
    const f = richReservationFields({
      amount: "449.84",
      notes: "Listing Cancellation Payout: 449.84\nCohost Payout: 203.56\n",
      meta: { cohost_payout: "203.56" },
    });
    expect(f.net_total).toBe(449.84);
    expect(f.host_net_payout).toBe(246.28);
    expect(f.cohost_payout).toBe(203.56);
    // Aviso de repasse já chegou mas `amount` ainda é o total (paid_out ≠ amount): não dobra.
    const g = richReservationFields({ amount: "449.84", notes: "***", meta: { cohost_payout: "203.56", paid_out_amount: "246.28", payout_notification: true } });
    expect(g.net_total).toBe(449.84);
    expect(g.host_net_payout).toBe(246.28);
  });
});

describe("valor dos avisos ao usuário (titular, 27/12/2026): sempre o líquido total da reserva", () => {
  const notes = (total: string, cohost: string) => `Listing Cancellation Payout: ${total}\nCohost Payout: ${cohost}\n`;
  it("reserva nova em que `amount` já vem só com a parte do anfitrião: avisa a soma das duas partes", () => {
    const booking = { amount: "600.00", notes: notes("1000.00", "400.00"), meta: { cohost_payout: "400.00" } };
    expect(noticeTotal(booking)).toBe(1000);
  });
  it("`amount` já com o total, ou reserva sem coanfitrião: o próprio valor", () => {
    expect(noticeTotal({ amount: "1000.00", notes: notes("1000.00", "400.00"), meta: { cohost_payout: "400.00" } })).toBe(1000);
    expect(noticeTotal({ amount: "500.00", notes: notes("500.00", "N/A") })).toBe(500);
    // Sem o total nas notas, só vale o "sem coanfitrião" dito pelo canal.
    expect(noticeTotal({ amount: "500.00", notes: "***", meta: { cohost_payout: "0" } })).toBe(500);
    expect(noticeTotal({ amount: "500.00", notes: "Cohost Payout: N/A\nCleaning Fee: 90.00\n" })).toBe(500);
  });
  it("cota do coanfitrião ausente ou mascarada não é \"sem coanfitrião\": sem valor", () => {
    expect(noticeTotal({ amount: "500.00", notes: "***" })).toBeNull();
    expect(noticeTotal({ amount: "500.00" })).toBeNull();
    expect(noticeTotal({ amount: "500.00", notes: "Cleaning Fee: 90.00\n" })).toBeNull();
    expect(noticeTotal({ amount: "500.00", notes: "Cohost Payout: ***\n" })).toBeNull();
    // Cota vazia com um "N/A" solto na linha de baixo não diz nada sobre o coanfitrião.
    expect(noticeTotal({ amount: "500.00", notes: "Cohost Payout:\nN/A\n" })).toBeNull();
    expect(noticeTotal({ amount: "500.00", notes: "Cohost Payout: N/A\r\nCleaning Fee: 90.00\r\n" })).toBe(500);
  });
  it("com coanfitrião e nada que confirme o total: sem valor, nunca a parte de um só como total", () => {
    expect(noticeTotal({ amount: "600.00", notes: "***", meta: { cohost_payout: "400.00" } })).toBeNull();
    expect(noticeTotal({ amount: "600.00", notes: notes("900.00", "400.00"), meta: { cohost_payout: "400.00" } })).toBeNull();
    expect(noticeTotal({ amount: "0" })).toBeNull();
  });
  it("repasse já avisado pelo canal confirma o total", () => {
    expect(noticeTotal({ amount: "600.00", notes: "***", meta: { cohost_payout: "400.00", paid_out_amount: "600.00" } })).toBe(1000);
  });
});
