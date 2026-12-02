/**
 * CAMPOS RICOS DA RESERVA (17/10/2026, pedido do Lovable + anfitrião).
 *
 * A Channex/Airbnb entrega, dentro do JSON bruto da reserva, a modalidade de
 * reserva (instantânea ou pedido), a POLÍTICA DE CANCELAMENTO DA PRÓPRIA RESERVA
 * (moderada, não reembolsável...) e a discriminação de valores. Aqui isso vira
 * colunas. É a única fonte que a IA aceita como "certeza" da modalidade.
 *
 * Funções puras: servem ao webhook, ao backfill e aos testes.
 */

export type RichReservation = {
  booking_modality: "instant_book" | "request_to_book" | null;
  cancellation_policy_category: string | null;
  cancellation_policy_id: string | null;
  is_non_refundable: boolean;
  is_humanitarian_stay: boolean;
  listing_base_price: number | null;
  cleaning_fee: number | null;
  channel_host_fee: number | null;
  cohost_payout: number | null;
  /** Valor total LÍQUIDO: o que sobra depois da comissão do canal (o `amount` do Airbnb já vem líquido dela). */
  net_total: number | null;
  /** Valor líquido do anfitrião: total líquido menos o repasse automático do co-anfitrião. */
  host_net_payout: number | null;
  financial_breakdown: Record<string, number | null> | null;
};

const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) && /\d/.test(String(v)) ? n : null;
};

/** `raw_message` chega como objeto ou como TEXTO JSON (visto no banco). */
function reservationOf(booking: unknown): Record<string, unknown> {
  const b = (booking ?? {}) as Record<string, unknown>;
  let rm: unknown = b["raw_message"];
  if (typeof rm === "string") {
    try {
      rm = JSON.parse(rm);
    } catch {
      rm = null;
    }
  }
  const r = (rm as Record<string, unknown> | null)?.["reservation"];
  return r && typeof r === "object" ? (r as Record<string, unknown>) : {};
}

/** "Chave: valor" linha a linha. "N/A" vira null. */
function parseNotes(notes: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if (typeof notes !== "string") return out;
  for (const line of notes.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i < 1) continue;
    const key = line.slice(0, i).trim();
    const raw = line.slice(i + 1).trim();
    if (!key) continue;
    out[key] = /^n\/?a$/i.test(raw) ? null : num(raw);
  }
  return out;
}

type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Obj[]) : []);

/**
 * Leitura ESTRUTURADA do payload da Channex (02/12/2026). Desde 16/11/2026 a Channex
 * mascara as `notes` ("***") por PII; os mesmos valores chegam no JSON:
 * - limpeza: `rooms[].services` com type/name "Cleaning Fee" (`total_price` ou `price_per_unit`);
 * - co-anfitrião: `meta.cohost_payout`;
 * - diárias: `rooms[].days` ({ "AAAA-MM-DD": "valor" }) — LÍQUIDAS da taxa do canal;
 * - taxa do canal: `ota_commission`.
 * Conferido em reservas anteriores ao mascaramento (que têm notes E payload): o antigo
 * "Listing Base Price" = soma de `days` + `ota_commission` (ex.: 352,54 + 107,46 = 460,00).
 */
function structured(b: Obj) {
  const rooms = arr(b["rooms"]);
  let cleaning: number | null = null;
  let daysSum: number | null = null;
  for (const r of rooms) {
    for (const sv of arr(r["services"])) {
      const t = String(sv["type"] ?? "").trim().toLowerCase();
      const n = String(sv["name"] ?? "").trim().toLowerCase();
      if (t !== "cleaning fee" && n !== "cleaning fee") continue;
      const v = num(sv["total_price"]) ?? num(sv["price_per_unit"]);
      if (v != null) cleaning = (cleaning ?? 0) + v;
    }
    const days = r["days"] ?? r["days_breakdown"];
    if (days && typeof days === "object" && !Array.isArray(days)) {
      for (const v of Object.values(days as Obj)) {
        const n = num(v);
        if (n != null) daysSum = (daysSum ?? 0) + n;
      }
    } else {
      for (const d of arr(days)) {
        const n = num(d["amount"] ?? d["price"]);
        if (n != null) daysSum = (daysSum ?? 0) + n;
      }
    }
  }
  const meta = (b["meta"] && typeof b["meta"] === "object" ? b["meta"] : {}) as Obj;
  return { cleaning, daysSum, cohost: num(meta["cohost_payout"]), otaCommission: num(b["ota_commission"]) };
}

export function richReservationFields(booking: unknown): RichReservation {
  const b = (booking ?? {}) as Record<string, unknown>;
  const res = reservationOf(b);
  const notes = parseNotes(b["notes"]);
  const st = structured(b);
  const ib = res["instant_booked"];
  const category = txt(res["cancellation_policy_category"]);
  const round = (n: number) => Math.round(n * 100) / 100;
  const amount = num(b["amount"]);
  // Hierarquia: payload estruturado → notes (payloads legados).
  const hostFee =
    num(res["host_fee_base"]) != null
      ? (num(res["host_fee_base"]) ?? 0) + (num(res["host_fee_vat"]) ?? 0)
      : (st.otaCommission ?? notes["Listing Cancellation Host Fee"] ?? null);
  const cleaning = st.cleaning ?? notes["Cleaning Fee"] ?? null;
  const cohost = st.cohost ?? notes["Cohost Payout"] ?? null;
  const base =
    st.daysSum != null
      ? st.daysSum + (hostFee ?? 0)
      : (notes["Listing Base Price"] ??
        (amount != null && amount > 0 ? Math.max(0, amount - (cleaning ?? 0) + (hostFee ?? 0)) : null));
  const hasNotes = Object.keys(notes).length > 0;
  const breakdown: Record<string, number | null> | null = hasNotes
    ? notes
    : cleaning != null || cohost != null || base != null || hostFee != null
      ? {
          "Listing Base Price": base != null ? round(base) : null,
          "Cleaning Fee": cleaning != null ? round(cleaning) : null,
          "Listing Cancellation Host Fee": hostFee != null ? round(hostFee) : null,
          "Listing Cancellation Payout": amount != null && amount > 0 ? round(amount) : null,
          "Cohost Payout": cohost != null ? round(cohost) : null,
        }
      : null;
  return {
    net_total: amount != null && amount > 0 ? round(amount) : null,
    host_net_payout: amount != null && amount > 0 ? round(Math.max(0, amount - (cohost ?? 0))) : null,
    booking_modality: ib === true || ib === "true" ? "instant_book" : ib === false || ib === "false" ? "request_to_book" : null,
    cancellation_policy_category: category,
    cancellation_policy_id: txt(res["cancellation_policy_id"]),
    is_non_refundable: category === "tiered_pricing_non_refundable",
    is_humanitarian_stay: res["is_airbnborg_stay"] === true || res["is_airbnborg_stay"] === "true",
    listing_base_price: base != null ? round(base) : null,
    cleaning_fee: cleaning != null ? round(cleaning) : null,
    channel_host_fee: hostFee != null ? round(hostFee) : null,
    cohost_payout: cohost != null ? round(cohost) : null,
    financial_breakdown: breakdown,
  };
}

export const POLICY_LABEL: Record<string, string> = {
  moderate: "Moderada",
  flexible: "Flexível",
  firm: "Firme",
  strict: "Rígida",
  tiered_pricing_non_refundable: "Não reembolsável",
};
