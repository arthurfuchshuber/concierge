/**
 * MANUTENÇÃO ADIÁVEL (01/12/2026, pedido do titular; roteiro: nível (c) dos incidentes). Política PURA.
 *
 * Quando o hóspede relata um detalhe menor que não impede o uso (lâmpada secundária, torneira pingando, detalhe
 * estético), a IA pergunta com tato se incomoda e se ele prefere ajuste durante o dia ou depois do checkout, sem
 * mandar ninguém. Para o defeito não cair no esquecimento (o hóspede pode nem responder), os bastidores registram NA
 * HORA uma pendência de prioridade BAIXA no imóvel, presa ao checkout desta reserva e visível no checklist da limpeza
 * ("verificar no próximo checkout"). Nunca aciona prestador, nunca avisa a equipe com urgência, nunca fala com o
 * hóspede.
 *
 * M7.5.107 (29/12/2026): vale também para quem conta o defeito ao sair. Limpeza daquela saída ainda aberta ⇒ a pendência
 * entra nela; já concluída ⇒ pendência de hoje (`afterCleaning`), sem reabrir a limpeza nem esperar a próxima saída.
 * O modelo só DECLARA o sinal (`deferredMaintenance`); esta política decide e a escrita é do executor.
 */
import type { DeferredMaintenanceSignal, HandoffUrgency } from "@/lib/guest-ai/orchestrator/contracts";
import type { StayPhase } from "@/lib/guest-ai/types";
import type { OpsReservationState } from "./contracts";
import { sentenceContaining } from "./lexical";
import type { OpsHistoryEntry } from "./policy";

/** Prefixo fixo do título: identifica a pendência da IA (dedupe por reserva) sem coluna nova. */
export const DEFERRED_MAINTENANCE_TITLE_PREFIX = "Verificar no próximo checkout: ";
/** Pendência de quem contou na saída, com a limpeza daquela saída já concluída (M7.5.107). */
export const DEFERRED_MAINTENANCE_NOW_PREFIX = "Verificar no imóvel: ";
/** Teto de pendências da IA por reserva (protege contra repetição do modelo). */
export const DEFERRED_MAINTENANCE_MAX_PER_RESERVATION = 5;

export const DEFERRED_MAINTENANCE_REFUSALS = [
  "not_in_stay",
  "no_reservation",
  "reservation_not_active",
  "no_checkout_date",
  "urgent_handoff",
  "evidence_not_guest",
  "evidence_not_current",
  "quote_not_in_message",
  "item_unsafe",
] as const;
export type DeferredMaintenanceRefusal = (typeof DEFERRED_MAINTENANCE_REFUSALS)[number];

export interface DeferredMaintenanceTask {
  reservationId: string;
  /** Data do checkout desta reserva: o card de limpeza em que a pendência aparece. */
  dueDate: string;
  title: string;
  description: string;
  /** Só para quem já saiu: a pendência que vale no lugar desta se a limpeza daquela saída já foi concluída. */
  afterCleaning?: { dueDate: string | null; title: string; description: string };
}

export type DeferredMaintenanceEvaluation =
  | { ok: true; task: DeferredMaintenanceTask }
  | { ok: false; code: DeferredMaintenanceRefusal };

export interface DeferredMaintenanceInput {
  signal: DeferredMaintenanceSignal;
  /** Urgência do encaminhamento da MESMA decisão: `high` é incidente grave, nunca adiável. */
  handoffUrgency: HandoffUrgency | null;
  phase: StayPhase;
  /** Hoje no fuso do imóvel (YYYY-MM-DD): o prazo da pendência quando a limpeza da saída já acabou. */
  today?: string | null;
  reservation: OpsReservationState | null;
  history: readonly OpsHistoryEntry[];
}

/** Item que parece credencial ou código (4+ dígitos, senha, PIN, Wi-Fi) nunca vai para a pendência. */
const UNSAFE_ITEM = /\d{4,}|\b(senha|c[oó]digo|pin|wi-?fi|password)\b/i;

function currentGuestBatch(history: readonly OpsHistoryEntry[]): OpsHistoryEntry[] {
  const out: OpsHistoryEntry[] = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const e = history[i]!;
    if (e.speaker !== "guest") break;
    out.unshift(e);
  }
  return out;
}

export function evaluateDeferredMaintenance(input: DeferredMaintenanceInput): DeferredMaintenanceEvaluation {
  const fail = (code: DeferredMaintenanceRefusal): DeferredMaintenanceEvaluation => ({ ok: false, code });
  const left = input.phase === "post_checkout";
  if (input.phase !== "in_stay" && !left) return fail("not_in_stay");
  const r = input.reservation;
  if (!r) return fail("no_reservation");
  const st = (r.status ?? "").toLowerCase();
  if (!st || st.includes("cancel") || st.includes("no_show") || st.includes("noshow")) return fail("reservation_not_active");
  if (!r.checkoutDate) return fail("no_checkout_date");
  if (input.handoffUrgency === "high") return fail("urgent_handoff");
  const item = input.signal.item.replace(/\s+/g, " ").trim();
  if (!item || UNSAFE_ITEM.test(item)) return fail("item_unsafe");

  const byRef = new Map(input.history.map((e) => [e.ref, e]));
  const cited = input.signal.evidence.map((ref) => byRef.get(ref));
  if (cited.length === 0 || cited.some((e) => !e || e.speaker !== "guest")) return fail("evidence_not_guest");
  const batch = new Set(currentGuestBatch(input.history).map((e) => e.ref));
  const current = (cited as OpsHistoryEntry[]).filter((e) => batch.has(e.ref));
  if (current.length === 0) return fail("evidence_not_current");
  if (!current.some((e) => sentenceContaining(e.text, input.signal.quote) !== null)) return fail("quote_not_in_message");

  const label = item.charAt(0).toUpperCase() + item.slice(1);
  return {
    ok: true,
    task: {
      reservationId: r.id,
      dueDate: r.checkoutDate,
      title: `${DEFERRED_MAINTENANCE_TITLE_PREFIX}${label}`.slice(0, 200),
      description:
        "Detalhe menor relatado pelo hóspede durante a estadia e registrado pela IA de atendimento, sem acionar " +
        "prestador. Verificar na limpeza do checkout; se o hóspede pediu ajuste durante a estadia, a equipe recebe o " +
        "encaminhamento à parte.",
      ...(left
        ? {
            afterCleaning: {
              dueDate: input.today ?? null,
              title: `${DEFERRED_MAINTENANCE_NOW_PREFIX}${label}`.slice(0, 200),
              description:
                "Detalhe menor relatado pelo hóspede na saída e registrado pela IA de atendimento, sem acionar prestador. " +
                "A limpeza dessa saída já estava concluída quando ele avisou.",
            },
          }
        : {}),
    },
  };
}
