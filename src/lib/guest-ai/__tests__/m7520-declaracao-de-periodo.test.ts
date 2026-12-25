/**
 * M7.5.20, parte 2: a IA declara, o código confere. Oráculo do módulo puro (sem consumidor no turno).
 * Textos sem dado pessoal e calendário sintético.
 */
import { describe, expect, it } from "vitest";
import {
  accusedClauses,
  buildOccupancy,
  findCalendarCollisions,
  type CalendarRow,
} from "@/lib/guest-ai/calendar-occupancy";
import {
  checkStayClaims,
  parseStayClaims,
  type StayClaim,
} from "@/lib/guest-ai/validation/stay-claims";

const P = "prop-x";
const row = (id: string, a: string, b: string): CalendarRow => ({
  id,
  property_id: P,
  status: "confirmed",
  source: "channex",
  checkin_date: a,
  checkout_date: b,
});
const build = (rows: CalendarRow[], over: Partial<Parameters<typeof buildOccupancy>[1]> = {}) =>
  buildOccupancy(rows, {
    propertyId: P,
    today: "2026-12-24",
    windowStart: "2026-12-24",
    windowEnd: "2027-02-28",
    ...over,
  });
/** Só a noite de 28 ocupada: 27, 29 e 30 livres. */
const MIDDLE = build([row("a", "2026-12-28", "2026-12-29")]);
const claim = (
  says: StayClaim["says"],
  checkin: string,
  checkout: string,
  quote: string,
): StayClaim => ({
  says,
  checkin,
  checkout,
  quote,
});
const D = (day: number) => `2026-12-${day}`;

const REAL =
  "No anúncio você seleciona a entrada em 27/12 e a saída em 29/12. A noite de 28/12 já está ocupada por aqui.";
const WARNS = "A noite de 28/12 já está ocupada por aqui";

describe("o caso de 24/12 que a parte 1 deixou barrado", () => {
  it("sem declaração continua barrado", () => {
    expect(findCalendarCollisions(REAL, MIDDLE)).toEqual([D(28)]);
    expect(checkStayClaims(REAL, null, MIDDLE)).toMatchObject({ ok: false, unexplained: [D(28)] });
    expect(checkStayClaims(REAL, [], MIDDLE).ok).toBe(false);
  });
  it("com o aviso declarado e confirmado no calendário, passa e fica registrado", () => {
    expect(checkStayClaims(REAL, [claim("occupied", D(28), D(29), WARNS)], MIDDLE)).toEqual({
      ok: true,
      unexplained: [],
      offeredOccupied: [],
      cleared: [D(28)],
    });
  });
  it("aceita o período inteiro declarado como indisponível", () => {
    expect(checkStayClaims(REAL, [claim("occupied", D(27), D(29), WARNS)], MIDDLE).ok).toBe(true);
  });
});

describe("a declaração não serve de salvo-conduto", () => {
  it.each([
    [
      "trecho que não está na resposta",
      claim("occupied", D(28), D(29), "infelizmente a noite de 28 não dá"),
    ],
    [
      "trecho da própria oração acusada",
      claim("occupied", D(28), D(29), "seleciona a entrada em 27/12 e a saída em 29/12"),
    ],
    ["oração acusada por inteiro mais o aviso", claim("occupied", D(28), D(29), REAL)],
    ["outra noite", claim("occupied", D(29), D(30), WARNS)],
    ["disse livre", claim("free", D(28), D(29), WARNS)],
  ])("%s", (_, c) => {
    expect(checkStayClaims(REAL, [c], MIDDLE)).toMatchObject({ ok: false, unexplained: [D(28)] });
  });
  it("avisar de uma noite não libera outra", () => {
    const occ = build([row("a", D(28), D(29)), row("b", "2027-01-05", "2027-01-06")]);
    const reply = `Pode reservar o dia 05/01. ${REAL}`;
    expect(checkStayClaims(reply, [claim("occupied", D(28), D(29), WARNS)], occ)).toMatchObject({
      ok: false,
      unexplained: ["2027-01-05"],
      cleared: [D(28)],
    });
  });
  it("oferecer e avisar da mesma noite barra", () => {
    const r = checkStayClaims(
      REAL,
      [
        claim("occupied", D(28), D(29), WARNS),
        claim("free", D(27), D(29), "seleciona a entrada em 27/12"),
      ],
      MIDDLE,
    );
    expect(r).toMatchObject({ ok: false, offeredOccupied: [D(28)], cleared: [] });
  });
});

describe("período oferecido: todas as noites", () => {
  it("noite ocupada no meio, com o dia da saída livre, só é acusada com wholePeriod, desligado no turno", () => {
    for (const reply of [
      "Pode reservar de 27/12 a 30/12.",
      "Pode reservar com entrada em 27/12 e saída em 30/12.",
      "Pode reservar com entrada em 27/12, e o check-out é no dia 30.",
    ]) {
      expect(checkStayClaims(reply, null, MIDDLE).ok).toBe(true);
      expect(findCalendarCollisions(reply, MIDDLE)).toEqual([]);
      expect(checkStayClaims(reply, null, MIDDLE, { wholePeriod: true })).toMatchObject({
        ok: false,
        unexplained: [D(28)],
      });
    }
  });
  it("declarou livre um período com noite ocupada: barra mesmo sem palavra que acuse", () => {
    const reply = "Esses três dias estão liberados para você.";
    expect(accusedClauses(reply, MIDDLE, true)).toEqual([]);
    expect(
      checkStayClaims(
        reply,
        [claim("free", D(27), D(30), "Esses três dias estão liberados")],
        MIDDLE,
      ),
    ).toMatchObject({
      ok: false,
      offeredOccupied: [D(28)],
    });
  });
  it("período todo livre passa, inclusive com outra entrada no dia da saída", () => {
    const reply = "Pode reservar de 26/12 a 28/12.";
    expect(checkStayClaims(reply, [claim("free", D(26), D(28), reply)], MIDDLE).ok).toBe(true);
    expect(checkStayClaims(reply, null, MIDDLE).ok).toBe(true);
  });
  it("a reserva do próprio hóspede nunca conta como noite de terceiro", () => {
    const stay = { checkin: D(26), checkout: D(29) };
    const occ = build([row("mine", D(26), D(29)), row("next", D(29), "2027-01-03")], {
      excludeReservationId: "mine",
      stay,
    });
    const reply = "Sua reserva é de 26/12 a 29/12.";
    expect(checkStayClaims(reply, [claim("free", D(26), D(29), reply)], occ).ok).toBe(true);
    expect(checkStayClaims("Pode estender até o dia 30/12.", null, occ).ok).toBe(false);
  });
});

describe("limites", () => {
  it("LIMITE CONHECIDO: oferece numa frase, avisa noutra e declara só o aviso; o código não lê sentido", () => {
    const reply = `Pode reservar o dia 28/12. ${WARNS}.`;
    expect(checkStayClaims(reply, null, MIDDLE).ok).toBe(false);
    expect(checkStayClaims(reply, [claim("occupied", D(28), D(29), WARNS)], MIDDLE)).toMatchObject({
      ok: true,
      cleared: [D(28)],
    });
  });
  it("aviso na mesma oração acusada não vale: a nova tentativa precisa separá-lo", () => {
    const reply = "De 27/12 a 30/12 o estúdio está com noites reservadas.";
    const inside = [claim("occupied", D(28), D(29), "está com noites reservadas")];
    expect(checkStayClaims(reply, inside, MIDDLE, { wholePeriod: true }).ok).toBe(false);
  });
  it("reserva consecutiva do mesmo hóspede e linha repetida da própria reserva não são de terceiro", () => {
    const base = build([row("a", D(28), D(30))]);
    const free = [claim("free", D(28), D(30), "de 28 a 30")];
    expect(checkStayClaims("Seguem de 28 a 30.", free, base).ok).toBe(false);
    const same = {
      ...base,
      occupiedRanges: base.occupiedRanges.map((r) => ({ ...r, sameGuest: true as const })),
    };
    expect(checkStayClaims("Seguem de 28 a 30.", free, same).ok).toBe(true);
    const own = { ...base, ownConfirmedStay: { checkin: D(28), checkout: D(30) } };
    expect(checkStayClaims("Seguem de 28 a 30.", free, own).ok).toBe(true);
  });
  it("ocupação que começa dentro da janela só vale até onde ela foi consultada", () => {
    const occ = build([row("a", "2027-02-27", "2027-03-05")]);
    const at = (a: string, b: string) =>
      checkStayClaims("Temos esses dias.", [claim("free", a, b, "Temos esses dias")], occ).ok;
    expect(at("2027-02-28", "2027-03-01")).toBe(false);
    expect(at("2027-03-01", "2027-03-03")).toBe(true);
  });
  it("sem calendário não há o que conferir; fora do que foi consultado, nada se afirma", () => {
    expect(checkStayClaims(REAL, null, null).ok).toBe(true);
    const far = claim("free", "2027-06-01", "2027-06-03", "de 1 a 3 de junho");
    expect(
      checkStayClaims("Temos de 1 a 3 de junho.", [far], MIDDLE, { wholePeriod: true }).ok,
    ).toBe(true);
  });
  it("declaração falsa sem nenhuma acusação não derruba uma resposta boa", () => {
    expect(
      checkStayClaims(
        "O Wi-Fi está no guia.",
        [claim("occupied", D(26), D(27), "texto qualquer")],
        MIDDLE,
      ).ok,
    ).toBe(true);
  });
});

describe("forma da declaração", () => {
  const good = { says: "occupied", checkin: D(28), checkout: D(29), quote: WARNS };
  it("aceita a forma exata e a lista vazia", () => {
    expect(parseStayClaims([good])).toEqual([good]);
    expect(parseStayClaims([])).toEqual([]);
  });
  it.each([
    ["ausente", undefined],
    ["objeto solto", good],
    ["chave a mais", [{ ...good, unit: "u1" }]],
    ["chave a menos", [{ says: "free", checkin: D(28), checkout: D(29) }]],
    ["estado desconhecido", [{ ...good, says: "maybe" }]],
    ["data que não existe", [{ ...good, checkin: "2026-02-30" }]],
    ["datas iguais", [{ ...good, checkout: D(28) }]],
    ["período longo demais", [{ ...good, checkout: "2027-02-10" }]],
    ["trecho curto demais", [{ ...good, quote: "a noite" }]],
    ["itens demais", Array(7).fill(good)],
    ["um item inválido entre válidos", [good, { ...good, says: "x" }]],
  ])("recusa: %s", (_, raw) => {
    expect(parseStayClaims(raw)).toBeNull();
  });
});
