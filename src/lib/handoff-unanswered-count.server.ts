/**
 * PEDIDO À EQUIPE SEM RETORNO (M7.5.27, etapas 2 e 3): conta e avisa a equipe.
 *
 * O vigia considera respondida a conversa cuja última fala é da IA, mesmo quando ela só disse que a equipe retornaria.
 * Aqui, com os mesmos prazos do vigia (`planWatchdog`), fica um evento por encaminhamento e por prazo vencido. Desde a
 * etapa 3 (decisão do titular, 30/12/2026), quando o pedido está provado (`handoff_requested`) a equipe recebe o aviso,
 * a qualquer hora. Só quem acabou de gravar o evento avisa; sem prova (`turn_missing`) só conta. Não muda a conversa nem
 * fala com o hóspede.
 *
 * A prova é o turno da própria última fala: a última mensagem visível é da IA, o turno da mensagem do hóspede que ela
 * respondeu pediu a equipe e nenhuma decisão humana foi tomada depois dele. Isso prova o pedido, não o que a IA prometeu
 * ao hóspede. Sem turno, conta à parte (`turn_missing`); vale o primeiro registro, mesmo que o turno apareça depois.
 * Leitura com falha não conta: só vai ao log. O evento guarda ids e situações, nunca texto. Nunca lança.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventIdOf, tryClaimSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import type { WatchdogAction, WatchdogRow } from "@/lib/handoff-watchdog.server";

export const HANDOFF_UNANSWERED_EVENT = "guest_ai.handoff_unanswered";

export type UnansweredOutcome = "handoff_requested" | "turn_missing";

export interface ReplyTurn {
  id: string;
  created_at: string;
  handoff_needed: boolean | null;
  suggested_text: string | null;
}

/** Decisão PURA sobre a última fala da IA. `null` = foi resposta de verdade, ou uma pessoa já decidiu. */
export function classifyLastReply(
  turn: ReplyTurn | null,
  humanDecided: boolean,
): UnansweredOutcome | null {
  if (!turn) return "turn_missing";
  return turn.handoff_needed === true && !humanDecided ? "handoff_requested" : null;
}

/** O mesmo encaminhamento, no mesmo prazo, dá sempre o mesmo evento, qualquer que seja a situação: nunca conta duas vezes. */
export const unansweredEventId = (
  row: Pick<WatchdogRow, "id" | "handoff_at">,
  stage: WatchdogAction["stage"],
): string =>
  eventIdOf(HANDOFF_UNANSWERED_EVENT, `${row.id}:${Date.parse(String(row.handoff_at))}:${stage}`);

export type UnansweredNotify = (p: {
  propertyId: string;
  conversationId: string;
  guestName: string | null;
  reason: string;
  urgency: string;
}) => Promise<void>;

type Row = Record<string, unknown>;

export async function countUnansweredHandoffs(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  due: ReadonlyArray<{ row: WatchdogRow; stage: WatchdogAction["stage"] }>,
  nowMs: number,
  notify: UnansweredNotify,
  record: (e: SystemEventInput & { id: string }) => Promise<"inserted" | "exists" | "failed"> = (e) =>
    tryClaimSystemEvent(db as SupabaseClient, e),
): Promise<void> {
  let failed = 0;
  let unsent = 0;
  const read = async (q: PromiseLike<{ data: unknown; error?: unknown }>): Promise<Row[]> => {
    const { data, error } = await q;
    if (error || !Array.isArray(data)) throw new Error("read_failed");
    return data as Row[];
  };
  for (const { row, stage } of due) {
    try {
      const id = unansweredEventId(row, stage);
      const known = await read(db.from("ai_system_events").select("id").eq("id", id).limit(1));
      if (known.length > 0) continue;

      const messages = (cols: string) =>
        db
          .from("property_chat_messages")
          .select(cols)
          .eq("conversation_id", row.id)
          .eq("is_internal_note", false);
      const [last] = await read(
        messages("id, sender_type, content, created_at")
          .order("created_at", { ascending: false })
          .limit(1),
      );
      // pessoa da equipe ou mensagem automática do sistema: segue valendo o que o vigia já faz
      if (!last || last["sender_type"] !== "ai") continue;
      const [guest] = await read(
        messages("id")
          .eq("role", "user")
          .lte("created_at", last["created_at"])
          .order("created_at", { ascending: false })
          .limit(1),
      );
      const turns = guest
        ? await read(
            db
              .from("guest_ai_turns")
              .select("id, created_at, handoff_needed, suggested_text")
              .eq("trigger_message_id", guest["id"])
              .order("created_at", { ascending: false })
              .limit(1),
          )
        : [];
      const turn = (turns[0] as unknown as ReplyTurn | undefined) ?? null;
      const decided = turn?.handoff_needed
        ? await read(
            db
              .from("guest_ai_human_decisions")
              .select("id")
              .eq("conversation_id", row.id)
              .gte("decided_at", turn.created_at)
              .limit(1),
          )
        : [];
      const outcome = classifyLastReply(turn, decided.length > 0);
      if (!outcome) continue;
      // equipe já falou depois do pedido: houve retorno, mesmo que a IA tenha falado em seguida
      if (turn) {
        const team = await read(
          messages("id").eq("sender_type", "human").gte("created_at", turn.created_at).limit(1),
        );
        if (team.length > 0) continue;
      }

      const [property] = await read(
        db.from("properties").select("owner_id").eq("id", row.property_id).limit(1),
      );
      const saved = await record({
        id,
        tenantId: (property?.["owner_id"] as string | undefined) ?? null,
        actorType: "SYSTEM",
        eventType: HANDOFF_UNANSWERED_EVENT,
        eventCategory: "CONVERSATION",
        entityType: "property_chat_message",
        entityId: String(last["id"]),
        source: "guest_ai",
        severity: "info",
        conversationId: row.id,
        propertyId: row.property_id,
        correlationId: turn?.id ?? null,
        metadata: {
          stage,
          outcome,
          handoff_at: row.handoff_at,
          waited_min: Math.floor((nowMs - Date.parse(String(row.handoff_at))) / 60_000),
          // a fala é, palavra por palavra, a que o turno escreveu
          own_turn_text: turn ? turn.suggested_text === last["content"] : null,
          contract_version: 1,
        },
      });
      if (saved === "failed") failed++;
      if (saved !== "inserted" || outcome !== "handoff_requested") continue;
      const wait = stage === "remind" ? "há mais de 10 min" : "há mais de 30 min (escalonamento)";
      try {
        await notify({
          propertyId: row.property_id,
          conversationId: row.id,
          guestName: row.guest_name,
          reason: `Pedido à equipe sem retorno ${wait}. ${row.handoff_reason ?? ""}`.trim(),
          urgency: "high",
        });
      } catch {
        unsent++;
      }
    } catch {
      failed++;
    }
  }
  if (failed > 0)
    console.error("[handoff-watchdog] contagem de pedido à equipe sem retorno incompleta", failed);
  if (unsent > 0) console.error("[handoff-watchdog] aviso de pedido sem retorno falhou", unsent);
}
