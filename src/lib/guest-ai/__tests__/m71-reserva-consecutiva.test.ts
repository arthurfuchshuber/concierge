/**
 * M7.1 Guest F2 (15/12/2026) — reserva consecutiva do MESMO hóspede (caso Rogério 2, D-M71-2).
 *
 * Antes: a segunda reserva do próprio hóspede (16→17, colada à estadia 13→16) aparecia como "outra entrada no dia da
 * saída" e a IA tratava a noite 16 como ocupada por terceiro. Agora, com as seis condições do parecer (mesma conta e
 * mesmo imóvel pelo filtro do carregador, mesmo hóspede pela identidade interna do canal, mesma origem, ambas
 * confirmadas, datas encadeadas), o calendário mostra a continuidade e a IA confirma sozinha. Qualquer condição
 * falhando ⇒ o comportamento antigo (ocupação de terceiro) fica intacto.
 */
import { describe, expect, it } from "vitest";
import {
  calendarFactValue,
  findCalendarCollisions,
  isNightOccupied,
} from "@/lib/guest-ai/calendar-occupancy";
import { fetchPropertyOccupancy } from "@/lib/guest-ai/data/property-calendar.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const P = "studio-3";
const TODAY = "2026-12-12";
type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: Array<[string, string, unknown]> = [];
      const match = () =>
        (tables[table] ?? []).filter((r) =>
          filters.every(([op, k, v]) =>
            op === "eq"
              ? r[k] === v
              : op === "in"
                ? (v as unknown[]).includes(r[k])
                : op === "gt"
                  ? String(r[k]) > String(v)
                  : op === "lte"
                    ? String(r[k]) <= String(v)
                    : true,
          ),
        );
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push(["eq", k, v]), q),
        in: (k: string, v: unknown) => (filters.push(["in", k, v]), q),
        gt: (k: string, v: unknown) => (filters.push(["gt", k, v]), q),
        lte: (k: string, v: unknown) => (filters.push(["lte", k, v]), q),
        gte: () => q,
        neq: () => q,
        order: () => q,
        limit: () => Promise.resolve({ data: match(), error: null }),
        maybeSingle: () => Promise.resolve({ data: match()[0] ?? null, error: null }),
      };
      return q;
    },
  } as never;
}
const turn = (reservationId: string | null) =>
  issue("turn", {
    surface: "airbnb",
    conversationId: "conv",
    messageId: "m",
    propertyId: P,
    tenantId: "t",
    guestSessionId: "airbnb:1",
    conversationStatus: "ai",
    reservationId,
    guestName: null,
    messageCreatedAt: null,
  }) as ValidatedTurn;
const res = (id: string, ci: string, co: string, over: Row = {}): Row => ({
  id,
  property_id: P,
  status: "confirmed",
  source: "channex",
  checkin_date: ci,
  checkout_date: co,
  ota_guest_id: "G-ROGERIO",
  ...over,
});
const load = (rows: Row[]) =>
  fetchPropertyOccupancy(
    turn("mine"),
    { today: TODAY, guestTexts: [] },
    { db: fakeDb({ property_reservations: rows }) },
  );
const MINE = res("mine", "2026-12-13", "2026-12-16");

describe("reconhece a continuidade quando as seis condições valem", () => {
  it("caso Rogério 2: 13→16 + 16→17 do mesmo hóspede", async () => {
    const occ = await load([MINE, res("next", "2026-12-16", "2026-12-17")]);
    expect(occ.stay).toMatchObject({
      sameDayArrivalOnCheckout: false,
      consecutiveOwn: [{ checkin: "2026-12-16", checkout: "2026-12-17" }],
      continuousFrom: "2026-12-13",
      continuousUntil: "2026-12-17",
    });
    expect(occ.sameDayTurnovers).not.toContain("2026-12-16");
    const fact = calendarFactValue(occ) as {
      intervalos_ocupados: Array<{ tipo: string }>;
      estadia: Record<string, unknown>;
    };
    expect(fact.intervalos_ocupados).toEqual([
      { entrada: "2026-12-16", saida: "2026-12-17", tipo: "reserva_consecutiva_do_mesmo_hospede" },
    ]);
    expect(fact.estadia).toMatchObject({
      outra_entrada_no_dia_da_saida: false,
      reservas_consecutivas_do_mesmo_hospede: [{ entrada: "2026-12-16", saida: "2026-12-17" }],
      estadia_continua: { de: "2026-12-13", ate: "2026-12-17" },
    });
  });

  it("a noite continua ocupada para terceiros (nada fica reservável por engano)", async () => {
    const occ = await load([MINE, res("next", "2026-12-16", "2026-12-17")]);
    expect(isNightOccupied(occ, "2026-12-16")).toBe(true);
  });

  it("a IA pode dizer que o hóspede fica até o dia 17 sem colisão", async () => {
    const occ = await load([MINE, res("next", "2026-12-16", "2026-12-17")]);
    expect(
      findCalendarCollisions(
        "Confirmado: suas duas reservas são seguidas, então você pode ficar até o dia 17 sem precisar sair no dia 16.",
        occ,
      ),
    ).toEqual([]);
  });

  it("sequência encadeada para frente e para trás; viradas e prorrogação olham as pontas", async () => {
    const occ = await load([
      res("before", "2026-12-10", "2026-12-13"),
      MINE,
      res("next", "2026-12-16", "2026-12-17"),
      res("next2", "2026-12-17", "2026-12-19"),
      res("other", "2026-12-19", "2026-12-21", { ota_guest_id: "G-OUTRO" }),
    ]);
    expect(occ.stay).toMatchObject({
      continuousFrom: "2026-12-10",
      continuousUntil: "2026-12-19",
      sameDayArrivalOnCheckout: true,
      isExtensionAvailable: false,
    });
    expect(occ.stay?.consecutiveOwn).toHaveLength(3);
    expect(occ.sameDayTurnovers).toEqual(["2026-12-19"]);
  });
});

describe("qualquer condição falhando mantém a ocupação de terceiro", () => {
  const casos: Array<[string, Row[]]> = [
    ["outro hóspede", [MINE, res("next", "2026-12-16", "2026-12-17", { ota_guest_id: "G-OUTRO" })]],
    [
      "estadia sem identidade do hóspede",
      [{ ...MINE, ota_guest_id: null }, res("next", "2026-12-16", "2026-12-17")],
    ],
    [
      "consecutiva sem identidade",
      [MINE, res("next", "2026-12-16", "2026-12-17", { ota_guest_id: "" })],
    ],
    [
      "origem diferente",
      [MINE, res("next", "2026-12-16", "2026-12-17", { source: "manual_guest" })],
    ],
    [
      "origem nula nas duas",
      [{ ...MINE, source: null }, res("next", "2026-12-16", "2026-12-17", { source: null })],
    ],
    [
      "origem nula só na consecutiva",
      [MINE, res("next", "2026-12-16", "2026-12-17", { source: null })],
    ],
    ["não encadeada (um dia de intervalo)", [MINE, res("next", "2026-12-17", "2026-12-18")]],
    ["outro imóvel", [MINE, res("next", "2026-12-16", "2026-12-17", { property_id: "outro" })]],
  ];
  it.each(casos)("%s", async (_n, rows) => {
    const occ = await load(rows);
    expect(occ.stay?.consecutiveOwn).toBeUndefined();
    expect(occ.occupiedRanges.some((r) => r.sameGuest)).toBe(false);
  });

  it("outro hóspede: continua virada no dia da saída e colisão ao sugerir a noite 16", async () => {
    const occ = await load([
      MINE,
      res("next", "2026-12-16", "2026-12-17", { ota_guest_id: "G-OUTRO" }),
    ]);
    expect(occ.stay?.sameDayArrivalOnCheckout).toBe(true);
    expect(findCalendarCollisions("Você pode ficar até o dia 17.", occ)).toEqual(["2026-12-16"]);
  });

  it("estadia da conversa não confirmada (bloqueio) não vira continuidade", async () => {
    const occ = await load([
      { ...MINE, status: "blocked", source: "manual" },
      res("next", "2026-12-16", "2026-12-17"),
    ]);
    expect(occ.stay?.consecutiveOwn).toBeUndefined();
  });
});
