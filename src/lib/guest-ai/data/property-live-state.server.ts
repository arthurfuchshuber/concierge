/** M7.5.54 — situação do imóvel, para a conversa do hóspede. A regra é a mesma do painel. */
import { assertIssued } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import type { PropertyLiveState } from "@/lib/property-live-state";
import { loadPropertyLiveStates } from "@/lib/property-live-state.server";
import { getGuestAiDb, type GuestAiDb } from "./client.server";

export async function fetchPropertyLiveState(
  turn: ValidatedTurn,
  deps: { db?: GuestAiDb; nowIso: string; timezone: string | null; entryDay: string },
): Promise<PropertyLiveState | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!turn.reservationId) return null;
  const item = { reservationId: turn.reservationId, propertyId: turn.propertyId, entryDay: deps.entryDay, timezone: deps.timezone };
  return (await loadPropertyLiveStates(deps.db ?? (await getGuestAiDb()), [item], deps.nowIso)).get(turn.reservationId) ?? null;
}
