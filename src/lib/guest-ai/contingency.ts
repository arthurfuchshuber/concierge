/**
 * Motivos gravados quando a PRÓPRIA IA falhou e a pergunta do hóspede ficou sem resposta. Não é problema do imóvel.
 * O motivo diz a causa real (M7.5.17, 25/12/2026); a pergunta em si a equipe lê na mensagem do hóspede, que vai no aviso
 * e está na conversa. Frases fechadas: a etapa C reconhece a fila de falhas pela igualdade com este conjunto.
 */
export type ReplyFailureCause = "time" | "review" | "cost" | "technical" | "silence";

const CAUSE_TEXT: Record<Exclude<ReplyFailureCause, "silence">, string> = {
  time: "falha: não terminou a tempo",
  review: "falha: a resposta não passou na conferência",
  cost: "falha: limite de custo atingido",
  technical: "falha técnica",
};

/**
 * M7.5.42b (26/12/2026): motivo neutro e factual. Quem lê só precisa saber que a IA não respondeu e por quê; o assunto
 * da pergunta a equipe lê na mensagem. Nenhuma palavra do hóspede classifica o assunto (a IA não declarou nenhum).
 */
export function contingencyReason(cause: ReplyFailureCause): string {
  if (cause === "silence") return CHOSE_SILENCE_REASON;
  return `A IA não conseguiu responder (${CAUSE_TEXT[cause]}): responder pela equipe.`;
}

/** M7.5.70: a IA não falhou, ela escolheu calar e a conferência não pôde comprovar que nada ficou devendo. */
const CHOSE_SILENCE_REASON = "A IA entendeu que a última mensagem não pedia resposta: conferir pela equipe se falta responder.";

/** Motivos gravados antes da M7.5.42b, ainda presentes em conversas na fila: seguem reconhecidos pela baixa de pendências. */
const LEGACY_CONTINGENCY_REASONS: readonly string[] = (Object.keys(CAUSE_TEXT) as Array<keyof typeof CAUSE_TEXT>).flatMap((c) =>
  ["Dúvida do hóspede", "Consulta comercial ou de datas"].map((what) => `${what} sem resposta da IA (${CAUSE_TEXT[c]}): responder pela equipe.`),
);

const TIME_CODES: ReadonlySet<string> = new Set(["generation_timeout", "stage_timeout", "deadline_expired"]);

/** Causa a partir do resultado do turno. Sem prova da causa, "falha técnica": nunca se afirma o que não se sabe. */
export function replyFailureCause(r: unknown): ReplyFailureCause {
  const t = (r ?? {}) as {
    status?: unknown;
    state?: unknown;
    code?: unknown;
    detail?: unknown;
    result?: { outcomeKind?: unknown } | null;
  };
  if (t.status === "daily_budget_exceeded") return "cost";
  const code = String((t.status === "skipped" ? t.detail : t.code) ?? "");
  if (code === "budget_turn_exceeded") return "cost";
  if (TIME_CODES.has(code)) return "time";
  if (t.status === "stored" && t.state === "generation_failed" && t.result?.outcomeKind === "refused")
    return code === "structural_block_silence_not_allowed" ? "silence" : "review";
  return "technical";
}

export const CONTINGENCY_REASONS: ReadonlySet<string> = new Set([
  ...(Object.keys(CAUSE_TEXT) as Array<keyof typeof CAUSE_TEXT>).map((c) => contingencyReason(c)),
  CHOSE_SILENCE_REASON,
  ...LEGACY_CONTINGENCY_REASONS,
  // motivos gravados antes de 25/12/2026, ainda presentes em conversas na fila
  "Dúvida do hóspede sem resposta da IA (contingência de tempo): responder pela equipe.",
  "Consulta comercial ou de datas sem resposta da IA (contingência de tempo): responder pela equipe.",
]);
