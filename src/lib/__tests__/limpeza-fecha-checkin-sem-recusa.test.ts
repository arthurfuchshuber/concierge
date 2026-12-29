import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { closeCheckinAfterCleaning } from "@/lib/close-checkin-after-cleaning.server";

/**
 * 28/12/2026: prestador finalizava a limpeza de um card sem ficha do hóspede, a limpeza era gravada e a resposta
 * voltava "Acesso negado", porque o check-in da estadia era fechado com um `upsert` que o banco trata primeiro como
 * inclusão de check-in concluído.
 */
type Any = Record<string, unknown>;
type Tables = { guest_arrival_status: Any[]; property_reservations: Any[]; guide_access_logs: Any[] };

/** Banco em memória que aplica os filtros de verdade (sem as regras de acesso, como a rotina do servidor). */
function fakeDb(init: Partial<Tables>, opts: { raceRow?: Any; readError?: string } = {}) {
  const tables: Tables = { guest_arrival_status: [], property_reservations: [], guide_access_logs: [], ...structuredClone(init) };
  const ops: string[] = [];
  const from = (name: keyof Tables) => {
    const query = (apply?: Any) => {
      const tests: Array<(r: Any) => boolean> = [];
      const run = () => {
        if (opts.readError && !apply) return { data: null, error: { message: opts.readError } };
        const rows = tables[name].filter((r) => tests.every((t) => t(r)));
        if (apply) for (const r of rows) Object.assign(r, apply);
        return { data: rows.map((r) => ({ ...r })), error: null };
      };
      const q = {
        eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
        or: (f: string) => {
          const parts = f.split(",").map((p) => p.split(".eq.") as [string, string]);
          tests.push((r) => parts.some(([c, v]) => r[c] === v));
          return q;
        },
        limit: async () => run(),
        maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    };
    return {
      select: () => query(),
      update: (patch: Any) => (ops.push("update"), query(patch)),
      insert: async (row: Any) => {
        ops.push("insert");
        if (opts.raceRow) {
          tables[name].push(opts.raceRow);
          delete opts.raceRow;
          return { error: { message: "duplicate key", code: "23505" } };
        }
        tables[name].push({ id: "novo", ...row });
        return { error: null };
      },
      upsert: async () => {
        throw new Error("upsert proibido");
      },
    };
  };
  return { db: { from }, tables, ops };
}

const NOW = "2026-12-28T17:34:33.000Z";
const checkin = (over: Any): Any => ({ id: "ci1", kind: "checkin", property_id: "p1", status: "done", concluded_at: null, ...over });

describe("fechar o check-in depois da limpeza", () => {
  it("card só com reserva e check-in já concluído: atualiza só a conclusão, sem incluir", async () => {
    const { db, tables, ops } = fakeDb({ guest_arrival_status: [checkin({ reservation_id: "r1" })] });
    await closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW });
    expect(ops).toEqual(["update"]);
    expect(tables.guest_arrival_status).toEqual([checkin({ reservation_id: "r1", concluded_at: NOW })]);
  });

  it("check-in ainda pendente passa a concluído; não compareceu nunca é reescrito", async () => {
    const pending = fakeDb({ guest_arrival_status: [checkin({ log_id: "l1", status: "pending" })] });
    await closeCheckinAfterCleaning(pending.db, { propertyId: "p1", logId: "l1", nowIso: NOW });
    expect(pending.tables.guest_arrival_status[0]).toMatchObject({ status: "done", concluded_at: NOW });

    const noShow = fakeDb({ guest_arrival_status: [checkin({ reservation_id: "r1", status: "no_show" })] });
    await closeCheckinAfterCleaning(noShow.db, { propertyId: "p1", logId: "l1", reservationId: "r1", nowIso: NOW });
    expect(noShow.tables.guest_arrival_status[0]).toMatchObject({ status: "no_show", concluded_at: NOW });
  });

  it("sem linha de check-in, inclui uma concluída com as chaves da estadia", async () => {
    const { db, tables } = fakeDb({ property_reservations: [{ id: "r1", property_id: "p1" }] });
    await closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW });
    expect(tables.guest_arrival_status).toEqual([
      { id: "novo", property_id: "p1", kind: "checkin", status: "done", concluded_at: NOW, reservation_id: "r1" },
    ]);
  });

  it("linha de outro imóvel não é tocada, mesmo com a reserva de outra conta junto da ficha do próprio imóvel", async () => {
    const foreign = checkin({ id: "alheia", property_id: "p2", reservation_id: "r2", status: "pending" });
    const { db, tables } = fakeDb({
      guest_arrival_status: [foreign],
      property_reservations: [{ id: "r2", property_id: "p2" }],
      guide_access_logs: [{ id: "l1", property_id: "p1" }],
    });
    await closeCheckinAfterCleaning(db, { propertyId: "p1", logId: "l1", reservationId: "r2", nowIso: NOW });
    expect(tables.guest_arrival_status[0]).toEqual(foreign);
    // a linha nova leva só a ficha do próprio imóvel, nunca a reserva alheia
    expect(tables.guest_arrival_status[1]).toEqual({ id: "novo", property_id: "p1", kind: "checkin", status: "done", concluded_at: NOW, log_id: "l1" });

    const only = fakeDb({ property_reservations: [{ id: "r2", property_id: "p2" }] });
    await closeCheckinAfterCleaning(only.db, { propertyId: "p1", reservationId: "r2", nowIso: NOW });
    expect(only.tables.guest_arrival_status).toEqual([]);
  });

  it("linha criada por outra pessoa no mesmo instante: fecha a que ficou, sem erro", async () => {
    const { db, tables } = fakeDb(
      { property_reservations: [{ id: "r1", property_id: "p1" }] },
      { raceRow: checkin({ reservation_id: "r1", status: "pending" }) },
    );
    await closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW });
    expect(tables.guest_arrival_status).toEqual([checkin({ reservation_id: "r1", concluded_at: NOW })]);
  });

  it("falha do banco não passa em silêncio", async () => {
    const { db } = fakeDb({}, { readError: "fora do ar" });
    await expect(closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW })).rejects.toThrow("fora do ar");
  });

  it("a finalização da limpeza usa esta rotina, não o upsert do check-in com a sessão de quem clicou", () => {
    const src = readFileSync("src/lib/dashboard.functions.ts", "utf8");
    const from = src.indexOf('} else if (data.from === "cleaning") {');
    const branch = src.slice(from, src.indexOf("// PUSH FORA DO CAMINHO CRÍTICO", from));
    expect(from).toBeGreaterThan(0);
    expect(branch).toContain("closeCheckinAfterCleaning(supabaseAdmin");
    expect(branch).not.toMatch(/upsertStatus\("checkin"/);
  });
});
