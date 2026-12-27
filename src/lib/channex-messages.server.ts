/**
 * Conector de mensagens Airbnb via Channex (inbound + outbound).
 *
 * Segurança:
 *  - Só responde em imóveis com linha em `property_listing_raw_data` (piloto)
 *    E com `airbnb_ai_enabled = true` (chave liga/desliga no painel) — a IA
 *    de atendimento é um ponto de extensão (`guest-ai/slot.server`); sem
 *    implementação instalada, a conversa vai para a equipe (needs_human).
 *  - Se não for possível identificar com certeza o anúncio da conversa, a
 *    mensagem NÃO é respondida (evita responder com dados do imóvel errado).
 *  - Pausa humana / handoff respeitados (mesma regra do WhatsApp/Guia).
 */
import type { Resend } from "@/lib/airbnb-delivery-check.server";
import { channexFetch } from "@/lib/channex-call-log.server";
import { staffAgreementEnabled } from "@/lib/staff-agreement";
import type { TurnWait } from "@/lib/turn-queue-metric.server";

/** Base da API Channex conforme o ambiente (staging só quando CHANNEX_ENV=staging). */
export function channexBase(): string {
  return process.env["CHANNEX_ENV"] === "staging" ? "https://staging.channex.io/api/v1" : "https://app.channex.io/api/v1";
}

function apiKey(): string {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  return key;
}

async function channex<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await channexFetch(`${channexBase()}${path}`, {
    ...init,
    headers: { "user-api-key": apiKey(), Accept: "application/json", "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Channex ${res.status} ${body.slice(0, 200)}`.trim());
  }
  return (await res.json()) as T;
}

/**
 * Reserva confirmada e vigente (ou futura) vinculada a esta conversa do Airbnb.
 * Sem reserva confirmada (ex.: consulta pré-reserva), dados sensíveis ficam bloqueados.
 */
async function hasConfirmedReservation(
  admin: any,
  propertyId: string,
  m: Inbound,
): Promise<{ ok: boolean; checkin: string | null; checkout: string | null; bookingId: string | null; code: string | null; pendingBookingId?: string | null }> {
  const today = new Date().toISOString().slice(0, 10);
  const no: { ok: false; checkin: null; checkout: null; bookingId: null; code: null; pendingBookingId?: string | null } = { ok: false, checkin: null, checkout: null, bookingId: null, code: null };
  let bookingId = m.bookingId;
  let otaThreadId: string | null = null;
  if (m.threadId) {
    const t = await channex<{ data?: any }>(`/message_threads/${m.threadId}`).catch(() => null);
    bookingId = bookingId ?? str(t?.data?.relationships?.booking?.data?.id);
    otaThreadId = str(t?.data?.attributes?.ota_message_thread_id);
  }
  const { data: rows } = await admin
    .from("property_reservations")
    .select("external_uid, checkin_date, checkout_date, status, guest_contacts, guest_hint")
    .eq("property_id", propertyId)
    .eq("status", "confirmed")
    .gte("checkout_date", today);
  const match = ((rows ?? []) as any[]).find(
    (r) =>
      (bookingId && r.external_uid === bookingId) ||
      (otaThreadId && r.guest_contacts?.ota_thread_id === otaThreadId),
  );
  if (match) {
    return {
      ok: true,
      checkin: match.checkin_date,
      checkout: match.checkout_date,
      bookingId: bookingId ?? null,
      code: str(match.guest_contacts?.code) ?? str(match.guest_hint),
    };
  }
  // a conversa da Channex já aponta para uma reserva que ainda não chegou ao nosso banco (corrida de webhooks)
  return bookingId ? { ...no, pendingBookingId: bookingId } : no;
}

/** Código da reserva já gravada no banco para um booking da Channex (só banco, sem rede). */
async function codeForBooking(admin: any, propertyId: string, bookingId: string): Promise<string | null> {
  const { data: rows } = await admin
    .from("property_reservations")
    .select("guest_contacts, guest_hint, status")
    .eq("property_id", propertyId)
    .eq("external_uid", bookingId)
    .eq("status", "confirmed")
    .limit(1);
  const r = (rows ?? [])[0] as { guest_contacts?: { code?: unknown } | null; guest_hint?: unknown; status?: string } | undefined;
  if (r && r.status === "confirmed") return str(r.guest_contacts?.code) ?? str(r.guest_hint);
  return null;
}

/**
 * VÍNCULO NA CHEGADA DA RESERVA (10/11/2026, caso Karen): a mensagem do hóspede pode chegar ANTES da reserva
 * (o "Sim" chegou 19 s antes do booking). Quando a reserva é gravada, as conversas do Airbnb do mesmo imóvel
 * ainda sem vínculo (últimos 7 dias, até 5) são conferidas na Channex: a que aponta para este booking é ligada
 * pelo CÓDIGO da reserva (regra de sempre). Nunca lança.
 */
export async function linkAirbnbConversationsForBooking(
  admin: any,
  p: { propertyId: string; bookingId: string; code: string | null; otaThreadId?: string | null },
): Promise<number> {
  try {
    if (!p.code) return 0;
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { data: convs } = await admin
      .from("property_chat_conversations")
      .select("id, guest_session_id")
      .eq("property_id", p.propertyId)
      .is("reservation_id", null)
      .like("guest_session_id", "airbnb:%")
      .gte("last_message_at", since)
      .order("last_message_at", { ascending: false })
      .limit(5);
    let linked = 0;
    const link = await import("@/lib/chat/conversation-link.server");
    for (const c of (convs ?? []) as Array<{ id: string; guest_session_id: string }>) {
      const threadId = c.guest_session_id.slice("airbnb:".length);
      const t = await channex<{ data?: any }>(`/message_threads/${threadId}`).catch(() => null);
      const threadBooking = str(t?.data?.relationships?.booking?.data?.id);
      const otaThread = str(t?.data?.attributes?.ota_message_thread_id);
      const same = (threadBooking && threadBooking === p.bookingId) || (!!p.otaThreadId && otaThread === p.otaThreadId);
      if (!same) continue;
      if (await link.linkConversationByCode(admin, { conversationId: c.id, propertyId: p.propertyId, code: p.code })) linked++;
    }
    return linked;
  } catch (e) {
    console.error("[channex-messages] vínculo na chegada da reserva falhou", e);
    return 0;
  }
}

type Inbound = {
  messageId: string | null;
  otaMessageId?: string | null;
  text: string;
  sender: string;
  threadId: string | null;
  bookingId: string | null;
  channexPropertyId: string | null;
  guestName: string | null;
  attachments?: string[];
  /** A Channex marcou `have_attachment`, mesmo que o caminho do anexo não tenha vindo. */
  haveAttachment?: boolean;
};

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : null;
}

/**
 * Anexos do webhook. A Channex manda caminho RELATIVO ("attachments/<thread>/<msg>/<uuid>.jpeg");
 * ele vira a URL canônica da API (que exige o header `user-api-key` no download).
 */
export function parseAttachments(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const a of v) {
    const raw = typeof a === "string" ? a : (str((a as any)?.url) ?? str((a as any)?.link));
    const url = raw?.trim();
    if (!url) continue;
    if (/^https?:\/\//.test(url)) out.push(url);
    else if (/^\/?attachments\//.test(url)) out.push(`${channexBase()}/${url.replace(/^\/+/, "")}`);
  }
  return out.slice(0, 6);
}

/** URLs da própria Channex exigem a chave de API no download. */
export function isChannexUrl(url: string): boolean {
  try {
    return /(^|\.)channex\.io$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function parseChannexMessage(payload: unknown): Inbound | null {
  const root = (payload ?? {}) as Record<string, any>;
  const p = (root.payload ?? root.data?.attributes ?? root) as Record<string, any>;
  const attachments = parseAttachments(p.attachments);
  const text = str(p.message) ?? str(p.text) ?? "";
  // Foto sem texto: a Channex manda `message: null` + `have_attachment: true`. Isso é mensagem válida.
  const hasAttachment = p.have_attachment === true || attachments.length > 0;
  if (!text && !hasAttachment) return null;
  return {
    messageId: str(p.id) ?? str(p.ota_message_id),
    otaMessageId: str(p.ota_message_id),
    text,
    sender: String(p.sender ?? p.meta?.role ?? "guest").toLowerCase(),
    threadId: str(p.message_thread_id) ?? str(p.thread_id),
    bookingId: str(p.booking_id) ?? str(root.booking_id) ?? str(root.data?.attributes?.booking_id),
    channexPropertyId: str(p.property_id) ?? str(root.property_id),
    guestName: str(p.guest_name) ?? str(p.meta?.name) ?? str(p.sender_name),
    attachments,
    ...(p.have_attachment === true ? { haveAttachment: true } : {}),
  };
}

export type GuestPhotoFile = { url: string; mime: string; bytes: Uint8Array };

/** Baixa as fotos do hóspede (com a chave da Channex quando for URL dela). Nunca lança. */
export async function downloadGuestPhotos(urls: string[]): Promise<GuestPhotoFile[]> {
  const chKey = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  const files: GuestPhotoFile[] = [];
  for (const url of urls) {
    try {
      const authed = !!chKey && isChannexUrl(url);
      let res = await fetch(url, authed ? { headers: { "user-api-key": chKey! } } : undefined);
      if (!res.ok && chKey && !authed) res = await fetch(url, { headers: { "user-api-key": chKey } });
      if (!res.ok) continue;
      const mime = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0]!.trim().toLowerCase();
      if (!mime.startsWith("image/")) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > 8_000_000) continue;
      files.push({ url, mime, bytes });
    } catch (e) {
      console.warn("[channex-messages] falha ao baixar foto", e);
    }
  }
  return files;
}

/** Extensão do arquivo a partir do MIME real (jpeg, png, webp...). */
export function extFromMime(mime: string): string {
  const sub = (mime.split("/")[1] ?? "jpeg").split("+")[0]!.toLowerCase().replace(/[^a-z0-9]/g, "");
  return sub === "jpg" || !sub ? "jpeg" : sub;
}

/**
 * Guarda a foto no bucket privado "chat-attachments" para o operador ver a miniatura.
 * Caminho: <property_id>/<conversation_id>/<uuid>.<ext>. NUNCA lança: se o upload falhar
 * (rede, timeout), devolve null e o webhook segue normalmente, só sem a miniatura.
 */
export async function persistGuestPhotoAttachment(
  admin: any,
  p: { propertyId: string; conversationId: string; file: GuestPhotoFile },
): Promise<{ path: string; mime: string; sizeBytes: number } | null> {
  try {
    const path = `${p.propertyId}/${p.conversationId}/${crypto.randomUUID()}.${extFromMime(p.file.mime)}`;
    const { error } = await admin.storage
      .from("chat-attachments")
      .upload(path, p.file.bytes, { contentType: p.file.mime, upsert: false });
    if (error) {
      console.warn("[channex-messages] upload da foto falhou", error.message ?? error);
      return null;
    }
    return { path, mime: p.file.mime, sizeBytes: p.file.bytes.byteLength };
  } catch (e) {
    console.warn("[channex-messages] upload da foto falhou", e);
    return null;
  }
}

/** Descreve fotos do hóspede com modelo de visão para a IA "ver" a imagem. Nunca lança. */
type ListingRow = {
  property_id: string;
  owner_id: string;
  airbnb_listing_id: string;
  channex_room_type_id: string | null;
  airbnb_ai_enabled: boolean;
};

function findListingId(obj: unknown, depth = 0): string | null {
  if (!obj || typeof obj !== "object" || depth > 4) return null;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (/listing_id$/i.test(k) && str(v)) return str(v);
    const nested = findListingId(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

/** Descobre com segurança a qual imóvel piloto a conversa pertence. */
export async function resolveListing(admin: any, m: Inbound): Promise<ListingRow | null> {
  const { data: rows } = await admin
    .from("property_listing_raw_data")
    .select("property_id, owner_id, airbnb_listing_id, channex_room_type_id, airbnb_ai_enabled");
  const listings = (rows ?? []) as ListingRow[];
  if (!listings.length) return null;

  // 1) Reserva oficial conhecida → imóvel interno → anúncio (inclusive gêmeos).
  if (m.bookingId) {
    const { data: r } = await admin
      .from("property_reservations")
      .select("property_id")
      .eq("external_uid", m.bookingId)
      .eq("source", "channex")
      .maybeSingle();
    const propertyId = r?.property_id as string | undefined;
    if (propertyId) {
      const direct = listings.find((l) => l.property_id === propertyId);
      if (direct) return direct;
      // Reserva feita no anúncio gêmeo → resolve para o anúncio principal do par.
      const { data: tw } = await admin
        .from("channex_twin_links")
        .select("property_id, primary_listing_id")
        .eq("property_id", propertyId)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      if (tw) {
        const hit =
          listings.find((l) => l.airbnb_listing_id === tw.primary_listing_id) ??
          listings.find((l) => l.property_id === tw.property_id);
        if (hit) return hit;
      }
    }
  }
  // 1b) Propriedade Channex do gêmeo (evento traz property_id).
  if (m.channexPropertyId) {
    const { data: tw } = await admin
      .from("channex_twin_links")
      .select("property_id, primary_listing_id")
      .eq("twin_channex_property_id", m.channexPropertyId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    if (tw) {
      const hit =
        listings.find((l) => l.airbnb_listing_id === tw.primary_listing_id) ??
        listings.find((l) => l.property_id === tw.property_id);
      if (hit) return hit;
    }
  }
  // 2) Conversa na Channex expõe o listing id do Airbnb.
  if (m.threadId) {
    const t = await channex<{ data?: unknown }>(`/message_threads/${m.threadId}`).catch(() => null);
    const raw = findListingId(t?.data);
    if (raw) {
      // Anúncio gêmeo (mesma unidade física) resolve para o anúncio principal.
      const { resolvePrimaryListingId } = await import("@/lib/channex-listing.server");
      const listingId = await resolvePrimaryListingId(raw);
      return listings.find((l) => l.airbnb_listing_id === listingId) ?? null;
    }
  }
  return null; // incerto → não responde
}

/** Link de anúncio do próprio Airbnb (sugestão de portfólio, 12/11/2026): o único link que atravessa a limpeza. */
export const AIRBNB_LISTING_LINK = /https:\/\/(?:www\.)?airbnb\.com(?:\.br)?\/rooms\/\d{6,24}\b/g;

/** O chat do Airbnb não renderiza Markdown: remove marcações antes do envio. */
export function toAirbnbPlainText(text: string): string {
  // O Airbnb bloqueia mensagens com links (message_has_prohibited_content); só o link de anúncio do Airbnb passa.
  const kept: string[] = [];
  const guarded = text.replace(AIRBNB_LISTING_LINK, (u) => {
    kept.push(u);
    return `\u0000L${kept.length - 1}\u0000`;
  });
  return stripForAirbnb(guarded).replace(/\u0000L(\d+)\u0000/g, (_, i) => kept[Number(i)] ?? "");
}

function stripForAirbnb(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/(https?:\/\/|www\.)\S+/gi, "")
    .replace(/\b[\w-]+\.(com|gl|ly|br|net|org|app|io)(\/\S*)?\b/gi, "")
    .replace(/[ \t]*:[ \t]*(?=\n|$)/g, ".")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1$2")
    .replace(/(^|[^\w_])_([^_\n]+)_(?!\w)/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*\*\s+/gm, "- ")
    .replace(/\*/g, "")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Remetente ESTRITO (IA, 05/11/2026): `expectedChannelId` é a conta resolvida e validada pela política
 * de identidade de envio (`airbnb_sender_pref` do próprio tenant, anúncio do imóvel da conversa). Em modo
 * estrito NÃO existe fallback silencioso: se a preferida falhar, ou se a conta que de fato enviaria (preferida
 * ou canal da thread) não for a esperada, a função LANÇA e nada é enviado.
 */
export interface StrictSenderOptions {
  expectedChannelId: string;
}

export class StrictSenderError extends Error {
  constructor(readonly code: "preferred_sender_failed" | "sender_mismatch" | "sender_unresolved", readonly detail: string | null) {
    super(code);
    this.name = "StrictSenderError";
  }
}

/**
 * `onDoubt` roda uma vez, quando o envio fica sem resposta confiável e ANTES de a conversa ser conferida. Sem conseguir
 * confirmar, lança `DeliveryUnconfirmedError` e nada sai por outro caminho. `resend` só no turno da IA: sem ele, em
 * dúvida o envio para (mensagem escrita por pessoa nunca é repetida sozinha).
 */
export async function sendChannexThreadMessage(threadId: string, text: string, strict?: StrictSenderOptions, onDoubt?: () => Promise<void>, resend?: Resend): Promise<string> {
  const { DeliveryUnconfirmedError, SEND_TIMEOUT_MS, SendSupersededError, deliveryTrace } = await import("@/lib/airbnb-delivery-check.server");
  // Conta escolhida no seletor de assinatura: envio direto no Airbnb; no fluxo humano uma recusa certa cai na Channex.
  const { sendAsPreferredSenderDetailed } = await import("@/lib/airbnb-direct-sender.server");
  const trace = deliveryTrace(threadId, text, resend, onDoubt);
  const direct = await sendAsPreferredSenderDetailed(threadId, text, strict?.expectedChannelId, trace);
  if (direct.outcome === "sent") return direct.messageId;
  if (direct.outcome === "unconfirmed") throw new DeliveryUnconfirmedError();
  if (direct.outcome === "superseded") throw new SendSupersededError();
  if (!strict && direct.outcome === "failed") console.error("[airbnb-direct] envio direto falhou, usando Channex", direct.reason);
  if (strict) {
    if (direct.outcome === "failed") throw new StrictSenderError("preferred_sender_failed", direct.reason);
    const channelThatSends = direct.outcome === "preferred_is_mapped" ? direct.channelId : direct.threadChannelId;
    if (channelThatSends !== strict.expectedChannelId) throw new StrictSenderError("sender_mismatch", channelThatSends);
  }
  const { kindOfStatus } = await import("@/lib/provider-http.server");
  try {
    const res = await channexFetch(`${channexBase()}/message_threads/${threadId}/messages`, {
      method: "POST",
      headers: { "user-api-key": apiKey(), Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ message: { message: text } }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const body = await res.text();
    if (res.ok) {
      const id = str((JSON.parse(body) as { data?: { id?: string } } | null)?.data?.id);
      if (id) return id;
      // Aceito sem o id: pode ter chegado, e só a conversa diz.
      throw new Error("resposta sem o id da mensagem");
    }
    if (kindOfStatus(res.status) !== "unknown") throw new RefusedByPlatform(`Channex ${res.status} ${body.slice(0, 200)}`.trim());
  } catch (e) {
    if (e instanceof RefusedByPlatform) throw e;
    console.error("[channex-messages] envio sem resposta confiável", e instanceof Error ? e.message : e);
  }
  const seen = await trace.check();
  if (typeof seen === "object") return seen.found;
  throw new DeliveryUnconfirmedError();
}

/** Recusa certa da plataforma: a mensagem não chegou ao hóspede. */
class RefusedByPlatform extends Error {}

/**
 * FOTO OU ARQUIVO DO ATENDENTE no chat do Airbnb (Fase 59, 22/12/2026). Dois passos da API oficial: guarda o arquivo
 * (`POST /attachments`) e manda a mensagem só com ele (`POST /bookings/:id/messages`; texto junto faria o arquivo ser
 * ignorado). Sai sempre pela conta do anúncio: o fornecedor não documenta anexo pela conta escolhida em "Assinar
 * como". Sem repetição automática: o segundo passo sem resposta pode ter chegado ao hóspede (`ProviderError.kind`).
 */
export async function sendChannexAttachment(threadId: string, file: { base64: string; name: string; mime: string }): Promise<string | null> {
  const { providerJson, ProviderError } = await import("@/lib/provider-http.server");
  const headers = { "user-api-key": apiKey() };
  const call = async (method: "GET" | "POST", path: string, body?: unknown) => {
    const run = () => providerJson("Airbnb", `${channexBase()}${path}`, { method, headers, body }, body ? 60_000 : 20_000);
    if (method === "GET") return run();
    const { recordChannexWrite } = await import("@/lib/channex-call-log.server");
    try {
      const out = await run();
      await recordChannexWrite({ method, path, body, status: 200 });
      return out;
    } catch (e) {
      const status = e instanceof ProviderError ? e.status : null;
      await recordChannexWrite({ method, path, body, status, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  };
  let bookingId: string | null = null;
  let attachmentId: string | null = null;
  try {
    const thread = (await call("GET", `/message_threads/${encodeURIComponent(threadId)}`)) as any;
    bookingId = str(thread?.data?.relationships?.booking?.data?.id);
    if (bookingId) {
      const saved = (await call("POST", "/attachments", {
        attachment: { file: file.base64, file_name: file.name, file_type: file.mime },
      })) as any;
      attachmentId = str(saved?.data?.id);
    }
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : null;
    // Até aqui nada foi ao hóspede, qualquer que seja a falha.
    throw new ProviderError("Airbnb", "rejected", status);
  }
  if (!bookingId) throw new ProviderError("Airbnb", "not_found", null);
  if (!attachmentId) throw new ProviderError("Airbnb", "rejected", null);
  const sent = (await call("POST", `/bookings/${encodeURIComponent(bookingId)}/messages`, { message: { attachment_id: attachmentId } })) as any;
  return str(sent?.data?.id);
}

/**
 * Entrega no chat do Airbnb uma mensagem nascida fora do webhook (resposta do
 * atendente levada pela IA, ou atendente digitando no ConciergeIA). Higieniza
 * o texto, envia pela Channex, grava com status e reporta falhas.
 */
export async function deliverToAirbnbThread(
  admin: any,
  p: {
    conversationId: string;
    threadId: string;
    propertyId: string;
    text: string;
    senderType: "ai" | "human";
    senderUserId?: string | null;
    skipInsert?: boolean;
    /** IA: remetente estrito (sem fallback silencioso de conta). Ausente = fluxo humano inalterado.
     *  `{ unresolved }`: a política não resolveu a conta ⇒ nada é enviado, falha registrada e equipe avisada. */
    strictSender?: StrictSenderOptions | { unresolved: string };
    /** Só o turno da IA: até quando pode tentar de novo e a barreira relida, sem contar a linha desta mensagem. */
    resend?: { until: number; allowed: (ownRowId: string | null) => Promise<boolean> };
  },
): Promise<{ ok: boolean; messageId?: string; externalId: string | null; text: string; failure?: string }> {
  const text = toAirbnbPlainText(p.text);
  if (!text) return { ok: false, externalId: null, text };
  // TRAVA DE DUPLICATA (12/11/2026): a IA nunca reenvia o mesmo texto da última mensagem nossa em menos de 60 s.
  if (p.senderType === "ai") {
    try {
      const { data: last } = await admin
        .from("property_chat_messages")
        .select("content, created_at")
        .eq("conversation_id", p.conversationId)
        .eq("role", "assistant")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { isDuplicateRecentReply } = await import("@/lib/chat/burst-guard");
      if (isDuplicateRecentReply(last as never, text, Date.now())) {
        console.warn("[channex-messages] resposta duplicada da IA não reenviada");
        return { ok: false, externalId: null, text, failure: "duplicate_suppressed" };
      }
    } catch {
      /* silent — duplicate check read failure proceeds with send */
    }
  }
  let externalId: string | null = null;
  // `queued` = sem confirmação: nem "enviada" nem "não entregue", até o aviso da plataforma provar que chegou.
  let status: "sent" | "failed" | "queued" = "sent";
  let failure: string | undefined;
  const row = (deliveryStatus: string) => ({
    conversation_id: p.conversationId,
    role: "assistant",
    content: text,
    sender_type: p.senderType,
    sender_user_id: p.senderUserId ?? null,
    channel: "airbnb" as never,
    external_id: externalId,
    delivery_status: deliveryStatus,
  });
  // Em dúvida, a mensagem entra na conversa ANTES da conferência: o aviso da plataforma chega nesse meio-tempo e, sem a
  // linha, seria lido como anfitrião falando direto no Airbnb (pausaria a IA e repetiria a mensagem na conversa).
  let early: string | null = null;
  const onDoubt = async () => {
    if (p.skipInsert || early) return;
    const { data: ins, error } = await admin.from("property_chat_messages").insert(row("queued")).select("id").single();
    if (error) console.error("[channex-messages] mensagem em conferência não gravada", error.message);
    early = (ins as { id?: string } | null)?.id ?? null;
  };
  const resend = p.resend && { until: p.resend.until, allowed: () => p.resend!.allowed(early) };
  try {
    const strict = p.strictSender;
    if (strict && "unresolved" in strict) throw new StrictSenderError("sender_unresolved", strict.unresolved);
    externalId = await sendChannexThreadMessage(p.threadId, text, strict, onDoubt, resend);
  } catch (e) {
    if (e instanceof Error && e.name === "SendSupersededError") {
      // Não é falha: a mensagem nova do hóspede ou a pessoa na conversa assume. Sem linha gravada, nada fica na conversa.
      if (early) await admin.from("property_chat_messages").update({ delivery_status: "failed" }).eq("id", early).eq("delivery_status", "queued");
      return { ok: false, externalId: null, text, failure: "superseded" };
    }
    const unconfirmed = e instanceof Error && e.name === "DeliveryUnconfirmedError";
    status = unconfirmed ? "queued" : "failed";
    failure = e instanceof StrictSenderError ? e.code : unconfirmed ? "unconfirmed" : "delivery_failed";
    const msg =
      e instanceof StrictSenderError
        ? `conta remetente configurada não pôde enviar (${e.code}${e.detail ? `: ${e.detail}` : ""}); nada foi enviado por outra conta`
        : e instanceof Error
          ? e.message
          : String(e);
    console.error("[channex-messages] entrega ao Airbnb falhou", msg);
    try {
      const { data: prop } = await admin.from("properties").select("name").eq("id", p.propertyId).maybeSingle();
      const { reportDeliveryFailure } = await import("@/lib/delivery-failure.server");
      await reportDeliveryFailure(admin, {
        conversationId: p.conversationId,
        propertyId: p.propertyId,
        channel: "airbnb",
        propertyName: (prop as { name?: string } | null)?.name ?? "",
        guestName: null,
        guestMessage: "",
        detail: /prohibited_content/.test(msg) ? "conteúdo proibido pela plataforma" : msg.slice(0, 120),
        uncertain: unconfirmed,
      } as never);
    } catch (err) {
      console.error("[channex-messages] alerta de falha não registrado", err);
    }
  }
  let messageId: string | undefined;
  if (!p.skipInsert) {
    const chat = admin.from("property_chat_messages");
    // O aviso que chegou no meio pode já ter confirmado a linha: a dúvida nunca apaga uma confirmação.
    const { data: ins } = !early
      ? await chat.insert(row(status)).select("id").single()
      : status === "sent"
        ? await chat.update({ external_id: externalId, delivery_status: status }).eq("id", early).select("id").single()
        : await chat.update({ delivery_status: status }).eq("id", early).eq("delivery_status", "queued").select("id").maybeSingle();
    // O id já é de outra linha (o aviso chegou antes da nossa): a mensagem fica enviada, sem repetir o id.
    if (early && !ins && status === "sent") await admin.from("property_chat_messages").update({ delivery_status: status }).eq("id", early);
    messageId = (ins as { id?: string } | null)?.id ?? early ?? undefined;
    await admin
      .from("property_chat_conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", p.conversationId);
  }
  return { ok: status === "sent", messageId, externalId, text, failure };
}

/**
 * Monta o conteúdo e as colunas de anexo da mensagem do hóspede (texto e/ou foto).
 * Baixa a foto e a guarda no storage para a miniatura do operador. Falha em
 * qualquer etapa nunca derruba o webhook.
 */
export async function buildGuestPhotoMessage(
  admin: any,
  p: { text: string; urls: string[]; haveAttachment: boolean; propertyId: string; conversationId: string },
): Promise<{ content: string; attachmentFields: Record<string, unknown> }> {
  let content = p.text;
  if (p.urls.length === 0) {
    if (!content && p.haveAttachment) {
      // Foto sem texto e sem caminho utilizável: a mensagem não pode sumir em silêncio.
      content = "[Foto enviada pelo hóspede — não foi possível visualizar]";
    }
    return { content, attachmentFields: {} };
  }
  const files = await downloadGuestPhotos(p.urls);
  const n = p.urls.length;
  const label = n > 1 ? `${n} fotos enviadas` : "Foto enviada";
  const tag = files[0] ? `[${label} pelo hóspede]` : `[${label} pelo hóspede — não foi possível visualizar]`;
  content = content ? `${content}\n${tag}` : tag;

  const saved = files[0] ? await persistGuestPhotoAttachment(admin, { propertyId: p.propertyId, conversationId: p.conversationId, file: files[0] }) : null;
  const attachmentFields: Record<string, unknown> = saved
    ? {
        attachment_path: saved.path,
        attachment_type: "image",
        attachment_mime: saved.mime,
        attachment_size_bytes: saved.sizeBytes,
        attachment_name: `foto-airbnb.${extFromMime(saved.mime)}`,
      }
    : // Sem arquivo guardado: mantém o tipo, sem caminho.
      { attachment_type: "image", attachment_name: "foto-airbnb" };
  return { content, attachmentFields };
}

/** Processa um evento `message` da fila Channex. */
export async function handleChannexMessage(payload: unknown, opts: { arrivedAtIso?: string } = {}): Promise<void> {
  const m = parseChannexMessage(payload);
  if (!m || !m.threadId) return;
  if (m.sender !== "guest") {
    // Mensagem programada do Airbnb: só registra, sem pausar a IA.
    // Anfitrião falando de verdade → IA se cala nessa conversa (10 min, renovável).
    const automated = isAutomatedHostMessage(payload, m.text);
    await pauseOnHostMessage(m, automated).catch((e: unknown) => console.error("[channex-messages] pausa falhou", e));
    return;
  }

  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");

  // Idempotência: mesma mensagem não é processada duas vezes.
  // Reenvios da Channex podem trazer outro `id` com o mesmo `ota_message_id`: checa ambos,
  // senão cada reenvio empurrava a janela de resposta para frente.
  const extIds = [m.messageId, m.otaMessageId].filter((v): v is string => !!v);
  if (extIds.length) {
    const { data: dup } = await admin
      .from("property_chat_messages")
      .select("id")
      .eq("channel", "airbnb" as never)
      .in("external_id", extIds)
      .limit(1);
    if (dup?.length) return;
  }

  const listing = await resolveListing(admin, m);
  if (!listing) {
    // ALERTA (auditoria 14/11/2026): antes só havia um warn. Mensagem de hóspede sem anúncio resolvido fica sem
    // resposta e sem aviso à equipe. Sem imóvel não há dono a notificar com segurança (multi-tenant), então o
    // registro sai com marca fixa e SEM texto do hóspede, para alarme de log/monitoramento.
    console.error("[ALERTA][channex-messages] mensagem de hóspede sem anúncio resolvido — NINGUÉM respondeu", {
      threadId: m.threadId,
      bookingId: m.bookingId ?? null,
      channexPropertyId: m.channexPropertyId ?? null,
    });
    return;
  }

  const sessionId = `airbnb:${m.threadId}`;
  const { data: existing } = await admin
    .from("property_chat_conversations")
    .select("id, status, ai_paused, paused_until, assigned_to")
    .eq("property_id", listing.property_id)
    .eq("guest_session_id", sessionId)
    .maybeSingle();

  let convId: string;
  let aiPaused = false;
  let convStatus: string | null = "ai";
  if (existing?.id) {
    convId = existing.id as string;
    const { resolvePause, shouldReleaseHostTakeover } = await import("@/lib/chat/pause");
    aiPaused = await resolvePause(admin, convId, existing as never);
    // Pausa vencida: o `assigned` deixado pelo anfitrião do Airbnb (sem responsável) volta para a IA (16/11/2026).
    if (shouldReleaseHostTakeover(existing as never, aiPaused)) {
      await admin.from("property_chat_conversations").update({ status: "ai" }).eq("id", convId).eq("status", "assigned").is("assigned_to", null).eq("ai_paused", false);
      convStatus = "ai";
    } else {
      convStatus = (existing as { status?: string | null }).status ?? null;
    }
  } else {
    const { data: created, error } = await admin
      .from("property_chat_conversations")
      .insert({
        property_id: listing.property_id,
        guest_session_id: sessionId,
        guest_name: m.guestName,
        status: "ai",
        ai_paused: false,
      })
      .select("id")
      .single();
    if (error || !created) throw new Error(error?.message ?? "Falha ao criar conversa.");
    convId = created.id as string;
  }

  const guestMsgAt = new Date().toISOString();
  const { content, attachmentFields } = await buildGuestPhotoMessage(admin, {
    text: m.text,
    urls: m.attachments ?? [],
    haveAttachment: !!m.haveAttachment,
    propertyId: listing.property_id,
    conversationId: convId,
  });
  const { data: guestMsg, error: guestMsgErr } = await admin
    .from("property_chat_messages")
    .insert({
      conversation_id: convId,
      role: "user",
      content,
      sender_type: "guest",
      channel: "airbnb" as never,
      external_id: m.messageId,
      delivery_status: "delivered",
      ...attachmentFields,
    })
    .select("id, created_at")
    .single();

  // Reenvio simultâneo da Channex perdeu a corrida: o índice único (channel, external_id) já guardou a primeira
  // cópia. Esta execução encerra SEM gerar outro turno (23505 = unique_violation). Auditoria 14/11/2026.
  if ((guestMsgErr as { code?: string } | null)?.code === "23505") {
    console.warn("[channex-messages] reenvio simultâneo descartado pelo índice único", m.threadId);
    return;
  }

  await admin
    .from("property_chat_conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", convId);

  // por que o turno esperou até o disparo: só mede
  const waitLog = (await import("@/lib/turn-queue-metric.server")).startWaitLog();

  // Código da reserva liga a conversa à reserva oficial, mesmo com a IA pausada. ANTES da IA (07/11/2026):
  // o vínculo concluído e gravado evita que a sugestão rode com a conversa ainda sem reserva.
  try {
    const link = await import("@/lib/chat/conversation-link.server");
    const res = await hasConfirmedReservation(admin, listing.property_id, m).catch(() => null);
    let code = res?.code ?? null;
    // a conversa já aponta para uma reserva que ainda não chegou (corrida de webhooks): espera um pouco por ela
    // ANTES de chamar a IA, para nunca tratar um hóspede confirmado como consulta (caso Karen, 10/11/2026)
    if (!code && res?.pendingBookingId) {
      const { waitForReservationCode } = await import("@/lib/chat/reservation-wait");
      const bookingId = res.pendingBookingId;
      code = await waitLog.time("reservation_code", () => waitForReservationCode(() => codeForBooking(admin, listing.property_id, bookingId)), (c) => c !== null);
    }
    if (code) await link.linkConversationByCode(admin, { conversationId: convId, propertyId: listing.property_id, code });
  } catch (e) {
    console.error("[channex-messages] vínculo falhou", e);
  }

  const { data: prop } = await admin.from("properties").select("*").eq("id", listing.property_id).maybeSingle();
  const propertyName = (prop as { name?: string } | null)?.name ?? "";

  // FASE 57 (19/12/2026): push na CHEGADA só com humano no comando (chave desligada ou IA pausada) ou com chamado
  // ativo (`needs_human`/`assigned`): responsável, ou equipe. Condução autônoma da IA ⇒ nenhum push aqui; a equipe só é
  // avisada se a IA transferir (`runAirbnbAiTurn`).
  const humanInControl = !listing.airbnb_ai_enabled || aiPaused;
  const { guestMessagePushTarget } = await import("@/lib/push-lifecycle");
  const { pushGuestMessage } = await import("@/lib/handoff.server");
  const notifiedUserIds = await pushGuestMessage(admin, {
    target: guestMessagePushTarget(
      { status: convStatus, assigned_to: (existing as { assigned_to?: string | null } | null)?.assigned_to ?? null },
      humanInControl,
    ),
    propertyId: listing.property_id,
    conversationId: convId,
    propertyName,
    guestName: m.guestName,
    guestMessage: content,
  });

  // Chave desligada ou humano no controle → só registra (a equipe já foi avisada acima).
  if (humanInControl) {
    // M7.5.38: quem calou a IA foi a fala da equipe (não a chave do anúncio) ⇒ ela ainda lê entrada e saída, em silêncio.
    if (listing.airbnb_ai_enabled && aiPaused) {
      const { readGuestFactsInSilence } = await import("@/lib/guest-silent-facts.server");
      await readGuestFactsInSilence(admin, {
        surface: "airbnb",
        conversationId: convId,
        messageId: (guestMsg as { id?: string } | null)?.id,
        expectedOwnerId: listing.owner_id,
      });
    }
    return;
  }

  if (!prop) return;

  // ─── RAJADA (12/11/2026): respiro curto; se o hóspede já mandou outra mensagem, esta não gera resposta avulsa
  // (a mais nova responde o bloco inteiro). Falha de leitura ⇒ segue (nunca perder a resposta).
  const guestRow = guestMsg as { id?: string; created_at?: string } | null;
  const newerGuestMessage = async (): Promise<boolean> => {
    if (!guestRow?.id || !guestRow.created_at) return false;
    try {
      const { data } = await admin
        .from("property_chat_messages")
        .select("id")
        .eq("conversation_id", convId)
        .eq("role", "user")
        .eq("sender_type", "guest")
        .gt("created_at", guestRow.created_at)
        .neq("id", guestRow.id)
        .limit(1);
      return Array.isArray(data) && data.length > 0;
    } catch {
      return false;
    }
  };
  // ─── ESPERA ADAPTATIVA (M7.5.18 PR 2, chave GUEST_AI_ADAPTIVE_WAIT=on): o webhook só REGISTRA a mensagem no lote;
  // a espera (12 s, teto 20 s) acontece no turno despachado. Qualquer falha do registro ⇒ fluxo anterior abaixo.
  let lotId: string | null = null;
  let lateWebhook = false;
  const adaptive = await import("@/lib/adaptive-lot.server");
  if (adaptive.adaptiveWaitEnabled() && guestRow?.id && guestRow.created_at) {
    const arrivedAtIso = opts.arrivedAtIso ?? guestRow.created_at;
    await adaptive.resolveStaleAmbiguous(admin, convId);
    // S2 (webhook atrasado) é calculado ANTES do registro e guardado com a mensagem: se ela ficar adiada, o lote seguinte
    // usa o sinal da mensagem que o dispara (nunca reinferido por aproximação).
    const { measureWebhookDelayMs, isLateWebhook } = await import("@/lib/guest-ai/adaptive-wait");
    const root = (payload ?? {}) as Record<string, any>;
    const inner = (root.payload ?? root.data?.attributes ?? root) as Record<string, any>;
    const late = isLateWebhook(measureWebhookDelayMs(inner.inserted_at ?? root.inserted_at, Date.parse(arrivedAtIso)));
    const reg = await adaptive.registerLotMessage(admin, {
      conversationId: convId,
      propertyId: listing.property_id,
      messageId: guestRow.id,
      receivedAtIso: arrivedAtIso,
      lateWebhook: late,
    });
    if (reg) {
      lotId = reg.lotId;
      lateWebhook = late;
    }
  }
  if (!lotId) {
    const { AIRBNB_BURST_QUIET_MS } = await import("@/lib/chat/burst-guard");
    await waitLog.time("burst", () => new Promise((r) => setTimeout(r, AIRBNB_BURST_QUIET_MS)));
    if (await newerGuestMessage()) return;
  }

  await dispatchAirbnbAiTurn(admin, {
    ...(lotId ? { lotId, lateWebhook } : {}),
    convId,
    threadId: m.threadId,
    guestName: m.guestName,
    guestContent: content,
    propertyId: listing.property_id,
    ownerId: listing.owner_id,
    propertyName,
    guestMessageId: guestRow?.id ?? null,
    guestCreatedAt: guestRow?.created_at ?? null,
    notifiedUserIds,
    waits: waitLog.close(),
  });
}

/**
 * TURNO EM REQUISIÇÃO PRÓPRIA (17/11/2026, decisão do titular: mais tempo, raciocínio sem limite). O webhook é
 * encerrado pela plataforma em ~30 s; o turno passa a rodar em `/api/public/ia/turno`, disparado pelo banco
 * (`dispatch_guest_ai_turn`, pg_net com espera de 150 s), com os prazos de `LONG_TURN`. Se o disparo falhar, roda
 * aqui mesmo com os prazos curtos de antes (nunca perder a resposta). `GUEST_AI_TURN_DISPATCH=off` desliga.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function dispatchAirbnbAiTurn(admin: any, p: AirbnbAiTurn, env: Record<string, string | undefined> = process.env): Promise<"dispatched" | "inline"> {
  if ((env["GUEST_AI_TURN_DISPATCH"] ?? "on").trim().toLowerCase() !== "off" && p.guestMessageId) {
    const { dispatchStamp } = await import("@/lib/turn-queue-metric.server");
    const { requestTurnDispatch } = await import("@/lib/turn-dispatch.server");
    if (await requestTurnDispatch(admin, { ...airbnbTurnPayload(p), ...dispatchStamp(p.waits) }, "[channex-messages] disparo do turno falhou", env)) return "dispatched";
  }
  await runAirbnbAiTurn(admin, p);
  return "inline";
}

/** Corpo do disparo: só identificadores e o texto já gravado da mensagem (para o push de encaminhamento). */
export function airbnbTurnPayload(p: AirbnbAiTurn): Record<string, string | null> {
  return {
    lotId: p.lotId ?? null,
    lateWebhook: p.lateWebhook ? "1" : null,
    convId: p.convId,
    threadId: p.threadId,
    guestName: p.guestName,
    guestContent: p.guestContent,
    propertyId: p.propertyId,
    ownerId: p.ownerId,
    propertyName: p.propertyName,
    guestMessageId: p.guestMessageId,
    guestCreatedAt: p.guestCreatedAt,
    notifiedUserIds: p.notifiedUserIds?.length ? p.notifiedUserIds.join(",") : null,
    ...(p.credentialResumeOf ? { credentialResumeOf: p.credentialResumeOf } : {}),
    ...(p.afterTeam ? { afterTeam: p.afterTeam } : {}),
    ...(p.inquiryFollowUp ? { inquiryFollowUp: p.inquiryFollowUp } : {}),
  };
}

/** Fase 57: ids já avisados na chegada (lista separada por vírgula; só UUIDs, no máximo 200; inválido é descartado). */
export function parseNotifiedUserIds(v: unknown): string[] {
  if (typeof v !== "string" || !v) return [];
  return v
    .split(",")
    .map((x) => x.trim())
    .filter((x) => UUID_RE.test(x))
    .slice(0, 200);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Lê e valida o corpo recebido em `/api/public/ia/turno` (fail-closed: qualquer campo essencial inválido ⇒ null). */
export function parseAirbnbTurnPayload(body: unknown): AirbnbAiTurn | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const str = (k: string): string | null => (typeof b[k] === "string" ? (b[k] as string) : null);
  const convId = str("convId");
  const propertyId = str("propertyId");
  const guestMessageId = str("guestMessageId");
  const threadId = str("threadId");
  if (!convId || !UUID_RE.test(convId) || !propertyId || !UUID_RE.test(propertyId)) return null;
  if (!guestMessageId || !UUID_RE.test(guestMessageId) || !threadId) return null;
  const ownerId = str("ownerId");
  if (ownerId !== null && !UUID_RE.test(ownerId)) return null;
  const notified = parseNotifiedUserIds(b["notifiedUserIds"]);
  const lotId = str("lotId");
  if (lotId !== null && !UUID_RE.test(lotId)) return null;
  const credentialResumeOf = str("credentialResumeOf");
  if (credentialResumeOf !== null && !UUID_RE.test(credentialResumeOf)) return null;
  const afterTeam = str("afterTeam");
  if (afterTeam !== null && !UUID_RE.test(afterTeam)) return null;
  const inquiryFollowUp = str("inquiryFollowUp");
  if (inquiryFollowUp !== null && !UUID_RE.test(inquiryFollowUp)) return null;
  return {
    ...(lotId ? { lotId } : {}),
    ...(str("lateWebhook") === "1" ? { lateWebhook: true } : {}),
    convId,
    threadId,
    guestName: str("guestName"),
    guestContent: str("guestContent") ?? "",
    propertyId,
    ownerId,
    propertyName: str("propertyName") ?? "",
    guestMessageId,
    guestCreatedAt: str("guestCreatedAt"),
    ...(notified.length ? { notifiedUserIds: notified } : {}),
    ...(credentialResumeOf ? { credentialResumeOf } : {}),
    ...(afterTeam ? { afterTeam } : {}),
    ...(inquiryFollowUp ? { inquiryFollowUp } : {}),
  };
}

export interface AirbnbAiTurn {
  convId: string;
  threadId: string;
  guestName: string | null;
  /** Texto da mensagem do hóspede (vai no push de encaminhamento). */
  guestContent: string;
  propertyId: string;
  ownerId: string | null;
  propertyName: string;
  guestMessageId: string | null;
  guestCreatedAt: string | null;
  /**
   * Fase 57: quem já recebeu o push DESTA mensagem na chegada (chamado ativo). O push da transferência do mesmo
   * turno vai para o resto da equipe, sem repetir a mesma mensagem para as mesmas pessoas.
   */
  notifiedUserIds?: string[];
  /** M7.5.18 PR 2: lote da espera adaptativa (só com a chave GUEST_AI_ADAPTIVE_WAIT=on e o banco do PR 600). */
  lotId?: string | null;
  /** M7.5.18 PR 2: S2 — a mensagem-gatilho demorou mais de 8 s para chegar pelo webhook. */
  lateWebhook?: boolean;
  /** M7.1-CREDS-04 (etapa B): mensagem de origem da pendência; a reserva é conferida no banco antes de valer. */
  credentialResumeOf?: string;
  /** M7.5.94: reserva da leitura que achou uma pergunta esquecida pela equipe; conferida no banco antes de valer. */
  afterTeam?: string;
  /** M7.5.97: reserva da retomada de consulta parada; conferida no banco antes de valer. */
  inquiryFollowUp?: string;
  /** Por que este turno esperou até o disparo. Só medição. */
  waits?: TurnWait[];
}

/**
 * O TURNO DA IA no Airbnb, a partir de uma mensagem do hóspede JÁ GRAVADA: geração autônoma, barreira pré-envio,
 * encaminhamento e entrega. Extraído do webhook (16/11/2026, sem mudança de lógica) para que a varredura pós-pausa
 * use exatamente o mesmo caminho, a mesma barreira e as mesmas travas.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BOOKING_LINK_WAIT_MS = 45_000;

/** Decisão pura: esperar a reserva? Só sem reserva ligada e sem consulta registrada para a conversa. */
export function shouldAwaitBooking(state: { reservationLinked: boolean; hasInquiry: boolean }): boolean {
  return !state.reservationLinked && !state.hasInquiry;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function waitForBookingLink(admin: any, convId: string, threadId: string, maxMs = BOOKING_LINK_WAIT_MS, stepMs = 3_000): Promise<"linked" | "not_needed" | "timeout"> {
  try {
    const readLinked = async () => {
      const { data } = await admin.from("property_chat_conversations").select("reservation_id").eq("id", convId).maybeSingle();
      return !!(data as { reservation_id?: string | null } | null)?.reservation_id;
    };
    const { loadInquiryDetails } = await import("@/lib/guest-ai-inquiry/store.server");
    const hasInquiry = (await loadInquiryDetails(admin, `airbnb:${threadId}`)) !== null;
    if (!shouldAwaitBooking({ reservationLinked: await readLinked(), hasInquiry })) return "not_needed";
    const until = Date.now() + maxMs;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, stepMs));
      if (await readLinked()) return "linked";
    }
    console.log("[channex-messages] reserva não chegou a tempo; seguindo sem vínculo", convId);
    return "timeout";
  } catch (e) {
    console.error("[channex-messages] espera da reserva falhou; seguindo", e);
    return "timeout";
  }
}

/** A requisição do turno longo dura 150 s (`dispatch_guest_ai_turn`): nenhum envio começa sem terminar antes disto. */
export const TURN_SEND_LIMIT_MS = 140_000;

export async function runAirbnbAiTurn(admin: any, p: AirbnbAiTurn, turn: { longTurn?: boolean; onWait?: (w: TurnWait) => void } = {}): Promise<void> {
  const opts = { ...turn, ...(turn.longTurn ? { sendUntil: Date.now() + TURN_SEND_LIMIT_MS } : {}) };
  // M7.5.97: caminho próprio, sem nada que chame a equipe
  if (p.inquiryFollowUp) return void (await (await import("@/lib/inquiry-followup.server")).runInquiryFollowUpTurn(admin, p, opts));
  if (!p.lotId) return void (await runAirbnbAiTurnCore(admin, p, opts));
  const lotMod = await import("@/lib/adaptive-lot.server");
  const store = lotMod.supabaseLotStore(admin);
  if (!opts.longTurn) {
    // CONTINGÊNCIA DO DESPACHO (REV 7): sem o turno longo não há extensão. Respiro curto de antes, fecha o lote e segue
    // pelo fluxo anterior (sem lote).
    console.warn("[adaptive-wait]", lotMod.DISPATCH_FALLBACK_REASON);
    await new Promise((r) => setTimeout(r, lotMod.DISPATCH_FALLBACK_QUIET_MS));
    const snap = await store.read(p.lotId);
    // Sem prova de que não há tentativa concorrente, NÃO envia (GOV-1 do GPT): leitura que falha, lote de outra mensagem
    // ou claim perdido saem sem gerar. Só segue sem lote quando o lote já está fechado.
    if (!snap) {
      console.warn("[adaptive-wait] contingência: lote não lido; sem prova de ausência de tentativa concorrente, não envia", p.convId);
      return;
    }
    if (snap.lotState !== "closed") {
      if (snap.newestMessageId !== p.guestMessageId) return; // mensagem mais nova: o turno dela responde
      const c = await store.claim(p.lotId, p.guestMessageId ?? "", snap.version, "inline");
      if (!c) {
        console.warn("[adaptive-wait] contingência: claim não obtido (tentativa concorrente); não envia", p.convId);
        return;
      }
      // roda COM a tentativa reivindicada: cerca (fencing) e outbox valem também neste caminho
      try {
        return void (await runAirbnbAiTurnCore(admin, p, { ...opts, lot: { attemptId: c.attemptId, epoch: c.epoch } }));
      } catch (e) {
        await lotMod.lotCalls.abort(admin, c.attemptId, c.epoch, true);
        throw e;
      }
    }
    // Lote FECHADO (entregue, abortado antes do envio ou falho): fechar NÃO prova que esta mensagem ficou sem resposta nem
    // que o encerramento permite refazer (GOV-1 do GPT). Entregue ⇒ 2ª resposta; abortado ⇒ contraria a barreira.
    // Sem prova, sai sem gerar e sem enviar; a próxima mensagem da conversa abre lote novo.
    console.warn("[adaptive-wait] contingência: lote já fechado; não gera nem envia", p.convId);
    return;
  }
  const w = await lotMod.awaitLotClaim(store, { lotId: p.lotId, messageId: p.guestMessageId ?? "", lateWebhook: p.lateWebhook === true, owner: "turno" });
  console.log("[adaptive-wait]", w.kind === "claimed" ? { claimed: true, waitedMs: w.waitedMs, reason: w.reason, version: w.version } : { claimed: false, reason: w.reason });
  if (w.kind !== "claimed") return;
  opts.onWait?.({ reason: "burst", ms: w.waitedMs });
  try {
    await runAirbnbAiTurnCore(admin, p, { ...opts, lot: { attemptId: w.attemptId, epoch: w.epoch } });
  } catch (e) {
    await lotMod.lotCalls.abort(admin, w.attemptId, w.epoch, true); // não deixa o lote preso até o lease vencer
    throw e;
  }
}

/** Próximo lote aberto da conversa (mensagens adiadas durante o envio): despacha o turno da mensagem mais nova dele. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function dispatchNextLotTurn(admin: any, p: AirbnbAiTurn): Promise<void> {
  try {
    const { data: next } = await admin
      .from("guest_ai_lots")
      .select("id, newest_message_id")
      .eq("conversation_id", p.convId)
      .neq("lot_state", "closed")
      .maybeSingle();
    if (!next?.newest_message_id || next.newest_message_id === p.guestMessageId) return;
    const { data: msg } = await admin.from("property_chat_messages").select("id, content, created_at").eq("id", next.newest_message_id).maybeSingle();
    if (!msg) return;
    // S2 da mensagem que dispara o próximo turno, guardado no registro do lote (não reinferido)
    const { data: lm } = await admin
      .from("guest_ai_lot_messages")
      .select("late_webhook")
      .eq("conversation_id", p.convId)
      .eq("message_id", next.newest_message_id)
      .maybeSingle();
    await dispatchAirbnbAiTurn(admin, {
      ...p,
      guestMessageId: msg.id,
      guestCreatedAt: msg.created_at,
      guestContent: msg.content ?? "",
      lotId: next.id,
      lateWebhook: (lm as { late_webhook?: boolean } | null)?.late_webhook === true,
      notifiedUserIds: [],
      waits: undefined,
    });
  } catch (e) {
    console.error("[adaptive-wait] próximo lote não despachado", e instanceof Error ? e.message : "erro");
  }
}

/** Leva a conversa à fila da equipe e avisa por push, com um alerta por problema aberto. */
async function alertAirbnbHandoff(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  p: AirbnbAiTurn,
  reason: string,
  urgency: string | null,
) {
  const { alertTeam } = await import("@/lib/guest-turn-handoff.server");
  return alertTeam(admin, {
    conversationId: p.convId,
    property: { id: p.propertyId, name: p.propertyName },
    reason,
    urgency,
    guestMessage: p.guestContent,
    guest: async () => ({ name: p.guestName, checkinDate: null }),
    notifiedUserIds: p.notifiedUserIds,
    keepAssigned: true,
    pushFailureLog: "[channex-messages] push de handoff falhou",
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function runAirbnbAiTurnCore(admin: any, p: AirbnbAiTurn, opts: { longTurn?: boolean; onWait?: (w: TurnWait) => void; sendUntil?: number; lot?: { attemptId: string; epoch: number }; reread?: true } = {}): Promise<"done" | "fenced"> {
  const startedAt = Date.now();
  const lot = opts.lot ?? null;
  const lotMod = lot ? await import("@/lib/adaptive-lot.server") : null;
  // Sem entrega (barreira, encaminhamento sem resposta, erro): fecha a tentativa e o lote. Tentativa já fenciada por
  // mensagem mais nova é no-op no banco (o turno da mensagem nova segue).
  const abortLot = async () => {
    if (lot && lotMod) await lotMod.lotCalls.abort(admin, lot.attemptId, lot.epoch, true);
  };
  const guestRow = { id: p.guestMessageId, created_at: p.guestCreatedAt };
  const records = await import("@/lib/guest-turn-records.server");
  const origin = { channel: "airbnb" as const, tenantId: p.ownerId, propertyId: p.propertyId, conversationId: p.convId, messageId: p.guestMessageId };
  // ─── MENSAGEM QUE CHEGA ANTES DA RESERVA (17/11/2026, caso Simone; antes, Karen): na reserva instantânea a
  // mensagem do hóspede chega 20–35 s antes do booking. Sem consulta (inquiry) e sem reserva ligada, a conversa só
  // pode ser de uma reserva a caminho: no turno longo, espera o vínculo (até `BOOKING_LINK_WAIT_MS`) antes de gerar,
  // para a IA não tratar um hóspede confirmado como consulta.
  if (opts.longTurn) {
    const booking = await waitForBookingLink(admin, p.convId, p.threadId);
    if (booking !== "not_needed") opts.onWait?.({ reason: "booking_link", ms: Date.now() - startedAt, found: booking === "linked" });
  }
  if (lot && lotMod && !(await lotMod.lotCalls.generating(admin, lot.attemptId, lot.epoch))) {
    console.log("[adaptive-wait] tentativa cancelada antes de gerar (mensagem nova ou lease)", p.convId);
    return "fenced";
  }
  // ─── IA de atendimento: ponto de extensão (sem implementação instalada).
  // Sem IA, a conversa vai para a fila humana e a equipe é avisada por push.
  const { requestGuestAiReply, NO_AI_HANDOFF_REASON } = await import("@/lib/guest-ai/slot.server");
  const resume = p.credentialResumeOf
    ? await (await import("@/lib/credential-resume.server")).readCredentialResume(admin, {
        originMessageId: p.credentialResumeOf, conversationId: p.convId, anchorMessageId: p.guestMessageId,
      })
    : null;
  const teamRepliesUntil = p.afterTeam
    ? await (await import("@/lib/forgotten-question.server")).readForgottenReserve(admin, { reserveId: p.afterTeam, conversationId: p.convId, messageId: p.guestMessageId })
    : null;
  if (p.afterTeam && !teamRepliesUntil) return "done"; // sem a reserva, a equipe já falou por último: nem gera
  const ai = await requestGuestAiReply({
    surface: "airbnb",
    conversationId: p.convId,
    messageId: p.guestMessageId ?? "",
    // Dono do anúncio resolvido com certeza por `resolveListing`.
    expectedOwnerId: p.ownerId,
    longTurn: opts.longTurn === true,
    ...(resume ? { credentialsReturned: resume.types } : {}),
    ...(teamRepliesUntil ? { forgottenQuestion: true as const } : {}),
  });
  // ─── BARREIRA PRÉ-ENVIO (14/11/2026, caso Jayr): a geração demora segundos; humano, equipe ou hóspede podem ter
  // falado nesse intervalo. Vale ANTES de mexer na conversa e de novo imediatamente antes de entregar.
  const { readSendBarrierState, HUMAN_BARRIER_REASONS } = await import("@/lib/guest-ai/send-barrier");
  const { sendVerdict } = await import("@/lib/guest-ai/crossed-reply.server");
  const { UNKNOWN_STATE_REASON } = await import("@/lib/guide-send-barrier.server");
  /** `ownRowId`: a linha da própria resposta em envio não conta como outra resposta. */
  const checkBarrier = async (ownRowId: string | null = null) => {
    const state = await readSendBarrierState(admin, p.convId, guestRow.id && guestRow.created_at ? { id: guestRow.id, created_at: guestRow.created_at } : null, async (row) => {
      const { resolvePause } = await import("@/lib/chat/pause");
      return resolvePause(admin, p.convId, row as never);
    });
    const input = {
      triggerId: guestRow.id ?? "",
      triggerCreatedAt: guestRow.created_at,
      ...state,
      rowsAfter: state.rowsAfter && state.rowsAfter.filter((m) => m.id !== ownRowId),
      ownRepliesUntil: resume?.since ?? null,
      teamRepliesUntil,
    };
    return sendVerdict(admin, p.convId, input, ai?.aiRepliesSeen);
  };
  const barrier = await checkBarrier();
  if (barrier.abort && HUMAN_BARRIER_REASONS.has(barrier.reason)) {
    // Há (ou houve) um humano na conversa: nada de resposta, nenhuma troca de status/pausa e nenhum push duplicado.
    console.log("[channex-messages] resposta da IA descartada: humano na conversa", barrier.reason, p.convId);
    // M7.5.7.2 A3: pedido formal barrado por humano também deixa rastro (antes do retorno; nunca lança)
    await records.recordFormalChange(admin, origin, ai, { barred: true, plan: null, push: { kind: "not_attempted" } });
    await abortLot();
    await records.recordReplyNotSent(admin, origin, ai, records.barredReason(barrier.reason));
    return "done";
  }
  const unknownState = barrier.abort && barrier.reason === "unknown_state";
  const handoffTriggered = unknownState ? true : ai ? ai.handoff : true;
  if (handoffTriggered) {
    const reason = unknownState
      ? UNKNOWN_STATE_REASON
      : ai?.handoffReason ?? NO_AI_HANDOFF_REASON;
    const urgency = unknownState ? "normal" : ai?.handoffUrgency ?? null;
    const { plan, pushAttempt } = await alertAirbnbHandoff(admin, p, reason, urgency);
    await records.recordFormalChange(admin, origin, ai, { barred: false, plan, push: pushAttempt });
    // Turno superado: a pergunta sem resposta é registrada (o mais novo a dá); problema e credencial, não: outro responde
    await records.recordTransfer(admin, origin, ai, plan, { replyPending: !unknownState, subject: !barrier.abort });
  }
  if (barrier.abort) {
    await abortLot();
    await records.recordReplyNotSent(admin, origin, ai, records.barredReason(barrier.reason));
    return "done"; // hóspede escreveu de novo, outro turno já respondeu ou estado incerto: não entrega
  }
  // M7.5.94: quem não escreveu agora só recebe a resposta de verdade; aviso de espera fica entre a IA e a equipe
  if (teamRepliesUntil && ai?.complete !== true) {
    await abortLot();
    await records.recordReplyNotSent(admin, origin, ai, "nothing_to_deliver");
    return "done";
  }
  const finalReply = (ai?.reply ?? "").trim();
  if (!finalReply) await abortLot();
  if (finalReply) {
    // Carência para fala humana em trânsito (23/11/2026, caso Alana/Residencial): a resposta do anfitrião digitada no
    // Airbnb só vira linha aqui quando o webhook chega. A IA saiu 0,6 s depois da linha da equipe. Espera curta antes
    // da última conferência para a fala humana que já foi enviada ter tempo de aparecer.
    // M7.5.62: no turno longo ela vai até completar 30 s da mensagem do hóspede. Quem ainda está completando a fala (outra
    // frase, uma foto) recebe uma resposta só: a mensagem nova chega antes e a barreira abaixo descarta esta.
    // O relógio é o da primeira mensagem ainda sem resposta e não reinicia; urgência alta ou leitura que falhou envia já.
    const waits = opts.longTurn === true && !lot && HUMAN_WEBHOOK_GRACE_MS > 0 && !!ai && !ai.replyFailed && ai.handoffUrgency !== "high";
    const grace = deliveryHoldMs({ graceMs: HUMAN_WEBHOOK_GRACE_MS, guestAtMs: waits ? await firstUnansweredAtMs(admin, p.convId, p.guestCreatedAt) : NaN, nowMs: Date.now(), waits });
    if (grace > 0) await new Promise((r) => setTimeout(r, grace));
    // M7.5.22: nota escrita junto do pedido de reserva. A reserva pode ter chegado enquanto a IA escrevia; se chegou
    // (ou o pedido foi aceito), a nota não pede resposta. Só para esse sinal; a barreira abaixo segue sendo a última palavra.
    if (ai?.bookingNote === true && !handoffTriggered) {
      const { BOOKING_NOTE_HOLD_DEADLINE_MS, holdBookingNoteReply } = await import("@/lib/booking-note-hold");
      const { loadInquiryDetails } = await import("@/lib/guest-ai-inquiry/store.server");
      const verdict = await holdBookingNoteReply(opts.longTurn ? startedAt + BOOKING_NOTE_HOLD_DEADLINE_MS : 0, {
        readLinked: async () => {
          const { data, error } = await admin.from("property_chat_conversations").select("reservation_id").eq("id", p.convId).maybeSingle();
          if (error) throw error;
          return !!(data as { reservation_id?: string | null } | null)?.reservation_id;
        },
        readRequest: () => loadInquiryDetails(admin, `airbnb:${p.threadId}`),
      });
      if (verdict === "silence") {
        console.log("[channex-messages] nota do pedido de reserva: reserva confirmada durante o turno, sem resposta", p.convId);
        await abortLot();
        await records.recordReplyNotSent(admin, origin, ai, "booking_confirmed");
        return "done";
      }
    }
    // M7.5.86: a reserva mudou, ou chegou um pedido de alteração, na espera acima. A resposta ainda não saiu: ela é
    // descartada e a IA escreve outra com os fatos de agora. Uma vez por turno, só com tempo para um turno inteiro.
    if (ai?.reservationSeen && !handoffTriggered && !lot && !opts.reread && opts.sendUntil && guestRow.id) {
      const { LONG_TURN } = await import("@/lib/guest-ai/turn/contracts");
      if (Date.now() + LONG_TURN.fallbackMs < opts.sendUntil) {
        const { loadReservationMark, reservationChanged } = await import("@/lib/guest-ai/data/reservation-mark.server");
        if (reservationChanged(ai.reservationSeen, await loadReservationMark(admin, ai.reservationSeen.reservationId)) && (await discardUnsentTurn(admin, p.convId, guestRow.id))) {
          console.log("[channex-messages] a reserva mudou antes do envio: resposta refeita", p.convId);
          return runAirbnbAiTurnCore(admin, p, { ...opts, reread: true });
        }
      }
    }
    // última conferência colada na entrega (o push acima leva tempo): humano ou hóspede novo ⇒ não envia
    const askTeam = async () => {
      if (!handoffTriggered)
        await alertAirbnbHandoff(admin, p, UNKNOWN_STATE_REASON, "normal").catch((e: unknown) =>
          console.error("[channex-messages] aviso à equipe falhou", p.convId, UNKNOWN_STATE_REASON, e),
        );
    };
    const last = await checkBarrier();
    if (last.abort) {
      console.log("[channex-messages] resposta da IA descartada na última conferência", last.reason, p.convId);
      await abortLot();
      // Sem saber quem atende, a IA não fala; a equipe assume a pergunta (uma vez só por turno).
      if (last.reason === "unknown_state") await askTeam();
      await records.recordReplyNotSent(admin, origin, ai, records.barredReason(last.reason));
      return "done";
    }
    // M7.5.18 PR 2: PONTO SEM RETORNO. A intenção de envio nasce na outbox na MESMA transação em que a tentativa vira
    // `sending`; mensagem nova do hóspede até aqui cancela (a tentativa já foi fenciada), depois daqui só adia.
    let outboxId: string | null = null;
    if (lot && lotMod) {
      outboxId = await lotMod.lotCalls.toSending(admin, lot.attemptId, lot.epoch, finalReply);
      if (!outboxId) {
        console.log("[adaptive-wait] envio cancelado: mensagem nova no lote ou lease vencido", p.convId);
        await records.recordReplyNotSent(admin, origin, ai, "lot_superseded");
        return "fenced";
      }
    }
    /** Por que o reenvio foi abandonado, se foi. */
    let changed: Parameters<typeof records.barredReason>[0] | null = null;
    // Conta do "Assina como" primeiro (envio direto); se ela não puder enviar, a resposta sai pela conta do anúncio
    // — o hóspede nunca fica sem resposta (decisão do titular, 26/11/2026).
    const delivered = await deliverToAirbnbThread(admin, {
      conversationId: p.convId,
      threadId: p.threadId,
      propertyId: p.propertyId,
      text: finalReply,
      senderType: "ai",
      ...(opts.sendUntil
        ? {
            resend: {
              until: opts.sendUntil,
              allowed: async (ownRowId: string | null) => {
                const now = await checkBarrier(ownRowId);
                changed = now.abort ? now.reason : null;
                return !now.abort;
              },
            },
          }
        : {}),
    });
    if (delivered.failure === "superseded") {
      console.log("[channex-messages] resposta da IA abandonada durante o envio: a conversa mudou", p.convId);
      if (changed === "unknown_state") await askTeam();
    }
    // M7.1-CREDS-04 (etapa B): só o envio confirmado conta como entrega
    if (delivered.ok) await records.recordDeliveredCredentials(admin, origin, ai);
    if (delivered.ok && !handoffTriggered) await records.closeAnsweredReply(admin, origin, ai, guestRow);
    if (lot && lotMod && outboxId) {
      const outcome = lotMod.outboxResultFor(delivered);
      const resolved = await lotMod.lotCalls.resolveConfirmed(admin, outboxId, outcome, delivered.externalId ?? null);
      // `ambiguous` NÃO é desfecho terminal: o lote segue aberto e o próximo só abre quando sent/failed for confirmado
      // (reconciliação posterior por resolveStaleAmbiguous). Só desfecho terminal confirmado despacha o lote seguinte.
      if (outcome !== "ambiguous" && (resolved === "resolved" || resolved === "already")) await dispatchNextLotTurn(admin, p);
      else if (outcome === "ambiguous") console.warn("[adaptive-wait] envio ambíguo: lote segue aberto até a reconciliação", p.convId);
      else console.error("[adaptive-wait] resolução da outbox NÃO confirmada; recuperação na próxima mensagem da conversa (sem reenvio)", resolved, p.convId);
    }
    if (!delivered.ok) await records.recordReplyNotSent(admin, origin, ai, delivered.failure === "superseded" && changed ? records.barredReason(changed) : records.undeliveredReason(delivered.failure));
  }
  return "done";
}

/** Apaga a resposta pronta que não saiu, para a mesma mensagem ganhar outra. `false` = segue valendo a que existe. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function discardUnsentTurn(admin: any, convId: string, messageId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("guest_ai_release_unsent_turn", {
      p_conversation_id: convId,
      p_trigger_message_id: messageId,
      p_before: new Date(Date.now() + 60_000).toISOString(),
    });
    return !error && Number(data) > 0;
  } catch {
    return false;
  }
}

/** Espera antes da última conferência da barreira: tempo para o webhook de uma fala humana já enviada chegar. */
export const HUMAN_WEBHOOK_GRACE_MS = process.env.VITEST ? 0 : 4_000;

/** Da mensagem do hóspede até a entrega, no mínimo isto (medido: 15 de 323 respostas saíam segundos antes do complemento). */
export const REPLY_MIN_AGE_MS = 30_000;
/** Teto da espera adaptativa decidido pelo titular (24/12/2026). */
export const REPLY_MAX_HOLD_MS = 20_000;

/** Quando chegou a primeira mensagem do hóspede ainda sem resposta nossa. Leitura que falha ⇒ `NaN` (só a carência de sempre). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function firstUnansweredAtMs(admin: any, convId: string, guestCreatedAt: string | null): Promise<number> {
  try {
    const { data, error } = await admin
      .from("property_chat_messages")
      .select("role, created_at")
      .eq("conversation_id", convId)
      .eq("is_internal_note", false)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error || !Array.isArray(data)) return NaN;
    let first = Date.parse(guestCreatedAt ?? "");
    for (const m of data as Array<{ role: string; created_at: string }>) {
      if (m.role !== "user") break;
      first = Math.min(first, Date.parse(m.created_at));
    }
    return first;
  } catch {
    /* silent — sem a leitura, nenhuma espera a mais */
    return NaN;
  }
}

/** Quanto segurar a resposta pronta. Quem já demorou 30 s não espera nada além da carência de sempre. Pura. */
export function deliveryHoldMs(i: { graceMs: number; guestAtMs: number; nowMs: number; waits: boolean }): number {
  if (!i.waits || i.graceMs <= 0 || !Number.isFinite(i.guestAtMs)) return i.graceMs;
  return Math.max(i.graceMs, Math.min(REPLY_MAX_HOLD_MS, i.guestAtMs + REPLY_MIN_AGE_MS - i.nowMs));
}

/**
 * Mensagem do anfitrião vinda da plataforma: detectada como automação por
 * flag de automação no payload ou conteúdo típico (link do guia ConciergeIA,
 * código de reserva junto de boas-vindas/instruções).
 */
export function isAutomatedHostMessage(payload: unknown, text: string): boolean {
  const raw = JSON.stringify(payload ?? {}).toLowerCase();
  if (/"(is_automated|automated|scheduled|is_scheduled|is_template|auto_message)"\s*:\s*true/.test(raw)) return true;
  if (/"(source|origin|sent_by)"\s*:\s*"(automation|scheduled|template|system)/.test(raw)) return true;
  const t = text.toLowerCase();
  if (/conciergeia\.app\/g\//.test(t)) return true;
  const hasCode = /\bhm[a-z0-9]{8}\b/i.test(text);
  if (hasCode && /(bem-vind|boas-vindas|check-?in|check-?out|guia|reserva)/.test(t)) return true;
  return false;
}

/** Palavras de uma mensagem para comparar modelos (minúsculas, sem acento, sem números). */
function templateWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

/**
 * Semelhança (Jaccard) entre duas mensagens do anfitrião. Mensagem programada da conta muda só o nome do hóspede
 * e as datas; fala humana escrita na hora quase nunca se repete assim em outra conversa.
 */
export function templateSimilarity(a: string, b: string): number {
  const x = templateWords(a);
  const y = templateWords(b);
  if (x.size === 0 || y.size === 0) return 0;
  let inter = 0;
  for (const w of x) if (y.has(w)) inter++;
  return inter / (x.size + y.size - inter);
}

/** Mínimo de semelhança e de conversas distintas para tratar a mensagem como modelo da conta. */
export const TEMPLATE_MIN_SIMILARITY = 0.85;
export const TEMPLATE_MIN_CONVERSATIONS = 2;
const TEMPLATE_MIN_WORDS = 12;

/**
 * Mensagem programada sem marca no payload (caso Whyll, 18/11/2026: o aviso de check-out das 19h, sem link do guia
 * nem código da reserva, era gravado como fala humana, pausava a IA por 10 min e levava a conversa para "Humano").
 * Pura: recebe o texto e as mensagens do anfitrião de OUTRAS conversas.
 */
export function isRecurringTemplate(text: string, others: ReadonlyArray<{ conversationId: string; content: string }>): boolean {
  if (templateWords(text).size < TEMPLATE_MIN_WORDS) return false;
  const convs = new Set<string>();
  for (const o of others) {
    if (templateSimilarity(text, o.content) >= TEMPLATE_MIN_SIMILARITY) convs.add(o.conversationId);
    if (convs.size >= TEMPLATE_MIN_CONVERSATIONS) return true;
  }
  return false;
}

/** Patch aplicado quando o anfitrião responde no Airbnb: pausa a IA e leva a conversa para "Humano". */
export function hostTakeoverPatch<T extends Record<string, unknown>>(pause: T, now = new Date()): T & {
  status: "assigned";
  resolved_at: null;
  last_message_at: string;
} {
  return { ...pause, status: "assigned", resolved_at: null, last_message_at: now.toISOString() };
}

/** Mensagem do anfitrião vinda do Airbnb: registra e (se humana) pausa a IA. */
export async function pauseOnHostMessage(m: Inbound, automated = false): Promise<void> {
  if (!m.threadId) return;
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { pausePatch } = await import("@/lib/chat/pause");
  const { data: convs } = await admin
    .from("property_chat_conversations")
    .select("id")
    .eq("guest_session_id", `airbnb:${m.threadId}`);
  const norm = (x: string) => x.replace(/\s+/g, " ").trim();
  if (!automated && (convs ?? []).length > 0) {
    // mesma mensagem enviada a outros hóspedes nos últimos 14 dias = modelo programado da conta
    try {
      const ids = ((convs ?? []) as Array<{ id: string }>).map((c) => c.id);
      const { data: recent } = await admin
        .from("property_chat_messages")
        .select("conversation_id, content")
        .eq("channel", "airbnb" as never)
        .in("sender_type", ["human", "system"])
        .eq("is_internal_note", false)
        .gte("created_at", new Date(Date.now() - 14 * 86_400_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(400);
      const others = ((recent ?? []) as Array<{ conversation_id: string; content: string | null }>)
        .filter((r) => !ids.includes(r.conversation_id) && r.content)
        .map((r) => ({ conversationId: r.conversation_id, content: String(r.content) }));
      automated = isRecurringTemplate(m.text, others);
    } catch {
      /* silent — read failure falls back to safe pause state */
    }
  }
  let learnedFromHost = false;
  for (const c of (convs ?? []) as Array<{ id: string }>) {
    // Eco das próprias respostas da IA (enviadas pela API) não conta como anfitrião.
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: aiRecent } = await admin
      .from("property_chat_messages")
      .select("id, external_id, content, delivery_status")
      .eq("conversation_id", c.id)
      .in("sender_type", ["ai", "human"])
      .gte("created_at", since);
    const echo = ((aiRecent ?? []) as Array<{ id: string; external_id: string | null; content: string | null; delivery_status: string | null }>).find(
      (r) => (m.messageId && r.external_id === m.messageId) || norm(String(r.content ?? "")) === norm(m.text),
    );
    if (echo) {
      // Envio que ficou sem confirmação (ou foi abandonado em dúvida): o próprio aviso prova que chegou ao hóspede.
      if (m.messageId && !echo.external_id && (echo.delivery_status === "queued" || echo.delivery_status === "failed"))
        await admin.from("property_chat_messages").update({ external_id: m.messageId, delivery_status: "delivered" }).eq("id", echo.id).is("external_id", null);
      continue;
    }
    if (!automated) {
      // Anfitrião falando direto no Airbnb = atendimento humano: sai da aba "IA"/"Resolvidas"
      // e vai para "Humano" (status in needs_human/assigned). `assigned_to` não é tocado.
      await admin.from("property_chat_conversations").update(hostTakeoverPatch(pausePatch())).eq("id", c.id);
      await purgePendingChatForThread(admin, m.threadId);
    }
    if (m.messageId) {
      const { data: dup } = await admin
        .from("property_chat_messages")
        .select("id")
        .eq("channel", "airbnb" as never)
        .eq("external_id", m.messageId)
        .maybeSingle();
      if (dup) continue;
    }
    await admin.from("property_chat_messages").insert({
      conversation_id: c.id,
      role: "assistant",
      content: m.text,
      sender_type: automated ? "system" : "human",
      channel: "airbnb" as never,
      external_id: m.messageId,
      delivery_status: "delivered",
    });
    // Contexto do anfitrião (humano ou programado) também dá baixa de check-in/check-out (14/11/2026).
    try {
      const { processHostMilestone } = await import("@/lib/host-milestone/host-milestone.server");
      await processHostMilestone({ conversationId: c.id, hostText: m.text, automated });
    } catch (e) {
      console.warn("[channex-messages] marco do anfitrião falhou", e);
    }
    // Anfitrião respondeu direto no Airbnb: a decisão pendente da conversa passa a "assumida pela equipe".
    if (!automated) {
      try {
        const { resolvePendingDecisionsOnHumanMessage } = await import("@/lib/guest-ai-decision.server");
        await resolvePendingDecisionsOnHumanMessage(c.id, { text: m.text });
      } catch (e) {
        console.warn("[channex-messages] auto-resolução da decisão falhou", e);
      }
      // depois do cartão do pedido sair: o horário que esta fala combinou chega à operação (M7.5.67)
      if (staffAgreementEnabled()) await (await import("@/lib/host-milestone/host-milestone.server")).settleAgreementsOf(c.id);
      // Ocorrência da IA: a palavra da equipe fecha também quando ela escreve direto no Airbnb, como no painel (M7.5.80).
      // Segundo plano; sem ocorrência aberta não há leitura nem custo.
      await (await import("@/lib/guest-ai-incidents/detector.server")).triggerIncidentDetector({ conversationId: c.id, trigger: "team" });
      try {
        const { runInBackground } = await import("@/lib/background.server");
        const sug = { conversationId: c.id, messageId: null, text: m.text };
        await runInBackground(async () => {
          const { suggestRegionalFromTeamMessage } = await import("@/lib/regional-suggest.server");
          await suggestRegionalFromTeamMessage(sug);
        });
      } catch (e) {
        console.warn("[channex-messages] sugestão de situação regional falhou", e);
      }
      // APRENDIZADO MULTICANAL (02/12/2026): o anfitrião escrevendo direto no Airbnb também ensina o Dossiê e o
      // Documento Vivo, como a equipe no painel. Uma vez por mensagem (a 1ª conversa do thread); autor = dono do imóvel.
      if (!learnedFromHost && process.env["GUEST_AI_LEARNING_EXTRACTOR"] === "on") {
        learnedFromHost = true;
        try {
          const { runInBackground } = await import("@/lib/background.server");
          const input = { conversationId: c.id, userId: null, content: m.text, externalId: m.messageId ?? null, channel: "airbnb" };
          await runInBackground(async () => {
            const { learnFromTeamMessage } = await import("@/lib/guest-ai-learning/silent.server");
            await learnFromTeamMessage(input);
          });
        } catch (e) {
          console.warn("[channex-messages] aprendizado da mensagem do anfitrião falhou", e);
        }
      }
    }
  }
}

/**
 * Alguém da conta respondeu (Airbnb ou painel): descarta mensagens de chat
 * desse thread ainda na fila, para a IA não responder por cima.
 */
export async function purgePendingChatForThread(admin: any, threadId: string | null | undefined): Promise<void> {
  if (!threadId) return;
  try {
    await admin
      .from("fila_webhooks_channex")
      .update({
        processado: true,
        processado_em: new Date().toISOString(),
        erro: "Descartado: anfitrião respondeu diretamente",
      })
      .eq("processado", false)
      .in("evento", ["message", "new_message"])
      .eq("payload->payload->>message_thread_id", threadId);
  } catch (e) {
    console.error("[channex-messages] expurgo da fila falhou", e);
  }
}
