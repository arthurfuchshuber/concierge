// M3.46-X: `listing.booking_rules.v1`, as regras GERAIS de reserva declaradas no anúncio. PURO.
// Não responde se uma data está livre nem o mínimo efetivo de uma data: isso é do calendário (`resolveStayRestrictions`).

import { petPolicy } from "@/lib/listing-commercial-facts";
import {
  asObj,
  intFrom,
  invalid,
  listingView,
  type ContractFact,
  type ListingReading,
  type Parsed,
} from "./contract";

export const BOOKING_RULES_CONTRACT = "listing.booking_rules.v1";

export type SeasonalMinimum = { start: string; end: string; minNights: number };
/** 0 = domingo … 6 = sábado (ordem do Airbnb, a mesma de `parseStayRules`). */
export type WeekdayMinimum = { weekday: number; minNights: number };
export type BookingWindow =
  { kind: "unlimited" } | { kind: "closed" } | { kind: "days"; days: number };
export type InstantBooking = "off" | "everyone" | "well_reviewed_guests";

export type ListingBookingRules = {
  contract: typeof BOOKING_RULES_CONTRACT;
  minNights: ContractFact<number>;
  maxNights: ContractFact<number>;
  /** `absent` = o anúncio não tem mínimo por temporada. */
  seasonalMinNights: ContractFact<SeasonalMinimum[]>;
  /** `absent` = o anúncio não tem mínimo por dia da semana. */
  weekdayMinNights: ContractFact<WeekdayMinimum[]>;
  /** Em HORAS, como na fonte. 0 = aceita reserva para o mesmo dia. */
  leadTimeHours: ContractFact<number>;
  bookingWindow: ContractFact<BookingWindow>;
  /** Noites bloqueadas entre reservas. 0 = nenhuma. */
  turnoverDays: ContractFact<number>;
  checkInWeekdays: ContractFact<number[]>;
  checkOutWeekdays: ContractFact<number[]>;
  instantBooking: ContractFact<InstantBooking>;
  petsAllowed: ContractFact<boolean>;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (v: unknown): v is string =>
  typeof v === "string" &&
  ISO_DATE.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

function seasonal(v: unknown): Parsed<SeasonalMinimum[]> {
  if (!Array.isArray(v)) return invalid;
  if (v.length === 0) return { ok: false, state: "absent", why: "empty_list" };
  const ok: SeasonalMinimum[] = [];
  for (const it of v) {
    const s = asObj(it);
    const min = intFrom(1)(s?.["min_nights"]);
    const start = s?.["start_date"];
    const end = s?.["end_date"];
    if (min.ok && realDate(start) && realDate(end) && start <= end)
      ok.push({ start, end, minNights: min.value });
  }
  ok.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const clashes = (a: SeasonalMinimum) =>
    ok.some((b) => a.minNights !== b.minNights && a.start <= b.end && b.start <= a.end);
  const proven = ok.filter((s) => !clashes(s));
  if (proven.length !== ok.length)
    return { ok: false, state: "conflict", why: "overlapping_seasons", proven };
  if (ok.length !== v.length)
    return { ok: false, state: "unknown", why: "incomplete_read", proven };
  return { ok: true, value: ok };
}

function weekdayMinimums(v: unknown): Parsed<WeekdayMinimum[]> {
  if (!Array.isArray(v) || v.length !== 7) return invalid;
  // -1 (ou 0) = sem mínimo próprio nesse dia
  const valid = (n: unknown): n is number => intFrom(-1)(n).ok;
  const rules = v.flatMap((n, weekday) => (valid(n) && n > 0 ? [{ weekday, minNights: n }] : []));
  if (!v.every(valid))
    return { ok: false, state: "unknown", why: "incomplete_read", proven: rules };
  return rules.length
    ? { ok: true, value: rules }
    : { ok: false, state: "absent", why: "no_weekday_rule" };
}

const allowedWeekdays = (v: unknown): Parsed<number[]> =>
  Array.isArray(v) && v.length === 7 && v.every((d) => typeof d === "boolean")
    ? { ok: true, value: v.flatMap((d, i) => (d ? [i] : [])) }
    : invalid;

const bookingWindow = (v: unknown): Parsed<BookingWindow> => {
  const n = intFrom(-1)(v);
  if (!n.ok) return invalid;
  if (n.value === -1) return { ok: true, value: { kind: "unlimited" } };
  return { ok: true, value: n.value === 0 ? { kind: "closed" } : { kind: "days", days: n.value } };
};

const instantBooking = (v: unknown): Parsed<InstantBooking> =>
  v === "off" || v === "everyone" || v === "well_reviewed_guests"
    ? { ok: true, value: v }
    : { ok: false, state: "unknown", why: "category_unknown" };

export function listingBookingRules(reading: ListingReading): ListingBookingRules {
  const view = listingView(reading);

  const pets = (): ContractFact<boolean> => {
    const source = `${view.sourceOf("booking_setting", "guest_controls")}.allows_pets_as_host`;
    const base = { source, observedAt: view.observedAt };
    if (view.blocked) return { ...base, state: view.blocked.state, evidence: [view.blocked.why] };
    const p = petPolicy({ rawSettings: view.settings });
    if (p.state !== "unknown")
      return { ...base, state: "confirmed", value: p.state === "yes", evidence: p.evidence };
    const state = p.evidence.includes("conflict") ? "conflict" : "unknown";
    return { ...base, state, evidence: p.evidence };
  };

  return {
    contract: BOOKING_RULES_CONTRACT,
    minNights: view.read("availability_rule", "default_min_nights", intFrom(1)),
    maxNights: view.read("availability_rule", "default_max_nights", intFrom(1)),
    seasonalMinNights: view.read("availability_rule", "seasonal_min_nights", seasonal),
    weekdayMinNights: view.read("availability_rule", "day_of_week_min_nights", weekdayMinimums),
    leadTimeHours: view.read("availability_rule", "booking_lead_time", intFrom(0)),
    bookingWindow: view.read("availability_rule", "max_days_notice", bookingWindow),
    turnoverDays: view.read("availability_rule", "turnover_days", intFrom(0)),
    checkInWeekdays: view.read("availability_rule", "day_of_week_check_in", allowedWeekdays),
    checkOutWeekdays: view.read("availability_rule", "day_of_week_check_out", allowedWeekdays),
    // Só o bloco de reserva: a cópia do canal repete este campo em `availability_rule` com outro valor.
    instantBooking: view.read(
      "booking_setting",
      "instant_booking_allowed_category",
      instantBooking,
    ),
    petsAllowed: pets(),
  };
}
