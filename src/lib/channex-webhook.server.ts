import { noticeTotal, richReservationFields } from "@/lib/reservation-rich";
import { otaGuestAccountId } from "@/lib/channex-guest-identity";
import { keepKnownGuestId, persistPlatformData } from "@/lib/channex-guest-identity.server";
import { proposalApplied } from "@/lib/channex-platform-events";
/**
 * Processamento da fila de webhooks do Channex.
 *
 * O endpoint público apenas enfileira o JSON bruto e responde 200 na hora;
 * este módulo grava reservas em `property_reservations`, preserva o JSON bruto
 * e só então confirma (ACK) a revisão recebida.
 */
const CHANNEX_BASE = "https://app.channex.io/api/v1";

type BookingAttributes = {
  id?: string;
  revision_id?: string;
  unique_id?: string;
  ota_reservation_code?: string;
  ota_name?: string;
  status?: string;
  arrival_date?: string;
  departure_date?: string;
  amount?: string | number;
  currency?: string;
  customer?: { name?: string; surname?: string; mail?: string };
  rooms?: Array<{
    room_type_id?: string;
    rate_plan_id?: string;
    checkin_date?: string;
    checkout_date?: string;
  }>;
};

async function channexGet<T>(path: string): Promise<T | null> {
  const key = (process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"]);
  if (!key) return null;
  const res = await fetch(`${CHANNEX_BASE}${path}`, {
    headers: { "user-api-key": key, Accept: "application/json" },
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

type ResolvedBooking = BookingAttributes & { _revisionId?: string | null; _bookingId?: string | null };

/**
 * Busca sempre a REVISÃO da reserva (exigência da certificação: nunca usar
 * GET /bookings). Payloads de feed já trazem a revisão completa.
 */
async function resolveBooking(payload: unknown): Promise<ResolvedBooking | null> {
  const root = asRecord(payload);
  if (!root) return null;

  // Revisão vinda do feed (/booking_revisions/feed): { id, type: "booking_revision", attributes }.
  if (root["type"] === "booking_revision" && asRecord(root["attributes"])) {
    const a = asRecord(root["attributes"]) as BookingAttributes & { booking_id?: string };
    return { ...a, _revisionId: String(root["id"]), _bookingId: a.booking_id ?? null };
  }

  const inner = asRecord(root["payload"]) ?? root;
  const revisionId = inner["revision_id"] ?? inner["booking_revision_id"];
  const bookingId = inner["booking_id"];
  if (typeof revisionId === "string") {
    const res = await channexGet<{ data?: { id?: string; attributes?: BookingAttributes & { booking_id?: string } } }>(
      `/booking_revisions/${revisionId}`,
    );
    if (res?.data?.attributes) {
      return { ...res.data.attributes, _revisionId: res.data.id ?? revisionId, _bookingId: res.data.attributes.booking_id ?? (typeof bookingId === "string" ? bookingId : null) };
    }
  }
  return null;
}

function eventOf(payload: unknown): string | null {
  const root = asRecord(payload);
  const ev = root?.["event"];
  return typeof ev === "string" ? ev : null;
}

type SupabaseAdmin = typeof import("@/integrations/supabase/client.server")["supabaseAdmin"];

const txt = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim() : null);
const numero = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Imóvel ConciergeIA dono do quarto Channex (principal ou anúncio gêmeo). */
export async function imovelDoQuarto(admin: SupabaseAdmin, roomTypeId: string | null, channexPropertyId: string | null): Promise<string | null> {
  if (roomTypeId) {
    const { data } = await admin.from("property_listing_raw_data").select("property_id").eq("channex_room_type_id", roomTypeId).limit(1);
    if (data?.[0]) return data[0].property_id as string;
    const { data: tw } = await admin.from("channex_twin_links").select("property_id").eq("twin_room_type_id", roomTypeId).eq("status", "active").limit(1);
    if (tw?.[0]) return tw[0].property_id as string;
  }
  if (channexPropertyId) {
    const { data } = await admin.from("property_listing_raw_data").select("property_id").eq("channex_property_id", channexPropertyId);
    if (data && data.length === 1) return data[0].property_id as string;
    const { data: tw } = await admin.from("channex_twin_links").select("property_id").eq("twin_channex_property_id", channexPropertyId).eq("status", "active").limit(1);
    if (tw?.[0]) return tw[0].property_id as string;
  }
  return null;
}

type ReservaEstado = { checkin_date: string | null; checkout_date: string | null; occupancy: unknown };

function totalHospedes(o: unknown): number | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const n = (k: string) => (typeof r[k] === "number" && Number.isFinite(r[k]) ? (r[k] as number) : 0);
  const total = n("adults") + n("children") + n("infants");
  return total > 0 ? total : null;
}

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Texto do registro de alteração feita pela plataforma (pura): só fatos (datas e número de hóspedes, antes → agora).
 * Nada mudou nesses campos ⇒ null.
 */
export function reservationChangeNote(antes: ReservaEstado, agora: ReservaEstado): string | null {
  const partes: string[] = [];
  if (antes.checkin_date && agora.checkin_date && (antes.checkin_date !== agora.checkin_date || antes.checkout_date !== agora.checkout_date) && antes.checkout_date && agora.checkout_date) {
    partes.push(`datas de ${dataBr(antes.checkin_date)}–${dataBr(antes.checkout_date)} para ${dataBr(agora.checkin_date)}–${dataBr(agora.checkout_date)}`);
  }
  const h0 = totalHospedes(antes.occupancy);
  const h1 = totalHospedes(agora.occupancy);
  if (h0 !== null && h1 !== null && h0 !== h1) partes.push(`hóspedes de ${h0} para ${h1}`);
  return partes.length ? `Reserva alterada na plataforma: ${partes.join("; ")}.` : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function registrarAlteracaoNaConversa(admin: any, reservationId: string, nota: string, aplicada: { bookingId: string; agora: ReservaEstado }): Promise<void> {
  const { data: convs } = await admin
    .from("property_chat_conversations")
    .select("id")
    .eq("reservation_id", reservationId)
    .like("guest_session_id", "airbnb:%")
    .limit(3);
  for (const c of (convs ?? []) as Array<{ id: string }>) {
    await admin.from("property_chat_messages").insert({
      conversation_id: c.id,
      role: "assistant",
      content: nota,
      sender_type: "system",
      channel: "airbnb" as never,
      delivery_status: "delivered",
    });
  }
  // M7.5.86: a reserva ficou como o pedido de alteração propunha ⇒ a equipe não precisa mais decidir nada sobre ele
  const { latestAlterationRequest } = await import("@/lib/guest-ai/data/alteration-request.server");
  const pedido = await latestAlterationRequest(admin, aplicada.bookingId);
  if (!pedido || pedido === "unavailable") return;
  const { checkin_date: checkin, checkout_date: checkout, occupancy } = aplicada.agora;
  if (!proposalApplied({ checkin, checkout, occupancy }, pedido)) return;
  const { releasePlatformChange } = await import("@/lib/guest-ai-incidents/queue-release.server");
  for (const c of (convs ?? []) as Array<{ id: string }>) await releasePlatformChange(admin, c.id);
}

async function gravarReservaOficial(admin: SupabaseAdmin, booking: ResolvedBooking, roomTypeId: string | null) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = booking as any;
  const propertyId = await imovelDoQuarto(admin, roomTypeId, txt(a.property_id));
  const bookingId = booking._bookingId ?? a.booking_id ?? null;
  if (!propertyId || !bookingId || !a.arrival_date || !a.departure_date) {
    // A revisão completa já fica em channex_raw_records (aplicarReserva); aqui só deixa rastro e não bloqueia o ACK.
    console.error("[channex] reserva sem imóvel/datas — não gravada em property_reservations", { bookingId, roomTypeId, motivo: !propertyId ? "sem_imovel" : !bookingId ? "sem_booking_id" : "sem_datas" });
    return;
  }
  const c = a.customer ?? {};
  const main = [c.name, c.surname].filter(Boolean).join(" ").trim();
  const rooms = (a.rooms ?? []) as Array<Record<string, unknown>>;
  const extra = ((a.guests ?? rooms[0]?.["guests"] ?? []) as Array<{ name?: string; surname?: string }>)
    .map((g) => [g.name, g.surname].filter(Boolean).join(" ").trim()).filter(Boolean);
  const phone = String(c.phone ?? "").replace(/\D/g, "");
  const contacts = {
    code: txt(a.ota_reservation_code),
    unique_id: txt(a.unique_id),
    names: Array.from(new Set([main, ...extra].filter(Boolean))),
    phones: phone.length >= 8 ? [phone] : [],
    emails: txt(c.mail) ? [txt(c.mail)] : [],
    language: txt(c.language),
    ota_thread_id: txt(a.meta?.thread_id),
    // Porta 1 da memória do hóspede: conta do hóspede na OTA (repete entre reservas)
    ota_guest_id: otaGuestAccountId(a),
  };
  // Estado anterior da mesma reserva (17/11/2026): se a plataforma alterou datas ou hóspedes, a conversa ganha um
  // registro do sistema para que a IA e a equipe vejam o que mudou (os cartões "Alteração solicitada/Pedido aceito"
  // do Airbnb não chegam como mensagem).
  const { data: anterior } = await admin
    .from("property_reservations")
    .select("id, checkin_date, checkout_date, occupancy, status, guest_contacts, raw_payload")
    .eq("property_id", propertyId)
    .eq("source", "channex")
    .eq("external_uid", String(bookingId))
    .maybeSingle();
  // Desde 16/11/2026 a Channex mascara o payload bruto: o identificador já descoberto (por revisão anterior ou
  // pelo proxy) nunca é apagado por uma revisão nova sem ele.
  const guestContacts = keepKnownGuestId(contacts, (anterior as { guest_contacts?: unknown } | null)?.guest_contacts);
  // Máscara da Channex (04/12/2026): `notes`/`raw_message` em "***" nunca apagam o dado real já gravado da reserva
  // (nem o do pedido de reserva do mesmo código). O sentinela continua vendo a revisão como chegou.
  const { unmaskBookingPayload } = await import("@/lib/channex-unmask.server");
  const completo = await unmaskBookingPayload(
    admin,
    booking as unknown as Record<string, unknown>,
    (anterior as { raw_payload?: unknown } | null)?.raw_payload,
    contacts.code,
  ) as unknown as ResolvedBooking;
  const { error } = await admin.from("property_reservations").upsert(
    {
      property_id: propertyId,
      source: "channex",
      external_uid: String(bookingId),
      checkin_date: a.arrival_date,
      checkout_date: a.departure_date,
      guest_hint: main || null,
      raw_summary: contacts.code ? `Reserva ${contacts.code}` : null,
      status: a.status === "cancelled" ? "cancelled" : "confirmed",
      synced_at: new Date().toISOString(),
      guest_contacts: guestContacts,
      amount: numero(a.amount),
      currency: txt(a.currency),
      ota_commission: numero(a.ota_commission),
      payment_collect: txt(a.payment_collect),
      payment_type: txt(a.payment_type),
      ota_name: txt(a.ota_name),
      occupancy: a.occupancy ?? rooms[0]?.["occupancy"] ?? null,
      daily_rates: rooms.map((r) => ({ room_type_id: r["room_type_id"], rate_plan_id: r["rate_plan_id"], amount: r["amount"], days: r["days"] })),
      raw_payload: completo,
      // Modalidade, política de cancelamento DA RESERVA e valores (17/10/2026).
      ...richReservationFields(completo),
    } as never,
    { onConflict: "property_id,source,external_uid" },
  );
  if (error) throw new Error(error.message);
  // Extrato dos canais (26/12/2026): o aviso de pagamento entra como linha provisória. Nunca bloqueia a reserva.
  if (a.status !== "cancelled" && numero(a.meta?.paid_out_amount) != null) {
    try {
      const { recordPayoutNotice } = await import("@/lib/channel-statement.server");
      const rich = richReservationFields(completo);
      await recordPayoutNotice(admin, {
        propertyId,
        code: contacts.code,
        netTotal: rich.net_total,
        cohostPayout: rich.cohost_payout,
        paidOut: numero(a.meta.paid_out_amount),
        currency: txt(a.currency),
        stayStart: a.arrival_date,
        stayEnd: a.departure_date,
      });
    } catch (e) {
      /* silent — the statement notice must never block saving the booking */
      console.warn("[channel-statement] aviso de pagamento", e instanceof Error ? e.message : String(e));
    }
  }
  // Fatos do Dossiê da estadia a partir do PRÓPRIO payload da revisão (100% dos campos, classificados). Nenhuma
  // leitura pelo proxy da Channex (proibida pela diretiva de 01/12/2026: risco de bloqueio da conta). Falha não
  // bloqueia a gravação.
  {
    try {
      let gravadaId = (anterior as { id?: string } | null)?.id ?? null;
      if (!gravadaId) {
        const { data: nova } = await admin
          .from("property_reservations")
          .select("id")
          .eq("property_id", propertyId)
          .eq("source", "channex")
          .eq("external_uid", String(bookingId))
          .maybeSingle();
        gravadaId = (nova as { id?: string } | null)?.id ?? null;
      }
      if (gravadaId)
        await persistPlatformData(admin, gravadaId, completo as unknown as Record<string, unknown>, Date.now(), {
          propertyId,
          observed: booking as unknown as Record<string, unknown>,
        });
    } catch {
      console.error("[channex] fatos da reserva");
    }
  }
  // PUSHES DE RESERVA (04/12/2026): nova, cancelada e alterada (datas ou hóspedes). Só diante de mudança real em
  // relação ao que já estava gravado: revisão repetida (booking + booking_new) não notifica de novo.
  try {
    const { notifyBookingEvent, requestAlreadyAccepted } = await import("@/lib/booking-notifications.server");
    const { occupancyTotal } = await import("@/lib/booking-notifications");
    const prev = anterior as { id: string; checkin_date: string; checkout_date: string; occupancy: unknown; status: string | null } | null;
    const reservationId = prev?.id ?? (await admin.from("property_reservations").select("id").eq("property_id", propertyId).eq("source", "channex").eq("external_uid", String(bookingId)).maybeSingle()).data?.id;
    const guest = main || null;
    if (reservationId) {
      // reserva antiga entrando pela 1ª vez (fila de revisões de uma conta recém-conectada) não é "nova reserva"
      const insertedMs = Date.parse(String(a.inserted_at ?? a.created_at ?? ""));
      const fresh = (!Number.isFinite(insertedMs) || Date.now() - insertedMs < 48 * 3_600_000) && String(a.departure_date) >= new Date().toISOString().slice(0, 10);
      if (!prev && a.status !== "cancelled") {
        // pedido aceito já avisou ("Pedido de Reserva Aceito"): não soma outro push para a mesma reserva
        if (fresh && !(await requestAlreadyAccepted(admin, contacts.code)))
          await notifyBookingEvent(admin, propertyId, { kind: "new", reservationId, guest, checkin: a.arrival_date, checkout: a.departure_date, amount: noticeTotal(completo), currency: txt(a.currency) });
      } else if (prev && a.status === "cancelled" && prev.status !== "cancelled") {
        await notifyBookingEvent(admin, propertyId, { kind: "cancelled", reservationId, guest, checkin: a.arrival_date, checkout: a.departure_date });
      } else if (prev && a.status !== "cancelled") {
        const beforeGuests = occupancyTotal(prev.occupancy);
        const afterGuests = occupancyTotal(a.occupancy ?? rooms[0]?.["occupancy"] ?? null);
        const datesChanged = prev.checkin_date !== a.arrival_date || prev.checkout_date !== a.departure_date;
        const guestsChanged = beforeGuests !== null && afterGuests !== null && beforeGuests !== afterGuests;
        if (datesChanged || guestsChanged)
          await notifyBookingEvent(admin, propertyId, {
            kind: "changed",
            reservationId,
            guest,
            before: { checkin: prev.checkin_date, checkout: prev.checkout_date, guests: beforeGuests },
            after: { checkin: a.arrival_date, checkout: a.departure_date, guests: afterGuests },
            at: Date.now(),
          });
      }
    }
  } catch (e) {
    console.error("[channex] push da reserva", e);
  }
  if (anterior && a.status !== "cancelled") {
    const agora = {
      checkin_date: a.arrival_date,
      checkout_date: a.departure_date,
      occupancy: a.occupancy ?? rooms[0]?.["occupancy"] ?? null,
    };
    const nota = reservationChangeNote(anterior as never, agora);
    if (nota) await registrarAlteracaoNaConversa(admin, (anterior as { id: string }).id, nota, { bookingId: String(bookingId), agora }).catch((e) => console.error("[channex] registro da alteração", e));
  }
  // a mensagem do hóspede pode ter chegado ANTES desta reserva: liga a conversa já existente (10/11/2026)
  if (a.status !== "cancelled" && contacts.code) {
    const { linkAirbnbConversationsForBooking } = await import("@/lib/channex-messages.server");
    await linkAirbnbConversationsForBooking(admin, {
      propertyId,
      bookingId: String(bookingId),
      code: contacts.code,
      otaThreadId: contacts.ota_thread_id,
    });
  }
  // A reserva da API substitui a do iCal (mesmo imóvel e datas), levando junto todos os vínculos.
  try {
    const { reconcileIcalForProperty } = await import("@/lib/stay-dedup.server");
    await reconcileIcalForProperty(propertyId);
  } catch (e) {
    console.error("[channex] conciliação iCal", e);
  }
  // Repasse a co-anfitrião visto numa reserva => o anúncio tem co-anfitrião
  // (o Channex não informa nomes). Alimenta `normalized.cohosts` na hora.
  const rich = richReservationFields(booking);
  if ((rich.cohost_payout ?? 0) > 0) {
    try {
      const { data: raw } = await admin.from("property_listing_raw_data").select("normalized").eq("property_id", propertyId).maybeSingle();
      const norm = ((raw as { normalized?: Record<string, unknown> } | null)?.normalized ?? {}) as Record<string, unknown>;
      if (raw && !(Array.isArray(norm["cohosts"]) && (norm["cohosts"] as unknown[]).length)) {
        await admin
          .from("property_listing_raw_data")
          .update({ normalized: { ...norm, cohosts: [{ name: null, role: "co-anfitrião (repasse automático nas reservas)" }] } } as never)
          .eq("property_id", propertyId);
      }
    } catch (e) {
      console.error("[channex-webhook] cohosts", e);
    }
  }
}

async function aplicarReserva(supabaseAdmin: SupabaseAdmin, payload: unknown) {
  const booking = await resolveBooking(payload);
  if (!booking) throw new Error("Payload sem dados de reserva reconhecíveis.");

  const codigo =
    booking.unique_id ?? booking.ota_reservation_code ?? booking.id ?? booking.revision_id ?? null;
  if (!codigo) throw new Error("Reserva sem código identificador.");

  const room = booking.rooms?.[0] ?? {};
  /* IDENTIFICADORES DO CANAL SÓ VALEM SE FOREM UUID (23/09/2026).
     O quarto/tarifa vinham do corpo do webhook e eram concatenados num filtro
     de busca. Um valor com vírgula ou ponto mudava o filtro e podia amarrar a
     reserva ao imóvel errado — de outro anfitrião, inclusive. */
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const somenteUuid = (v: unknown): string | null =>
    typeof v === "string" && UUID.test(v.trim()) ? v.trim() : null;
  const roomTypeId = somenteUuid(room.room_type_id);

  // Reserva oficial do imóvel (API, nunca iCal): grava em property_reservations.
  await gravarReservaOficial(supabaseAdmin, booking, roomTypeId);

  // Guarda a revisão completa, sem perder nenhum campo.
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  await saveRawRecords([
    { entity_type: "booking_revision", channex_id: String(booking._revisionId ?? booking.revision_id ?? codigo), parent_id: booking._bookingId ?? null, payload: booking, source: "webhook" },
  ]);

  // Booking Acknowledge (obrigatório): só depois de gravar com sucesso. Idempotente.
  if (booking._revisionId) {
    const { ackBookingRevision } = await import("@/lib/channex-ari.server");
    const ack = await ackBookingRevision(booking._revisionId, booking._bookingId ?? null);
    if (!ack.ok) throw new Error("Falha ao confirmar (ACK) a revisão na Channex.");
  }

  // Reserva nova/alterada/cancelada: reexporta a disponibilidade real (Channex → PriceLabs).
  const { syncPilotAvailability } = await import("@/lib/channex-mapping.server");
  const chProp = typeof (booking as Record<string, unknown>).property_id === "string" ? String((booking as Record<string, unknown>).property_id) : null;
  await syncPilotAvailability(null, chProp).catch((e) => console.error("[channex] sync disponibilidade", e));
}

/**
 * PEDIDO DE RESERVA (Request to Book) e seu desfecho (04/12/2026). `payload.bms` traz a reserva solicitada (quartos,
 * hóspede, código); `reservation_request` traz também a conversa (`message_thread_id`); aceite/recusa trazem só o
 * código — a conversa vem do pedido original. Nenhuma linha de reserva é criada aqui: a reserva aceita chega como
 * `booking_new` com o identificador da Channex, e o pedido recusado nunca vira reserva (conferido no banco).
 */
async function aplicarPedidoDeReserva(admin: SupabaseAdmin, evento: "reservation_request" | "accepted_reservation" | "declined_reservation", payload: unknown) {
  const body = asRecord(asRecord(payload)?.["payload"]);
  const bms = asRecord(body?.["bms"]);
  if (!body || !bms) return;
  const room = asRecord(Array.isArray(bms["rooms"]) ? (bms["rooms"] as unknown[])[0] : null);
  const code = txt(bms["channel_reservation_code"]);
  const checkin = txt(room?.["checkin_date"]) ?? txt(bms["arrival_date"]);
  const checkout = txt(room?.["checkout_date"]) ?? txt(bms["departure_date"]);
  if (!code || !checkin || !checkout) return;
  const propertyId = await imovelDoQuarto(admin, txt(room?.["room_type_id"]), txt(bms["property_id"]) ?? txt(body["property_id"]));
  if (!propertyId) return;
  const c = asRecord(bms["customer"]);
  const guest = [txt(c?.["name"]), txt(c?.["surname"])].filter(Boolean).join(" ").trim() || null;
  const { notifyBookingEvent, conversationOfThread } = await import("@/lib/booking-notifications.server");
  if (evento === "accepted_reservation") {
    await notifyBookingEvent(admin, propertyId, { kind: "accepted", code, guest, checkin, checkout });
    return;
  }
  let thread = txt(body["message_thread_id"]);
  if (!thread) {
    const { data } = await admin
      .from("channex_raw_records")
      .select("payload")
      .eq("entity_type", "webhook:reservation_request")
      .eq("payload->payload->bms->>channel_reservation_code", code)
      .order("first_seen_at", { ascending: false })
      .limit(1);
    thread = txt(asRecord(asRecord((data?.[0] as { payload?: unknown } | undefined)?.payload)?.["payload"])?.["message_thread_id"]);
  }
  const conversationId = await conversationOfThread(admin, thread);
  await notifyBookingEvent(admin, propertyId, evento === "reservation_request"
    ? { kind: "request", code, conversationId, guest, checkin, checkout }
    : { kind: "declined", code, conversationId, guest, checkin, checkout });
}

/** Puxa revisões ainda não confirmadas (feed) e processa + confirma cada uma. */
export async function puxarFeedReservas(): Promise<{ recebidas: number; processadas: number; falhas: string[] }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const res = await channexGet<{ data?: Array<Record<string, unknown>> }>(`/booking_revisions/feed`);
  const itens = res?.data ?? [];
  let processadas = 0;
  const falhas: string[] = [];
  for (const item of itens) {
    try {
      await aplicarReserva(supabaseAdmin, item);
      processadas += 1;
    } catch (e) {
      falhas.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { recebidas: itens.length, processadas, falhas };
}

/** Processa os itens pendentes da fila. Seguro para rodar em paralelo/repetidamente. */
/** Eventos do webhook da Channex conhecidos em 01/12/2026; fora daqui = novidade registrada. */
export const KNOWN_CHANNEX_EVENTS: ReadonlySet<string> = new Set([
  "ari", "message", "new_message", "inquiry", "alteration_request", "review", "published_review", "rate_error",
  "message_thread_booking_assigned", "reservation_request", "accepted_reservation", "declined_reservation",
  "updated_channel", "new_channel", "activate_channel", "deactivate_channel", "disconnect_channel", "sync_error",
  "booking_unmapped_room", "booking_unmapped_rate",
]);

/** Fase 39: conferência do Preço Básico após um webhook ARI (só anúncio mapeado de conta em Modo Full). */
async function alignBasePriceAfterAri(payload: unknown): Promise<void> {
  try {
    const p = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    const cpid = typeof p?.["property_id"] === "string" ? (p["property_id"] as string) : null;
    if (!cpid) return;
    // Só lotes com diária: mudanças só de disponibilidade/restrição não mexem na menor diária.
    const list = Array.isArray(p?.["payload"]) ? (p["payload"] as unknown[]) : [];
    if (!list.some((e) => !!e && typeof e === "object" && "rate" in (e as Record<string, unknown>))) return;
    const { propertyIdByChannexProperty, syncListingBasePriceToMinRate, ARI_ALIGN_MIN_INTERVAL_MS } = await import(
      "@/lib/channex-pricing-align.server"
    );
    const propertyId = await propertyIdByChannexProperty(cpid);
    if (!propertyId) return;
    await syncListingBasePriceToMinRate(propertyId, { minIntervalMs: ARI_ALIGN_MIN_INTERVAL_MS, source: "webhook:ari" });
  } catch (e) {
    /* silent — base price alignment must not fail the ARI queue item */
    console.warn("[channex-webhook] alinhamento do Preço Básico", e instanceof Error ? e.message : String(e));
  }
}

export async function processarFilaChannex(limite = 20): Promise<{ processados: number; falhas: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: pendentes } = await supabaseAdmin
    .from("fila_webhooks_channex")
    .select("id, payload, tentativas, created_at")
    .eq("processado", false)
    // `availability_resync` tem processamento próprio no cron (`availability-resync.server.ts`).
    .or("evento.is.null,evento.neq.availability_resync")
    .order("id", { ascending: true })
    .limit(limite);

  let processados = 0;
  let falhas = 0;
  for (const item of pendentes ?? []) {
    try {
      const evento = eventOf(item.payload);
      // Reservas e mensagens são tratadas; os demais eventos são apenas marcados como lidos.
      if (evento === "message" || evento === "new_message") {
        const { handleChannexMessage } = await import("@/lib/channex-messages.server");
        await handleChannexMessage(item.payload, { arrivedAtIso: typeof item.created_at === "string" ? item.created_at : undefined });
      } else if (evento === "ari") {
        // Calendário do Airbnb: importado na hora (somente leitura).
        const { importAriWebhook } = await import("@/lib/calendar-import.server");
        await importAriWebhook(item.payload);
        // Fase 39: a ferramenta de preços acabou de publicar diárias; se a menor mudou, o Preço Básico do anúncio
        // (Modo Full) acompanha. Trava de 10 min por imóvel (lotes chegam em rajada); nunca derruba o item da fila.
        await alignBasePriceAfterAri(item.payload);
      } else if (!evento || evento.startsWith("booking")) {
        await aplicarReserva(supabaseAdmin, item.payload);
      } else if (evento === "reservation_request" || evento === "accepted_reservation" || evento === "declined_reservation") {
        // Pedido de reserva (04/12/2026): o bruto já está em `webhook:<evento>`; a reserva em si chega depois como
        // `booking`/`booking_new` (com booking_id). Aqui só o aviso à equipe — sem reler entidades da Channex.
        await aplicarPedidoDeReserva(supabaseAdmin, evento, item.payload);
      } else if (evento === "alteration_request" || evento === "review" || evento === "published_review" || evento === "rate_error") {
        // 100% dos dados (01/12/2026): eventos que antes só ficavam no bruto agora têm destino próprio
        const ev = await import("@/lib/channex-platform-events.server");
        if (evento === "alteration_request") await ev.applyAlterationRequest(supabaseAdmin, item.payload);
        else if (evento === "rate_error") await ev.alertRateError(supabaseAdmin, item.payload);
        else await ev.applyReviewWebhook(supabaseAdmin, item.payload);
      } else {
        // Tipo de evento nunca visto (01/12/2026): registra a novidade (só o nome) para a administração saber
        if (evento && !KNOWN_CHANNEX_EVENTS.has(evento)) {
          console.info("[channex-discovery] evento novo do webhook", evento);
          const { saveRawRecords } = await import("@/lib/channex-raw.server");
          await saveRawRecords([
            { entity_type: "discovery:webhook_event", channex_id: evento, payload: { event: evento, seen_at: new Date().toISOString() }, source: "discovery" },
          ]).catch(() => 0);
        }
        // Qualquer outro evento (quarto, propriedade, tarifa, canal, anúncio...):
        // relê as entidades da Channex e grava tudo (throttle de 5 min no banco).
        const { syncChannexEntities } = await import("@/lib/channex-entity-sync.server");
        await syncChannexEntities({ source: `webhook:${evento}` });
      }
      // Mensagem/reserva/calendário: aproveita o evento para reler o anúncio se estiver antigo (>2h).
      {
        const pid = asRecord(item.payload)?.["property_id"];
        if (typeof pid === "string" && evento !== null && !evento.startsWith("booking_unmapped")) {
          const { refreshListingsIfStale } = await import("@/lib/channex-listing.server");
          await refreshListingsIfStale(pid).catch((e) => console.error("[webhook] releitura do anúncio", e));
        }
      }
      await supabaseAdmin
        .from("fila_webhooks_channex")
        .update({ processado: true, processado_em: new Date().toISOString(), erro: null })
        .eq("id", item.id);
      processados += 1;
    } catch (e) {
      falhas += 1;
      const tentativas = (item.tentativas ?? 0) + 1;
      await supabaseAdmin
        .from("fila_webhooks_channex")
        .update({
          tentativas,
          erro: e instanceof Error ? e.message : String(e),
          // Após 5 tentativas paramos de reprocessar para não travar a fila.
          processado: tentativas >= 5,
          processado_em: tentativas >= 5 ? new Date().toISOString() : null,
        })
        .eq("id", item.id);
    }
  }
  return { processados, falhas };
}

/** Guarda o JSON bruto na fila. */
export async function enfileirarWebhookChannex(payload: unknown): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ev = eventOf(payload);
  const root = asRecord(payload);
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  await saveRawRecords([
    { entity_type: `webhook:${ev ?? "unknown"}`, channex_id: crypto.randomUUID(), channex_property_id: typeof root?.["property_id"] === "string" ? (root["property_id"] as string) : null, payload, source: "webhook" },
  ]).catch(() => 0);
  const { error } = await supabaseAdmin.from("fila_webhooks_channex").insert({
    payload: payload as never,
    evento: eventOf(payload),
  });
  if (error) throw new Error(error.message);
}
