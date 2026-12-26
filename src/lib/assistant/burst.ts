// MENSAGENS EM RAJADA NO ASSISTENTE DO PAINEL (26/12/2026, pedido do titular: "que o chat permitisse rajada também").
//
// O que a pessoa manda enquanto a IA responde entra na conversa na hora e, terminada a resposta em andamento, vira UMA
// pergunta só: a última mensagem é a âncora (dona da posse e da resposta) e as anteriores vão junto, na ordem.
// `meta.burst` guarda o estado, gravado na própria mensagem: "open" = esperando a vez; id = respondida com essa âncora.
// É coordenação, nunca autoridade: quem escreve e lê é a sessão da pessoa, sob RLS.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import { compareAssistantMessages } from "./turn-trace";

export const BURST_OPEN = "open";
/** Mensagem esperando há mais que isso, em relação à âncora, é outro assunto: fica só no histórico. */
export const BURST_WINDOW_MS = 30 * 60_000;
export const BURST_MAX = 50;

type Meta = Record<string, unknown> | null | undefined;
export interface BurstRow {
  id: string;
  role: string;
  content: string;
  meta?: Record<string, unknown> | null;
  created_at: string;
}

export function burstOf(meta: Meta): string | null {
  const b = meta?.["burst"];
  return typeof b === "string" && b ? b : null;
}

/** Ainda ninguém respondeu nem começou a responder: na fila, ou âncora marcada cujo turno não chegou a começar. */
export function isWaiting(row: { id: string; meta?: Meta }): boolean {
  const b = burstOf(row.meta);
  return b === BURST_OPEN || (b === row.id && !row.meta?.["turn"]);
}

/** Âncora que levou esta mensagem junto, quando não é ela mesma. */
export function answeredWith(row: { id: string; meta?: Meta }): string | null {
  const b = burstOf(row.meta);
  return b && b !== BURST_OPEN && b !== row.id ? b : null;
}

/** Pergunta que esta resposta declara ter respondido. */
function questionOf(r: BurstRow): string | null {
  const id = (r.meta?.["turn"] as { questionId?: unknown } | undefined)?.questionId;
  return r.role === "assistant" && typeof id === "string" ? id : null;
}

/** O texto que vai ao modelo: as mensagens da rajada, na ordem em que foram escritas. */
export function burstText(rows: readonly BurstRow[]): string {
  return [...rows]
    .sort(compareAssistantMessages)
    .map((r) => r.content)
    .join("\n\n");
}

/**
 * Histórico como o modelo deve ler. A rajada é escrita ANTES de a resposta anterior sair; pela hora pura, essa resposta
 * pareceria ser dela. Aqui cada mensagem da rajada vem logo antes da resposta que de fato a respondeu, e a que ainda
 * espera a vez, escrita depois da pergunta de agora, fica para o turno dela.
 */
export function historyForModel<T extends BurstRow>(
  rows: readonly T[],
  question: { id: string; created_at: string } | null,
): T[] {
  const now = question ? { ...question, role: "user" } : null;
  const kept = rows.filter(
    (r) => r.role !== "user" || !isWaiting(r) || !now || compareAssistantMessages(r, now) < 0,
  );
  const answered = new Set(kept.map(questionOf));
  const groups = new Map<string, T[]>();
  for (const r of kept) {
    const anchor = r.role === "user" ? burstOf(r.meta) : null;
    if (anchor && answered.has(anchor)) groups.set(anchor, [...(groups.get(anchor) ?? []), r]);
  }
  const moved = new Set([...groups.values()].flat());
  return kept.flatMap((r) => {
    if (moved.has(r)) return [];
    const anchor = questionOf(r);
    const group = anchor ? groups.get(anchor) : undefined;
    if (!group) return [r];
    groups.delete(anchor!);
    return [...group, r];
  });
}
