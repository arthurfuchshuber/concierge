/**
 * EVENTOS DA PLATAFORMA QUE AINDA NÃO TINHAM DESTINO (01/12/2026, diretiva "100% dos dados da Channex").
 *
 * Antes, `alteration_request`, `review`, `published_review` e `rate_error` só ficavam no bruto
 * (`channex_raw_records`) e disparavam a releitura de entidades. Agora cada um tem destino:
 *  - PEDIDO DE ALTERAÇÃO (`alteration_request`): registro do sistema na conversa da reserva (a IA e a equipe leem:
 *    o Airbnb não manda o cartão "Alteração solicitada" como mensagem) + encaminhamento e push à equipe, porque
 *    só o anfitrião aceita ou recusa na plataforma. Quando a alteração é aplicada, a revisão da reserva já grava
 *    "antes → agora" (`reservationChangeNote`).
 *  - AVALIAÇÃO (`review` / `published_review`): o objeto inteiro fica na reserva (`ota_reviews`, por id; equipe e
 *    memória, nunca a IA de atendimento); a do HÓSPEDE sobre a estadia, se não estiver oculta, entra também nas
 *    avaliações do anúncio (`normalized.reviews`, mesmo formato da carga do histórico, de onde o Dossiê tira só o
 *    "Public review").
 *  - ERRO DE TARIFA/CALENDÁRIO (`rate_error`): alerta em `ai_alerts` + push aos administradores, no máximo um por
 *    imóvel e tipo a cada 6 h.
 * Tudo idempotente; `syncPendingPlatformEvents` (relógio da memória do hóspede, a cada 5 min) reaplica o que um
 * webhook perdido deixou para trás. Nunca lança para quem chama; logs só com códigos.
 */
import { PLATFORM_CHANGE_REASON } from "@/lib/guest-ai-incidents/contracts";
import { alterationRequestNote, reviewEntryOf, type ReviewEntry } from "@/lib/channex-platform-events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

const RATE_ERROR_DEDUPE_MS = 6 * 3_600_000;
const LISTING_REVIEWS_MAX = 200;

const inner = (payload: unknown): Record<string, unknown> | null => {
  const root = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const p = root?.["payload"];
  return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : null;
};

async function reservationByBooking(admin: Admin, bookingId: unknown) {
  if (typeof bookingId !== "string" || !bookingId) return null;
  const { data } = await admin
    .from("property_reservations")
    .select("id, property_id, checkin_date, checkout_date, occupancy, guest_hint, status, ota_reviews")
    .eq("source", "channex")
    .eq("external_uid", bookingId)
    .maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

/** Pedido de alteração da reserva feito na plataforma. */
export async function applyAlterationRequest(admin: Admin, payload: unknown, now = new Date()): Promise<"noted" | "skipped"> {
  try {
    const p = inner(payload);
    const bms = p?.["bms"] && typeof p["bms"] === "object" ? (p["bms"] as Record<string, unknown>) : null;
    if (!p || !bms) return "skipped";
    const r = await reservationByBooking(admin, bms["booking_id"]);
    if (!r) return "skipped";
    // estadia já encerrada: nada a fazer (evento atrasado ou reprocessado)
    if (typeof r["checkout_date"] === "string" && r["checkout_date"] < now.toISOString().slice(0, 10)) return "skipped";
    const resolved = p["resolved"] === true;
    const note = alterationRequestNote(
      { checkin: r["checkin_date"] as string | null, checkout: r["checkout_date"] as string | null, occupancy: r["occupancy"] },
      bms,
      resolved,
    );
    const { data: convs } = await admin
      .from("property_chat_conversations")
      .select("id, status, guest_name, handoff_reason")
      .eq("reservation_id", r["id"])
      .like("guest_session_id", "airbnb:%")
      .limit(3);
    const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
    let noted = false;
    for (const c of (convs ?? []) as Array<{ id: string; status: string | null; guest_name: string | null; handoff_reason?: string | null }>) {
      const { data: dup } = await admin
        .from("property_chat_messages")
        .select("id")
        .eq("conversation_id", c.id)
        .eq("sender_type", "system")
        .eq("content", note)
        .gte("created_at", since)
        .limit(1);
      if (Array.isArray(dup) && dup.length) continue;
      await admin.from("property_chat_messages").insert({
        conversation_id: c.id,
        role: "assistant",
        content: note,
        sender_type: "system",
        channel: "airbnb",
        delivery_status: "delivered",
      });
      noted = true;
      if (resolved) {
        const { noLaterRequest } = await import("@/lib/guest-ai/data/alteration-request.server");
        if (await noLaterRequest(admin, String(bms["booking_id"]), p["id"]))
          await (await import("@/lib/guest-ai-incidents/queue-release.server")).releasePlatformChange(admin, c.id);
        continue;
      }
      // o que já esperava a equipe não some: o pedido entra junto do motivo que estava lá (M7.5.86)
      const waiting = c.status === "needs_human" ? (c.handoff_reason ?? "").trim() : "";
      const reason = !waiting ? PLATFORM_CHANGE_REASON : waiting.includes(PLATFORM_CHANGE_REASON) ? waiting : `${waiting} ${PLATFORM_CHANGE_REASON}`;
      // só o anfitrião aceita ou recusa na plataforma: a equipe é avisada (nunca rebaixa conversa já assumida)
      await admin
        .from("property_chat_conversations")
        .update({ status: "needs_human", handoff_reason: reason, handoff_urgency: "normal", handoff_at: now.toISOString() })
        .eq("id", c.id)
        .neq("status", "assigned");
      try {
        const { getPropertyNotifiableUsers, sendHandoffPush } = await import("@/lib/handoff.server");
        const userIds = await getPropertyNotifiableUsers(admin, String(r["property_id"]));
        const { data: prop } = await admin.from("properties").select("name").eq("id", r["property_id"]).maybeSingle();
        await sendHandoffPush(admin, {
          userIds,
          conversationId: c.id,
          propertyName: (prop as { name?: string } | null)?.name ?? null,
          guestName: c.guest_name ?? (r["guest_hint"] as string | null) ?? null,
          guestMessage: null,
          checkinDate: (r["checkin_date"] as string | null) ?? null,
          reason: PLATFORM_CHANGE_REASON,
          urgency: "normal",
          bodyText: note,
        });
      } catch {
        console.error("[channex-eventos] push do pedido de alteração");
      }
    }
    return noted ? "noted" : "skipped";
  } catch {
    console.error("[channex-eventos] pedido de alteração");
    return "skipped";
  }
}

/** Avaliação (do hóspede sobre a estadia ou do anfitrião sobre o hóspede). */
export async function applyReviewWebhook(admin: Admin, payload: unknown): Promise<"linked" | "skipped"> {
  try {
    const p = inner(payload);
    if (!p) return "skipped";
    const entry = reviewEntryOf(p);
    if (!entry) return "skipped";
    const r = await reservationByBooking(admin, p["booking_id"]);
    if (!r) return "skipped";
    const current = r["ota_reviews"] && typeof r["ota_reviews"] === "object" ? (r["ota_reviews"] as Record<string, unknown>) : {};
    const prev = current[entry.id] as ReviewEntry | undefined;
    if (!prev || JSON.stringify(prev) !== JSON.stringify(entry)) {
      const { error } = await admin
        .from("property_reservations")
        .update({ ota_reviews: { ...current, [entry.id]: entry } })
        .eq("id", r["id"]);
      if (error) {
        console.error("[channex-eventos] avaliação na reserva", error.code ?? "erro");
        return "skipped";
      }
    }
    if (entry.reviewer_role === "guest" && !entry.hidden && entry.listing_content) await upsertListingReview(admin, String(r["property_id"]), entry);
    return "linked";
  } catch {
    console.error("[channex-eventos] avaliação");
    return "skipped";
  }
}

async function upsertListingReview(admin: Admin, propertyId: string, e: ReviewEntry): Promise<void> {
  const { data: row } = await admin.from("property_listing_raw_data").select("normalized").eq("property_id", propertyId).maybeSingle();
  if (!row) return;
  const normalized = (((row as { normalized?: unknown }).normalized ?? {}) as Record<string, unknown>) || {};
  const list = Array.isArray(normalized["reviews"]) ? (normalized["reviews"] as Array<Record<string, unknown>>) : [];
  const item = { id: e.id, content: e.listing_content!.slice(0, 2000), score: e.overall_score, reply: e.reply, received_at: e.submitted_at };
  const idx = list.findIndex((x) => String(x["id"]) === e.id);
  if (idx >= 0 && JSON.stringify(list[idx]) === JSON.stringify(item)) return;
  const next = idx >= 0 ? list.map((x, i) => (i === idx ? item : x)) : [item, ...list];
  next.sort((a, b) => String(b["received_at"] ?? "").localeCompare(String(a["received_at"] ?? "")));
  await admin
    .from("property_listing_raw_data")
    .update({ normalized: { ...normalized, reviews: next.slice(0, LISTING_REVIEWS_MAX) } })
    .eq("property_id", propertyId);
}

const brl = (v: number | undefined) => (typeof v === "number" ? `R$ ${v.toLocaleString("pt-BR")}` : "valor anterior desconhecido");

/** Autocura do `price_too_low` (Fase 39): nunca lança; sem imóvel único vinculado, não faz nada. */
async function healPriceTooLow(channexPropertyId: string) {
  try {
    const { propertyIdByChannexProperty, syncListingBasePriceToMinRate, RATE_ERROR_ALIGN_MIN_INTERVAL_MS } = await import(
      "@/lib/channex-pricing-align.server"
    );
    const propertyId = await propertyIdByChannexProperty(channexPropertyId);
    if (!propertyId) return null;
    return await syncListingBasePriceToMinRate(propertyId, { force: true, minIntervalMs: RATE_ERROR_ALIGN_MIN_INTERVAL_MS, source: "rate_error:price_too_low" });
  } catch (e) {
    /* silent — self-heal failure must not block the rate-error alert */
    console.warn("[channex-eventos] autocura do Preço Básico", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Erro de tarifa/calendário recusado pelo canal. */
export async function alertRateError(admin: Admin, payload: unknown, now = new Date()): Promise<boolean> {
  try {
    const p = inner(payload);
    const type = typeof p?.["error_type"] === "string" ? (p["error_type"] as string).replace(/[^a-z0-9_]/gi, "").slice(0, 40) : "desconhecido";
    const channexProperty = typeof p?.["property_id"] === "string" ? (p["property_id"] as string) : null;
    const kind = `channex_rate_error_${type || "desconhecido"}`;
    // Fase 39 — autocura: `price_too_low` = diária abaixo do Preço Básico do anúncio. Alinha o Preço Básico à
    // menor diária da ferramenta de preços ANTES da deduplicação, para que um novo lote recusado também cure.
    const heal = type === "price_too_low" && channexProperty ? await healPriceTooLow(channexProperty) : null;
    const since = new Date(now.getTime() - RATE_ERROR_DEDUPE_MS).toISOString();
    let q = admin.from("ai_alerts").select("id").eq("kind", kind).gte("created_at", since).limit(1);
    if (channexProperty) q = q.contains("metadata", { channex_property_id: channexProperty });
    const { data: recent } = await q;
    if (Array.isArray(recent) && recent.length) return false;
    const { data: prop } = channexProperty
      ? await admin.from("channex_raw_records").select("payload").eq("entity_type", "property").eq("channex_id", channexProperty).maybeSingle()
      : { data: null };
    const title = (prop as { payload?: { attributes?: { title?: string } } } | null)?.payload?.attributes?.title ?? null;
    const text =
      type === "price_too_low"
        ? heal?.updated && heal.oldPrice === heal.newPrice
          ? `O Airbnb recusou uma tarifa por estar abaixo do mínimo${title ? ` (${title})` : ""}. O Preço Básico (${brl(heal.newPrice)}) já acompanha a menor diária da ferramenta de precificação: a diária recusada está fora do período que ela precifica.`
          : heal?.updated
          ? `O Airbnb recusou uma tarifa por estar abaixo do mínimo${title ? ` (${title})` : ""}. Autocura: Preço Básico ajustado de ${brl(heal.oldPrice)} para ${brl(heal.newPrice)} (menor diária da ferramenta de precificação) para destravar as próximas diárias.`
          : `O Airbnb recusou uma tarifa por estar abaixo do mínimo${title ? ` (${title})` : ""}. Confira os preços na ferramenta de precificação.`
        : `O canal recusou uma atualização de tarifa ou calendário (${type})${title ? ` em ${title}` : ""}.`;
    const { error } = await admin.from("ai_alerts").insert({
      kind,
      severity: "warning",
      title: "Erro de tarifa no canal",
      detail: text,
      metadata: {
        channex_property_id: channexProperty,
        error_type: type,
        ...(heal ? { base_price_align: { updated: heal.updated, reason: heal.reason ?? null, old_price: heal.oldPrice ?? null, new_price: heal.newPrice ?? null } } : {}),
      },
    });
    if (error) return false;
    const { notifySaasAdmins } = await import("@/lib/saas-admin-push.server");
    await notifySaasAdmins({ title: "Erro de tarifa no canal", body: text, data: { tag: kind } });
    return true;
  } catch {
    console.error("[channex-eventos] erro de tarifa");
    return false;
  }
}

/**
 * Autocura: reaplica as avaliações recebidas por webhook que ainda não estão na reserva (webhook perdido, ou
 * recebidas antes desta versão). Barato: só banco, nenhuma chamada à Channex.
 */
export async function syncPendingPlatformEvents(admin: Admin, opts: { limit?: number } = {}): Promise<{ reviews: number }> {
  let applied = 0;
  try {
    const { data } = await admin
      .from("channex_raw_records")
      .select("payload")
      .in("entity_type", ["webhook:review", "webhook:published_review"])
      .order("first_seen_at", { ascending: false })
      .limit(opts.limit ?? 300);
    const rows = (data ?? []) as Array<{ payload: unknown }>;
    const cache = new Map<string, Record<string, unknown> | null>();
    for (const row of rows) {
      const p = inner(row.payload);
      const entry = p ? reviewEntryOf(p) : null;
      const booking = typeof p?.["booking_id"] === "string" ? (p["booking_id"] as string) : null;
      if (!entry || !booking) continue;
      if (!cache.has(booking)) cache.set(booking, await reservationByBooking(admin, booking));
      const r = cache.get(booking);
      if (!r) continue;
      const have = (r["ota_reviews"] as Record<string, unknown> | null)?.[entry.id];
      if (have) continue;
      if ((await applyReviewWebhook(admin, row.payload)) === "linked") {
        applied += 1;
        cache.delete(booking);
      }
    }
  } catch {
    console.error("[channex-eventos] autocura");
  }
  return { reviews: applied };
}
