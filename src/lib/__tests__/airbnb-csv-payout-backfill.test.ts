import { describe, expect, it } from "vitest";
import {
  parseAirbnbPayoutCsv,
  parseMoney,
  reconcileHistoricalReservationsFromCsv,
  type BackfillClient,
} from "../airbnb-csv-payout-backfill.server";

// Códigos, nomes e valores fictícios; colunas e formatos iguais aos do arquivo real.
const PT =
  "Data,Tipo,Código de confirmação,Hóspede,Moeda,Valor,Pago,Taxa de serviço,Taxa de limpeza,Ganhos brutos";
const pt = (...rows: string[]) => [PT, ...rows].join("\n");
const HOST_SPLIT = pt(
  "08/02/2026,Payout,,,BRL,,1000.00,,,",
  '08/02/2026,Reserva,HMAAAAAAA1,"Silva, Ana",BRL,1000.00,,"222,50",200.00,1222.50',
  "08/02/2026,Cota do coanfitrião,HMAAAAAAA1,Ana,BRL,-400.00,,,0.00,",
);

type Row = Record<string, unknown> & { id: string };
/** Banco em memória com o pedaço do PostgREST que a rotina usa. */
function fakeDb(rows: Row[]) {
  const writes: Array<{ id: string; values: Record<string, unknown> }> = [];
  const from = () => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Record<string, unknown> | null = null;
    let range: [number, number] = [0, Infinity];
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      range: (a: number, b: number) => ((range = [a, b]), q),
      update: (v: Record<string, unknown>) => ((patch = v), q),
      then: (resolve: (v: unknown) => void) => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (patch) {
          for (const r of hit) {
            Object.assign(r, patch);
            writes.push({ id: r.id, values: patch });
          }
        }
        resolve({ data: hit.slice(range[0], range[1] + 1).map((r) => ({ ...r })), error: null });
      },
    };
    return q;
  };
  return { db: { from } as unknown as BackfillClient, writes, rows };
}
const reservation = (id: string, code: string, over: Record<string, unknown> = {}): Row => ({
  id,
  source: "airbnb",
  status: "confirmed",
  external_uid: `${id}@airbnb.com`,
  guest_hint: code,
  raw_summary: "Reserved",
  amount: null,
  ...over,
});

describe("leitura do CSV do Airbnb", () => {
  it("lê BOM, ponto e vírgula, CRLF e números brasileiros", () => {
    const csv =
      "\uFEFFData;Tipo;Código de confirmação;Moeda;Valor;Taxa de serviço;Taxa de limpeza\r\n" +
      "02/08/2026;Reserva;HMAAAAAAA1;BRL;1.250,50;250,10;200,00\r\n";
    const rows = parseAirbnbPayoutCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      confirmationCode: "HMAAAAAAA1",
      kind: "reservation",
      amount: 1250.5,
      serviceFee: 250.1,
      cleaningFee: 200,
      currency: "BRL",
    });
  });

  it("lê vírgula, cabeçalho em inglês, números internacionais e moeda ausente", () => {
    const csv =
      "Date,Type,Confirmation code,Guest,Amount,Paid out,Service fee,Cleaning fee,Gross earnings\n" +
      '08/02/2026,Reservation,HMAAAAAAA1,"Doe, ""J""\nJr",1250.50,,"1,250.10",200.00,2500.60\n' +
      "08/02/2026,Payout,,,,1250.50,,,\n";
    const rows = parseAirbnbPayoutCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "reservation",
      amount: 1250.5,
      serviceFee: 1250.1,
      grossEarnings: 2500.6,
      currency: "BRL",
    });
  });

  it("converte os dois formatos de número, inclusive misturados", () => {
    expect(
      [
        "1.250,50",
        "1,250.50",
        "1250.50",
        "129,31",
        "-1836.72",
        "R$ 1.250",
        "1.234.567",
        "0.00",
        "",
        "N/A",
      ].map(parseMoney),
    ).toEqual([1250.5, 1250.5, 1250.5, 129.31, -1836.72, 1250, 1234567, 0, null, null]);
  });

  it("recusa um arquivo que não é o CSV de transações", () => {
    expect(() => parseAirbnbPayoutCsv("a,b\n1,2")).toThrow(/não parece ser o CSV/);
  });
});

describe("reconciliação das reservas antigas", () => {
  it("com coanfitrião: total = anfitrião + coanfitrião", async () => {
    const { db, rows } = fakeDb([reservation("r1", "HMAAAAAAA1")]);
    const r = await reconcileHistoricalReservationsFromCsv({ csvContent: HOST_SPLIT, db });
    expect(r).toMatchObject({
      totalCsvRows: 3,
      matchedReservations: 1,
      updatedReservations: 1,
      unmatchedCodes: [],
    });
    expect(rows[0]).toMatchObject({
      amount: 1000,
      net_total: 1000,
      host_net_payout: 600,
      cohost_payout: 400,
      cleaning_fee: 200,
      ota_commission: 222.5,
      currency: "BRL",
      financial_breakdown: { source: "airbnb_csv_payout", reconciled_at: expect.any(String) },
    });
    expect(rows[0].net_total).toBe(
      (rows[0].host_net_payout as number) + (rows[0].cohost_payout as number),
    );
  });

  it("sem coanfitrião: tudo do anfitrião; resolução não entra no total e estadia longa soma os repasses", async () => {
    const { db, rows } = fakeDb([reservation("r1", "HMAAAAAAA1")]);
    await reconcileHistoricalReservationsFromCsv({
      csvContent: pt(
        '08/02/2026,Reserva,HMAAAAAAA1,Ana,BRL,1000.00,,"222,50",200.00,1222.50',
        '09/02/2026,Reserva,HMAAAAAAA1,Ana,BRL,500.00,,"100,00",0.00,600.00',
        "09/05/2026,Pagamento da Resolução,HMAAAAAAA1,Ana,BRL,162.00,,,,162.00",
      ),
      db,
    });
    expect(rows[0]).toMatchObject({
      net_total: 1500,
      host_net_payout: 1500,
      cohost_payout: 0,
      cleaning_fee: 200,
      ota_commission: 322.5,
    });
  });

  it("só a cota do coanfitrião no arquivo: não grava, avisa que falta o CSV do anfitrião", async () => {
    const { db, writes } = fakeDb([reservation("r1", "HMAAAAAAA1")]);
    const r = await reconcileHistoricalReservationsFromCsv({
      csvContent: pt("08/02/2026,Cota do coanfitrião,HMAAAAAAA1,Ana,BRL,400.00,,,0.00,"),
      db,
    });
    expect(r.cohostShareOnlyCodes).toEqual(["HMAAAAAAA1"]);
    expect(writes).toEqual([]);
  });

  it("não sobrescreve valor preenchido, nem na segunda execução; overwrite só alcança o iCal", async () => {
    const both = pt(
      "08/02/2026,Reserva,HMAAAAAAA1,Ana,BRL,1000.00,,,,",
      "08/02/2026,Reserva,HMAAAAAAA2,Bia,BRL,900.00,,,,",
      "08/02/2026,Reserva,HMAAAAAAA3,Caio,BRL,800.00,,,,",
    );
    const { db, writes, rows } = fakeDb([
      reservation("r1", "HMAAAAAAA1", { amount: 50 }),
      reservation("r2", "", {
        source: "channex",
        guest_hint: null,
        raw_summary: "Reserva HMAAAAAAA2",
        amount: 70,
      }),
      reservation("r3", "HMAAAAAAA3"),
    ]);
    const first = await reconcileHistoricalReservationsFromCsv({ csvContent: both, db });
    expect(first).toMatchObject({ updatedReservations: 1, skippedAlreadyFilled: 2 });
    const second = await reconcileHistoricalReservationsFromCsv({ csvContent: both, db });
    expect(second).toMatchObject({ updatedReservations: 0, skippedAlreadyFilled: 3 });
    expect(writes.map((w) => w.id)).toEqual(["r3"]);
    await reconcileHistoricalReservationsFromCsv({ csvContent: both, db, overwrite: true });
    expect(rows.map((r) => r.amount)).toEqual([1000, 70, 800]);
  });

  it("simulação não grava; cancelada, duplicada, valor que não fecha e código desconhecido ficam de fora", async () => {
    const { db, writes } = fakeDb([
      reservation("r1", "HMAAAAAAA1"),
      reservation("r2", "HMAAAAAAA2", { status: "cancelled_duplicate" }),
      reservation("r3", "HMAAAAAAA3"),
      reservation("r4", "HMAAAAAAA4"),
      reservation("r5", "HMAAAAAAA4", { source: "channex", amount: 10 }),
    ]);
    const r = await reconcileHistoricalReservationsFromCsv({
      csvContent: pt(
        "08/02/2026,Reserva,HMAAAAAAA1,Ana,BRL,1000.00,,,,",
        "08/02/2026,Reserva,HMAAAAAAA2,Bia,BRL,900.00,,,,",
        '08/02/2026,Reserva,HMAAAAAAA3,Caio,BRL,800.00,,"100,00",,1200.00',
        "08/02/2026,Reserva,HMAAAAAAA4,Davi,BRL,700.00,,,,",
        "08/02/2026,Reserva,HMAAAAAAA9,Eva,BRL,600.00,,,,",
      ),
      dryRun: true,
      db,
    });
    expect(r).toMatchObject({
      dryRun: true,
      updatedCodes: ["HMAAAAAAA1"],
      skippedNotConfirmed: 1,
      inconsistentCodes: ["HMAAAAAAA3", "HMAAAAAAA4"],
      unmatchedCodes: ["HMAAAAAAA9"],
    });
    expect(writes).toEqual([]);
  });
});
