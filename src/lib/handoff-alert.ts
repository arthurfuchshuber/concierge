/**
 * Um alerta por problema aberto (M7.1 Guest F3, 15/12/2026).
 *
 * Medição de 01–15/12: a IA continuou conduzindo a conversa depois de chamar a equipe (correto), mas cada novo
 * turno sobre o MESMO problema disparava outro push urgente (chuveiro com fio derretido: 4 alertas em 2 minutos).
 *
 * Regra:
 * - Chamado aberto = conversa em `needs_human` com `handoff_at` há até `OPEN_HANDOFF_WINDOW_MS`.
 * - Mesmo problema (motivo parecido com um dos problemas em aberto) ⇒ sem push; push só quando a urgência SOBE.
 * - O motivo SOMA (M7.5.87): a semelhança decide o push, nunca apaga texto. Só sai o item já contido em outro, e depois
 *   da janela o chamado que segue aberto leva junto o que já esperava resposta.
 * - Problema diferente (parecer GPT, PR #427) ⇒ push sempre, mesmo com urgência menor, e o motivo passa a listar os
 *   dois problemas (nenhum problema anterior some do chamado).
 * - Urgência de chamado aberto nunca é rebaixada; `handoff_at` do chamado original é mantido.
 * - Na dúvida (leitura falhou, motivo vazio/genérico, horário ilegível) ⇒ chamado novo / problema diferente: avisa.
 * - Turnos simultâneos: a gravação é condicionada ao estado COMPLETO lido (status, handoff_at, handoff_urgency,
 *   handoff_reason); se outro turno gravou antes, relê e replaneja, para não sair push duplicado nem motivo perdido.
 *
 * Não reduz autonomia: a IA segue respondendo o hóspede normalmente; muda só o número de alertas à equipe.
 */

/** Janela em que um novo encaminhamento pode ser tratado como o mesmo chamado em aberto. */
export const OPEN_HANDOFF_WINDOW_MS = 30 * 60 * 1000;
/** Separador entre problemas em aberto no motivo do chamado. */
export const OPEN_PROBLEM_SEPARATOR = " • Também em aberto: ";
/** Tamanho máximo do motivo acumulado (acima dele os itens são encurtados; nenhum sai). */
export const MAX_HANDOFF_REASON_CHARS = 4000;
/** Começo do item de um cartão com botões: quem o resolve é o toque, ou a desistência do hóspede. */
const DECISION_ITEM = "Decisão pendente";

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
  /**
   * Só em `applyHandoffAlert` (M7.5.7.2 A3, aditivo): o que a gravação fez de fato. `gravado` = linha atualizada;
   * `assumido_sem_gravar` = conversa já assumida (`excludeAssigned`); falhas = não comprovado.
   */
  persistence?: "gravado" | "assumido_sem_gravar" | "gravacao_falhou" | "nao_confirmado" | "disputa_esgotada";
  /** Só com `gravado` depois de leitura: o estado que a gravação substituiu (M7.5.17, etapa C). */
  previous?: OpenHandoffState;
}

/* ─────────── identidade do problema pelo motivo ─────────── */

// Palavras que aparecem em qualquer chamado e não dizem QUAL é o problema.
const GENERIC = new Set(
  (
    "hospede hospedes equipe favor imovel verificar relatou relata informou informa necessario como deseja desejam " +
    "conduzir atendimento para esta estao pode podem quarto sala agora acabou chegar chegou sobre mesmo mesma muito " +
    "forte orientado orientada pergunta perguntou precisa precisamos realizar retornar aguarda aguardando confirmar " +
    "confirmou ainda hoje amanha local residencia apartamento casa dados com sem que nao manutencao envio " +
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
 * Mesmo problema? Pelo menos DUAS palavras específicas em comum e sobreposição ≥ 25% do menor motivo. Uma palavra
 * só costuma ser o equipamento ("chuveiro"), e o mesmo equipamento pode ter falhas diferentes (fio derretido ×
 * sem aquecimento): nesse caso é outro problema e a equipe é avisada. Motivo vazio ou só genérico nunca é "o mesmo".
 */
export function isSameProblem(a: string | null | undefined, b: string | null | undefined): boolean {
  const A = problemWords(a);
  const B = problemWords(b);
  if (A.size === 0 || B.size === 0) return false;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter >= 2 && inter / Math.min(A.size, B.size) >= 0.25;
}

export function splitOpenProblems(reason: string | null | undefined): string[] {
  return (reason ?? "")
    .split(OPEN_PROBLEM_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);
}

const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Itens do mais recente ao mais antigo, sem o que outro já diz por inteiro; o cartão, que tem botões, vai por último. */
function joinOpenProblems(list: readonly string[]): string {
  const kept: string[] = [];
  for (const item of list) {
    if (kept.some((k) => flat(k).includes(flat(item)))) continue;
    for (let i = kept.length - 1; i >= 0; i--) if (flat(item).includes(flat(kept[i]!))) kept.splice(i, 1);
    kept.push(item);
  }
  const isCard = (s: string) => s.startsWith(DECISION_ITEM);
  const out = [...kept.filter((s) => !isCard(s)), ...kept.filter(isCard)];
  const whole = out.join(OPEN_PROBLEM_SEPARATOR);
  if (whole.length <= MAX_HANDOFF_REASON_CHARS) return whole;
  const each = Math.floor((MAX_HANDOFF_REASON_CHARS - OPEN_PROBLEM_SEPARATOR.length * (out.length - 1)) / out.length);
  return out.map((s) => (s.length > each ? `${s.slice(0, Math.max(each - 1, 1))}…` : s)).join(OPEN_PROBLEM_SEPARATOR);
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
  const added = splitOpenProblems(reasonNow);
  const waiting = prev?.status === "needs_human" ? splitOpenProblems(prev.handoff_reason) : [];
  if (!open) {
    return {
      push: true,
      urgency: next,
      handoffAt: nowIso,
      reason: joinOpenProblems([...added, ...waiting]),
      sameOpenHandoff: false,
      sameProblem: false,
    };
  }
  const sameProblem = added.length > 0 && added.every((a) => waiting.some((p) => isSameProblem(p, a)));
  const reason = joinOpenProblems([...added, ...waiting]);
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
  /** Registro de falha de persistência (padrão: console.error). */
  log?: (msg: string) => void;
}

export const MAX_HANDOFF_CAS_ATTEMPTS = 3;

/**
 * Grava o chamado (status `needs_human`) segundo o plano e diz se a equipe deve receber push.
 *
 * Concorrência (parecer GPT, PR #427): a gravação é condicionada ao estado COMPLETO lido (status, handoff_at,
 * handoff_urgency, handoff_reason; `IS NULL` para nulos). Se outro turno gravou no meio, nenhuma linha casa: relê e
 * replaneja, até `MAX_HANDOFF_CAS_ATTEMPTS`. Esgotadas as tentativas, NÃO grava (preserva o estado do outro turno),
 * avisa a equipe e registra a falha.
 *
 * Leitura falhou: avisa a equipe e só abre chamado onde ainda não há um aberto (`status <> needs_human`), para não
 * sobrescrever um chamado aberto com base em estado desconhecido nem deixar a conversa fora da fila.
 */
export async function applyHandoffAlert(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  input: ApplyHandoffInput,
): Promise<HandoffAlertPlan> {
  const now = input.now ?? (() => Date.now());
  const log = input.log ?? ((m: string) => console.error(m));
  const update = (plan: HandoffAlertPlan) => ({
    ...(input.extra ?? {}),
    status: "needs_human",
    handoff_reason: plan.reason,
    handoff_urgency: plan.urgency,
    handoff_at: plan.handoffAt,
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base = (plan: HandoffAlertPlan): any => {
    let q = client
      .from("property_chat_conversations")
      .update(update(plan))
      .eq("id", input.conversationId);
    if (input.excludeAssigned) q = q.neq("status", "assigned");
    return q;
  };
  for (let attempt = 0; attempt < MAX_HANDOFF_CAS_ATTEMPTS; attempt++) {
    const prev = await readOpenHandoff(client, input.conversationId);
    const plan = planHandoffAlert(prev, input.reason, input.urgency, now());
    if (!prev) {
      let outcome: string;
      let persistence: HandoffAlertPlan["persistence"] = "gravacao_falhou";
      try {
        const { data, error } = await base(plan).neq("status", "needs_human").select("id");
        outcome = error
          ? `gravação falhou: ${String(error.message ?? error)}; a conversa pode estar fora da fila`
          : Array.isArray(data) && data.length > 0
            ? "chamado aberto"
            : "nenhuma linha atualizada (chamado já aberto, conversa assumida ou inexistente); chamado não confirmado";
        persistence = error ? "gravacao_falhou" : Array.isArray(data) && data.length > 0 ? "gravado" : "nao_confirmado";
      } catch (e) {
        outcome = `gravação falhou: ${String(e)}; a conversa pode estar fora da fila`;
      }
      log(
        `[handoff-alert] leitura do chamado falhou (${input.conversationId}); alerta enviado; ${outcome}`,
      );
      return { ...plan, push: true, persistence };
    }
    if (input.excludeAssigned && prev.status === "assigned") return { ...plan, persistence: "assumido_sem_gravar" }; // atendente já assumiu: nada a gravar
    try {
      let q = base(plan);
      for (const col of ["status", "handoff_at", "handoff_urgency", "handoff_reason"] as const) {
        const v = prev[col] ?? null;
        q = v === null ? q.is(col, null) : q.eq(col, v);
      }
      const { data, error } = await q.select("id");
      if (error) {
        log(
          `[handoff-alert] gravação do chamado falhou (${input.conversationId}): ${String(error.message ?? error)}`,
        );
        return { ...plan, push: true, persistence: "gravacao_falhou" };
      }
      if (Array.isArray(data) && data.length > 0) return { ...plan, persistence: "gravado", previous: prev };
      // 0 linhas: outro turno gravou entre a leitura e a gravação ⇒ relê e replaneja
    } catch (e) {
      log(`[handoff-alert] gravação do chamado falhou (${input.conversationId}): ${String(e)}`);
      return { ...plan, push: true, persistence: "gravacao_falhou" };
    }
  }
  log(
    `[handoff-alert] ${MAX_HANDOFF_CAS_ATTEMPTS} disputas seguidas no chamado (${input.conversationId}); estado preservado, alerta enviado`,
  );
  const prev = await readOpenHandoff(client, input.conversationId);
  return { ...planHandoffAlert(prev, input.reason, input.urgency, now()), push: true, persistence: "disputa_esgotada" };
}

/**
 * O cartão com botões acabou (toque da equipe ou desistência do hóspede): sai SÓ o item dele (M7.5.87). Sem mais nada
 * esperando, a conversa volta à IA; com outro item, ela fica com a equipe e o motivo passa a dizer só o que falta.
 * Gravação condicionada ao estado lido: motivo que entrou no meio do caminho é relido, nunca apagado. Nunca lança.
 */
export async function settleDecisionItem(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  conversationId: string,
  extra: Record<string, unknown> = {},
): Promise<"released" | "still_waiting" | "not_queued" | "failed"> {
  try {
    for (let attempt = 0; attempt < MAX_HANDOFF_CAS_ATTEMPTS; attempt++) {
      const prev = await readOpenHandoff(client, conversationId);
      if (!prev) return "failed";
      if (prev.status !== "needs_human") return "not_queued";
      const items = splitOpenProblems(prev.handoff_reason);
      const left = items.filter((s) => !s.startsWith(DECISION_ITEM));
      if (left.length > 0 && left.length === items.length) return "still_waiting";
      const patch = left.length > 0 ? { handoff_reason: left.join(OPEN_PROBLEM_SEPARATOR) } : { status: "ai", handoff_reason: null, handoff_urgency: null, ...extra };
      let q = client.from("property_chat_conversations").update(patch).eq("id", conversationId);
      for (const col of ["status", "handoff_at", "handoff_urgency", "handoff_reason"] as const) {
        const v = prev[col] ?? null;
        q = v === null ? q.is(col, null) : q.eq(col, v);
      }
      const { data, error } = await q.select("id");
      if (error) return "failed";
      if (Array.isArray(data) && data.length > 0) return left.length > 0 ? "still_waiting" : "released";
    }
    return "failed";
  } catch {
    return "failed";
  }
}
