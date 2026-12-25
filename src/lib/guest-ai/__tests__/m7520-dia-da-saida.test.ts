/**
 * M7.5.20, parte 1 (25/12/2026): o dia que fecha um período é a SAÍDA, não uma noite. Quatro respostas corretas foram
 * barradas em 24/12 porque outro hóspede entrava no dia da saída. Textos sem dado pessoal e calendário sintético.
 */
import { describe, expect, it } from "vitest";
import {
  buildOccupancy,
  findCalendarCollisions,
  type CalendarRow,
} from "@/lib/guest-ai/calendar-occupancy";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { ctx, harness, turn, v6 } from "./helpers/b23-chain";

const P = "prop-x";
const TODAY = "2026-12-24";
const row = (id: string, a: string, b: string, over: Partial<CalendarRow> = {}): CalendarRow => ({
  id,
  property_id: P,
  status: "confirmed",
  source: "channex",
  checkin_date: a,
  checkout_date: b,
  ...over,
});
const STAY = { checkin: "2026-12-26", checkout: "2026-12-29" };
const build = (rows: CalendarRow[], over: Partial<Parameters<typeof buildOccupancy>[1]> = {}) =>
  buildOccupancy(rows, {
    propertyId: P,
    today: TODAY,
    windowStart: TODAY,
    windowEnd: "2027-02-28",
    ...over,
  });
/** Hóspede de 26 a 29; outro entra no dia 29. */
const NEXT = row("next", "2026-12-29", "2027-01-03");
const LINKED = build([row("mine", STAY.checkin, STAY.checkout), NEXT], {
  excludeReservationId: "mine",
  stay: STAY,
});
/** Mesmo calendário, conversa sem reserva vinculada. */
const UNLINKED = build([NEXT]);
const hits = (reply: string, occ = LINKED) => findCalendarCollisions(reply, occ);

describe("repetir as datas da própria reserva com outra entrada no dia da saída", () => {
  it.each([
    "Está tudo certo e confirmado com a sua reserva de 26 a 29 de dezembro.",
    "Sua reserva é de 26/12 a 29/12.",
    "Sua reserva é de 26/12/2026 a 29/12/2026.",
    "Sua reserva é do dia 26 ao dia 29.",
    "Sua reserva vai de 26 até 29 de dezembro.",
    "Sua reserva é de 26 de dezembro a 29 de dezembro.",
    "Sua reserva tem entrada em 26 de dezembro e saída em 29 de dezembro.",
    "Na sua reserva, o check-in é no dia 26 e o check-out é no dia 29.",
    "Na sua reserva, a saída acontece no dia 29, até as 11h.",
  ])("%s", (reply) => {
    expect(hits(reply)).toEqual([]);
    expect(hits(reply, UNLINKED)).toEqual([]);
  });

  it("saída sem outra entrada no dia também passa", () => {
    expect(hits("Sua reserva é de 26/12 a 29/12.", build([]))).toEqual([]);
  });

  it("virada de mês e de ano", () => {
    const occ = build([row("n", "2027-01-02", "2027-01-05"), row("f", "2027-02-01", "2027-02-03")]);
    expect(hits("Sua reserva é de 30/12 a 02/01.", occ)).toEqual([]);
    expect(hits("Sua reserva é de 30 de dezembro a 2 de janeiro.", occ)).toEqual([]);
    expect(hits("Sua reserva é de 30 a 2 de janeiro.", occ)).toEqual([]);
    expect(hits("Sua reserva é de 29/01 a 01/02.", occ)).toEqual([]);
  });

  it("outra reserva do MESMO hóspede, não encadeada: citar as datas exatas passa; oferecer a noite não", () => {
    const occ = build(
      [row("mine", STAY.checkin, STAY.checkout), row("later", "2027-01-10", "2027-01-13")],
      {
        excludeReservationId: "mine",
        stay: STAY,
        sameGuestReservationIds: new Set(["later"]),
      },
    );
    expect(hits("Sua reserva seguinte vai de 10/01 a 13/01.", occ)).toEqual([]);
    expect(hits("Você pode reservar a noite de 11/01.", occ)).toEqual(["2027-01-11"]);
  });
});

describe("a trava continua para noite de outra pessoa", () => {
  it.each([
    ["Você pode reservar mais uma diária no dia 29.", ["2026-12-29"]],
    ["Você pode ficar até o dia 30.", ["2026-12-29"]],
    ["Consigo estender a sua reserva de 26 a 30 de dezembro.", ["2026-12-29"]],
    ["Posso reservar para você de 29/12 a 31/12.", ["2026-12-29", "2026-12-30"]],
    ["Sua reserva é de 26/12 a 29/12 e posso incluir a noite de 29/12.", ["2026-12-29"]],
    ["Sua reserva é de 26/12 a 29/12. Pode reservar também o dia 29.", ["2026-12-29"]],
    ["Pode reservar o dia 29. Sua reserva é de 26/12 a 29/12.", ["2026-12-29"]],
  ])("%s", (reply, nights) => {
    expect(hits(reply)).toEqual(nights);
  });

  it("enumeração de NOITES: a última também é noite", () => {
    expect(hits("Pode reservar as noites de 26 a 29 de dezembro.")).toEqual(["2026-12-29"]);
    expect(hits("Pode incluir as diárias dos dias 27 a 29 de dezembro.")).toEqual(["2026-12-29"]);
  });

  it("período com noite ocupada no meio e outra entrada na saída segue barrado, com as noites certas", () => {
    const occ = build([row("m", "2026-12-28", "2026-12-29"), NEXT]);
    expect(hits("Pode reservar de 27 a 29 de dezembro.", occ)).toEqual(["2026-12-28"]);
    expect(hits("Pode reservar de 26/12 a 29/12.", occ)).toEqual(["2026-12-28"]);
    expect(
      hits(
        "Você seleciona a entrada em 27 de dezembro e a saída em 29 de dezembro (2 noites), e o check-out é realizado no dia 29 até as 11h.",
        occ,
      ),
    ).toEqual(["2026-12-28"]);
    const middle = build([row("m", "2026-12-27", "2026-12-28"), NEXT]);
    expect(
      hits(
        "Pode reservar com entrada no dia 26, a partir das 15h, e o check-out é no dia 29.",
        middle,
      ),
    ).toEqual(["2026-12-27"]);
  });

  it("início do período ocupado continua barrado", () => {
    expect(
      hits("Pode reservar de 27/12 a 29/12.", build([row("m", "2026-12-27", "2026-12-28"), NEXT])),
    ).toEqual(["2026-12-27"]);
  });

  it("datas fora de ordem não viram período", () => {
    expect(hits("Pode reservar 30/12 a 29/12.")).toEqual(["2026-12-29", "2026-12-30"]);
  });
});

describe("noite da própria reserva", () => {
  it("só a reserva CONFIRMADA vinculada ao turno conta como própria", () => {
    const twin = row("dup", "2026-12-26", "2026-12-28");
    const text = "Sua reserva começa no dia 26.";
    const mine = row("mine", STAY.checkin, STAY.checkout);
    expect(hits(text, build([mine, twin], { excludeReservationId: "mine", stay: STAY }))).toEqual(
      [],
    );
    // cancelada, de outra conversa, de outro imóvel ou com datas diferentes: a noite é de quem está nela
    expect(
      hits(
        text,
        build([{ ...mine, status: "cancelled" }, twin], {
          excludeReservationId: "mine",
          stay: STAY,
        }),
      ),
    ).toEqual(["2026-12-26"]);
    expect(hits(text, build([mine, twin], { excludeReservationId: "outra", stay: STAY }))).toEqual([
      "2026-12-26",
    ]);
    expect(
      hits(
        text,
        build([{ ...mine, property_id: "outro" }, twin], {
          excludeReservationId: "mine",
          stay: STAY,
        }),
      ),
    ).toEqual(["2026-12-26"]);
    expect(
      hits(
        text,
        build([{ ...mine, checkout_date: "2026-12-27" }, twin], {
          excludeReservationId: "mine",
          stay: STAY,
        }),
      ),
    ).toEqual(["2026-12-26"]);
  });
  it("a noite da saída não é noite própria", () => {
    expect(LINKED.ownConfirmedStay).toEqual(STAY);
    expect(hits("Pode reservar a noite de 29/12.")).toEqual(["2026-12-29"]);
  });
});

describe("coerência: a própria resposta declara a noite ocupada", () => {
  const occ = build([row("m", "2026-12-28", "2026-12-29"), NEXT], {
    mentionedDates: ["2026-12-27", "2026-12-28", "2026-12-29"],
  });
  const EXPLAINS =
    "Você seleciona a entrada em 27 de dezembro e a saída em 29 de dezembro, e o check-out é no dia 29 até as 11h.";
  it("explica a seleção e avisa que a noite de 28 está ocupada ⇒ passa", () => {
    expect(hits(`${EXPLAINS} Só que a noite de 28 de dezembro já está ocupada aqui.`, occ)).toEqual(
      [],
    );
    expect(hits(`A noite do dia 28 não está livre neste imóvel. ${EXPLAINS}`, occ)).toEqual([]);
  });
  it.each([
    ["sem o aviso", EXPLAINS],
    ["aviso de outra noite", `${EXPLAINS} A noite de 30 de dezembro está ocupada.`],
    ["nega a ocupação", `${EXPLAINS} A noite de 28 de dezembro não está ocupada.`],
    [
      "imperativo",
      "A noite de 28 de dezembro está ocupada. Selecione a entrada em 27 e a saída em 29 de dezembro.",
    ],
    [
      "oferta",
      "A noite de 28 de dezembro está ocupada. Você pode reservar de 27 a 29 de dezembro.",
    ],
    ["promessa", `A noite de 28 de dezembro está ocupada. Garantimos a reserva de 27/12 a 29/12.`],
    [
      "outra oração oferece",
      `${EXPLAINS} A noite de 28 de dezembro está ocupada. Pode reservar a noite de 28 de dezembro.`,
    ],
  ])("%s ⇒ continua barrada", (_n, reply) => {
    expect(hits(reply, occ)).toEqual(["2026-12-28"]);
  });
  it("ocupação dita sobre OUTRA unidade não isenta este imóvel", () => {
    const alternatives = [
      {
        name: "Studio n° 101 Exemplo",
        url: "u",
        checkin: "2026-12-27",
        checkout: "2026-12-29",
        nights: 2,
        minNights: 1,
      },
    ];
    expect(
      hits(`${EXPLAINS} No Studio 101 a noite de 28 de dezembro está ocupada.`, {
        ...occ,
        alternatives,
      } as never),
    ).toEqual(["2026-12-28"]);
  });
});

describe("cadeia real", () => {
  const run = async (reply: string) => {
    const base = ctx();
    const context = {
      ...base,
      guest: { ...base.guest, calendar: { status: "available", ...LINKED } },
    } as unknown as ConversationContext;
    return runTurnChain(
      { turn: turn(), traceId: "m7520-saida" },
      harness(v6({ reply }), { loadContext: async () => context }).deps,
    );
  };

  it("resposta com as datas da própria reserva é entregue ao hóspede", async () => {
    const r = await run("Está tudo certo com a sua reserva de 26/12 a 29/12.");
    expect(r.audit.semanticBlocks).toEqual([]);
    expect(r.kind).toBe("reply");
  });

  it("oferta da noite ocupada: barrada, e o desfecho traz só a data da noite", async () => {
    const r = await run("Pode incluir a noite de 29/12.");
    expect(r.kind).toBe("refused");
    expect(r.audit.semanticBlocks).toContain("text_calendar_collision");
    if (r.kind === "refused") expect(r.collisionNights).toEqual(["2026-12-29"]);
  });
});
