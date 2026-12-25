/**
 * Apontamentos do scanner de 25/12/2026 confirmados no código. Cada trava é conferida nos dois lados: a repetição ou o
 * dado indevido não passa, e o uso normal da equipe continua. Banco em memória.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, afterRead: null as null | (() => void) }));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/operation-authz.server", () => ({
  requireOperationEditForProperty: async (_db: unknown, userId: string) => {
    if (userId === "sem-permissao") throw new Error("Sem permissão.");
  },
}));

const from = (table: string) => {
  const rows = (h.tables[table] ??= []);
  const filters: Array<(r: Row) => boolean> = [];
  let write: (() => Row[]) | null = null;
  const run = () => {
    const data = structuredClone(write ? write() : rows.filter((r) => filters.every((f) => f(r))));
    if (!write && h.afterRead) { const hook = h.afterRead; h.afterRead = null; hook(); }
    return { data, error: null };
  };
  const one = async () => ({ data: run().data[0] ?? null, error: null });
  const q: Row = {
    select: () => q, order: () => q, limit: () => q, not: () => q, is: () => q,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q; },
    or: (expr: string) => { const alts = expr.split(",").map((e) => e.split(".eq.")); filters.push((r) => alts.some(([c, v]) => r[c!] === v)); return q; },
    insert: (v: Row) => { write = () => { const row = { id: `novo-${rows.length}`, ...v }; rows.push(row); return [row]; }; return q; },
    upsert: (v: Row) => { write = () => { const row = { id: `novo-${rows.length}`, ...v }; rows.push(row); return [row]; }; return q; },
    update: (v: Row) => { write = () => rows.filter((r) => filters.every((f) => f(r))).map((r) => Object.assign(r, v)); return q; },
    maybeSingle: one, single: one,
    then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
  };
  return q;
};
const as = (userId: string) => ({ userId, supabase: { from } }) as never;

const { redactBody } = await import("@/lib/fiscal/redact");
const { runSkipRecurrenceOccurrence } = await import("@/lib/recurrences.functions");
const { runMarkNoShow } = await import("@/lib/dashboard.functions");
const { parseResendClicksignNotification } = await import("@/lib/clicksign-contracts.functions");

const RES = "33333333-3333-4333-8333-333333333333";
const LOG = "44444444-4444-4444-8444-444444444444";
const TASK = "55555555-5555-4555-8555-555555555555";
beforeEach(() => { h.tables = {}; h.afterRead = null; });

describe("cópia de evidência fiscal", () => {
  it("ignora chaves de protótipo e mantém as máscaras e o resto", () => {
    const out = redactBody(JSON.parse('{"__proto__":{"admin":true},"constructor":1,"nota":{"prototype":2,"numero":7},"token":"x","cnpj":"11222333000181"}')) as Row;
    expect(out).toEqual({ nota: { numero: 7 }, token: "[redacted]", cnpj: "112***81" });
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(out["admin"]).toBeUndefined();
  });
});

describe("pular ocorrência", () => {
  const task = (status: string) => { h.tables["tasks"] = [{ id: TASK, recurrence_id: "s1", property_id: null, status, resolution_note: null }]; return h.tables["tasks"]![0]!; };
  const skip = () => runSkipRecurrenceOccurrence({ taskId: TASK, reason: "chuva" }, as("u1"));
  it("pula a que está em aberto", async () => {
    const t = task("pending");
    await expect(skip()).resolves.toEqual({ ok: true });
    expect(t).toMatchObject({ status: "canceled", resolution_note: "Pulada · chuva" });
  });
  it.each(["done", "canceled"])("recusa a que está %s e não altera nada", async (status) => {
    const t = task(status);
    await expect(skip()).rejects.toThrow("Apenas pendências em aberto podem ser puladas.");
    expect(t).toMatchObject({ status, resolution_note: null });
  });
  it("concluída por outra pessoa no meio do caminho: continua concluída", async () => {
    const t = task("pending");
    h.afterRead = () => { t["status"] = "done"; };
    await expect(skip()).rejects.toThrow("Apenas pendências em aberto podem ser puladas.");
    expect(t).toMatchObject({ status: "done", resolution_note: null });
  });
});

describe("não compareceu", () => {
  beforeEach(() => {
    h.tables = {
      property_reservations: [{ id: RES, property_id: "p1", checkin_date: "2026-12-25", status: "confirmed" }],
      guide_access_logs: [{ id: LOG, property_id: "p1", checkin_date: "2026-12-25" }],
      guest_arrival_status: [],
    };
  });
  const mark = (user: string) => runMarkNoShow({ reservationId: RES }, as(user));
  const rows = () => h.tables["guest_arrival_status"]!;
  it("marca na primeira vez, inclusive sobre um check-in em aberto", async () => {
    rows().push({ id: "a", kind: "checkin", status: "pending", reservation_id: RES, log_id: null });
    await expect(mark("ana")).resolves.toEqual({ ok: true });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ status: "no_show", manual_created_by: "ana", log_id: LOG });
  });
  it("repetir dá certo sem trocar quem marcou nem quando, e completa o identificador que faltava", async () => {
    rows().push({ id: "a", kind: "checkin", status: "no_show", reservation_id: RES, log_id: null, concluded_at: "antes", manual_created_by: "ana" });
    await expect(mark("bia")).resolves.toEqual({ ok: true });
    expect(rows()).toEqual([{ id: "a", kind: "checkin", status: "no_show", reservation_id: RES, log_id: LOG, concluded_at: "antes", manual_created_by: "ana" }]);
  });
  it("sem permissão no imóvel, nada é gravado", async () => {
    await expect(mark("sem-permissao")).rejects.toThrow("Sem permissão.");
    expect(rows()).toHaveLength(0);
  });
});

describe("mensagem do contrato", () => {
  const parse = (message: string) => parseResendClicksignNotification({ id: RES, signerKey: LOG, message }).message;
  it("tira quebras de linha e caracteres de controle e preserva acentos e emojis", () => {
    expect(parse("Olá,\r\nassine\u0000 até\t amanhã\u202E 👍\n")).toBe("Olá, assine até amanhã 👍");
  });
  it("vazia continua aceita; acima de 300 é recusada em português", () => {
    expect(parseResendClicksignNotification({ id: RES, signerKey: LOG }).message).toBe("");
    expect(() => parse("a".repeat(301))).toThrow("300 caracteres");
  });
});
