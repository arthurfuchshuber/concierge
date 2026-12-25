/** M7.5.35 C (25/12/2026): o rastro passa a dizer onde o tempo foi em cada tentativa, só com números. */
import { describe, expect, it } from "vitest";
import { keepStageNotes, SLOW_TURN_NOTE_MS, STAGE_TIMING_NOTE_MAX_CHARS, stageTimingNote } from "@/lib/guest-ai/turn/stage-timing-note";

describe("M7.5.35 C · nota de duração por etapa", () => {
  it("vira etapa abreviada e total, só números", () => {
    const n = stageTimingNote(2, { audit: { durationMs: 25_300, timings: { context: 120, history: 40, model_output: 24_800, dossier: 0 } } });
    expect(n).toBe("ms_t2=c120|h40|m24800|T25300");
    expect(n).toMatch(/^ms_t\d=[a-zA-Z0-9|]*$/);
  });
  it("sem etapa medida ainda registra o total; sem auditoria ou tentativa inválida, nada", () => {
    expect(stageTimingNote(1, { audit: { durationMs: 900, timings: {} } })).toBe("ms_t1=T900");
    expect(stageTimingNote(1, {})).toBeNull();
    expect(stageTimingNote(0, { audit: { durationMs: 10, timings: {} } })).toBeNull();
    expect(stageTimingNote(1, { audit: { durationMs: Number.NaN, timings: {} } })).toBeNull();
  });
  it("respeita o teto sem partir número nem perder o total", () => {
    const all = Object.fromEntries(["context", "dossier", "history", "guard", "compose", "model_output", "parse", "structural_validation", "semantic_validation"].map((k) => [k, 123_456]));
    const n = stageTimingNote(3, { audit: { durationMs: 999_999, timings: all } }) ?? "";
    expect(n.length).toBeLessThanOrEqual(STAGE_TIMING_NOTE_MAX_CHARS);
    expect(n).toMatch(/^ms_t3=([a-z]\d+\|)+T999999$/);
    // teto apertado de verdade: o último trecho que caberia é descartado inteiro
    const huge = Object.fromEntries(["context", "dossier", "history", "guard", "compose", "model_output", "parse", "structural_validation", "semantic_validation"].map((k) => [k, 9_999_999_999_999]));
    const m = stageTimingNote(1, { audit: { durationMs: 9_999_999_999_999, timings: huge } }) ?? "";
    expect(m.length).toBeLessThanOrEqual(STAGE_TIMING_NOTE_MAX_CHARS);
    expect(m).toMatch(/^ms_t1=([a-z]\d{13}\|)*T9999999999999$/);
  });
  it("só turno de nova tentativa, erro técnico ou lento grava", () => {
    expect(keepStageNotes({ attempts: 1, technicalError: false, totalMs: 5_000 })).toBe(false);
    expect(keepStageNotes({ attempts: 2, technicalError: false, totalMs: 5_000 })).toBe(true);
    expect(keepStageNotes({ attempts: 1, technicalError: true, totalMs: 1_000 })).toBe(true);
    expect(keepStageNotes({ attempts: 1, technicalError: false, totalMs: SLOW_TURN_NOTE_MS })).toBe(true);
    expect(keepStageNotes({ attempts: 1, technicalError: false, totalMs: SLOW_TURN_NOTE_MS - 1 })).toBe(false);
  });
});
