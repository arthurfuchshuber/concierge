import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { closeCheckinAfterCleaning } from "@/lib/close-checkin-after-cleaning.server";

/**
 * 28/12/2026 (caso Esther Villar): prestador finalizava a limpeza de um card sem ficha do hóspede, a limpeza era
 * gravada e a resposta voltava "Acesso negado", porque o check-in da estadia era fechado com um `upsert` que o
 * banco trata primeiro como inclusão de check-in concluído.
 */
function fakeDb(rows: Array<{ id: string; status: string | null }>) {
  const calls: Array<{ op: string; arg?: unknown; filter?: string }> = [];
  const read = (filter: string) => ({
    limit: async () => {
      calls.push({ op: "select", filter });
      return { data: rows, error: null };
    },
  });
  const db = {
    from: () => ({
      select: () => ({
        eq: () => ({
          or: (f: string) => read(f),
          eq: (c: string, v: string) => read(`${c}=${v}`),
        }),
      }),
      update: (patch: unknown) => ({
        eq: async (_c: string, id: string) => {
          calls.push({ op: "update", arg: patch, filter: id });
          return { error: null };
        },
      }),
      insert: async (row: unknown) => {
        calls.push({ op: "insert", arg: row });
        return { error: null };
      },
      upsert: async () => {
        throw new Error("upsert proibido");
      },
    }),
  };
  return { db, calls };
}

const NOW = "2026-12-28T17:34:33.000Z";

describe("fechar o check-in depois da limpeza", () => {
  it("card só com reserva e check-in já concluído: atualiza só a conclusão, sem incluir nem reescrever o estado", async () => {
    const { db, calls } = fakeDb([{ id: "ci1", status: "done" }]);
    await closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW });
    expect(calls.map((c) => c.op)).toEqual(["select", "update"]);
    expect(calls[0]!.filter).toBe("reservation_id=r1");
    expect(calls[1]).toEqual({ op: "update", arg: { concluded_at: NOW }, filter: "ci1" });
  });

  it("check-in ainda pendente passa a concluído; não compareceu nunca é reescrito", async () => {
    const pend = fakeDb([{ id: "ci2", status: "pending" }]);
    await closeCheckinAfterCleaning(pend.db, { propertyId: "p1", logId: "l1", nowIso: NOW });
    expect(pend.calls[1]!.arg).toEqual({ concluded_at: NOW, status: "done" });

    const noShow = fakeDb([{ id: "ci3", status: "no_show" }]);
    await closeCheckinAfterCleaning(noShow.db, { propertyId: "p1", logId: "l1", reservationId: "r1", nowIso: NOW });
    expect(noShow.calls[0]!.filter).toBe("log_id.eq.l1,reservation_id.eq.r1");
    expect(noShow.calls[1]!.arg).toEqual({ concluded_at: NOW });
  });

  it("sem linha de check-in, inclui uma concluída com as chaves da estadia", async () => {
    const { db, calls } = fakeDb([]);
    await closeCheckinAfterCleaning(db, { propertyId: "p1", reservationId: "r1", nowIso: NOW });
    expect(calls[1]).toEqual({
      op: "insert",
      arg: { property_id: "p1", kind: "checkin", status: "done", concluded_at: NOW, reservation_id: "r1" },
    });
  });

  it("falha do banco não passa em silêncio", async () => {
    const db = {
      from: () => ({
        select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: "fora do ar" } }) }) }) }),
      }),
    };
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
