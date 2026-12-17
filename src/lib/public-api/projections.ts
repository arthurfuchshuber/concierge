/**
 * PROJEÇÕES DA API DE LEITURA v1 (17/12/2026). Puras: recebem a linha lida do banco e devolvem só o que a chave
 * pode ver. Nenhuma função aqui conhece coluna de acesso (senhas de porta, portão, Wi-Fi, PIN): essas colunas
 * não entram nem na consulta (`*_COLUMNS`), então não há o que vazar.
 *
 * Valores só saem com o escopo `finance:read`; sem ele o bloco `financial` nem existe na resposta.
 */

/** Colunas de `properties` que a API lê. NUNCA incluir colunas de acesso (D9) nem contato do anfitrião. */
export const PROPERTY_COLUMNS =
  "id, name, city, state, country, checkin_time, checkout_time, airbnb_guest_count, airbnb_bedroom_count, airbnb_bed_count, airbnb_bathroom_count, activated_at, updated_at";

/** Colunas de acesso e segredo: um teste garante que nenhuma projeção da API as toca. */
export const FORBIDDEN_PROPERTY_COLUMNS = [
  "lock_code",
  "gate_code",
  "wifi_password",
  "wifi_ssid",
  "pin_code",
  "access_codes_pin",
  "lock_instructions",
  "gate_instructions",
  "checkin_instructions",
  "host_phone",
  "portaria_email",
] as const;

export const RESERVATION_COLUMNS =
  "id, property_id, source, status, checkin_date, checkout_date, ota_name, occupancy, guest_contacts, created_at, updated_at";
export const RESERVATION_FINANCE_COLUMNS = "amount, currency, net_total, cleaning_fee, ota_commission";

export const CLEANING_COLUMNS =
  "id, property_id, reservation_id, kind, status, done_at, concluded_at, cleaning_type, assigned_provider_id, manual, manual_date, manual_cleaning_type, updated_at";
export const CLEANING_FINANCE_COLUMNS = "cleaning_price_cents, cleaning_price_override_cents";

type Row = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const int = (v: unknown): number => Math.max(0, Math.trunc(num(v) ?? 0));
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

export function projectProperty(row: Row) {
  return {
    id: String(row["id"]),
    name: str(row["name"]),
    city: str(row["city"]),
    state: str(row["state"]),
    country: str(row["country"]),
    checkin_time: str(row["checkin_time"]),
    checkout_time: str(row["checkout_time"]),
    max_guests: num(row["airbnb_guest_count"]),
    bedrooms: num(row["airbnb_bedroom_count"]),
    beds: num(row["airbnb_bed_count"]),
    bathrooms: num(row["airbnb_bathroom_count"]),
    active: row["activated_at"] != null,
    updated_at: str(row["updated_at"]),
  };
}

export function nightsBetween(checkin: string | null, checkout: string | null): number | null {
  if (!checkin || !checkout) return null;
  const a = Date.parse(`${checkin}T00:00:00Z`);
  const b = Date.parse(`${checkout}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Só o primeiro nome do hóspede: sobrenome, telefone, e-mail e documento nunca saem pela API. */
export function guestFirstName(contacts: unknown): string | null {
  const names = obj(contacts)["names"];
  const first = Array.isArray(names) ? str(names[0]) : null;
  return first ? (first.split(/\s+/)[0] ?? null) : null;
}

export function reservationChannel(row: Row): string {
  const ota = str(row["ota_name"]);
  if (ota) return ota.toLowerCase() === "airbnb" ? "Airbnb" : ota;
  const source = str(row["source"]);
  return source === "airbnb" || source === "channex" ? "Airbnb" : (source ?? "outro");
}

export function projectReservation(row: Row, opts: { finance: boolean }) {
  const occ = obj(row["occupancy"]);
  const adults = int(occ["adults"]);
  const children = int(occ["children"]);
  const infants = int(occ["infants"]);
  const checkin = str(row["checkin_date"]);
  const checkout = str(row["checkout_date"]);
  const base = {
    id: String(row["id"]),
    property_id: String(row["property_id"]),
    code: str(obj(row["guest_contacts"])["code"]),
    channel: reservationChannel(row),
    status: str(row["status"]) === "confirmed" ? ("confirmed" as const) : ("cancelled" as const),
    checkin_date: checkin,
    checkout_date: checkout,
    nights: nightsBetween(checkin, checkout),
    guests: { adults, children, infants, total: adults + children + infants },
    guest_first_name: guestFirstName(row["guest_contacts"]),
    created_at: str(row["created_at"]),
    updated_at: str(row["updated_at"]),
  };
  if (!opts.finance) return base;
  return {
    ...base,
    financial: {
      currency: str(row["currency"]),
      total_amount: num(row["amount"]),
      // Regra do titular (16/12/2026): repasse líquido total = anfitrião + coanfitrião.
      net_payout_total: num(row["net_total"]),
      cleaning_fee: num(row["cleaning_fee"]),
      channel_commission: num(row["ota_commission"]),
    },
  };
}

export type CalendarPeriod = { start: string; end: string; type: "reserved" | "blocked" };

/** Período ocupado sem nenhum dado do hóspede. `end` é o dia da saída (a noite de `end` está livre). */
export function projectCalendarPeriod(row: Row): CalendarPeriod | null {
  const start = str(row["checkin_date"]);
  const end = str(row["checkout_date"]);
  if (!start || !end) return null;
  return { start, end, type: str(row["status"]) === "blocked" ? "blocked" : "reserved" };
}

export type CleaningStatus = "scheduled" | "pending" | "done" | "not_performed";

/**
 * Situação da limpeza, na mesma regra da Fila de Limpeza do painel:
 *  - sem cartão de saída: a saída ainda não foi confirmada ("scheduled");
 *  - saída confirmada e sem conclusão: aguardando limpeza ("pending");
 *  - concluída com tipo: limpeza feita ("done");
 *  - concluída sem tipo: "Limpeza não será realizada" ("not_performed").
 */
export function cleaningStatusOf(row: Row | null): CleaningStatus {
  if (!row) return "scheduled";
  if (row["concluded_at"] == null) return "pending";
  const type = str(row["cleaning_type"]) ?? str(row["manual_cleaning_type"]);
  return type ? "done" : "not_performed";
}

export function projectCleaning(
  input: { row: Row | null; propertyId: string; reservationId: string | null; date: string | null; providerName: string | null },
  opts: { finance: boolean },
) {
  const row = input.row;
  const status = cleaningStatusOf(row);
  const base = {
    id: row ? String(row["id"]) : null,
    property_id: input.propertyId,
    reservation_id: input.reservationId,
    date: input.date,
    status,
    cleaning_type: row ? (str(row["cleaning_type"]) ?? str(row["manual_cleaning_type"])) : null,
    completed_at: status === "done" || status === "not_performed" ? str(row?.["concluded_at"]) : null,
    assigned_provider_name: input.providerName,
    manual: row ? row["manual"] === true : false,
  };
  if (!opts.finance) return base;
  const cents = row ? (num(row["cleaning_price_override_cents"]) ?? num(row["cleaning_price_cents"])) : null;
  return { ...base, financial: { currency: "BRL", provider_price: cents == null ? null : cents / 100 } };
}
