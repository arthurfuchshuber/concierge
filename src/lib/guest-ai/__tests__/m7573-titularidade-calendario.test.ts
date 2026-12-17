/**
 * M7.5.7.3 — GUEST-CALENDAR-OWNERSHIP-01 (oráculo S01–S23, desenho aprovado pelo GPT em 17/12/2026; implementação
 * autorizada pelo titular no mesmo dia).
 *
 * Três dimensões separadas: OCUPAÇÃO (intervalo existe / `noite_ocupada`, inalterada), TITULARIDADE (`ownGuest`: todas
 * as linhas do intervalo são comprovadamente do hóspede da conversa) e CONTINUIDADE (`sameGuest`: própria e encadeada à
 * estadia). `sameGuest` ⇒ `ownGuest`, nunca o inverso; ausência = não comprovado, nunca "é de terceiro". Viradas,
 * prorrogação, colisão, período e simulação A2 continuam olhando só `sameGuest`.
 */
import { describe, expect, it } from "vitest";
import {
  buildOccupancy,
  calendarFactValue,
  findCalendarCollisions,
  isNightOccupied,
  type CalendarRow,
  type PropertyCalendarOccupancy,
} from "@/lib/guest-ai/calendar-occupancy";

const P = "studio-3";
const TODAY = "2026-12-12";
const STAY = { checkin: "2026-12-13", checkout: "2026-12-16" };
const row = (id: string, ci: string, co: string, over: Partial<CalendarRow> = {}): CalendarRow => ({
  id,
  property_id: P,
  status: "confirmed",
  source: "channex",
  checkin_date: ci,
  checkout_date: co,
  ...over,
});
const occ = (rows: CalendarRow[], own: string[] | null, mentioned: string[] = [], stay: typeof STAY | null = STAY) =>
  buildOccupancy(rows, {
    propertyId: P,
    today: TODAY,
    windowStart: "2026-12-05",
    windowEnd: "2026-12-31",
    excludeReservationId: "conv",
    stay,
    mentionedDates: mentioned,
    sameGuestReservationIds: own ? new Set(own) : null,
  });
const SELF = row("conv", STAY.checkin, STAY.checkout);
type Fact = { intervalos_ocupados: Array<{ entrada: string; saida: string; tipo: string }>; datas_citadas?: Array<Record<string, unknown>>; estadia?: Record<string, unknown>; dias_com_outro_checkin: string[] };
const fact = (o: PropertyCalendarOccupancy) => calendarFactValue(o) as unknown as Fact;
const tipoOf = (o: PropertyCalendarOccupancy, ci: string) => fact(o).intervalos_ocupados.find((r) => r.entrada === ci)?.tipo;
const dateOf = (o: PropertyCalendarOccupancy, d: string) => fact(o).datas_citadas?.find((x) => x.data === d);

describe("O1 titularidade diária (só a cadeia própria)", () => {
  it("S01 caso R.: 13–16 + diária extra 16–17 do mesmo hóspede ⇒ consecutiva; noite 16 ocupada E do próprio hóspede", () => {
    const o = occ([SELF, row("extra", "2026-12-16", "2026-12-17")], ["extra"], ["2026-12-16"]);
    expect(tipoOf(o, "2026-12-16")).toBe("reserva_consecutiva_do_mesmo_hospede");
    expect(dateOf(o, "2026-12-16")).toEqual({ data: "2026-12-16", noite_ocupada: true, outro_checkin_no_dia: false, noite_do_proprio_hospede: true });
    expect(fact(o).estadia).toMatchObject({ estadia_continua: { de: "2026-12-13", ate: "2026-12-17" } });
    expect(o.stay?.isExtensionAvailable).toBe(true); // olha a partir de 17
    expect(isNightOccupied(o, "2026-12-16")).toBe(true); // ocupação inalterada
  });
  it("S02 cadeia para trás (10–13) ⇒ noite 12 do próprio hóspede", () => {
    const o = occ([SELF, row("antes", "2026-12-10", "2026-12-13")], ["antes"], ["2026-12-12"]);
    expect(dateOf(o, "2026-12-12")).toMatchObject({ noite_ocupada: true, noite_do_proprio_hospede: true });
  });
  it("S03 data citada livre ⇒ sem o campo novo", () => {
    const o = occ([SELF], [], ["2026-12-20"]);
    expect(dateOf(o, "2026-12-20")).toEqual({ data: "2026-12-20", noite_ocupada: false, outro_checkin_no_dia: false });
  });
  it("S04 noite de terceiro ⇒ ocupada, sem o campo novo", () => {
    const o = occ([SELF, row("outro", "2026-12-16", "2026-12-18")], [], ["2026-12-16"]);
    expect(dateOf(o, "2026-12-16")).toEqual({ data: "2026-12-16", noite_ocupada: true, outro_checkin_no_dia: true });
    expect(tipoOf(o, "2026-12-16")).toBe("reserva_confirmada");
  });
});

describe("O2 própria NÃO encadeada: titularidade sem continuidade", () => {
  const rows = [SELF, row("depois", "2026-12-20", "2026-12-22")];
  it("S05 tipo outra_reserva_do_mesmo_hospede; fora da cadeia; prorrogação até 20; noite 20 ocupada sem o campo novo; S22 entrada conta", () => {
    const o = occ(rows, ["depois"], ["2026-12-20"]);
    expect(tipoOf(o, "2026-12-20")).toBe("outra_reserva_do_mesmo_hospede");
    expect(fact(o).estadia).not.toHaveProperty("reservas_consecutivas_do_mesmo_hospede");
    expect(fact(o).estadia).not.toHaveProperty("estadia_continua");
    expect(o.stay?.isExtensionAvailable).toBe(false); // igual a hoje: 20 segue ocupada
    expect(dateOf(o, "2026-12-20")).toEqual({ data: "2026-12-20", noite_ocupada: true, outro_checkin_no_dia: true });
    expect(fact(o).dias_com_outro_checkin).toContain("2026-12-20");
    // mesmo resultado que sem identidade, fora o tipo
    const semId = occ(rows, null, ["2026-12-20"]);
    expect(o.stay).toEqual(semId.stay);
    expect(o.sameDayTurnovers).toEqual(semId.sameDayTurnovers);
  });
  it("S06 sugerir 20/12 continua colisão", () => {
    const o = occ(rows, ["depois"]);
    expect(findCalendarCollisions("Você pode reservar a noite de 20/12.", o)).toEqual(["2026-12-20"]);
  });
  it("S07/S22 própria não encadeada entrando no dia da saída de terceiro ⇒ viradas e contador iguais a hoje", () => {
    const r2 = [SELF, row("terc", "2026-12-17", "2026-12-20"), row("depois", "2026-12-20", "2026-12-22")];
    const o = occ(r2, ["depois"]);
    const base = occ(r2, null);
    expect(o.sameDayTurnovers).toEqual(base.sameDayTurnovers);
    expect(fact(o).dias_com_outro_checkin).toEqual(["2026-12-17", "2026-12-20"]);
  });
});

describe("O3 deduplicação fail-closed (titularidade sobre TODAS as linhas)", () => {
  it("S08 duas linhas iguais, ambas próprias ⇒ marca", () => {
    const o = occ([SELF, row("e1", "2026-12-16", "2026-12-17"), row("e2", "2026-12-16", "2026-12-17")], ["e1", "e2"]);
    expect(tipoOf(o, "2026-12-16")).toBe("reserva_consecutiva_do_mesmo_hospede");
  });
  it("S09 própria + terceiro com as mesmas datas, encadeada ⇒ NÃO marca nem continua (mudança deliberada L3)", () => {
    for (const order of [["e1", "t1"], ["t1", "e1"]]) {
      const rows = [SELF, ...order.map((id) => row(id, "2026-12-16", "2026-12-17"))];
      const o = occ(rows, ["e1"], ["2026-12-16"]);
      expect(tipoOf(o, "2026-12-16")).toBe("reserva_confirmada");
      expect(o.occupiedRanges.find((r) => r.checkin === "2026-12-16")).toEqual({ checkin: "2026-12-16", checkout: "2026-12-17", status: "confirmed" });
      expect(o.stay?.consecutiveOwn).toBeUndefined();
      expect(o.stay?.sameDayArrivalOnCheckout).toBe(true);
      expect(dateOf(o, "2026-12-16")).not.toHaveProperty("noite_do_proprio_hospede");
    }
  });
  it("S10 própria + linha sem identidade (sem id) ⇒ não marca", () => {
    const o = occ([SELF, row("e1", "2026-12-16", "2026-12-17"), row("", "2026-12-16", "2026-12-17", { id: null as never })], ["e1"]);
    expect(tipoOf(o, "2026-12-16")).toBe("reserva_confirmada");
  });
  it("S11 todas de terceiros ⇒ não marca", () => {
    const o = occ([SELF, row("t1", "2026-12-16", "2026-12-17"), row("t2", "2026-12-16", "2026-12-17")], ["x"]);
    expect(o.occupiedRanges.some((r) => r.ownGuest || r.sameGuest)).toBe(false);
  });
});

describe("O4 regressão", () => {
  it("S12 sem estadia (consulta) ⇒ nenhum marcador, fato sem os campos novos", () => {
    const o = occ([row("a", "2026-12-16", "2026-12-17")], ["a"], ["2026-12-16"], null);
    expect(o.occupiedRanges).toEqual([{ checkin: "2026-12-16", checkout: "2026-12-17", status: "confirmed" }]);
    expect(dateOf(o, "2026-12-16")).toEqual({ data: "2026-12-16", noite_ocupada: true, outro_checkin_no_dia: true });
  });
  it("S13 cadeia de 3 reservas ⇒ igual a hoje (consecutiveOwn, continuousFrom/Until)", () => {
    const o = occ([SELF, row("a", "2026-12-10", "2026-12-13"), row("b", "2026-12-16", "2026-12-18"), row("c", "2026-12-18", "2026-12-19")], ["a", "b", "c"]);
    expect(o.stay?.consecutiveOwn).toEqual([
      { checkin: "2026-12-10", checkout: "2026-12-13" },
      { checkin: "2026-12-16", checkout: "2026-12-18" },
      { checkin: "2026-12-18", checkout: "2026-12-19" },
    ]);
    expect(o.stay).toMatchObject({ continuousFrom: "2026-12-10", continuousUntil: "2026-12-19" });
  });
});

describe("O5 limites", () => {
  it("S15 reserva nova ainda não gravada ⇒ nada marcado", () => {
    const o = occ([SELF], ["extra"], ["2026-12-16"]);
    expect(dateOf(o, "2026-12-16")).toEqual({ data: "2026-12-16", noite_ocupada: false, outro_checkin_no_dia: false });
  });
  it("S16 bloqueio manual nas mesmas datas de reserva própria ⇒ bloqueio nunca tem dono", () => {
    const o = occ([SELF, row("e1", "2026-12-16", "2026-12-17"), row("e1", "2026-12-16", "2026-12-17", { status: "blocked", source: "manual" })], ["e1"]);
    const blk = o.occupiedRanges.find((r) => r.status === "blocked")!;
    expect(blk.ownGuest).toBeUndefined();
    expect(blk.sameGuest).toBeUndefined();
    expect(fact(o).intervalos_ocupados.map((r) => r.tipo)).toEqual(["reserva_consecutiva_do_mesmo_hospede", "bloqueio"]);
  });
  it("S17 sem identidade do hóspede ⇒ nada marcado", () => {
    const o = occ([SELF, row("extra", "2026-12-16", "2026-12-17")], null, ["2026-12-16"]);
    expect(o.occupiedRanges.some((r) => r.ownGuest || r.sameGuest)).toBe(false);
  });
  it("S19 noite da cadeia própria também coberta por terceiro (datas diferentes) ⇒ sem noite_do_proprio_hospede", () => {
    const o = occ([SELF, row("extra", "2026-12-16", "2026-12-18"), row("terc", "2026-12-17", "2026-12-19")], ["extra"], ["2026-12-16", "2026-12-17"]);
    expect(dateOf(o, "2026-12-16")).toMatchObject({ noite_ocupada: true, noite_do_proprio_hospede: true });
    expect(dateOf(o, "2026-12-17")).toEqual({ data: "2026-12-17", noite_ocupada: true, outro_checkin_no_dia: true });
  });
  it("S20 noite da cadeia própria também coberta por bloqueio manual ⇒ sem noite_do_proprio_hospede", () => {
    const o = occ([SELF, row("extra", "2026-12-16", "2026-12-17"), row("b", "2026-12-16", "2026-12-17", { status: "blocked", source: "manual" })], ["extra"], ["2026-12-16"]);
    expect(dateOf(o, "2026-12-16")).not.toHaveProperty("noite_do_proprio_hospede");
    expect(dateOf(o, "2026-12-16")).toMatchObject({ noite_ocupada: true });
  });
});

describe("S21 invariantes ownGuest × sameGuest e S23/S18 fato", () => {
  const o = occ(
    [SELF, row("extra", "2026-12-16", "2026-12-17"), row("depois", "2026-12-20", "2026-12-22"), row("terc", "2026-12-24", "2026-12-26")],
    ["extra", "depois"],
    ["2026-12-16", "2026-12-20", "2026-12-24"],
  );
  it("encadeado ⇒ os dois; não encadeado ⇒ só ownGuest; terceiro ⇒ nenhum; nunca sameGuest sem ownGuest", () => {
    const by = (ci: string) => o.occupiedRanges.find((r) => r.checkin === ci)!;
    expect(by("2026-12-16")).toMatchObject({ ownGuest: true, sameGuest: true });
    expect(by("2026-12-20").ownGuest).toBe(true);
    expect(by("2026-12-20").sameGuest).toBeUndefined();
    expect(by("2026-12-24").ownGuest).toBeUndefined();
    expect(by("2026-12-24").sameGuest).toBeUndefined();
    expect(o.occupiedRanges.every((r) => !r.sameGuest || r.ownGuest)).toBe(true);
  });
  it("S23 fato: própria não encadeada nunca como terceiro, encadeada nunca livre, sem titularidade nunca própria", () => {
    const f = fact(o);
    expect(f.intervalos_ocupados.map((r) => r.tipo)).toEqual(["reserva_consecutiva_do_mesmo_hospede", "outra_reserva_do_mesmo_hospede", "reserva_confirmada"]);
    expect(dateOf(o, "2026-12-16")).toMatchObject({ noite_ocupada: true, noite_do_proprio_hospede: true });
    expect(dateOf(o, "2026-12-20")).not.toHaveProperty("noite_do_proprio_hospede");
    expect(dateOf(o, "2026-12-24")).not.toHaveProperty("noite_do_proprio_hospede");
  });
  it("S18 o JSON do fato não ganha id, nome nem contato", () => {
    const json = JSON.stringify(fact(o));
    for (const id of ["extra", "depois", "terc", "conv"]) expect(json).not.toContain(`"${id}"`);
    expect(json).not.toMatch(/ota_guest_id|guest_contacts|nome|email|telefone/);
  });
});
