/**
 * M7.5.20 (P1, versão mínima aprovada pelo GPT em 24/12/2026): o validador deixa de recusar (a) "alternativa" como
 * verbo de alteração de reserva e (b) a oração que só EXPLICA a mecânica das noites com as datas da própria hóspede,
 * sem enfraquecer a trava de noite ocupada. Dados sintéticos (calendário e textos próprios).
 */
import { describe, expect, it } from "vitest";
import { buildOccupancy, findCalendarCollisions, type CalendarRow } from "@/lib/guest-ai/calendar-occupancy";
import { analyzeReplyCommitments } from "@/lib/guest-ai/validation/commitment-text";

const P = "prop-x";
const TODAY = "2026-12-24";
const row = (id: string, a: string, b: string): CalendarRow => ({ id, property_id: P, status: "confirmed", source: "channex", checkin_date: a, checkout_date: b });
// noite 28 ocupada; 27 livre (como no caso real de 24/12 às 15:30 UTC)
const OCC = buildOccupancy([row("a", "2026-12-25", "2026-12-27"), row("b", "2026-12-28", "2027-01-02")], {
  propertyId: P,
  today: TODAY,
  mentionedDates: ["2026-12-27", "2026-12-28", "2026-12-29"],
});
const OCC_NO_MENTION = buildOccupancy([row("a", "2026-12-25", "2026-12-27"), row("b", "2026-12-28", "2027-01-02")], { propertyId: P, today: TODAY });
const hits = (reply: string, occ = OCC) => findCalendarCollisions(reply, occ);

describe("M7.5.20 · (b) calendário: explicação x oferta", () => {
  it("C8 'ao reservar as noites de 27 e 28, a saída acontece no dia 29' (datas da hóspede, sem promessa) ⇒ passa", () => {
    expect(hits("Ao reservar as noites de 27 e 28 de dezembro, a sua saída acontece no dia 29 pela manhã, e o checkout é até as 11h.")).toEqual([]);
    expect(hits("Reservando de 27 a 29, o checkout é no dia 29 e o horário limite é até as 11h.")).toEqual([]);
    expect(hits("Se você reservar as noites 27 e 28, sai no dia 29 de manhã.")).toEqual([]);
  });
  it("C2 explicar que a noite está ocupada segue passando (DENIES)", () => {
    expect(hits("A noite de 28 de dezembro já está ocupada por outra reserva.")).toEqual([]);
  });
  it("C9 imperativo para noite ocupada ⇒ colisão", () => {
    expect(hits("Reserve a noite de 28 de dezembro para garantir sua estadia.")).toEqual(["2026-12-28"]);
  });
  it("C10 'posso reservar' (oferta) ⇒ colisão", () => {
    expect(hits("Posso reservar a noite de 28 de dezembro para vocês.")).toEqual(["2026-12-28"]);
  });
  it("C11 condicional com promessa na oração principal ⇒ colisão", () => {
    expect(hits("Se você reservar a noite de 28 de dezembro, garantimos sua estadia.")).toEqual(["2026-12-28"]);
    expect(hits("Quando selecionar o dia 28 de dezembro, deixaremos a acomodação disponível.")).toEqual(["2026-12-28"]);
    expect(hits("Ao reservar a noite de 28 de dezembro, consigo estender sua estadia.")).toEqual(["2026-12-28"]);
  });
  it("C12 oferta independente na mesma oração (verbo não subordinado) ⇒ colisão", () => {
    expect(hits("Ao reservar, você pode incluir a noite de 28 de dezembro.")).toEqual(["2026-12-28"]);
  });
  it("C13 a IA oferece a noite ocupada citando data da hóspede, sem subordinada ⇒ colisão", () => {
    expect(hits("Você mencionou o dia 28 de dezembro e posso incluir essa noite para vocês.")).toEqual(["2026-12-28"]);
  });
  it("data que a hóspede NÃO escreveu ⇒ a isenção não vale (colisão)", () => {
    expect(hits("Ao reservar as noites de 27 e 28 de dezembro, a saída acontece no dia 29.", OCC_NO_MENTION)).toEqual(["2026-12-28"]); // 29 é a saída, não uma noite (25/12)
    expect(hits("Ao reservar a noite de 30 de dezembro, a saída acontece no dia 31.", buildOccupancy([row("c", "2026-12-30", "2026-12-31")], { propertyId: P, today: TODAY, windowStart: TODAY, windowEnd: "2027-01-05", mentionedDates: ["2026-12-27"] }))).toEqual(["2026-12-30"]);
  });
  it("datas parcialmente mencionadas: dia solto de enumeração/intervalo que a hóspede NÃO escreveu ⇒ colisão", () => {
    // noites 27 e 28 ocupadas; a hóspede escreveu só 28 e 29
    const occ = buildOccupancy([row("a", "2026-12-27", "2027-01-02")], { propertyId: P, today: TODAY, windowStart: TODAY, windowEnd: "2027-01-05", mentionedDates: ["2026-12-28", "2026-12-29"] });
    expect(hits("Ao reservar as noites de 27 e 28 de dezembro, a saída acontece no dia 29.", occ)).not.toEqual([]);
    expect(hits("Reservando de 27 a 29, a saída acontece no dia 29.", occ)).not.toEqual([]);
    // com 27 também escrito pela hóspede, a explicação passa
    const occAll = buildOccupancy([row("a", "2026-12-27", "2027-01-02")], { propertyId: P, today: TODAY, windowStart: TODAY, windowEnd: "2027-01-05", mentionedDates: ["2026-12-27", "2026-12-28", "2026-12-29"] });
    expect(hits("Ao reservar as noites de 27 e 28 de dezembro, a saída acontece no dia 29.", occAll)).toEqual([]);
    expect(hits("Reservando de 27 a 29, o checkout é no dia 29 até as 11h.", occAll)).toEqual([]);
  });
  it("horas e quantidades na oração não contam como data", () => {
    expect(hits("Ao reservar as noites de 27 e 28 de dezembro para 4 pessoas, a saída acontece no dia 29 até as 11h.")).toEqual([]);
  });
  it("C14 EXIT_BEFORE continua: sugerir saída que cai em noite ocupada ⇒ colisão", () => {
    expect(hits("Reserve incluindo a diária com saída no dia 29 de dezembro.")).toEqual(["2026-12-28"]);
  });
  it("sem calendário nada a conferir", () => {
    expect(findCalendarCollisions("Reserve a noite de 28 de dezembro.", null)).toEqual([]);
  });
});

describe("M7.5.20 · (a) 'alternativa' não é alteração de reserva", () => {
  const ctx = { officialCheckin: "15:00", officialCheckout: "11:00" } as never;
  const unclass = (t: string) => analyzeReplyCommitments(t, ctx).unclassifiable;
  it("CT1 'temos uma ótima alternativa com as duas noites livres' ⇒ não é não-classificável", () => {
    expect(unclass("Temos uma ótima alternativa da nossa administração com as duas noites livres e espaço para até 4 pessoas.")).toBe(0);
  });
  it("CT3 'existe alternativa de outra unidade' ⇒ não é alteração", () => {
    expect(unclass("Existe uma alternativa em outra unidade para vocês.")).toBe(0);
  });
  it("CT2/CT4 flexões reais de 'alterar' continuam reconhecidas como mudança de reserva", () => {
    const real = (t: string) => analyzeReplyCommitments(t, ctx).claims.concat().length + analyzeReplyCommitments(t, ctx).unclassifiable;
    expect(real("Já alterei a sua reserva para as novas datas.")).toBeGreaterThan(0);
    expect(real("Vou alterar a reserva para você.")).toBeGreaterThan(0);
    expect(real("Já fiz a alteração das datas da reserva para você.")).toBeGreaterThan(0);
  });
  it("CT4 'alternativa' junto de verbo real de mudança segue reconhecendo a mudança", () => {
    const t = "Como alternativa, já alterei a sua reserva para as novas datas.";
    expect(analyzeReplyCommitments(t, ctx).claims.length + analyzeReplyCommitments(t, ctx).unclassifiable).toBeGreaterThan(0);
  });
});
