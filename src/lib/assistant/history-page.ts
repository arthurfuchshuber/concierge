/**
 * Página do histórico do Assistente do Painel (M7.2 · 7.2.7 e 7.2.1, 15/12/2026).
 *
 * - Ordem estável (`sortAssistantMessages`): horário, pergunta antes da resposta, id.
 * - Cursor `created_at < before`: se a página terminasse no meio de um grupo com o MESMO horário, o resto do grupo
 *   nunca mais apareceria. O grupo do horário mais antigo da página é carregado inteiro.
 * - Pergunta sem resposta gravada: `running` ou `interrupted` (só leitura; ver `turnStatus`).
 */
import { findAnswerFor, sortAssistantMessages, turnStatus } from "./turn-trace";

export interface HistoryRow {
  id: string;
  thread_id: string | null;
  role: string;
  content: string;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export async function buildHistoryPage(p: {
  /** Linhas lidas em ordem decrescente, com uma a mais que a página (para saber se há mais). */
  raw: HistoryRow[];
  pageSize: number;
  /** Cursor usado nesta leitura (`null` = página mais nova). */
  before: string | null;
  /** Lê todas as mensagens desta pessoa com um horário exato. */
  loadTie: (createdAt: string) => Promise<HistoryRow[]>;
  nowMs: number;
}): Promise<{
  rows: HistoryRow[];
  hasMore: boolean;
  turnStatusById: Map<string, "running" | "interrupted">;
}> {
  const hasMore = p.raw.length > p.pageSize;
  let pageRows = hasMore ? p.raw.slice(0, p.pageSize) : p.raw;
  const oldest = pageRows[pageRows.length - 1]?.created_at;
  if (hasMore && oldest && p.raw[p.pageSize]?.created_at === oldest) {
    const seen = new Set(pageRows.map((r) => r.id));
    const tie = await p.loadTie(oldest);
    pageRows = [...pageRows, ...tie.filter((r) => !seen.has(r.id))];
  }
  const rows = withoutOvertakenFailures(sortAssistantMessages(pageRows));
  const turnStatusById = new Map<string, "running" | "interrupted">();
  rows.forEach((r, i) => {
    if (r.role !== "user" || !r.meta?.["turn"]) return;
    // mesma regra da retomada: a resposta é a que declara esta pergunta (ou, no legado, a imediatamente seguinte)
    const answer = findAnswerFor(r.id, rows.slice(i + 1));
    // página antiga sem a resposta: ela pode estar numa página mais nova, já carregada; não julga
    if (!answer && p.before) return;
    const st = turnStatus({ meta: r.meta }, answer ? { meta: answer.meta } : null, p.nowMs);
    if (st === "running" || st === "interrupted") turnStatusById.set(r.id, st);
  });
  return { rows, hasMore, turnStatusById };
}

/** Falha de uma execução não aparece como desfecho quando outra respondeu à mesma pergunta (7.2.3). */
function withoutOvertakenFailures(rows: HistoryRow[]): HistoryRow[] {
  const questionOf = (r: HistoryRow) => {
    const id = (r.meta?.["turn"] as { questionId?: unknown } | undefined)?.questionId;
    return r.role === "assistant" && typeof id === "string" ? id : null;
  };
  const answered = new Set(rows.filter((r) => r.meta?.["failed"] !== true).map(questionOf));
  answered.delete(null);
  return rows.filter((r) => r.meta?.["failed"] !== true || !answered.has(questionOf(r)));
}
