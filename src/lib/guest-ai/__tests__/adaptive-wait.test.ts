import { describe, expect, it } from "vitest";
import {
  LOT_BASE_MS,
  LOT_CEILING_MS,
  arrivedInLastThird,
  decideWait,
  isLateWebhook,
  measureWebhookDelayMs,
} from "../adaptive-wait";

const T = Date.parse("2026-12-23T21:00:00Z");

describe("M7.5.18 espera adaptativa (pura)", () => {
  it("A1: antes da base espera até a base; sem sinal, gera no fim da base", () => {
    expect(decideWait({ nowMs: T, firstLotMs: T, s1: false, s2: false, extended: false })).toEqual({ action: "wait", untilMs: T + LOT_BASE_MS, reason: "base" });
    expect(decideWait({ nowMs: T + LOT_BASE_MS, firstLotMs: T, s1: false, s2: false, extended: false })).toEqual({ action: "proceed", reason: "base" });
  });
  it("A4: a extensão só vem de S1 ou S2, única e limitada ao teto absoluto de 20 s", () => {
    for (const [s1, s2, reason] of [[true, false, "extension_s1"], [false, true, "extension_s2"], [true, true, "extension_s1_s2"]] as const) {
      expect(decideWait({ nowMs: T + LOT_BASE_MS, firstLotMs: T, s1, s2, extended: false })).toEqual({ action: "wait", untilMs: T + LOT_CEILING_MS, reason });
    }
  });
  it("A5: o teto nunca é ultrapassado nem reiniciado, mesmo com sinais", () => {
    expect(decideWait({ nowMs: T + LOT_CEILING_MS, firstLotMs: T, s1: true, s2: true, extended: false })).toEqual({ action: "proceed", reason: "ceiling" });
    expect(decideWait({ nowMs: T + LOT_CEILING_MS + 5_000, firstLotMs: T, s1: true, s2: true, extended: true })).toEqual({ action: "proceed", reason: "ceiling" });
    const w = decideWait({ nowMs: T + 14_000, firstLotMs: T, s1: true, s2: true, extended: true });
    expect(w.action === "wait" && w.untilMs).toBe(T + LOT_CEILING_MS);
  });
  it("A23: S2 — limites do atraso do webhook", () => {
    const recv = T + 20_000;
    const ts = (secBefore: number) => new Date(recv - secBefore * 1000).toISOString().replace("Z", "").replace(/\.\d+$/, ".000000");
    expect(isLateWebhook(measureWebhookDelayMs(ts(8), recv))).toBe(false); // exatamente 8 s
    expect(isLateWebhook(measureWebhookDelayMs(ts(8.5), recv))).toBe(true); // estritamente acima de 8 s
    expect(isLateWebhook(measureWebhookDelayMs(ts(9), recv))).toBe(true);
    expect(measureWebhookDelayMs(ts(-5), recv)).toBeNull(); // futuro
    expect(measureWebhookDelayMs(ts(601), recv)).toBeNull(); // absurdo
    expect(measureWebhookDelayMs(ts(600), recv)).toBe(600_000);
    for (const bad of [undefined, null, "", "não-é-data", 12345, {}]) expect(measureWebhookDelayMs(bad, recv)).toBeNull();
    expect(isLateWebhook(null)).toBe(false);
  });
  it("S1: só conta chegada no último terço da base (8 s a 12 s)", () => {
    expect(arrivedInLastThird(T, [T + 7_999])).toBe(false);
    expect(arrivedInLastThird(T, [T + 8_000])).toBe(true);
    expect(arrivedInLastThird(T, [T + 12_000])).toBe(true);
    expect(arrivedInLastThird(T, [T + 12_001, T + 3_000])).toBe(false);
    expect(arrivedInLastThird(T, [])).toBe(false);
  });
  it("limites do relógio: sinais antes da base não antecipam nada; 1 ms antes do teto ainda espera; no teto gera", () => {
    expect(decideWait({ nowMs: T + 5_000, firstLotMs: T, s1: true, s2: true, extended: false })).toEqual({ action: "wait", untilMs: T + LOT_BASE_MS, reason: "base" });
    expect(decideWait({ nowMs: T + LOT_BASE_MS - 1, firstLotMs: T, s1: true, s2: false, extended: false })).toEqual({ action: "wait", untilMs: T + LOT_BASE_MS, reason: "base" });
    expect(decideWait({ nowMs: T + LOT_CEILING_MS - 1, firstLotMs: T, s1: false, s2: false, extended: true })).toEqual({ action: "wait", untilMs: T + LOT_CEILING_MS, reason: "already_extended" });
    expect(decideWait({ nowMs: T + LOT_CEILING_MS, firstLotMs: T, s1: false, s2: false, extended: true })).toEqual({ action: "proceed", reason: "ceiling" });
    // sem sinal no fim da base: gera na hora, sem 'extensão grátis'
    expect(decideWait({ nowMs: T + LOT_BASE_MS + 3_000, firstLotMs: T, s1: false, s2: false, extended: false })).toEqual({ action: "proceed", reason: "base" });
  });
  it("dados inválidos: chegadas não finitas não contam como S1; fuso explícito é respeitado; recebimento inválido dá null", () => {
    expect(arrivedInLastThird(T, [Number.NaN, Number.POSITIVE_INFINITY])).toBe(false);
    const recv = T + 20_000;
    expect(measureWebhookDelayMs("2026-12-23T21:00:09.000000-03:00", recv)).toBeNull(); // 21:00 BRT = 00:00 UTC do dia seguinte: futuro
    expect(measureWebhookDelayMs("2026-12-23T21:00:09.000000+00:00", recv)).toBe(11_000);
    expect(measureWebhookDelayMs("2026-12-23T21:00:09.000000", Number.NaN)).toBeNull();
    expect(measureWebhookDelayMs("   ", recv)).toBeNull();
  });
  it("decideWait com relógio inválido gera já, sem prazo não finito", () => {
    for (const [nowMs, firstLotMs] of [[Number.NaN, T], [T, Number.NaN], [Number.POSITIVE_INFINITY, T], [T, Number.NEGATIVE_INFINITY], [undefined as unknown as number, T]]) {
      expect(decideWait({ nowMs, firstLotMs, s1: true, s2: true, extended: false })).toEqual({ action: "proceed", reason: "invalid_clock" });
    }
  });
});
