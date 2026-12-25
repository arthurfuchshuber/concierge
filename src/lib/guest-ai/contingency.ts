/**
 * Motivos gravados quando a PRÓPRIA IA falhou e a pergunta do hóspede ficou sem resposta. Não é problema do imóvel.
 * O motivo diz a causa real (M7.5.17, 25/12/2026); a pergunta em si a equipe lê na mensagem do hóspede, que vai no aviso
 * e está na conversa. Frases fechadas: a etapa C reconhece a fila de falhas pela igualdade com este conjunto.
 */
export type ReplyFailureCause = "time" | "review" | "cost" | "technical";

const CAUSE_TEXT: Record<ReplyFailureCause, string> = {
  time: "falha: não terminou a tempo",
  review: "falha: a resposta não passou na conferência",
  cost: "falha: limite de custo atingido",
  technical: "falha técnica",
};

/** Falha técnica numa consulta/pergunta comercial: a equipe responde; o chat do hóspede não recebe frase padrão. */
export function contingencyReason(cause: ReplyFailureCause, commercial: boolean): string {
  const what = commercial ? "Consulta comercial ou de datas" : "Dúvida do hóspede";
  return `${what} sem resposta da IA (${CAUSE_TEXT[cause]}): responder pela equipe.`;
}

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
  if (t.status === "stored" && t.state === "generation_failed" && t.result?.outcomeKind === "refused") return "review";
  return "technical";
}

export const CONTINGENCY_REASONS: ReadonlySet<string> = new Set([
  ...(Object.keys(CAUSE_TEXT) as ReplyFailureCause[]).flatMap((c) => [contingencyReason(c, false), contingencyReason(c, true)]),
  // motivos gravados antes de 25/12/2026, ainda presentes em conversas na fila
  "Dúvida do hóspede sem resposta da IA (contingência de tempo): responder pela equipe.",
  "Consulta comercial ou de datas sem resposta da IA (contingência de tempo): responder pela equipe.",
]);
