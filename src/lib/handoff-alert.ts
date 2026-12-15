/**
 * Um alerta por problema aberto (M7.1 Guest F3, 15/12/2026).
 *
 * Medição de 01–15/12: a IA continuou conduzindo a conversa depois de chamar a equipe (correto), mas cada novo
 * turno sobre o MESMO problema disparava outro push urgente (chuveiro com fio derretido: 4 alertas em 2 minutos).
 * Regra: enquanto a conversa já está aguardando a equipe (`needs_human`) há pouco tempo, os turnos seguintes só
 * atualizam o motivo do chamado; o push só sai de novo quando a urgência SOBE. A urgência de um chamado aberto
 * nunca é rebaixada e o horário do chamado original é mantido (o tempo de espera da equipe não "zera").
 *
 * Não reduz autonomia: a IA segue respondendo o hóspede normalmente; muda só o número de alertas à equipe.
 */

/** Janela em que um novo encaminhamento é tratado como o mesmo chamado em aberto. */
export const OPEN_HANDOFF_WINDOW_MS = 30 * 60 * 1000;

const RANK: Record<string, number> = { low: 0, normal: 1, high: 2, urgent: 3 };
function rank(u: string | null | undefined): number {
  return u ? (RANK[u] ?? 1) : 1;
}

export interface OpenHandoffState {
  status: string | null;
  handoff_at: string | null;
  handoff_urgency: string | null;
}

export interface HandoffAlertPlan {
  /** Enviar push à equipe agora. */
  push: boolean;
  /** Urgência gravada no chamado. */
  urgency: string | null;
  /** Horário gravado em `handoff_at`. */
  handoffAt: string;
  /** `true` = mesmo chamado em aberto (só atualização). */
  sameOpenHandoff: boolean;
}

export function planHandoffAlert(
  prev: OpenHandoffState | null | undefined,
  nextUrgency: string | null | undefined,
  nowMs: number,
): HandoffAlertPlan {
  const nowIso = new Date(nowMs).toISOString();
  const next = nextUrgency ?? null;
  const at = prev?.handoff_at ? Date.parse(prev.handoff_at) : NaN;
  const open =
    prev?.status === "needs_human" &&
    Number.isFinite(at) &&
    nowMs - at >= 0 &&
    nowMs - at <= OPEN_HANDOFF_WINDOW_MS;
  if (!open) return { push: true, urgency: next, handoffAt: nowIso, sameOpenHandoff: false };
  const escalates = rank(next) > rank(prev!.handoff_urgency);
  return {
    push: escalates,
    urgency: escalates ? next : (prev!.handoff_urgency ?? next),
    handoffAt: prev!.handoff_at!,
    sameOpenHandoff: true,
  };
}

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
      .select("status, handoff_at, handoff_urgency")
      .eq("id", conversationId)
      .maybeSingle();
    if (error || !data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    return {
      status: typeof d.status === "string" ? d.status : null,
      handoff_at: typeof d.handoff_at === "string" ? d.handoff_at : null,
      handoff_urgency: typeof d.handoff_urgency === "string" ? d.handoff_urgency : null,
    };
  } catch {
    return null;
  }
}
