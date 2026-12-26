/**
 * Modelo PRINCIPAL de cada IA, por configuração (decisão do titular, 26/12/2026: Gemini Helium nas duas IAs, com volta
 * imediata ao 3.8). Uma chave por IA, para ligar, medir e voltar em separado; a regra é uma só.
 *
 *  - ausente, vazia ou fora da lista ⇒ Gemini 3.8 Flash (`MODEL_RESERVA`), exatamente como antes;
 *  - as tarefas de fundo (leitores, extratores, memória, traduções) não leem estas chaves e seguem no 3.8.
 */
import { MODEL_HELIUM, MODEL_RESERVA } from "../catalog";

export const PRIMARY_MODEL_KEYS = Object.freeze({
  assistant: "ASSISTANT_AI_PRIMARY_MODEL",
  guest: "GUEST_AI_PRIMARY_MODEL",
} as const);

/** Só modelos do Gemini podem ser principais (o GPT é o secundário nas duas IAs). */
export const PRIMARY_MODEL_CANDIDATES: readonly string[] = Object.freeze([
  MODEL_RESERVA,
  MODEL_HELIUM,
]);

export function primaryModelId(
  ia: keyof typeof PRIMARY_MODEL_KEYS,
  env: Record<string, string | undefined> = process.env,
): string {
  const v = (env[PRIMARY_MODEL_KEYS[ia]] ?? "").trim().toLowerCase();
  return PRIMARY_MODEL_CANDIDATES.includes(v) ? v : MODEL_RESERVA;
}
