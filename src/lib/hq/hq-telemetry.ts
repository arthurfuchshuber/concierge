/**
 * WORLD HQ · FASE HQ-1 (12/12/2026) — núcleo PURO da telemetria viva da Central de Comando (`/admin/hq`).
 *
 * Nada aqui lê banco, rede ou relógio: o servidor (`hq-telemetry.functions.ts`) monta a fotografia inicial e o
 * hook (`use-hq-telemetry.ts`) aplica por cima os eventos do tempo real com `applyHqEvent`. Os dois caminhos
 * passam pelas MESMAS regras de pertença (`openCleaning`, `completedToday`, `credentialsReleased`,
 * `pendingDecision`), então a contagem ao vivo e a releitura nunca divergem.
 *
 * Os contadores são CONJUNTOS de ids (não somas): o evento do tempo real só traz a linha nova (`old` só tem a
 * chave, sem REPLICA IDENTITY FULL), então reaplicar o mesmo evento, ou recebê-lo depois da fotografia, não
 * conta duas vezes.
 *
 * SEGREDOS: o estado só guarda campos de uma lista fechada. Senhas, códigos de porta e Wi-Fi nunca entram (o Cofre
 * mostra só CONTAGENS e datas); o texto da última mensagem do hóspede passa por `redactSecrets` e é cortado.
 */

export const HQ_WINDOW_MS = 15 * 60_000;
export const HQ_RELEASE_WINDOW_MS = 24 * 60 * 60_000;
export const HQ_MESSAGE_MAX_CHARS = 140;
export const HQ_TIME_ZONE = "America/Sao_Paulo";

export type HqConciergeStatus = "idle" | "processing" | "replied";
export type HqChannel = "airbnb" | "whatsapp" | "web";
export type HqVaultStatus = "vigilant" | "releasing";

export interface HqNextRelease {
  /** Dia do check-in (AAAA-MM-DD, horário de Brasília). */
  date: string;
  /** Hora prevista (HH:MM) quando houver. */
  time: string | null;
  propertyTitle: string | null;
}

export interface HqPendingDecision {
  id: string;
  topic: string;
  conversationId: string | null;
  createdAt: string;
}

export interface HqTelemetryState {
  concierge: {
    status: HqConciergeStatus;
    lastMessage: string | null;
    activeChannel: HqChannel;
    propertyTitle: string | null;
    conversationId: string | null;
    /** Quando chegou a última mensagem do hóspede (ISO). */
    lastGuestAt: string | null;
  };
  vaultD9: {
    status: HqVaultStatus;
    credentialsUnlockedToday: number;
    nextScheduledRelease: HqNextRelease | null;
  };
  dispatchOperations: {
    cleaningsInProgress: number;
    completedToday: number;
  };
  governance: {
    hasPendingDecision: boolean;
    pendingCount: number;
    lastDecisionTopic: string | null;
    /** Conversa da decisão pendente mais recente: atalho direto para ela. */
    lastDecisionConversationId: string | null;
  };
  /** Índices que sustentam os contadores (ids → dado mínimo). */
  index: {
    openCleanings: string[];
    completedToday: string[];
    /** id do card de check-in → quando as senhas foram liberadas. */
    released: Record<string, string>;
    pending: Record<string, HqPendingDecision>;
  };
}

/** Fotografia que o servidor devolve (já sem segredos e com o texto mascarado). */
export interface HqSnapshot {
  generatedAt: string;
  lastGuestMessage: {
    conversationId: string;
    channel: string | null;
    content: string;
    createdAt: string;
    propertyTitle: string | null;
    repliedAt: string | null;
  } | null;
  openCleaningIds: string[];
  completedTodayIds: string[];
  released: Array<{ id: string; releasedAt: string }>;
  nextScheduledRelease: HqNextRelease | null;
  pendingDecisions: HqPendingDecision[];
}

export type HqRealtimeEvent = {
  table: string;
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
};

/** Rótulo curto do pedido de exceção (mesmos nomes do cartão de decisão do Atendimento). */
export const HQ_DECISION_TOPIC: Record<string, string> = {
  late_checkout: "Late check-out",
  early_checkin: "Entrada antecipada",
  operational_concession: "Concessão",
  general_decision: "Decisão",
  guest_substitution: "Troca de hóspede",
  cancellation_exception: "Exceção de cancelamento",
  commercial_exception: "Exceção comercial",
  fact_confirmation: "Confirmar detalhe",
};

export function decisionTopic(kind: unknown): string {
  return (typeof kind === "string" && HQ_DECISION_TOPIC[kind]) || "Decisão";
}

export function normalizeChannel(raw: unknown): HqChannel {
  return raw === "airbnb" || raw === "whatsapp" ? raw : "web";
}

/** Dia (AAAA-MM-DD) no fuso de Brasília. */
export function spDayKey(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: HQ_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

/**
 * Esconde o que pode ser credencial num texto livre: tudo depois de "senha", "código", "wifi", "pin", "password",
 * "token" etc. e qualquer sequência de 4+ dígitos (código de porta, PIN, telefone). Corta em
 * `HQ_MESSAGE_MAX_CHARS` com reticências.
 */
export function redactSecrets(text: string): string {
  let out = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  out = out.replace(
    /\b(senhas?|passwords?|contrase[ñn]as?|c[óo]digos?|codes?|pins?|wi-?fi|tokens?|chaves?|keys?)(\s*(?:d[aoe]s?|of|del?|é|e|is|:|=|-)?\s*)(?:(?:d[aoe]s?|of|del?|porta|door|port[oã]o|gate|rede|network|wi-?fi|acesso|access|é|is|:|=|-)\s*)*([^\s,.;!?]+)/giu,
    (_m, word: string, sep: string) => `${word}${sep.trimEnd()} •••`,
  );
  out = out.replace(/\d[\d\s.-]{2,}\d/g, (m) => (m.replace(/\D/g, "").length >= 4 ? "•••" : m));
  if (out.length > HQ_MESSAGE_MAX_CHARS)
    out = `${out.slice(0, HQ_MESSAGE_MAX_CHARS - 1).trimEnd()}…`;
  return out;
}

// ── Regras de pertença (iguais no servidor e no tempo real) ─────────────────────────────────────────────

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** Card de check-out com saída confirmada e limpeza ainda não finalizada = limpeza em andamento. */
export function isOpenCleaning(row: Row): boolean {
  return row.kind === "checkout" && row.status === "done" && !str(row.concluded_at);
}

/** Card de check-out cuja limpeza foi finalizada hoje (Brasília). */
export function isCompletedToday(row: Row, nowMs: number): boolean {
  const at = str(row.concluded_at);
  return row.kind === "checkout" && !!at && spDayKey(Date.parse(at)) === spDayKey(nowMs);
}

/** Card de check-in com as senhas liberadas nas últimas 24 h (devolve quando). */
export function credentialsReleasedAt(row: Row, nowMs: number): string | null {
  const at = str(row.credentials_released_at);
  if (row.kind !== "checkin" || !at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) && nowMs - t <= HQ_RELEASE_WINDOW_MS && t <= nowMs + 60_000 ? at : null;
}

export function isPendingDecision(row: Row): boolean {
  return row.status === "pending";
}

// ── Composição ───────────────────────────────────────────────────────────────────────────────────────

export function emptyHqTelemetry(): HqTelemetryState {
  return derive(
    {
      concierge: {
        status: "idle",
        lastMessage: null,
        activeChannel: "web",
        propertyTitle: null,
        conversationId: null,
        lastGuestAt: null,
      },
      vaultD9: { status: "vigilant", credentialsUnlockedToday: 0, nextScheduledRelease: null },
      dispatchOperations: { cleaningsInProgress: 0, completedToday: 0 },
      governance: {
        hasPendingDecision: false,
        pendingCount: 0,
        lastDecisionTopic: null,
        lastDecisionConversationId: null,
      },
      index: { openCleanings: [], completedToday: [], released: {}, pending: {} },
    },
    0,
  );
}

/** Recalcula contadores e estados que dependem do relógio (janela de 15 min, liberações de 24 h, dia). */
export function derive(state: HqTelemetryState, nowMs: number): HqTelemetryState {
  const released: Record<string, string> = {};
  let releasingNow = false;
  for (const [id, at] of Object.entries(state.index.released)) {
    const t = Date.parse(at);
    if (nowMs && nowMs - t > HQ_RELEASE_WINDOW_MS) continue;
    released[id] = at;
    if (nowMs && nowMs - t <= HQ_WINDOW_MS) releasingNow = true;
  }
  const pending = Object.values(state.index.pending).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const latest = pending[0] ?? null;

  let concierge = state.concierge;
  const lastAt = concierge.lastGuestAt ? Date.parse(concierge.lastGuestAt) : NaN;
  if (
    nowMs &&
    concierge.status !== "idle" &&
    (!Number.isFinite(lastAt) || nowMs - lastAt > HQ_WINDOW_MS)
  ) {
    concierge = { ...concierge, status: "idle" };
  }

  return {
    ...state,
    concierge,
    vaultD9: {
      ...state.vaultD9,
      status: releasingNow ? "releasing" : "vigilant",
      credentialsUnlockedToday: Object.keys(released).length,
    },
    dispatchOperations: {
      cleaningsInProgress: state.index.openCleanings.length,
      completedToday: state.index.completedToday.length,
    },
    governance: {
      hasPendingDecision: pending.length > 0,
      pendingCount: pending.length,
      lastDecisionTopic: latest?.topic ?? null,
      lastDecisionConversationId: latest?.conversationId ?? null,
    },
    index: { ...state.index, released },
  };
}

export function composeFromSnapshot(snapshot: HqSnapshot, nowMs: number): HqTelemetryState {
  const base = emptyHqTelemetry();
  const m = snapshot.lastGuestMessage;
  const pending: Record<string, HqPendingDecision> = {};
  for (const d of snapshot.pendingDecisions) pending[d.id] = { ...d, topic: d.topic };
  const released: Record<string, string> = {};
  for (const r of snapshot.released) released[r.id] = r.releasedAt;
  return derive(
    {
      ...base,
      concierge: m
        ? {
            status: m.repliedAt ? "replied" : "processing",
            lastMessage: redactSecrets(m.content),
            activeChannel: normalizeChannel(m.channel),
            propertyTitle: m.propertyTitle,
            conversationId: m.conversationId,
            lastGuestAt: m.createdAt,
          }
        : base.concierge,
      vaultD9: { ...base.vaultD9, nextScheduledRelease: snapshot.nextScheduledRelease },
      index: {
        openCleanings: [...new Set(snapshot.openCleaningIds)],
        completedToday: [...new Set(snapshot.completedTodayIds)],
        released,
        pending,
      },
    },
    nowMs,
  );
}

const withId = (list: string[], id: string, keep: boolean) => {
  const has = list.includes(id);
  if (keep && !has) return [...list, id];
  if (!keep && has) return list.filter((x) => x !== id);
  return list;
};

/**
 * Aplica UM evento do tempo real. Só lê campos da lista fechada de cada tabela; o resto do payload é ignorado.
 * `titleForConversation` resolve o nome do imóvel quando a conversa já é conhecida (senão fica o anterior, e a
 * releitura do servidor completa).
 */
export function applyHqEvent(
  state: HqTelemetryState,
  event: HqRealtimeEvent,
  nowMs: number,
  titleForConversation?: (conversationId: string) => string | null,
): HqTelemetryState {
  const row: Row = event.eventType === "DELETE" ? (event.old ?? {}) : (event.new ?? {});
  const id = str(row.id);

  switch (event.table) {
    case "property_chat_messages": {
      if (event.eventType !== "INSERT" || row.is_internal_note === true) return state;
      const conversationId = str(row.conversation_id);
      const createdAt = str(row.created_at) ?? new Date(nowMs).toISOString();
      if (row.sender_type === "guest") {
        if (state.concierge.lastGuestAt && createdAt < state.concierge.lastGuestAt) return state;
        const sameConversation =
          conversationId && conversationId === state.concierge.conversationId;
        return derive(
          {
            ...state,
            concierge: {
              status: "processing",
              lastMessage: redactSecrets(typeof row.content === "string" ? row.content : ""),
              activeChannel: normalizeChannel(row.channel),
              propertyTitle:
                (conversationId && titleForConversation?.(conversationId)) ||
                (sameConversation ? state.concierge.propertyTitle : null),
              conversationId,
              lastGuestAt: createdAt,
            },
          },
          nowMs,
        );
      }
      if (
        (row.sender_type === "ai" || row.sender_type === "human") &&
        conversationId &&
        conversationId === state.concierge.conversationId &&
        state.concierge.status === "processing" &&
        (!state.concierge.lastGuestAt || createdAt >= state.concierge.lastGuestAt)
      ) {
        return derive({ ...state, concierge: { ...state.concierge, status: "replied" } }, nowMs);
      }
      return state;
    }

    case "guest_arrival_status": {
      if (!id) return state;
      const alive = event.eventType !== "DELETE";
      const releasedAt = alive ? credentialsReleasedAt(row, nowMs) : null;
      const released = { ...state.index.released };
      if (releasedAt) released[id] = releasedAt;
      else delete released[id];
      return derive(
        {
          ...state,
          index: {
            ...state.index,
            openCleanings: withId(state.index.openCleanings, id, alive && isOpenCleaning(row)),
            completedToday: withId(
              state.index.completedToday,
              id,
              alive && isCompletedToday(row, nowMs),
            ),
            released,
          },
        },
        nowMs,
      );
    }

    case "guest_ai_human_decisions": {
      if (!id) return state;
      const pending = { ...state.index.pending };
      if (event.eventType !== "DELETE" && isPendingDecision(row)) {
        pending[id] = {
          id,
          topic: decisionTopic(row.kind),
          conversationId: str(row.conversation_id),
          createdAt: str(row.created_at) ?? new Date(nowMs).toISOString(),
        };
      } else {
        delete pending[id];
      }
      return derive({ ...state, index: { ...state.index, pending } }, nowMs);
    }

    // `tasks` não tem contador próprio nesta fase: o evento só pede a releitura (feita pelo hook).
    default:
      return state;
  }
}
