/**
 * CONSULTA DO AIRBNB — leitura (15/11/2026, caso Lauriete). A Channex envia o evento `inquiry` com período, hóspedes e
 * valor; o webhook já é gravado em `channex_raw_records` (entity_type `webhook:inquiry`). Esta leitura devolve o evento
 * MAIS RECENTE da conversa (a consulta pode ser atualizada, p.ex. depois de uma pré-aprovação). Somente leitura;
 * falha ou ausência ⇒ `null` (a IA nunca presume o período). Fica fora de `guest-ai/` (fronteira de dados).
 */
import type { InquiryDetails } from "@/lib/guest-ai/types";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const int = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null;
};
const money = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
};
const str = (v: unknown, max = 40): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Converte o corpo do webhook `inquiry` da Channex. Sem datas válidas e coerentes ⇒ `null`. Puro. */
export function parseInquiryPayload(raw: unknown, receivedAt: string | null = null): InquiryDetails | null {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const payload = root && typeof root["payload"] === "object" && root["payload"] ? (root["payload"] as Record<string, unknown>) : null;
  const d = payload && typeof payload["booking_details"] === "object" && payload["booking_details"] ? (payload["booking_details"] as Record<string, unknown>) : null;
  if (!payload || !d) return null;
  const checkin = d["checkin_date"];
  const checkout = d["checkout_date"];
  if (typeof checkin !== "string" || typeof checkout !== "string" || !ISO.test(checkin) || !ISO.test(checkout) || checkout <= checkin) return null;
  return {
    checkinDate: checkin,
    checkoutDate: checkout,
    nights: int(d["nights"]),
    guests: int(d["number_of_guests"]),
    adults: int(d["number_of_adults"]),
    children: int(d["number_of_children"]),
    infants: int(d["number_of_infants"]),
    pets: int(d["number_of_pets"]),
    payoutAmount: money(d["payout_amount"]),
    currency: str(d["currency"], 8),
    status: str(payload["status"], 20),
    receivedAt,
  };
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const jsonObj = (v: unknown): Record<string, unknown> | null => {
  if (typeof v === "string" && v.trim().startsWith("{")) {
    try {
      return obj(JSON.parse(v));
    } catch {
      return null;
    }
  }
  return obj(v);
};

/**
 * PEDIDO DE RESERVA (04/12/2026, caso Marcelo): o webhook `reservation_request` da Channex traz a reserva solicitada em
 * `payload.bms` (quartos, ocupação, código) e a reserva do Airbnb em `bms.raw_message.reservation` (`status_type`,
 * `instant_booked`). Pendente = ainda sem decisão: `payload.resolved !== true` e (`status_type` "pending" ou
 * `instant_booked` false). Sem datas válidas e coerentes ⇒ `null`. Puro.
 */
export function parseReservationRequestPayload(raw: unknown, receivedAt: string | null = null): InquiryDetails | null {
  const payload = obj(obj(raw)?.["payload"]);
  const bms = obj(payload?.["bms"]);
  if (!payload || !bms) return null;
  const room = obj(Array.isArray(bms["rooms"]) ? (bms["rooms"] as unknown[])[0] : null);
  const reservation = obj(jsonObj(bms["raw_message"])?.["reservation"]);
  const checkin = room?.["checkin_date"] ?? bms["arrival_date"] ?? reservation?.["start_date"];
  const checkout = room?.["checkout_date"] ?? bms["departure_date"] ?? reservation?.["end_date"];
  if (typeof checkin !== "string" || typeof checkout !== "string" || !ISO.test(checkin) || !ISO.test(checkout) || checkout <= checkin) return null;
  const details = obj(reservation?.["guest_details"]);
  const adults = int(room?.["occ_adults"] ?? bms["occ_adults"] ?? details?.["number_of_adults"]);
  const children = int(room?.["occ_children"] ?? bms["occ_children"] ?? details?.["number_of_children"]);
  const infants = int(room?.["occ_infants"] ?? bms["occ_infants"] ?? details?.["number_of_infants"]);
  const nights = int(reservation?.["nights"]) ?? Math.round((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86_400_000);
  const statusType = str(reservation?.["status_type"], 20);
  const pendingByPlatform = statusType ? statusType.toLowerCase() === "pending" : reservation?.["instant_booked"] === false;
  return {
    checkinDate: checkin,
    checkoutDate: checkout,
    nights,
    guests: adults !== null || children !== null ? (adults ?? 0) + (children ?? 0) : null,
    adults,
    children,
    infants,
    pets: int(details?.["number_of_pets"]),
    payoutAmount: money(bms["amount"] ?? reservation?.["payout_amount"]),
    currency: str(bms["currency"], 8),
    status: statusType ?? str(bms["status"], 20),
    receivedAt,
    kind: "reservation_request",
    confirmationCode: str(bms["channel_reservation_code"], 20) ?? str(reservation?.["confirmation_code"], 20),
    isPendingApproval: payload["resolved"] !== true && pendingByPlatform,
  };
}

/** Thread da Channex a partir da sessão da conversa (`airbnb:<thread>`); outros canais ⇒ `null`. */
export function threadIdFromSession(guestSessionId: string | null | undefined): string | null {
  const m = /^airbnb:([0-9a-f-]{36})$/i.exec(guestSessionId ?? "");
  return m ? m[1]! : null;
}

/**
 * Leitura do evento da conversa. `absent` só quando o banco respondeu e não há evento; erro, exceção, conversa de outro
 * canal ou evento que não se entende são `failed` (M7.5.103: só a ausência comprovada diz algo sobre a reserva).
 */
export type InquiryRead = { status: "found"; details: InquiryDetails } | { status: "absent" } | { status: "failed" };

/** Dados da consulta ou do pedido; ausência e falha ⇒ `null`. Quem precisa distinguir as duas usa `readInquiry`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadInquiryDetails(db: any, guestSessionId: string | null | undefined): Promise<InquiryDetails | null> {
  const r = await readInquiry(db, guestSessionId);
  return r.status === "found" ? r.details : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readInquiry(db: any, guestSessionId: string | null | undefined): Promise<InquiryRead> {
  const found = (details: InquiryDetails): InquiryRead => ({ status: "found", details });
  try {
    const threadId = threadIdFromSession(guestSessionId);
    if (!threadId) return { status: "failed" };
    // Consulta OU pedido de reserva (04/12/2026, caso Marcelo): vale o evento mais recente da conversa. Um pedido
    // depois da consulta muda a fase: a pessoa já solicitou a reserva.
    const { data, error } = await db
      .from("channex_raw_records")
      .select("entity_type, payload, first_seen_at")
      .in("entity_type", ["webhook:inquiry", "webhook:reservation_request"])
      .eq("payload->payload->>message_thread_id", threadId)
      .order("first_seen_at", { ascending: false })
      .limit(1);
    if (error || !Array.isArray(data)) return { status: "failed" };
    if (data.length === 0) return { status: "absent" };
    const row = data[0] as { entity_type?: string; payload?: unknown; first_seen_at?: string | null };
    const at = typeof row.first_seen_at === "string" ? row.first_seen_at : null;
    if (row.entity_type === "webhook:reservation_request") {
      const req = parseReservationRequestPayload(row.payload, at);
      if (!req) return { status: "failed" };
      // Desfecho do pedido: aceite/recusa chegam só com o código (sem a conversa), antes da reserva se vincular.
      if (req.confirmationCode) {
        const { data: outcome } = await db
          .from("channex_raw_records")
          .select("entity_type, first_seen_at")
          .in("entity_type", ["webhook:accepted_reservation", "webhook:declined_reservation"])
          .eq("payload->payload->bms->>channel_reservation_code", req.confirmationCode)
          .order("first_seen_at", { ascending: false })
          .limit(1);
        const o = Array.isArray(outcome) ? (outcome[0] as { entity_type?: string; first_seen_at?: string } | undefined) : undefined;
        const outcome2 = o?.entity_type === "webhook:accepted_reservation" ? "accepted" : o?.entity_type === "webhook:declined_reservation" ? "declined" : null;
        if (outcome2 && (!at || !o?.first_seen_at || o.first_seen_at >= at)) return found({ ...req, isPendingApproval: false, requestOutcome: outcome2 });
      }
      return found({ ...req, requestOutcome: req.isPendingApproval ? "pending" : undefined });
    }
    const inquiry = parseInquiryPayload(row.payload, at);
    return inquiry ? found({ ...inquiry, kind: "inquiry" }) : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
