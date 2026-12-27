/**
 * Modelo PRINCIPAL de cada IA, por configuração (decisão do titular, 26/12/2026: Gemini Helium nas duas IAs, com volta
 * imediata ao 3.8). Uma chave por IA, para ligar, medir e voltar em separado; a regra é uma só.
 *
 *  - ausente, vazia ou fora da lista ⇒ Gemini 3.8 Flash (`MODEL_RESERVA`), exatamente como antes;
 *  - as tarefas de fundo (leitores, extratores, memória, traduções) não leem estas chaves e seguem no 3.8.
 */
import {
  breakerKey,
  catalogSpec,
  familyFallbackModel,
  MODEL_HELIUM,
  MODEL_RESERVA,
  type ModelSpec,
} from "../catalog";

export const PRIMARY_MODEL_KEYS = Object.freeze({
  assistant: "ASSISTANT_AI_PRIMARY_MODEL",
  guest: "GUEST_AI_PRIMARY_MODEL",
} as const);

/** Só modelos do Gemini podem ser principais (o GPT é o secundário nas duas IAs). */
export const PRIMARY_MODEL_CANDIDATES: readonly string[] = Object.freeze([
  MODEL_RESERVA,
  MODEL_HELIUM,
]);

/** Principal escolhido na chave desta IA; `null` = chave ausente ou inválida. */
export function configuredPrimary(
  ia: keyof typeof PRIMARY_MODEL_KEYS,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const v = (env[PRIMARY_MODEL_KEYS[ia]] ?? "").trim().toLowerCase();
  return PRIMARY_MODEL_CANDIDATES.includes(v) ? v : null;
}

export function primaryModelId(
  ia: keyof typeof PRIMARY_MODEL_KEYS,
  env: Record<string, string | undefined> = process.env,
): string {
  return configuredPrimary(ia, env) ?? MODEL_RESERVA;
}

/** Principal utilizável agora: com o circuito dele aberto e o do irmão fechado, o turno já começa no irmão. */
export function usablePrimary(id: string, canUse: (key: string) => boolean): ModelSpec {
  const spec = catalogSpec(id)!;
  const twinId = familyFallbackModel(id);
  const twin = twinId ? catalogSpec(twinId) : null;
  return twin && !canUse(breakerKey(spec)) && canUse(breakerKey(twin)) ? twin : spec;
}
