import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isDeadReservationStatus,
  MSG_NO_SHOW_NOT_LIVE,
  NO_SHOW_PAIR_PROBE,
  NO_SHOW_PAIR_STATUSES,
  uniqueLiveReservationId,
} from "@/lib/no-show-pairing";

// M7.1 Operational F3 (15/12/2026): o "Não compareceu" nunca é ligado a reserva cancelada, duplicada ou ambígua.

describe("uniqueLiveReservationId", () => {
  it("uma reserva viva ⇒ o id dela", () => {
    expect(uniqueLiveReservationId([{ id: "r1", status: "confirmed" }])).toBe("r1");
    expect(uniqueLiveReservationId([{ id: "r1", status: "completed" }])).toBe("r1");
  });

  it("cancelada, duplicada ou bloqueio nunca contam", () => {
    for (const status of ["cancelled", "cancelled_duplicate", "blocked", "no_show", null])
      expect(uniqueLiveReservationId([{ id: "r1", status }])).toBeNull();
  });

  it("cancelada ao lado da viva ⇒ a viva, independentemente da ordem", () => {
    expect(
      uniqueLiveReservationId([
        { id: "velha", status: "cancelled" },
        { id: "viva", status: "confirmed" },
      ]),
    ).toBe("viva");
  });

  it("duas vivas no mesmo dia ⇒ ambíguo, nada é completado", () => {
    expect(
      uniqueLiveReservationId([
        { id: "a", status: "confirmed" },
        { id: "b", status: "confirmed" },
      ]),
    ).toBeNull();
  });

  it("vazio ou sem id ⇒ null", () => {
    expect(uniqueLiveReservationId([])).toBeNull();
    expect(uniqueLiveReservationId(null)).toBeNull();
    expect(uniqueLiveReservationId([{ id: "", status: "confirmed" }])).toBeNull();
  });

  it("a sonda lê 2 linhas, o bastante para detectar ambiguidade", () => {
    expect(NO_SHOW_PAIR_PROBE).toBeGreaterThanOrEqual(2);
    expect([...NO_SHOW_PAIR_STATUSES]).toEqual(["confirmed", "completed"]);
  });
});

describe("markNoShow usa a regra (trava de regressão)", () => {
  const src = readFileSync(join(__dirname, "..", "dashboard.functions.ts"), "utf8");
  const start = src.indexOf("export const runMarkNoShow");
  const body = src.slice(start, src.indexOf("export const", start + 10));
  const pairing = body.slice(
    body.indexOf('.from("property_reservations")\n          .select("id, status")'),
  );

  it("completa a reserva com filtro de situação, sonda de 2 e escolha única", () => {
    expect(pairing.length).toBeGreaterThan(0);
    const block = pairing.slice(0, 600);
    expect(block).toContain('.in("status", [...NO_SHOW_PAIR_STATUSES])');
    expect(block).toContain(".limit(NO_SHOW_PAIR_PROBE)");
    expect(block).toContain("uniqueLiveReservationId(");
  });

  it("não sobrou a leitura antiga sem filtro (limit(1) em property_reservations)", () => {
    expect(body).not.toMatch(
      /from\("property_reservations"\)\s*\.select\("id"\)[\s\S]{0,200}\.limit\(1\)/,
    );
  });
});

describe("reserva escolhida explicitamente (ajuste do parecer de 15/12)", () => {
  it("cancelada, duplicada ou bloqueio são recusadas; estadia do quadro passa", () => {
    for (const s of ["cancelled", "cancelled_duplicate", "CANCELED", "blocked"])
      expect(isDeadReservationStatus(s)).toBe(true);
    for (const s of ["confirmed", "completed", "new", null])
      expect(isDeadReservationStatus(s)).toBe(false);
  });

  it("markNoShow confere a situação da reserva explícita antes de gravar, com mensagem simples", () => {
    const src = readFileSync(join(__dirname, "..", "dashboard.functions.ts"), "utf8");
    const start = src.indexOf("export const runMarkNoShow");
    const body = src.slice(start, src.indexOf("export const", start + 10));
    const explicit = body.slice(
      body.indexOf("if (data.reservationId) {"),
      body.indexOf("requireOperationEditForProperty"),
    );
    expect(explicit).toContain('.select("property_id, checkin_date, status")');
    expect(explicit).toContain(
      "isDeadReservationStatus(row.status)) throw new Error(MSG_NO_SHOW_NOT_LIVE)",
    );
    expect(explicit).toContain("Registro e reserva pertencem a imóveis diferentes.");
    expect(body.indexOf("MSG_NO_SHOW_NOT_LIVE")).toBeLessThan(
      body.indexOf('.from("guest_arrival_status")'),
    );
    expect(MSG_NO_SHOW_NOT_LIVE).not.toMatch(/status|cancelled|null/);
  });
});
