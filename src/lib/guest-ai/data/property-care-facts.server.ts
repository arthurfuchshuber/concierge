/**
 * M7.5.36 (25/12/2026) — dois fatos INTERNOS do imóvel que orientam a investigação da IA (ex.: falta de um serviço
 * logo depois de uma limpeza, sem outra estadia no meio): o dia da última limpeza concluída (com tipo) e se há OUTRA reserva
 * confirmada depois dela. Somente leitura, projeções fechadas, sem dado de outro hóspede (só um sim/não).
 * Leitura que falha ou chega ao teto ⇒ `unavailable`: a IA nunca lê isso como "não houve". Os fatos orientam o
 * raciocínio; não são contados ao hóspede e não provam a causa sozinhos (parecer do GPT, 25/12/2026).
 */
import { assertIssued } from "@/lib/guest-ai/trust";
import { localDate } from "@/lib/guest-ai/calendar-occupancy";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { getGuestAiDb, type GuestAiDb } from "./client.server";

export type PropertyCareFacts =
  | { status: "unavailable" }
  | { status: "ok"; lastCleaningDay: string | null; otherConfirmedReservationAfter: boolean | null };

/** Chegar a este número de reservas já prova "houve outra estadia"; a leitura não precisa de mais. */
export const CARE_FACTS_STAY_PROBE_LIMIT = 2;

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function fetchPropertyCareFacts(
  turn: ValidatedTurn,
  deps: { db?: GuestAiDb; nowIso: string; timezone: string | null },
): Promise<PropertyCareFacts | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  // sem reserva da estadia ou sem fuso provado, o "dia" seria palpite: sem fato
  if (!turn.reservationId) return null;
  const today = localDate(deps.nowIso, deps.timezone);
  if (!today) return null;
  try {
    const db = deps.db ?? (await getGuestAiDb());
    // Limpeza = registro de checkout com `concluded_at` E `cleaning_type` preenchidos. A baixa de saída (`done_at`) NÃO é
    // limpeza, e "Limpeza não será realizada" grava `concluded_at` sem tipo (parecer do GPT, PR 737).
    const clean = await db
      .from("guest_arrival_status")
      .select("concluded_at, reservation_id")
      .eq("property_id", turn.propertyId)
      .eq("kind", "checkout")
      .not("cleaning_type", "is", null)
      .lte("concluded_at", deps.nowIso)
      .order("concluded_at", { ascending: false })
      .limit(1);
    if (clean.error || !Array.isArray(clean.data)) return { status: "unavailable" };
    const last = clean.data[0] as { concluded_at?: unknown; reservation_id?: unknown } | undefined;
    if (!last || typeof last.concluded_at !== "string") return { status: "ok", lastCleaningDay: null, otherConfirmedReservationAfter: null };
    const day = localDate(last.concluded_at, deps.timezone);
    if (!isDay(day)) return { status: "ok", lastCleaningDay: null, otherConfirmedReservationAfter: null };
    // Outra reserva confirmada depois: termina depois do dia da limpeza e já começou; fora a atual e a que gerou a limpeza.
    let q = db
      .from("property_reservations")
      .select("id")
      .eq("property_id", turn.propertyId)
      .eq("status", "confirmed")
      .neq("id", turn.reservationId)
      .gt("checkout_date", day)
      .lte("checkin_date", today);
    if (typeof last.reservation_id === "string" && last.reservation_id) q = q.neq("id", last.reservation_id);
    const stays = await q.limit(CARE_FACTS_STAY_PROBE_LIMIT);
    if (stays.error || !Array.isArray(stays.data)) return { status: "unavailable" };
    return { status: "ok", lastCleaningDay: day, otherConfirmedReservationAfter: stays.data.length > 0 };
  } catch {
    /* silent — leitura de contexto: falha vira "indisponível", nunca derruba o turno */
    return { status: "unavailable" };
  }
}
