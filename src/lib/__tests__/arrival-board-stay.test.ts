/**
 * Caso Studio 101 (04/12/2026): reserva de 02/12 a 06/12 criada em 30/11, ninguém confirmou a entrada; em 03/12 o
 * hóspede só preencheu o formulário do guia. O Dashboard dava o check-in como feito (usava a data do formulário
 * como "criação da estadia") e o Kanban o mostrava atrasado. Preencher o guia NUNCA conclui check-in, e as duas telas
 * produzem o mesmo estado.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/property-timezone", async (orig) => ({ ...(await orig<object>()) }));
vi.mock("@/lib/stay-reconciliation.server", () => ({ reconcileSupersededStays: async () => 0, reconcilePostponedCheckouts: async () => 0, reconciliationWriter: async () => ({}) }));

const { buildArrivalRows } = await import("@/lib/arrival-board.server");

const P = "b1000000-0000-4000-8000-000000000101";
const R = "480d2e87-8d1e-4810-be38-8c40a83b1bad";
const LOG = "c1000000-0000-4000-8000-000000000101";

const day = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};

function fakeSupabase(opts: { reservationCreatedDaysAgo: number; guestConfirmed?: boolean }) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const tables: Record<string, unknown[]> = {
    property_reservations: [
      {
        id: R,
        property_id: P,
        checkin_date: day(-2),
        checkout_date: day(2),
        raw_summary: "Reserva HM1",
        guest_hint: "Pedro Henrique",
        status: "confirmed",
        source: "channex",
        synced_at: new Date().toISOString(),
        created_at: new Date(Date.now() - opts.reservationCreatedDaysAgo * 86_400_000).toISOString(),
      },
    ],
    guide_access_logs: [
      {
        id: LOG,
        property_id: P,
        guest_name: "Pedro Henrique",
        guest_phone: null,
        guest_phone_country: null,
        guest_arrival_time: null,
        checkin_date: day(-2),
        checkout_date: day(2),
        reservation_code: "HM1",
        // formulário preenchido DEPOIS do dia de entrada
        created_at: new Date(Date.now() - 1 * 86_400_000).toISOString(),
      },
    ],
    properties: [{ id: P, name: "Studio 101", city: "Foz do Iguaçu", country: "Brasil", checkout_time: "11:00", checkin_time: "15:00" }],
    guest_arrival_status: opts.guestConfirmed
      ? [
          {
            log_id: null,
            reservation_id: R,
            kind: "checkin",
            status: "done",
            note: "Confirmado pelo hóspede no guia",
            arrival_time_override: null,
            arrival_date_override: null,
            arrival_date_base: null,
            arrival_time_source: null,
            muted_until: null,
            done_at: new Date().toISOString(),
            concluded_at: null,
          },
        ]
      : [],
  };
  const make = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "in", "is", "not", "gte", "lte", "gt", "lt", "or", "order", "limit", "range", "ilike", "contains"])
      q[m] = (...args: unknown[]) => (calls.push({ table, method: m, args }), q);
    q.maybeSingle = async () => ({ data: null, error: null });
    q.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(ok, ko);
    return q;
  };
  return { db: { from: (t: string) => make(t), rpc: async () => ({ data: null, error: null }) } as never, calls };
}

const rowOf = async (range: "today" | "all", o: Parameters<typeof fakeSupabase>[0]) => {
  const { db } = fakeSupabase(o);
  const { rows } = await buildArrivalRows(db, { kind: "checkin", range, propIds: [P] });
  return rows.find((r) => r.reservationId === R);
};

describe("check-in: formulário do guia não é entrada (Dashboard = Kanban)", () => {
  it("reserva criada antes da entrada + formulário preenchido depois ⇒ PENDENTE nas duas telas", async () => {
    const dash = await rowOf("today", { reservationCreatedDaysAgo: 4 });
    const kanban = await rowOf("all", { reservationCreatedDaysAgo: 4 });
    expect(dash?.status).toBe("pending");
    expect(kanban?.status).toBe("pending");
  });

  it("confirmação de entrada pelo hóspede no guia continua soberana nas duas telas", async () => {
    expect((await rowOf("today", { reservationCreatedDaysAgo: 4, guestConfirmed: true }))?.status).toBe("done");
    expect((await rowOf("all", { reservationCreatedDaysAgo: 4, guestConfirmed: true }))?.status).toBe("done");
  });

  it("reserva importada DEPOIS do dia de entrada (anúncio recém-conectado) nasce em estadia, nas duas telas", async () => {
    expect((await rowOf("today", { reservationCreatedDaysAgo: 1 }))?.status).toBe("done");
    expect((await rowOf("all", { reservationCreatedDaysAgo: 1 }))?.status).toBe("done");
  });

  it("o Kanban busca os formulários com o mesmo piso do Dashboard (estadias já começadas)", async () => {
    const floor = async (range: "today" | "all") => {
      const { db, calls } = fakeSupabase({ reservationCreatedDaysAgo: 4 });
      await buildArrivalRows(db, { kind: "checkin", range, propIds: [P] });
      return calls.find((c) => c.table === "guide_access_logs" && c.method === "gte" && c.args[0] === "checkin_date")?.args[1];
    };
    expect(await floor("all")).toBe(await floor("today"));
    expect(String(await floor("all")) < day(0)).toBe(true);
  });
});
