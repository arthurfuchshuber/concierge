/**
 * M7.5.40 (26/12/2026, caso de 26/12): a chance única de refazer uma chamada cortada (saída truncada ou tempo) existia só
 * ANTES do laço corretivo. Uma truncada dentro do laço (2ª tentativa, depois de um bloqueio) encerrava o turno com
 * tempo de sobra (28 s de 80 s). Aqui fica a regra pura: UMA chance por turno, somando as duas posições. Não lê nem
 * escreve nada.
 */

export type CutKind = "truncada" | "timeout" | "invalida";

/**
 * Traduz o erro do gerador no motivo do corte; qualquer outro erro não é corte.
 * `invalid_response` (caso do ingresso, 26/12: a chamada final voltou com formato inválido, 62 s de prazo sobrando e o
 * hóspede ficou 10 min sem resposta) é falha de FORMATO do provedor (JSON ilegível, chamada de ferramenta malformada,
 * motivo de parada desconhecido) e entra na mesma chance única. Bloqueio de segurança do provedor é OUTRO código
 * (`content_filtered`) e nunca ganha nova chance; resposta vazia, cota e indisponibilidade também não.
 */
export function cutKindOf(error: string | null | undefined): CutKind | null {
  if (error === "truncated_response") return "truncada";
  if (error === "timeout") return "timeout";
  if (error === "invalid_response") return "invalida";
  return null;
}

/** O resgate só vale se ainda não foi gasto neste turno e sobra tempo acima do limiar de nova tentativa. */
export function rescueAllowed(p: { alreadyUsed: boolean; remainingMs: number; minMs: number; retryMinMs: number }): boolean {
  if (p.alreadyUsed) return false;
  return p.remainingMs > Math.max(p.minMs, p.retryMinMs);
}

/** Marca do rastro (só código fechado e números): `corte:t2=truncada|tok4089|resgate=falhou`. Cabe em 60 caracteres. */
export function cutNote(p: { attempt: number; kind: CutKind; outputTokens: number; outcome: "ok" | "bloqueada" | "falhou" | "sem_tempo" }): string {
  const tok = Number.isFinite(p.outputTokens) && p.outputTokens > 0 ? `|tok${Math.round(p.outputTokens)}` : "";
  const a = Number.isInteger(p.attempt) && p.attempt >= 1 && p.attempt <= 9 ? p.attempt : 9;
  return `corte:t${a}=${p.kind}${tok}|resgate=${p.outcome}`;
}
