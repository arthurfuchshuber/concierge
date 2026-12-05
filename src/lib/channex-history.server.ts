import { richReservationFields } from "@/lib/reservation-rich";
import { otaGuestAccountId } from "@/lib/channex-guest-identity";
import { keepKnownGuestId } from "@/lib/channex-guest-identity.server";
/**
 * Carga retroativa (backfill) de tudo que a Channex expõe do passado para os
 * imóveis piloto: reservas (com contatos do hóspede), conversas + mensagens do
 * Airbnb e avaliações. Idempotente — pode rodar quantas vezes quiser.
 * Somente leitura na Channex; nada é enviado ao Airbnb.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = "https://app.channex.io/api/v1";

async function get(path: string): Promise<any> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  const res = await fetch(`${BASE}${path}`, { headers: { "user-api-key": key, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Channex ${res.status} em ${path}`);
  return res.json();
}

async function getAll(path: string, max = 50): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= max; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const json = await get(`${path}${sep}pagination[page]=${page}&pagination[limit]=100`);
    const rows = (json?.data ?? []) as any[];
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const clean = (s: unknown) => (typeof s === "string" && s.trim() ? s.trim() : null);

type Listing = { property_id: string; airbnb_listing_id: string };

export type BackfillResult = { reservations: number; conversations: number; messages: number; reviews: number; raw: number };

const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export async function backfillChannexHistory(): Promise<BackfillResult> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { saveRawRecords, channexPropertyOf } = await import("@/lib/channex-raw.server");
  const { primaryListingId, refreshListingAliases } = await import("@/lib/channex-listing.server");
  await refreshListingAliases();
  const { data: rows } = await admin.from("property_listing_raw_data").select("property_id, airbnb_listing_id, channex_property_id, channex_room_type_id");
  const typed = (rows ?? []) as Array<Listing & { channex_property_id: string | null; channex_room_type_id: string | null }>;
  // Propriedade Channex só identifica o imóvel quando há UM imóvel nela (ex.: Studios dividem a mesma).
  const cpCount = new Map<string, number>();
  for (const r of typed) if (r.channex_property_id) cpCount.set(r.channex_property_id, (cpCount.get(r.channex_property_id) ?? 0) + 1);
  const byChannexProperty = new Map<string, string>(typed.filter((r) => r.channex_property_id && cpCount.get(r.channex_property_id) === 1).map((r) => [String(r.channex_property_id), r.property_id]));
  const byRoomType = new Map<string, string>(typed.filter((r) => r.channex_room_type_id).map((r) => [String(r.channex_room_type_id), r.property_id]));
  const { data: twinRows } = await admin.from("channex_twin_links").select("property_id, twin_room_type_id, twin_channex_property_id").eq("status", "active");
  for (const t of (twinRows ?? []) as Array<{ property_id: string; twin_room_type_id: string | null; twin_channex_property_id: string | null }>) {
    if (t.twin_room_type_id) byRoomType.set(t.twin_room_type_id, t.property_id);
    if (t.twin_channex_property_id && !cpCount.has(t.twin_channex_property_id)) cpCount.set(t.twin_channex_property_id, 1);
  }
  const byListing = new Map<string, string>(typed.map((l) => [String(l.airbnb_listing_id), l.property_id]));
  const result: BackfillResult = { reservations: 0, conversations: 0, messages: 0, reviews: 0, raw: 0 };

  const propOf = (item: any) => {
    const cp = channexPropertyOf(item);
    const a = item?.attributes ?? {};
    const listing = String(a?.meta?.listing_id ?? a?.ota_listing_id ?? "");
    const roomType = String(a?.rooms?.[0]?.room_type_id ?? a?.room_type_id ?? "");
    return (listing ? byListing.get(primaryListingId(listing)) : undefined)
      ?? (roomType ? byRoomType.get(roomType) : undefined)
      ?? (cp ? byChannexProperty.get(String(cp)) : undefined) ?? null;
  };
  const saveAll = async (entity: string, items: any[], parent?: string) => {
    result.raw += await saveRawRecords(
      items.map((it) => ({
        entity_type: entity,
        channex_id: String(it?.id ?? ""),
        parent_id: parent ?? null,
        channex_property_id: channexPropertyOf(it),
        property_id: propOf(it),
        payload: it,
      })),
    );
  };

  // 0) Estrutura completa da conta: imóveis, quartos, tarifas, canais, revisões.
  for (const [entity, path] of [
    ["property", "/properties"],
    ["room_type", "/room_types"],
    ["rate_plan", "/rate_plans"],
    ["channel", "/channels"],
    ["booking_revision", "/booking_revisions"],
  ] as const) {
    const items = await getAll(path).catch((e) => { console.error("[channex-history]", path, e); return []; });
    await saveAll(entity, items);
  }

  // 1) Reservas (todas que a Channex devolver) com contatos do hóspede e financeiro.
  const bookings = await getAll("/bookings").catch(() => []);
  await saveAll("booking", bookings);
  const threadToBooking = new Map<string, any>();
  for (const b of bookings) {
    const a = b.attributes ?? {};
    const propertyId = propOf(b);
    if (!propertyId || !a.arrival_date || !a.departure_date) continue;
    const c = a.customer ?? {};
    const main = [c.name, c.surname].filter(Boolean).join(" ").trim();
    const extraNames = ((a.guests ?? a.rooms?.[0]?.guests ?? []) as any[])
      .map((g) => [g.name, g.surname].filter(Boolean).join(" ").trim())
      .filter(Boolean);
    const contacts = {
      code: clean(a.ota_reservation_code),
      unique_id: clean(a.unique_id),
      names: Array.from(new Set([main, ...extraNames].filter(Boolean))),
      phones: Array.from(new Set([digits(c.phone)].filter((p) => p.length >= 8))),
      emails: Array.from(new Set([clean(c.mail)].filter(Boolean))),
      language: clean(c.language),
      ota_thread_id: clean(a.meta?.thread_id),
      // Porta 1 da memória do hóspede: conta do hóspede na OTA (repete entre reservas)
      ota_guest_id: otaGuestAccountId(a),
    };
    if (contacts.ota_thread_id) threadToBooking.set(contacts.ota_thread_id, contacts);
    const rooms = (a.rooms ?? []) as any[];
    // o identificador do hóspede já descoberto nunca é apagado por um payload mascarado (01/12/2026)
    const { data: anterior } = await admin
      .from("property_reservations")
      .select("guest_contacts")
      .eq("property_id", propertyId)
      .eq("source", "channex")
      .eq("external_uid", String(a.booking_id ?? b.id))
      .maybeSingle();
    const guestContacts = keepKnownGuestId(contacts, (anterior as { guest_contacts?: unknown } | null)?.guest_contacts);
    const { error } = await admin.from("property_reservations").upsert(
      {
        property_id: propertyId,
        source: "channex",
        external_uid: String(a.booking_id ?? b.id),
        checkin_date: a.arrival_date,
        checkout_date: a.departure_date,
        guest_hint: main || null,
        raw_summary: contacts.code ? `Reserva ${contacts.code}` : null,
        status: a.status === "cancelled" ? "cancelled" : "confirmed",
        synced_at: new Date().toISOString(),
        guest_contacts: guestContacts as never,
        amount: num(a.amount),
        currency: clean(a.currency),
        ota_commission: num(a.ota_commission),
        payment_collect: clean(a.payment_collect),
        payment_type: clean(a.payment_type),
        ota_name: clean(a.ota_name),
        occupancy: (a.occupancy ?? rooms[0]?.occupancy ?? null) as never,
        daily_rates: rooms.map((r) => ({ room_type_id: r.room_type_id, rate_plan_id: r.rate_plan_id, amount: r.amount, days: r.days })) as never,
        raw_payload: b as never,
        // Modalidade, política de cancelamento DA RESERVA e valores (17/10/2026).
        ...richReservationFields(a),
      } as never,
      { onConflict: "property_id,source,external_uid" },
    );
    if (!error) result.reservations++;
    else console.error("[channex-history] reserva", b.id, error.message);
  }
  // Reservas da API substituem as do iCal nos imóveis tocados (vínculos migrados antes).
  try {
    const touched = Array.from(new Set(bookings.map((b: any) => propOf(b)).filter(Boolean))) as string[];
    const { reconcileIcalWithApi } = await import("@/lib/stay-dedup.server");
    await reconcileIcalWithApi(touched);
  } catch (e) {
    console.error("[channex-history] conciliação iCal", e);
  }

  // 2) Conversas + mensagens do Airbnb.
  const threads = await getAll("/message_threads").catch((e) => { console.error("[channex-history] threads", e); return []; });
  await saveAll("message_thread", threads);
  for (const t of threads) {
    const a = t.attributes ?? {};
    // Conversas importadas podem vir sem listing_id; o vínculo vem pela propriedade Channex (1 anúncio por propriedade no piloto).
    const propertyId =
      byListing.get(String(a.meta?.listing_id ?? "")) ?? byChannexProperty.get(String(t.relationships?.property?.data?.id ?? ""));
    if (!propertyId) {
      // Sem imóvel conhecido: ainda assim guarda todas as mensagens brutas.
      const msgs = await getAll(`/message_threads/${t.id}/messages`, 20).catch(() => []);
      await saveAll("message", msgs, String(t.id));
      continue;
    }
    const guestName =
      threadToBooking.get(String(a.ota_message_thread_id ?? ""))?.names?.[0] ??
      clean(String(a.title ?? "").replace(/^(Inquiry|Reservation|Booking|Message) from\s+/i, ""));
    const sessionId = `airbnb:${t.id}`;
    const { data: existing } = await admin
      .from("property_chat_conversations")
      .select("id")
      .eq("property_id", propertyId)
      .eq("guest_session_id", sessionId)
      .maybeSingle();
    let convId = existing?.id as string | undefined;
    if (!convId) {
      const { data: created, error: cErr } = await admin
        .from("property_chat_conversations")
        .insert({
          property_id: propertyId,
          guest_session_id: sessionId,
          guest_name: guestName,
          status: "resolved",
          ai_paused: false,
          created_at: a.inserted_at ? `${a.inserted_at}Z` : undefined,
          last_message_at: a.last_message_received_at ? `${a.last_message_received_at}Z` : a.inserted_at ? `${a.inserted_at}Z` : undefined,
        } as never)
        .select("id")
        .single();
      if (cErr) console.error("[channex-history] conversa", t.id, cErr.message);
      convId = created?.id as string | undefined;
      if (!convId) continue;
      result.conversations++;
    }

    const msgs = await getAll(`/message_threads/${t.id}/messages`, 20).catch(() => []);
    await saveAll("message", msgs, String(t.id));
    const { data: known } = await admin
      .from("property_chat_messages")
      .select("external_id")
      .eq("conversation_id", convId)
      .not("external_id", "is", null);
    const seen = new Set(((known ?? []) as Array<{ external_id: string }>).map((k) => k.external_id));
    const toInsert = msgs
      .filter((m) => m.id && !seen.has(String(m.id)) && clean(m.attributes?.message))
      .map((m) => {
        const guest = String(m.attributes?.sender ?? "") === "guest";
        return {
          conversation_id: convId,
          role: guest ? "user" : "assistant",
          content: String(m.attributes.message),
          sender_type: guest ? "guest" : "human",
          channel: "airbnb",
          external_id: String(m.id),
          delivery_status: "delivered",
          created_at: m.attributes?.inserted_at ? `${m.attributes.inserted_at}Z` : undefined,
        };
      });
    if (toInsert.length) {
      const { error } = await admin.from("property_chat_messages").insert(toInsert as never);
      if (error) console.error("[channex-history] mensagens", t.id, error.message);
      else result.messages += toInsert.length;
    }
  }

  // 3) Avaliações → anúncio do imóvel (indexadas como conhecimento da IA).
  const reviews = await getAll("/reviews").catch(() => []);
  await saveAll("review", reviews);
  const perProperty = new Map<string, any[]>();
  for (const r of reviews) {
    const a = r.attributes ?? {};
    const propertyId = byListing.get(String(a.meta?.listing_id ?? ""));
    const content = clean(a.content);
    if (!propertyId || !content) continue;
    const list = perProperty.get(propertyId) ?? [];
    list.push({ id: String(a.id ?? r.id), content: content.slice(0, 2000), score: a.overall_score ?? null, reply: clean(a.reply?.reply ?? a.reply), received_at: a.received_at ?? a.inserted_at ?? null });
    perProperty.set(propertyId, list);
  }
  for (const [propertyId, list] of perProperty) {
    const { data: row } = await admin.from("property_listing_raw_data").select("normalized").eq("property_id", propertyId).maybeSingle();
    const normalized = { ...(((row as any)?.normalized ?? {}) as Record<string, unknown>), reviews: list };
    await admin.from("property_listing_raw_data").update({ normalized } as never).eq("property_id", propertyId);
    result.reviews += list.length;
  }

  return result;
}
