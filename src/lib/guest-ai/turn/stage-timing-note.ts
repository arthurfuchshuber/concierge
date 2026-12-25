/**
 * M7.5.35 C (25/12/2026): duração por etapa de CADA tentativa da cadeia, só números, no campo de marcas do rastro
 * (`blocked_detail`, sem coluna nova). Caso que motivou: turno de 80 s, 3 tentativas, prazo zerado na releitura do
 * contexto, e o rastro não dizia onde o tempo foi. Pura: não lê nem escreve nada.
 */
import type { ChainTimingId } from "@/lib/guest-ai/turn-chain";

const ABBREVIATION: Partial<Record<ChainTimingId, string>> = {
  context: "c",
  dossier: "d",
  history: "h",
  guard: "g",
  compose: "p",
  model_output: "m",
  parse: "a",
  structural_validation: "v",
  semantic_validation: "s",
};

/** Mais que isso e o campo (500 caracteres no banco) cortaria as marcas anteriores. */
export const STAGE_TIMING_NOTE_MAX_CHARS = 120;

export function stageTimingNote(
  attempt: number,
  outcome: { audit?: { durationMs?: number; timings?: Partial<Record<ChainTimingId, number>> | null } | null },
): string | null {
  const audit = outcome.audit;
  const total = Number(audit?.durationMs);
  if (!audit || !Number.isFinite(total) || !Number.isInteger(attempt) || attempt < 1 || attempt > 9) return null;
  const timings = audit.timings ?? {};
  const parts: string[] = [];
  for (const [id, letter] of Object.entries(ABBREVIATION) as Array<[ChainTimingId, string]>) {
    const ms = timings[id];
    if (typeof ms === "number" && Number.isFinite(ms) && ms > 0) parts.push(`${letter}${Math.round(ms)}`);
  }
  const tail = `T${Math.max(0, Math.round(total))}`;
  const build = () => `ms_t${attempt}=${parts.join("|")}${parts.length ? "|" : ""}${tail}`;
  // Estourou o teto: tira ETAPAS inteiras (as últimas), nunca corta um número nem perde o total no fim.
  while (parts.length && build().length > STAGE_TIMING_NOTE_MAX_CHARS) parts.pop();
  return build();
}

/** Só o turno que merece investigação grava as etapas: nova tentativa, erro técnico ou lento (≥ 20 s). Turno normal não pesa. */
export const SLOW_TURN_NOTE_MS = 20_000;
export function keepStageNotes(input: { attempts: number; technicalError: boolean; totalMs: number }): boolean {
  return input.attempts > 1 || input.technicalError || input.totalMs >= SLOW_TURN_NOTE_MS;
}
