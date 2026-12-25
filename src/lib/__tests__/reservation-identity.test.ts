import { describe, it, expect } from "vitest";
import { resolveReservationIdentity } from "@/lib/reservation-identity";

describe("resolveReservationIdentity", () => {
  it("API reservation: name is never used as code", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      guest_hint: "José Exemplo Teste Martins",
      guest_contacts: { code: "HMTESTE002", names: ["José Exemplo Teste Martins"], phones: ["5547999990077"] },
      occupancy: { adults: 2, children: 0, infants: 0 },
      ota_name: "AirBNB",
    });
    expect(r.guestName).toBe("José Exemplo Teste Martins");
    expect(r.reservationCode).toBe("HMTESTE002");
    expect(r.guestPhone).toBe("+5547999990077");
    expect(r.channel).toBe("Airbnb");
    expect(r.adults).toBe(2);
  });
  it("iCal reservation: hint is the code, no name", () => {
    const r = resolveReservationIdentity({ source: "airbnb", guest_hint: "HMTESTE003" });
    expect(r.reservationCode).toBe("HMTESTE003");
    expect(r.guestName).toBeNull();
  });

  it("occupancy comes from the native column, including pets", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      guest_contacts: { code: "HMAAAAAAAA", names: ["Ana"] },
      occupancy: { adults: 2, children: 1, infants: 0, pets: 1 },
    });
    expect([r.adults, r.children, r.infants, r.pets]).toEqual([2, 1, 0, 1]);
  });
  it("falls back to a flat raw payload occupancy and the rooms list", () => {
    const flat = resolveReservationIdentity({ source: "channex", raw_payload: { occupancy: { adults: 3 } } });
    expect(flat.adults).toBe(3);
    const rooms = resolveReservationIdentity({ source: "channex", raw_payload: { rooms: [{ occupancy: { adults: 4, pets: 2 } }] } });
    expect([rooms.adults, rooms.pets]).toEqual([4, 2]);
  });
  it("falls back to the platform lookup (number_of_*) and its phone", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      guest_contacts: { ota_guest_lookup: { guest_details: { number_of_adults: 2, number_of_pets: 1 }, guest_phone_numbers: ["5541999990000"] } },
    });
    expect([r.adults, r.pets]).toEqual([2, 1]);
    expect(r.guestPhone).toBe("+5541999990000");
  });
  it("extra names become additional guests; masked platform text is ignored", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      guest_contacts: { names: ["Ana Souza", "Pedro Souza", "Lia Souza"] },
      raw_payload: { notes: "Chegamos de carro" },
    });
    expect(r.guestName).toBe("Ana Souza");
    expect(r.additionalGuestNames).toEqual(["Pedro Souza", "Lia Souza"]);
    expect(r.guestMessage).toBe("Chegamos de carro");
    expect(resolveReservationIdentity({ source: "channex", raw_payload: { notes: "***" } }).guestMessage).toBeNull();
  });
  it("never shows the platform's raw JSON as the guest message", () => {
    const json = '{"action":"reservation_acceptance_confirmation","reservation":{"nights":5,"instant_booked":true}}';
    const r = resolveReservationIdentity({ source: "channex", raw_payload: { raw_message: json, notes: "Chegamos às 22h" } });
    expect(r.guestMessage).toBe("Chegamos às 22h");
    expect(resolveReservationIdentity({ source: "channex", raw_payload: { raw_message: json } }).guestMessage).toBeNull();
  });
  it("turns the platform's 'Label: value' notes into Portuguese fields and drops the empty ones", () => {
    const notes = [
      "Listing Base Price: 1137.60",
      "Transient Occupancy Tax Paid Amount: N/A",
      "Listing Cancellation Payout: 1061.27",
      "Cohost Payout: N/A",
      "Number Of Pets: 0",
      "Extra Guest Fee: 0.00",
      "Cleaning Fee: 160.00",
      "Some Unknown Field: 9",
    ].join("\n");
    const r = resolveReservationIdentity({ source: "channex", raw_payload: { notes } });
    expect(r.guestMessage).toBeNull();
    expect(r.platformDetails).toEqual([
      { label: "Diárias", value: "+ R$\u00a01.137,60", tone: "pos" },
      { label: "Taxa de Limpeza", value: "+ R$\u00a0160,00", tone: "pos" },
      { label: "Repasse Líquido Total", value: "R$\u00a01.061,27", tone: "pos" },
      { label: "Repasse", value: "R$\u00a01.061,27" },
    ]);
  });
  it("shows no financial line without the net total (host fee and pet count stay hidden)", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      raw_payload: { notes: "Listing Cancellation Host Fee: 236.33\nNumber Of Pets: 2\nCohost Payout: 50.00" },
    });
    expect(r.guestMessage).toBeNull();
    expect(r.platformDetails).toEqual([]);
  });
  it("with a cohost share, host + cohost add up to the net total and the repasse closes the list", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      raw_payload: { notes: "Cleaning Fee: 160.00\nCohost Payout: 390.31\nListing Cancellation Payout: 1161.37\nListing Base Price: 1260.00" },
    });
    expect(r.platformDetails.map((d) => d.label)).toEqual(["Diárias", "Taxa de Limpeza", "Repasse do Anfitrião", "Repasse do Coanfitrião", "Repasse Líquido Total", "Repasse"]);
    expect(r.platformDetails.map((d) => d.value)).toEqual(["+ R$\u00a01.260,00", "+ R$\u00a0160,00", "R$\u00a0771,06", "R$\u00a0390,31", "R$\u00a01.161,37", "R$\u00a01.161,37"]);
  });
  it("never calls the payout a fine; a cancelled reservation says 'Repasse por cancelamento'", () => {
    const notes = "Listing Cancellation Payout: 1061.27";
    const ok = resolveReservationIdentity({ source: "channex", status: "confirmed", raw_payload: { notes } });
    expect(ok.platformDetails.at(-1)).toEqual({ label: "Repasse", value: "R$\u00a01.061,27" });
    const cx = resolveReservationIdentity({ source: "channex", status: "cancelled", raw_payload: { notes } });
    expect(cx.platformDetails.at(-1)).toEqual({ label: "Repasse por cancelamento", value: "R$\u00a01.061,27" });
    expect(JSON.stringify(ok.platformDetails)).not.toMatch(/multa|cancelamento/i);
  });
  it("keeps a free text written by the guest next to the fields", () => {
    const r = resolveReservationIdentity({ source: "channex", raw_payload: { notes: "Chegamos às 22h\nCleaning Fee: 90.00" } });
    expect(r.guestMessage).toBe("Chegamos às 22h");
    expect(r.platformDetails).toEqual([{ label: "Taxa de Limpeza", value: "+ R$\u00a090,00", tone: "pos" }]);
  });
  it("normalizes the channel name and uses the payload when the column is empty", () => {
    expect(resolveReservationIdentity({ source: "channex", ota_name: "AirBNB" }).channel).toBe("Airbnb");
    expect(resolveReservationIdentity({ source: "channex", raw_payload: { ota_name: "BookingCom" } }).channel).toBe("Booking.com");
  });
  it("reads the native columns first (the platform masks the notes); zero lines stay hidden", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      net_total: "752.11",
      cohost_payout: 296.19,
      cleaning_fee: 160,
      channel_host_fee: 167.49,
      listing_base_price: 759.6,
      raw_payload: { raw_message: { reservation: { pass_through_tax_amount: "0", extra_guest_fee: "0.00" } }, notes: "***" },
    });
    expect(r.platformDetails).toEqual([
      { label: "Diárias", value: "+ R$\u00a0759,60", tone: "pos" },
      { label: "Taxa de Limpeza", value: "+ R$\u00a0160,00", tone: "pos" },
      { label: "Comissão do Airbnb", value: "\u2212 R$\u00a0167,49", tone: "neg" },
      { label: "Repasse do Anfitrião", value: "R$\u00a0455,92", tone: "info" },
      { label: "Repasse do Coanfitrião", value: "R$\u00a0296,19", tone: "info" },
      { label: "Repasse Líquido Total", value: "R$\u00a0752,11", tone: "pos" },
      { label: "Repasse", value: "R$\u00a0752,11" },
    ]);
  });
  it("shows taxes and extra guest fee only when they are above zero", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      net_total: 500,
      raw_payload: { raw_message: { reservation: { pass_through_tax_amount: "37.50", extra_guest_fee: "40.00" } } },
    });
    expect(r.platformDetails.map((d) => d.label)).toEqual(["Hóspede Extra ou Pets", "Impostos ou Retenções", "Repasse Líquido Total", "Repasse"]);
  });
  it("host + cohost always add up to the net total", () => {
    const r = resolveReservationIdentity({ source: "channex", net_total: "1061.27", cohost_payout: "693.97" });
    const v = (l: string) => Number(r.platformDetails.find((d) => d.label === l)!.value.replace(/[^\d,]/g, "").replace(",", "."));
    expect(v("Repasse do Anfitrião") + v("Repasse do Coanfitrião")).toBeCloseTo(v("Repasse Líquido Total"), 2);
  });
  it("without the cohost share ends at the net total, with no invented split and no note", () => {
    const r = resolveReservationIdentity({ source: "channex", net_total: "1061.27", cohost_payout: null });
    const labels = r.platformDetails.map((d) => d.label);
    expect(labels).toEqual(["Repasse Líquido Total", "Repasse"]);
    expect(labels).not.toContain("Rateio de coanfitrião");
    expect(labels).not.toContain("Repasse do Anfitrião");
  });

  // Regressão 16/12/2026: Repasse Líquido Total e "Repasse" = SOMA de todos os repasses (anfitrião + coanfitrião).
  const brl = (v: string) => Number(v.replace(/[^\d,]/g, "").replace(",", "."));
  const byLabel = (r: ReturnType<typeof resolveReservationIdentity>, l: string) => r.platformDetails.find((d) => d.label === l)?.value;
  it("row already corrected (net_total = total): Repasse and Repasse Líquido Total show the sum of every payout", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      net_total: "449.84",
      cohost_payout: "203.56",
      raw_payload: { amount: "246.28", meta: { cohost_payout: "203.56", paid_out_amount: "246.28", payout_notification: true }, notes: "***" },
    });
    expect(byLabel(r, "Repasse Líquido Total")).toBe("R$\u00a0449,84");
    expect(byLabel(r, "Repasse do Anfitrião")).toBe("R$\u00a0246,28");
    expect(byLabel(r, "Repasse do Coanfitrião")).toBe("R$\u00a0203,56");
    expect(byLabel(r, "Repasse")).toBe("R$\u00a0449,84");
  });
  it("stale row (net_total = host share only, flagged by paid_out_amount): consolidates instead of deducting the cohost again", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      net_total: "246.28",
      cohost_payout: "203.56",
      raw_payload: { amount: "246.28", meta: { cohost_payout: "203.56", paid_out_amount: "246.28", payout_notification: true }, notes: "***" },
    });
    expect(byLabel(r, "Repasse Líquido Total")).toBe("R$\u00a0449,84");
    expect(byLabel(r, "Repasse do Anfitrião")).toBe("R$\u00a0246,28");
    expect(byLabel(r, "Repasse")).toBe("R$\u00a0449,84");
    expect(brl(byLabel(r, "Repasse do Anfitrião")!) + brl(byLabel(r, "Repasse do Coanfitrião")!)).toBeCloseTo(brl(byLabel(r, "Repasse Líquido Total")!), 2);
  });
  it("stale row flagged by the notes payout (net_total + cohost): uses the consolidated payout, also when cancelled", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      status: "cancelled",
      net_total: 246.28,
      cohost_payout: 203.56,
      raw_payload: { notes: "Listing Cancellation Payout: 449.84\nCohost Payout: 203.56" },
    });
    expect(byLabel(r, "Repasse Líquido Total")).toBe("R$\u00a0449,84");
    expect(byLabel(r, "Repasse por cancelamento")).toBe("R$\u00a0449,84");
  });
});

describe("divisão estimada no card (decisão do titular, 17/12/2026; sem o \"i\" desde 18/12)", () => {
  const base = { source: "channex", status: "confirmed", net_total: 1000, cleaning_fee: 100 };
  const fin = (r: Record<string, unknown>) =>
    resolveReservationIdentity(r as never).platformDetails.filter((d) => d.label.startsWith("Repasse do"));

  it("etiquetas iguais às da divisão real e nenhuma marcação extra no card", () => {
    const rows = fin({ ...base, cohost_payout: null, cohost_payout_estimate: 307 });
    expect(rows.map((d) => d.label)).toEqual(["Repasse do Anfitrião", "Repasse do Coanfitrião"]);
    expect(rows.map((d) => d.value)).toEqual(["R$\u00a0693,00", "R$\u00a0307,00"]);
    expect(rows.every((d) => !("hint" in d))).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/"label":"[^"]*Estimativa/i);
  });

  it("anúncio sem divisão registrada: só o anfitrião com o total", () => {
    const rows = fin({ ...base, cohost_payout: null, cohost_payout_estimate: 0 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "Repasse do Anfitrião", value: "R$\u00a01.000,00" });
  });

  it("reserva alterada: a cota antiga das notas não vence a estimativa do banco (HMHRDNHH22)", () => {
    const rows = fin({
      ...base,
      net_total: 1537.6,
      cohost_payout: null,
      cohost_payout_estimate: 643.28,
      raw_payload: { notes: "Listing Cancellation Payout: 1537.60\nCohost Payout: 532.87" },
    });
    expect(rows.map((d) => d.value)).toEqual(["R$\u00a0894,32", "R$\u00a0643,28"]);
  });

  it("valor real vence; sem estimativa nem real: nada aparece; cancelada: nada estimado", () => {
    const real = fin({ ...base, cohost_payout: 250, cohost_payout_estimate: 307 });
    expect(real.map((d) => d.value)).toEqual(["R$\u00a0750,00", "R$\u00a0250,00"]);
    expect(fin({ ...base, cohost_payout: null })).toEqual([]);
    expect(fin({ ...base, status: "cancelled", cohost_payout: null, cohost_payout_estimate: 307 })).toEqual([]);
  });
});
