import { describe, expect, it } from "vitest";
import { findCalendarCollisions, type CollisionCalendar } from "@/lib/guest-ai/calendar-occupancy";
import { staysElsewhere, type GuestReservationLinks } from "@/lib/guest-ai/reservation-relation";

// 01/01/2027: hóspede muda de unidade no mesmo dia. As noites seguem ocupadas por terceiro NESTA unidade.
const occ: CollisionCalendar = {
  today: "2027-01-01",
  windowStart: "2026-12-30",
  windowEnd: "2027-01-06",
  occupiedRanges: [{ checkin: "2027-01-01", checkout: "2027-01-04", status: "confirmed" }],
  ownElsewhere: [{ name: "Studio n° 104 Aconchegante", checkin: "2027-01-01", checkout: "2027-01-03" }],
};

describe("M7.5.120: a reserva do próprio hóspede em outra unidade não é noite de terceiro", () => {
  it("confirmar a reserva nova passa", () => {
    expect(findCalendarCollisions("Perfeito, a reserva no Studio n° 104 de 01/01 a 03/01 já aparece confirmada por aqui.", occ)).toEqual([]);
  });
  it.each([
    ["sem citar a outra unidade", "A reserva de 01/01 a 03/01 já aparece confirmada."],
    ["oferta desta unidade", "Pode reservar a noite de 02/01 aqui."],
    ["data fora da reserva própria", "No Studio 104 você pode reservar também o dia 04/01 e o dia 02/01."],
    ["outra unidade sem reserva do hóspede", "Reserve o Studio 105 no dia 02/01."],
  ])("continua barrado: %s", (_nome, texto) => {
    expect(findCalendarCollisions(texto, occ).length).toBeGreaterThan(0);
  });
  it("sem reserva comprovada, nada muda", () => {
    const { ownElsewhere: _fora, ...sem } = occ;
    expect(findCalendarCollisions("A reserva no Studio n° 104 de 01/01 a 03/01 já aparece confirmada.", sem).length).toBeGreaterThan(0);
  });
  it("não mistura unidade de uma reserva com as datas de outra", () => {
    const duas: CollisionCalendar = { ...occ, ownElsewhere: [...occ.ownElsewhere!, { name: "Studio n° 105", checkin: "2027-01-03", checkout: "2027-01-04" }] };
    expect(findCalendarCollisions("A reserva no Studio n° 105 de 01/01 a 03/01 já aparece confirmada.", duas).length).toBeGreaterThan(0);
  });
  it("só outra acomodação com nome público entra", () => {
    const r = (sameProperty: boolean, propertyName: string | null) => ({ reservationId: "r", relation: "consecutiva_depois" as const, checkin: "2027-01-01", checkout: "2027-01-03", sameProperty, propertyName });
    const links = (next: ReturnType<typeof r>): GuestReservationLinks => ({ status: "available", window: { start: "2026-12-01", end: "2027-07-01" }, previous: null, next, overlaps: [] });
    expect(staysElsewhere(links(r(false, "Studio n° 104")))).toEqual([{ name: "Studio n° 104", checkin: "2027-01-01", checkout: "2027-01-03" }]);
    expect(staysElsewhere(links(r(true, "Studio n° 103")))).toEqual([]);
    expect(staysElsewhere(links(r(false, null)))).toEqual([]);
    expect(staysElsewhere({ status: "unavailable" })).toEqual([]);
  });
});
