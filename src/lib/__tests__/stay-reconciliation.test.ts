import { describe, expect, it } from "vitest";
import { reconcileSupersededStays } from "@/lib/stay-reconciliation.server";

/** Banco falso que aplica de verdade os filtros usados (in, eq, is, lte, gte) e as atualizações. */
function fakeDb(tables: Record<string, Array<Record<string, unknown>>>) {
  return {
    from(table: string) {
      const rows = tables[table]!;
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      let sort: { k: string; asc: boolean } | null = null;
      const q: Record<string, unknown> = {};
      const run = () => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (sort) hit.sort((a, b) => (String(a[sort!.k]) < String(b[sort!.k]) ? -1 : 1) * (sort!.asc ? 1 : -1));
        if (patch) for (const r of hit) Object.assign(r, patch);
        return { data: hit.map((r) => ({ ...r })), error: null };
      };
      q.select = () => q;
      q.update = (p: Record<string, unknown>) => ((patch = p), q);
      q.in = (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q);
      q.eq = (k: string, v: unknown) => (filters.push((r) => r[k] === v), q);
      q.is = (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q);
      q.lte = (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), q);
      q.gte = (k: string, v: string) => (filters.push((r) => r[k] != null && String(r[k]) >= v), q);
      q.order = (k: string, o?: { ascending?: boolean }) => ((sort = { k, asc: o?.ascending !== false }), q);
      q.then = (res: (x: unknown) => unknown) => Promise.resolve(run()).then(res);
      return q;
    },
  };
}

const PROP = "9a94ad7f-c259-4a66-aedf-c4e87c449d5c";
const ANDRE = "f99bc51e-0886-43fc-8f6c-cf595bcd1bb3";
const VIVIANNE = "f6a5870c-fd7f-4ea8-8c8e-a764575d3081";
const TODAY = "2026-12-04";

function scenario() {
  const reservations = [
    { id: ANDRE, property_id: PROP, source: "channex", checkin_date: "2026-11-30", checkout_date: "2026-12-03", status: "confirmed" },
    { id: "bloq", property_id: PROP, source: "channex", checkin_date: "2026-12-03", checkout_date: "2026-12-04", status: "blocked" },
    { id: VIVIANNE, property_id: PROP, source: "channex", checkin_date: TODAY, checkout_date: "2026-12-06", status: "confirmed" },
  ];
  const statuses = [
    // check-in do André aberto (etapa superada) e check-out feito aguardando limpeza (card da Fila de Limpeza)
    { id: "ci", reservation_id: ANDRE, kind: "checkin", status: "done", concluded_at: null },
    { id: "co", reservation_id: ANDRE, kind: "checkout", status: "done", done_at: "2026-12-03T13:30:09Z", concluded_at: null, cleaning_type: null },
    { id: "vci", reservation_id: VIVIANNE, kind: "checkin", status: "pending", concluded_at: null },
  ];
  return { db: fakeDb({ property_reservations: reservations, guest_arrival_status: statuses }), statuses };
}

describe("reconcileSupersededStays — invariante da Fila de Limpeza", () => {
  it("fecha só o CHECK-IN superado; o card de limpeza (checkout) continua aberto", async () => {
    const { db, statuses } = scenario();
    expect(await reconcileSupersededStays(db, [PROP], TODAY)).toBe(1);
    expect(statuses.find((s) => s.id === "ci")!.concluded_at).not.toBeNull();
    expect(statuses.find((s) => s.id === "co")!.concluded_at).toBeNull();
    // a estadia que começou hoje não é tocada
    expect(statuses.find((s) => s.id === "vci")!.concluded_at).toBeNull();
  });

  it("'Voltar status anterior' não entra em loop: a próxima leitura do quadro não reconclui a limpeza", async () => {
    const { db, statuses } = scenario();
    const co = statuses.find((s) => s.id === "co")! as Record<string, unknown>;
    co.concluded_at = "2026-12-04T22:16:14Z"; // baixa fantasma antiga
    co.concluded_at = null; // revertArrival
    for (let i = 0; i < 3; i += 1) await reconcileSupersededStays(db, [PROP], TODAY); // cada leitura do quadro
    expect(co.concluded_at).toBeNull();
  });

  it("check-in feito sem linha de check-out (hóspede ainda em estadia) não é fechado; check-in nunca feito é", async () => {
    const { db, statuses } = scenario();
    statuses.splice(statuses.findIndex((s) => s.id === "co"), 1);
    expect(await reconcileSupersededStays(db, [PROP], TODAY)).toBe(0);
    expect(statuses.find((s) => s.id === "ci")!.concluded_at).toBeNull();
    (statuses.find((s) => s.id === "ci")! as Record<string, unknown>).status = "pending";
    expect(await reconcileSupersededStays(db, [PROP], TODAY)).toBe(1);
  });

  it("no próprio dia do checkout nada é superado", async () => {
    const { db, statuses } = scenario();
    expect(await reconcileSupersededStays(db, [PROP], "2026-12-03")).toBe(0);
    expect(statuses.every((s) => s.concluded_at === null)).toBe(true);
  });

  it("sem imóveis, nada", async () => {
    expect(await reconcileSupersededStays(fakeDb({}) as never, [], TODAY)).toBe(0);
  });
});

import { readFileSync } from "node:fs";
describe("check-out confirmado com atraso também passa pela Fila de Limpeza (04/12/2026)", () => {
  const src = readFileSync("src/lib/dashboard.functions.ts", "utf8");
  const body = src.slice(src.indexOf("INVARIANTE DA FILA DE LIMPEZA"), src.indexOf('} else if (data.from === "cleaning") {'));
  it("não existe mais a 'limpeza vencida' que levava o card direto para Concluídos", () => {
    expect(src).not.toMatch(/cleaningStale/);
  });
  it("confirmar check-out (ou check-in com saída no passado) nunca encerra a linha de check-out", () => {
    const confirmations = body.slice(body.indexOf('if (data.from === "checkin")'));
    expect(confirmations).not.toMatch(/upsertStatus\("checkout", \{[^}]*concluded_at/);
  });
});

describe("reconcileSupersededStays — piso de histórico (08/12/2026)", () => {
  it("estadia longa iniciada há mais de 60 dias e superada é fechada; reserva terminada há mais de 60 dias nem é lida", async () => {
    const reservations = [
      // terminou há 100 dias: fora da leitura (já reconciliada nas leituras anteriores)
      { id: "velha", property_id: PROP, source: "channex", checkin_date: "2026-08-01", checkout_date: "2026-08-26", status: "confirmed" },
      // mensal: entrou há ~95 dias e saiu ontem
      { id: "mensal", property_id: PROP, source: "channex", checkin_date: "2026-08-31", checkout_date: "2026-12-03", status: "confirmed" },
      { id: "atual", property_id: PROP, source: "channex", checkin_date: "2026-12-03", checkout_date: "2026-12-08", status: "confirmed" },
    ];
    const statuses = [
      { id: "velha-ci", reservation_id: "velha", kind: "checkin", status: "pending", concluded_at: null },
      { id: "mensal-ci", reservation_id: "mensal", kind: "checkin", status: "pending", concluded_at: null },
      { id: "atual-ci", reservation_id: "atual", kind: "checkin", status: "pending", concluded_at: null },
    ];
    const db = fakeDb({ property_reservations: reservations, guest_arrival_status: statuses });
    expect(await reconcileSupersededStays(db, [PROP], TODAY)).toBe(1);
    expect(statuses.find((s) => s.id === "mensal-ci")!.concluded_at).not.toBeNull();
    expect(statuses.find((s) => s.id === "velha-ci")!.concluded_at).toBeNull();
    expect(statuses.find((s) => s.id === "atual-ci")!.concluded_at).toBeNull();
  });
});
