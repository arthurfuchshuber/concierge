/**
 * Um alerta por problema aberto (M7.1 Guest F3, 15/12/2026).
 *
 * Medição de 01–15/12: a IA continuou conduzindo a conversa depois de chamar a equipe (correto), mas cada novo
 * turno sobre o MESMO problema disparava outro push urgente (chuveiro com fio derretido: 4 alertas em 2 minutos).
 *
 * Regra:
 * - Chamado aberto = conversa em `needs_human` com `handoff_at` há até `OPEN_HANDOFF_WINDOW_MS`.
 * - Mesmo problema (motivo parecido com um dos problemas em aberto) ⇒ atualiza a descrição dele, sem push; push só
 *   quando a urgência SOBE.
 * - Problema diferente (parecer GPT, PR #427) ⇒ push sempre, mesmo com urgência menor, e o motivo passa a listar os
 *   dois problemas (nenhum problema anterior some do chamado).
 * - Urgência de chamado aberto nunca é rebaixada; `handoff_at` do chamado original é mantido.
 * - Na dúvida (leitura falhou, motivo vazio/genérico, horário ilegível) ⇒ chamado novo / problema diferente: avisa.
 * - Turnos simultâneos: a gravação é condicionada ao `handoff_at` lido (compare-and-swap); se outro turno gravou
 *   antes, relê e replaneja, para não sair push duplicado.
 *
 * Não reduz autonomia: a IA segue respondendo o hóspede normalmente; muda só o número de alertas à equipe.
 */

/** Janela em que um novo encaminhamento pode ser tratado como o mesmo chamado em aberto. */
export const OPEN_HANDOFF_WINDOW_MS = 30 * 60 * 1000;
/** Separador entre problemas em aberto no motivo do chamado. */
export const OPEN_PROBLEM_SEPARATOR = " • Também em aberto: ";
/** Tamanho máximo do motivo acumulado (os problemas mais antigos saem primeiro). */
export const MAX_HANDOFF_REASON_CHARS = 1000;

const RANK: Record<string, number> = { low: 0, normal: 1, high: 2, urgent: 3 };
function rank(u: string | null | undefined): number {
  return u ? (RANK[u] ?? 1) : 1;
}

export interface OpenHandoffState {
  status: string | null;
  handoff_at: string | null;
  handoff_urgency: string | null;
  handoff_reason?: string | null;
}

export interface HandoffAlertPlan {
  /** Enviar push à equipe agora. */
  push: boolean;
  /** Urgência gravada no chamado. */
  urgency: string | null;
  /** Horário gravado em `handoff_at`. */
  handoffAt: string;
  /** Motivo gravado (problemas em aberto, o mais recente primeiro). */
  reason: string;
  /** `true` = chamado já aberto (o turno só atualiza). */
  sameOpenHandoff: boolean;
  /** `true` = o motivo novo é o mesmo problema de um já em aberto. */
  sameProblem: boolean;
}

/* ─────────── identidade do problema pelo motivo ─────────── */

// Palavras que aparecem em qualquer chamado e não dizem QUAL é o problema.
const GENERIC = new Set(
  (
    "hospede hospedes equipe favor imovel verificar relatou relata informou informa necessario como deseja desejam " +
    "conduzir atendimento para esta estao pode podem quarto sala agora acabou chegar chegou sobre mesmo mesma muito " +
    "forte orientado orientada pergunta perguntou precisa precisamos realizar retornar aguarda aguardando confirmar " +
    "confirmou ainda hoje amanha local residencia apartamento casa dados com sem que nao cheiro manutencao envio " +
    "urgente problema dos das uma por nos nas ele ela vai foi tem ser seu sua the and"
  ).split(" "),
);

export function problemWords(text: string | null | undefined): Set<string> {
  return new Set(
    (text ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .map((w) => (w.length > 4 ? w.replace(/(oes|aes|s)$/, "") : w))
      .filter((w) => !GENERIC.has(w)),
  );
}

/**
 * Mesmo problema? Pelo menos uma palavra específica em comum e sobreposição ≥ 25% do menor motivo. Motivo vazio ou
 * só genérico nunca é "o mesmo" (na dúvida, a equipe é avisada).
 */
export function isSameProblem(a: string | null | undefined, b: string | null | undefined): boolean {
  const A = problemWords(a);
  const B = problemWords(b);
  if (A.size === 0 || B.size === 0) return false;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter >= 1 && inter / Math.min(A.size, B.size) >= 0.25;
}

export function splitOpenProblems(reason: string | null | undefined): string[] {
  return (reason ?? "")
    .split(OPEN_PROBLEM_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinOpenProblems(list: string[]): string {
  const out = [...list];
  while (out.length > 1 && out.join(OPEN_PROBLEM_SEPARATOR).length > MAX_HANDOFF_REASON_CHARS)
    out.pop();
  return out.join(OPEN_PROBLEM_SEPARATOR);
}

/* ─────────── plano ─────────── */

export function planHandoffAlert(
  prev: OpenHandoffState | null | undefined,
  nextReason: string,
  nextUrgency: string | null | undefined,
  nowMs: number,
): HandoffAlertPlan {
  const nowIso = new Date(nowMs).toISOString();
  const next = nextUrgency ?? null;
  const reasonNow = nextReason.trim();
  const at = prev?.handoff_at ? Date.parse(prev.handoff_at) : NaN;
  const open =
    prev?.status === "needs_human" &&
    Number.isFinite(at) &&
    nowMs - at >= 0 &&
    nowMs - at <= OPEN_HANDOFF_WINDOW_MS;
  if (!open) {
    return {
      push: true,
      urgency: next,
      handoffAt: nowIso,
      reason: reasonNow,
      sameOpenHandoff: false,
      sameProblem: false,
    };
  }
  const problems = splitOpenProblems(prev!.handoff_reason);
  const idx = problems.findIndex((p) => isSameProblem(p, reasonNow));
  const sameProblem = idx >= 0;
  const rest = problems.filter((_, i) => i !== idx);
  const reason = joinOpenProblems([reasonNow, ...rest]);
  const escalates = rank(next) > rank(prev!.handoff_urgency);
  const urgency = escalates ? next : (prev!.handoff_urgency ?? next);
  return {
    push: !sameProblem || escalates,
    urgency,
    handoffAt: prev!.handoff_at!,
    reason,
    sameOpenHandoff: true,
    sameProblem,
  };
}

/* ─────────── leitura e gravação ─────────── */

/**
 * Lê o chamado atual da conversa. Qualquer falha (rede, permissão, cliente sem o método) devolve `null`, e o
 * plano trata como chamado novo: na dúvida, a equipe é avisada.
 */
export async function readOpenHandoff(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  conversationId: string,
): Promise<OpenHandoffState | null> {
  try {
    const { data, error } = await client
      .from("property_chat_conversations")
      .select("status, handoff_at, handoff_urgency, handoff_reason")
      .eq("id", conversationId)
      .maybeSingle();
    if (error || !data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      status: str(d.status),
      handoff_at: str(d.handoff_at),
      handoff_urgency: str(d.handoff_urgency),
      handoff_reason: str(d.handoff_reason),
    };
  } catch {
    return null;
  }
}

export interface ApplyHandoffInput {
  conversationId: string;
  reason: string;
  urgency: string | null;
  /** Campos extras gravados junto (ex.: `ai_paused: false` no chat do guia). */
  extra?: Record<string, unknown>;
  /** Não mexe em conversa já assumida por um atendente. */
  excludeAssigned?: boolean;
  now?: () => number;
}

/**
 * Grava o chamado (status `needs_human`) segundo o plano e diz se a equipe deve receber push.
 * Compare-and-swap pelo `handoff_at` lido: se outro turno gravou no meio, relê e replaneja (até 3 tentativas).
 * Erro de gravação ou leitura ⇒ gravação simples e push (na dúvida, avisa).
 */
export async function applyHandoffAlert(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  input: ApplyHandoffInput,
): Promise<HandoffAlertPlan> {
  const now = input.now ?? (() => Date.now());
  const update = (plan: HandoffAlertPlan) => ({
    ...(input.extra ?? {}),
    status: "needs_human",
    handoff_reason: plan.reason,
    handoff_urgency: plan.urgency,
    handoff_at: plan.handoffAt,
  });
  let plan = planHandoffAlert(null, input.reason, input.urgency, now());
  for (let attempt = 0; attempt < 3; attempt++) {
    const prev = await readOpenHandoff(client, input.conversationId);
    plan = planHandoffAlert(prev, input.reason, input.urgency, now());
    if (!prev) break; // leitura falhou: grava sem condição e avisa
    try {
      let q = client
        .from("property_chat_conversations")
        .update(update(plan))
        .eq("id", input.conversationId);
      if (input.excludeAssigned) q = q.neq("status", "assigned");
      q = prev.handoff_at === null ? q.is("handoff_at", null) : q.eq("handoff_at", prev.handoff_at);
      const { data, error } = await q.select("id");
      if (error) break;
      if (Array.isArray(data) && data.length > 0) return plan;
      if (input.excludeAssigned && prev.status === "assigned") return plan; // atendente já assumiu: nada a gravar
      // 0 linhas: outro turno gravou entre a leitura e a gravação ⇒ relê e replaneja
    } catch {
      break;
    }
  }
  try {
    let q = client
      .from("property_chat_conversations")
      .update(update(plan))
      .eq("id", input.conversationId);
    if (input.excludeAssigned) q = q.neq("status", "assigned");
    await q;
  } catch {
    /* gravação simples falhou: o push ainda sai */
  }
  return { ...plan, push: true };
}
