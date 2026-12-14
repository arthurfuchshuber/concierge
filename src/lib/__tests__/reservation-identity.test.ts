import { describe, it, expect } from "vitest";
import { resolveReservationIdentity } from "@/lib/reservation-identity";

describe("resolveReservationIdentity", () => {
  it("API reservation: name is never used as code", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      guest_hint: "José Kauê Bunde Martins",
      guest_contacts: { code: "HMHA3MYK4E", names: ["José Kauê Bunde Martins"], phones: ["5547991333980"] },
      occupancy: { adults: 2, children: 0, infants: 0 },
      ota_name: "AirBNB",
    });
    expect(r.guestName).toBe("José Kauê Bunde Martins");
    expect(r.reservationCode).toBe("HMHA3MYK4E");
    expect(r.guestPhone).toBe("+5547991333980");
    expect(r.channel).toBe("Airbnb");
    expect(r.adults).toBe(2);
  });
  it("iCal reservation: hint is the code, no name", () => {
    const r = resolveReservationIdentity({ source: "airbnb", guest_hint: "HMFKFBK9TC" });
    expect(r.reservationCode).toBe("HMFKFBK9TC");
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
      { label: "Anfitrião", value: "R$\u00a01.061,27" },
      { label: "Taxa de limpeza", value: "R$\u00a0160,00" },
      { label: "Valor líquido total", value: "R$\u00a01.061,27" },
    ]);
  });
  it("hides the host fee and the pet count from the platform fields (pets live next to the guests)", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      raw_payload: { notes: "Listing Cancellation Host Fee: 236.33\nNumber Of Pets: 2\nCohost Payout: 50.00" },
    });
    expect(r.guestMessage).toBeNull();
    expect(r.platformDetails).toEqual([{ label: "Coanfitrião", value: "R$\u00a050,00" }]);
  });
  it("splits the net total between host and cohost, in the order Anfitrião, Coanfitrião, Taxa de limpeza, Valor líquido total", () => {
    const r = resolveReservationIdentity({
      source: "channex",
      raw_payload: { notes: "Cleaning Fee: 160.00\nCohost Payout: 390.31\nListing Cancellation Payout: 1161.37\nListing Base Price: 1260.00" },
    });
    expect(r.platformDetails.map((d) => d.label)).toEqual(["Anfitrião", "Coanfitrião", "Taxa de limpeza", "Valor líquido total"]);
    expect(r.platformDetails.map((d) => d.value)).toEqual(["R$\u00a0771,06", "R$\u00a0390,31", "R$\u00a0160,00", "R$\u00a01.161,37"]);
  });
  it("never calls the payout a fine; a cancelled reservation says 'Repasse líquido por cancelamento'", () => {
    const notes = "Listing Cancellation Payout: 1061.27";
    const ok = resolveReservationIdentity({ source: "channex", status: "confirmed", raw_payload: { notes } });
    expect(ok.platformDetails.at(-1)).toEqual({ label: "Valor líquido total", value: "R$\u00a01.061,27" });
    const cx = resolveReservationIdentity({ source: "channex", status: "cancelled", raw_payload: { notes } });
    expect(cx.platformDetails.at(-1)).toEqual({ label: "Repasse líquido por cancelamento", value: "R$\u00a01.061,27" });
    expect(JSON.stringify(ok.platformDetails)).not.toMatch(/multa|cancelamento/i);
  });
  it("keeps a free text written by the guest next to the fields", () => {
    const r = resolveReservationIdentity({ source: "channex", raw_payload: { notes: "Chegamos às 22h\nCleaning Fee: 90.00" } });
    expect(r.guestMessage).toBe("Chegamos às 22h");
    expect(r.platformDetails).toEqual([{ label: "Taxa de limpeza", value: "R$\u00a090,00" }]);
  });
  it("normalizes the channel name and uses the payload when the column is empty", () => {
    expect(resolveReservationIdentity({ source: "channex", ota_name: "AirBNB" }).channel).toBe("Airbnb");
    expect(resolveReservationIdentity({ source: "channex", raw_payload: { ota_name: "BookingCom" } }).channel).toBe("Booking.com");
  });
});
