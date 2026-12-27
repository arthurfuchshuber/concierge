/**
 * Modalidade de cancelamento DA RESERVA do turno (playbook de cancelamento, 10/11/2026). Somente leitura, com a
 * projeção `RESERVATION_CANCELLATION_COLUMNS` (sem valores, contatos ou texto livre). Reserva de outro imóvel ou
 * inexistente ⇒ `null`. Erro de leitura lança (o builder trata como "desconhecido").
 */
import { assertIssued } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { loadPriorIncidents, type PriorIncidents } from "@/lib/guest-ai-incidents/property-history.server";
import { sanitizePlatformFacts } from "@/lib/reservation-dynamic-facts";
import { RESERVATION_CANCELLATION_COLUMNS, RESERVATION_CARD_COLUMNS, cols } from "./projections";

export interface CancellationTerms {
  category: string | null;
  isNonRefundable: boolean | null;
  nights: number | null;
  /** Melhor dado disponível de quando a reserva foi confirmada (chegada ao sistema). */
  bookedAt: string | null;
  /** Ocupação da reserva (16/11/2026: concordância de número). Opcional: `null`/ausente = não informada. */
  guests?: { adults: number; children: number; infants: number; pets?: number | null } | null;
  /** Dados da reserva para a IA (23/11/2026, titular: "absolutamente tudo precisa chegar"): canal, titular, idioma. */
  details?: {
    channel: string | null;
    holderName: string | null;
    language: string | null;
    nights: number | null;
    bookedAt: string | null;
    /** Todos os demais campos da reserva (Channex + Airbnb), já classificados na importação. */
    platformFacts?: Array<{ key: string; title: string; value: string; source: "channex" | "airbnb" }>;
  } | null;
  /** Cards de entrada/saída: status e previsões informadas (hóspede, IA ou equipe). */
  cards?: Array<{ kind: string; status: string | null; time: string | null; date: string | null; source: string | null; lateCheckout: string | null }>;
  /**
   * Conhecimento interno da operação (titular, 23/11/2026): só para a IA entender e falar com a equipe, nunca muda
   * horário de entrada/saída. Manutenções/ocorrências recentes do imóvel; o preparo vem em `propertyLiveState` (M7.5.54).
   */
  internalOps?: {
    recentRecords: Array<{ at: string; category: string; text: string }>;
    /** Ocorrências de OUTRAS estadias (M7.5.83). Ausente = nenhuma; `unavailable` = não foi possível ler. */
    priorIncidents?: PriorIncidents;
  } | null;
}

const DAY_MS = 86_400_000;
const isoDate = (v: unknown): number | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
};

export async function fetchCancellationTerms(turn: ValidatedTurn, deps?: { db?: GuestAiDb }): Promise<CancellationTerms | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  if (!turn.reservationId) return null;
  const db = deps?.db ?? (await getGuestAiDb());
  const { data, error } = await db
    .from("property_reservations")
    .select(cols(RESERVATION_CANCELLATION_COLUMNS))
    .eq("id", turn.reservationId)
    .maybeSingle();
  if (error) throw new Error("cancellation_terms_lookup_failed");
  const r = (data ?? null) as Record<string, unknown> | null;
  if (!r || r["property_id"] !== turn.propertyId) return null;
  const ci = isoDate(r["checkin_date"]);
  const txt = (v: unknown, max = 80) => (typeof v === "string" && v.trim() && !/^\*+$/.test(v.trim()) ? v.trim().slice(0, max) : null);
  let cards: NonNullable<CancellationTerms["cards"]> = [];
  try {
    const { data: rows } = await db
      .from("guest_arrival_status")
      .select(cols(RESERVATION_CARD_COLUMNS))
      .eq("reservation_id", turn.reservationId)
      .eq("property_id", turn.propertyId)
      .limit(4);
    cards = ((rows ?? []) as Array<Record<string, unknown>>)
      .filter((c) => c["kind"] === "checkin" || c["kind"] === "checkout")
      .map((c) => ({
        kind: String(c["kind"]),
        status: txt(c["status"], 20),
        time: txt(c["arrival_time_override"], 8),
        date: txt(c["arrival_date_override"], 10),
        source: txt(c["arrival_time_source"], 20),
        // R6: hora sem o momento e o autor da aprovação não é autorização (mesma regra de `reservation-facts`)
        lateCheckout: c["late_checkout_approved_at"] && c["late_checkout_by"] ? txt(c["late_checkout_time"], 8) : null,
      }));
  } catch {
    cards = [];
  }
  const prior = loadPriorIncidents(db, turn, Date.now());
  let recentRecords: NonNullable<CancellationTerms["internalOps"]>["recentRecords"] = [];
  try {
    const since = new Date(Date.now() - 15 * DAY_MS).toISOString();
    const { data: recs } = await db
      .from("reservation_records")
      .select("created_at, category, body")
      .eq("property_id", turn.propertyId)
      .eq("kind", "note")
      .in("category", ["maintenance", "incident", "damage", "other"])
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5);
    recentRecords = ((recs ?? []) as Array<{ created_at: string; category: string; body: string | null }>)
      .filter((x) => typeof x.body === "string" && x.body.trim())
      .map((x) => ({ at: x.created_at, category: x.category, text: x.body!.replace(/\s+/g, " ").trim().slice(0, 200) }));
  } catch {
    recentRecords = [];
  }
  const priorIncidents = await prior;
  const hasPrior = priorIncidents.status === "unavailable" || priorIncidents.items.length > 0;
  const internalOps: CancellationTerms["internalOps"] = recentRecords.length || hasPrior ? { recentRecords, ...(hasPrior ? { priorIncidents } : {}) } : null;
  const co = isoDate(r["checkout_date"]);
  const platform = sanitizePlatformFacts(r["platform_facts"]);
  const category = typeof r["cancellation_policy_category"] === "string" && r["cancellation_policy_category"].trim() ? r["cancellation_policy_category"].trim() : null;
  return {
    category,
    isNonRefundable: typeof r["is_non_refundable"] === "boolean" ? r["is_non_refundable"] : null,
    nights: ci !== null && co !== null && co > ci ? Math.round((co - ci) / DAY_MS) : null,
    bookedAt: typeof r["created_at"] === "string" ? r["created_at"] : null,
    guests: withPets(occupancyOf(r["occupancy"]), platform.occupancy),
    details: {
      platformFacts: platform.facts,
      channel: txt(r["ota_name"], 40),
      holderName: txt(r["guest_hint"], 80),
      language: txt(r["language"], 10),
      nights: ci !== null && co !== null && co > ci ? Math.round((co - ci) / DAY_MS) : null,
      bookedAt: typeof r["created_at"] === "string" ? r["created_at"] : null,
    },
    cards,
    internalOps,
  };
}

/**
 * Pets (01/12/2026): a Channex não manda; a reserva do Airbnb (`guest_details.number_of_pets`) sim. Sem a ocupação
 * da Channex, usa a do Airbnb inteira.
 */
export function withPets(
  base: { adults: number; children: number; infants: number; pets?: number | null } | null,
  airbnb: { adults: number | null; children: number | null; infants: number | null; pets: number | null } | null,
): { adults: number; children: number; infants: number; pets: number | null } | null {
  if (base) return { ...base, pets: airbnb?.pets ?? null };
  if (airbnb && airbnb.adults && airbnb.adults >= 1)
    return { adults: airbnb.adults, children: airbnb.children ?? 0, infants: airbnb.infants ?? 0, pets: airbnb.pets };
  return null;
}

/** Ocupação da reserva (Channex): adultos, crianças e bebês. Só números; ausente ou inválida ⇒ `null`. */
export function occupancyOf(v: unknown): { adults: number; children: number; infants: number } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 50 ? x : 0);
  const adults = n(o["adults"]);
  if (adults < 1) return null;
  return { adults, children: n(o["children"]), infants: n(o["infants"]) };
}
