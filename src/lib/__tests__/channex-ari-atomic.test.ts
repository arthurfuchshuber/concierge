import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ATOMICIDADE CACHE ARI × FILA (06/12/2026, caso Casa Charmosa 09/12): o cache `channex_ari_calendar` só é gravado
 * depois da fila, e a reconciliação (`real_availability`) reenvia a data quando a fila nunca levou o valor desejado,
 * mesmo com o cache já "igual".
 */
type Row = Record<string, any>;
const tables: Record<string, Row[]> = { channex_ari_calendar: [], channex_ari_outbox: [] };
let failOutboxInsert = false;
const calls: string[] = [];

function builder(table: string) {
  let op: "select" | "insert" | "update" | "upsert" = "select";
  let payload: any = null;
  const filters: Array<(r: Row) => boolean> = [];
  const b: any = {
    select: () => b,
    insert: (p: any) => ((op = "insert"), (payload = p), b),
    update: (p: any) => ((op = "update"), (payload = p), b),
    upsert: (p: any) => ((op = "upsert"), (payload = p), b),
    eq: (k: string, v: any) => (filters.push((r) => r[k] === v), b),
    in: (k: string, v: any[]) => (filters.push((r) => v.includes(r[k])), b),
    lte: (k: string, v: any) => (filters.push((r) => r[k] <= v), b),
    gte: (k: string, v: any) => (filters.push((r) => r[k] >= v), b),
    order: () => b,
    limit: () => b,
    then: (res: any, rej: any) => {
      try {
        calls.push(`${table}.${op}`);
        const list = tables[table];
        if (op === "insert") {
          if (table === "channex_ari_outbox" && failOutboxInsert) return Promise.resolve({ error: { message: "interrompido" } }).then(res, rej);
          for (const p of payload) list.push({ status: "pending", created_at: new Date().toISOString(), ...p });
          return Promise.resolve({ error: null }).then(res, rej);
        }
        if (op === "upsert") {
          for (const p of payload) {
            const i = list.findIndex((r) => r.rate_plan_id === p.rate_plan_id && r.date === p.date);
            if (i >= 0) list[i] = { ...list[i], ...p };
            else list.push({ ...p });
          }
          return Promise.resolve({ error: null }).then(res, rej);
        }
        const hit = list.filter((r) => filters.every((f) => f(r)));
        if (op === "update") {
          for (const r of hit) Object.assign(r, payload);
          return Promise.resolve({ error: null }).then(res, rej);
        }
        return Promise.resolve({ data: hit, error: null }).then(res, rej);
      } catch (e) {
        return Promise.reject(e).then(res, rej);
      }
    },
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => builder(t) } }));

const { applyCalendarChanges, lastQueuedAvailabilityByDate, splitStaleSending } = await import("@/lib/channex-ari.server");

const change = (availability: number) => ({
  propertyId: "prop-1",
  roomTypeId: "room-1",
  ratePlanId: "rate-1",
  dateFrom: "2026-12-09",
  dateTo: "2026-12-09",
  fields: { availability },
});

beforeEach(() => {
  tables.channex_ari_calendar = [];
  tables.channex_ari_outbox = [];
  failOutboxInsert = false;
  calls.length = 0;
});

describe("applyCalendarChanges: fila antes do cache", () => {
  it("enfileira e só depois grava o cache", async () => {
    const r = await applyCalendarChanges([change(0)], null, "real_availability");
    expect(r.enqueued).toBe(1);
    expect(calls.indexOf("channex_ari_outbox.insert")).toBeLessThan(calls.indexOf("channex_ari_calendar.upsert"));
    expect(tables.channex_ari_calendar[0].availability).toBe(0);
  });

  it("falha ao enfileirar não grava o cache (a próxima tentativa ainda vê a divergência)", async () => {
    tables.channex_ari_calendar.push({ rate_plan_id: "rate-1", date: "2026-12-09", availability: 1 });
    failOutboxInsert = true;
    await expect(applyCalendarChanges([change(0)], null, "real_availability")).rejects.toThrow("interrompido");
    expect(tables.channex_ari_calendar[0].availability).toBe(1);
    failOutboxInsert = false;
    const r = await applyCalendarChanges([change(0)], null, "real_availability");
    expect(r.enqueued).toBe(1);
    expect(tables.channex_ari_outbox[0].payload).toEqual({ availability: 0 });
  });

  it("reconciliação reenvia quando o cache já diz 0 mas a fila nunca levou o 0 (caso 09/12)", async () => {
    tables.channex_ari_calendar.push({ rate_plan_id: "rate-1", date: "2026-12-09", availability: 0 });
    const r = await applyCalendarChanges([change(0)], null, "real_availability");
    expect(r.enqueued).toBe(1);
    expect(tables.channex_ari_outbox[0]).toMatchObject({ date_from: "2026-12-09", payload: { availability: 0 } });
  });

  it("com o 0 já levado pela fila, a reconciliação não reenvia (só delta)", async () => {
    tables.channex_ari_calendar.push({ rate_plan_id: "rate-1", date: "2026-12-09", availability: 0 });
    tables.channex_ari_outbox.push({
      kind: "availability",
      room_type_id: "room-1",
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      payload: { availability: 0 },
      status: "sent",
      created_at: new Date().toISOString(),
    });
    const r = await applyCalendarChanges([change(0)], null, "real_availability");
    expect(r.enqueued).toBe(0);
  });

  it("delta comum mantém a regra antiga: cache igual não reenvia", async () => {
    tables.channex_ari_calendar.push({ rate_plan_id: "rate-1", date: "2026-12-09", availability: 0 });
    const r = await applyCalendarChanges([change(0)], null, "delta");
    expect(r.enqueued).toBe(0);
  });
});

describe("lastQueuedAvailabilityByDate", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const row = (status: string, availability: number, created_at: string) => ({ date_from: "2026-12-09", date_to: "2026-12-09", payload: { availability }, status, created_at });

  it("vale a linha mais nova", () => {
    const m = lastQueuedAvailabilityByDate([row("sent", 1, "2026-12-01T00:00:00Z"), row("pending", 0, "2026-12-05T00:00:00Z")], ["2026-12-09"], now);
    expect(m.get("2026-12-09")).toBe(0);
  });

  it("'sending' antigo (envio interrompido) não é evidência", () => {
    const m = lastQueuedAvailabilityByDate([row("sending", 0, "2026-12-06T11:00:00Z")], ["2026-12-09"], now);
    expect(m.get("2026-12-09")).toBeUndefined();
  });

  it("'sending' recente conta", () => {
    const m = lastQueuedAvailabilityByDate([row("sending", 0, "2026-12-06T11:58:00Z")], ["2026-12-09"], now);
    expect(m.get("2026-12-09")).toBe(0);
  });

  it("sem linha = sem evidência", () => {
    expect(lastQueuedAvailabilityByDate([], ["2026-12-09"], now).get("2026-12-09")).toBeUndefined();
  });
});

describe("splitStaleSending (envio interrompido, 07/12/2026)", () => {
  const row = (id: string, created_at: string, extra: Record<string, unknown> = {}) => ({
    id,
    kind: "availability",
    room_type_id: "room-1",
    rate_plan_id: null,
    date_from: "2026-12-09",
    date_to: "2026-12-09",
    created_at,
    status: "sending",
    ...extra,
  });

  it("reenvia o 'sending' travado sem evento mais novo", () => {
    expect(splitStaleSending([row("a", "2026-12-06T10:00:00Z")], [])).toEqual({ resend: ["a"], supersede: [] });
  });

  it("nunca reenvia valor velho por cima de evento mais novo da mesma data", () => {
    const r = splitStaleSending([row("a", "2026-12-06T10:00:00Z")], [row("b", "2026-12-06T11:00:00Z", { status: "sent" })]);
    expect(r).toEqual({ resend: [], supersede: ["a"] });
  });

  it("evento mais novo de outra unidade, outra data, mais antigo ou falho não conta", () => {
    const others = [
      row("b", "2026-12-06T11:00:00Z", { room_type_id: "room-2", status: "sent" }),
      row("c", "2026-12-06T11:00:00Z", { date_from: "2026-12-10", date_to: "2026-12-12", status: "sent" }),
      row("d", "2026-12-06T09:00:00Z", { status: "sent" }),
      row("e", "2026-12-06T11:00:00Z", { status: "failed" }),
    ];
    expect(splitStaleSending([row("a", "2026-12-06T10:00:00Z")], others)).toEqual({ resend: ["a"], supersede: [] });
  });

  it("restrições comparam pelo plano de tarifa", () => {
    const stale = row("a", "2026-12-06T10:00:00Z", { kind: "restrictions", room_type_id: null, rate_plan_id: "rp-1" });
    const newer = row("b", "2026-12-06T11:00:00Z", { kind: "restrictions", room_type_id: null, rate_plan_id: "rp-1", status: "pending" });
    expect(splitStaleSending([stale], [newer]).supersede).toEqual(["a"]);
  });
});
