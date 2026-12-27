import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * PEDIDO DE ALTERAÇÃO DA RESERVA (Fase 59, 22/12/2026): a equipe aceita ou recusa daqui o pedido feito no Airbnb.
 *
 * A diretriz citava `PUT /booking_revisions`; esse endereço não existe no fornecedor (as revisões são só leitura e
 * confirmação). O caminho oficial é responder ao pedido em `POST /live_feed/{id}/resolve`. Não há caminho oficial para o
 * ANFITRIÃO propor uma alteração.
 *
 * A decisão é sempre de uma pessoa: a IA não chama esta rotina. A reserva só muda no sistema quando o Airbnb confirmar,
 * pela revisão que já chega sozinha.
 */
export const parseListReservationAlterations = (raw: unknown) => z.object({ reservationId: z.string().uuid() }).parse(raw);
export const listReservationAlterations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListReservationAlterations)
  .handler(async ({ data, context }) => runListReservationAlterations(data, context));

export const parseResolveReservationAlteration = (raw: unknown) =>
  z.object({ reservationId: z.string().uuid(), requestId: z.string().uuid(), decision: z.enum(["accept", "decline"]) }).parse(raw);
export const resolveReservationAlteration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseResolveReservationAlteration)
  .handler(async ({ data, context }) => runResolveReservationAlteration(data, context));

type Row = Record<string, unknown>;
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const text = (v: unknown) => (typeof v === "string" && v ? v : null);

const call = createServerOnlyFn(async (method: "GET" | "POST", path: string, body?: unknown) => {
  const { channexBase } = await import("@/lib/channex-messages.server");
  const { providerJson } = await import("@/lib/provider-http.server");
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  return providerJson("Airbnb", `${channexBase()}${path}`, { method, headers: { "user-api-key": key }, body });
});

/** Reserva visível a quem age, com a permissão conferida na conta do imóvel. */
const loadReservation = createServerOnlyFn(
  async (context: ScreenContext, id: string, permission: "operation_view" | "operation_edit") => {
    const { data } = await context.supabase
      .from("property_reservations")
      .select("id, external_uid, source, checkin_date, checkout_date, properties:property_id(owner_id)")
      .eq("id", id)
      .maybeSingle();
    const joined = data?.properties as { owner_id?: string } | Array<{ owner_id?: string }> | null | undefined;
    const ownerId = (Array.isArray(joined) ? joined[0] : joined)?.owner_id;
    if (!data || !ownerId) throw new Error("Reserva não encontrada.");
    const { requireMemberPermission } = await import("@/lib/member-permissions.server");
    await requireMemberPermission(context.supabase as never, context.userId, ownerId, permission);
    return { ...data, ownerId };
  },
);

type Pending = { requestId: string; checkin: string | null; checkout: string | null; guests: number | null };

/**
 * Pedidos em aberto desta reserva. Só consulta o fornecedor se um pedido já chegou por aviso; o evento só vale quando o
 * próprio conteúdo dele aponta para esta reserva.
 */
const pendingFor = createServerOnlyFn(async (bookingId: string): Promise<Pending[]> => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: seen, error } = await supabaseAdmin
    .from("channex_raw_records")
    .select("channex_property_id")
    .eq("entity_type", "webhook:alteration_request")
    .eq("payload->payload->bms->>booking_id" as never, bookingId)
    .order("first_seen_at", { ascending: false })
    .limit(1);
  if (error) throw new Error("Não foi possível consultar os pedidos agora.");
  const propertyId = text((seen?.[0] as Row | undefined)?.["channex_property_id"]);
  if (!propertyId) return [];
  const feed = await call("GET", `/live_feed?filter[event]=alteration_request&filter[property_id]=${encodeURIComponent(propertyId)}`);
  const out: Pending[] = [];
  for (const item of Array.isArray(feed["data"]) ? feed["data"] : []) {
    const attrs = obj(obj(item)["attributes"]);
    const payload = obj(attrs["payload"]);
    const bms = obj(payload["bms"]);
    const requestId = text(obj(item)["id"]) ?? text(attrs["id"]);
    if (!requestId || attrs["event"] !== "alteration_request" || bms["booking_id"] !== bookingId || payload["resolved"] === true) continue;
    const count = ["occ_adults", "occ_children", "occ_infants"].map((k) => Number(bms[k] ?? 0));
    out.push({
      requestId,
      checkin: text(bms["arrival_date"]),
      checkout: text(bms["departure_date"]),
      guests: count.every(Number.isFinite) && count[0]! > 0 ? count.reduce((a, b) => a + b, 0) : null,
    });
  }
  return out;
});

/** O que ficou decidido no Airbnb. A decisão é definitiva: responder a um pedido já resolvido devolve a decisão antiga. */
export function alterationOutcome(event: unknown, decision: "accept" | "decline"): "confirmed" | "other" | "unknown" {
  const payload = obj(obj(obj(obj(event)["data"])["attributes"])["payload"]);
  const status = String(payload["status"] ?? "").toUpperCase();
  if (status === (decision === "accept" ? "ACCEPTED" : "DECLINED")) return "confirmed";
  return ["ACCEPTED", "DECLINED", "CANCELED", "CANCELLED"].includes(status) ? "other" : "unknown";
}

export const runListReservationAlterations = createServerOnlyFn(async (data: ReturnType<typeof parseListReservationAlterations>, context: ScreenContext) => {
    const r = await loadReservation(context, data.reservationId, "operation_view");
    if (r.source !== "channex" || !r.external_uid) return { requests: [] as Pending[], current: null };
    const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
    try {
      return { requests: await pendingFor(r.external_uid), current: { checkin: r.checkin_date, checkout: r.checkout_date } };
    } catch (e) {
      if (e instanceof ProviderError) throw new Error(providerMessage(e, "Airbnb", "consultar o pedido"));
      throw e;
    }
  },
);

export const runResolveReservationAlteration = createServerOnlyFn(async (data: ReturnType<typeof parseResolveReservationAlteration>, context: ScreenContext) => {
    const r = await loadReservation(context, data.reservationId, "operation_edit");
    if (r.source !== "channex" || !r.external_uid) throw new Error("Esta reserva não veio do Airbnb.");
    const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    const audit = (result: string) =>
      writeAuditLog("reservation-alteration", {
        action: `reservation.alteration_${data.decision}`,
        user_id: context.userId,
        table_name: "property_reservations",
        record_id: r.id,
        metadata: { provider: "airbnb", account_owner_id: r.ownerId, request_id: data.requestId, result },
      });
    let outcome: "confirmed" | "other" | "unknown" = "unknown";
    try {
      const request = (await pendingFor(r.external_uid)).find((p) => p.requestId === data.requestId);
      if (!request) throw new Error("Este pedido já foi respondido ou não vale mais.");
      const answered = await call("POST", `/live_feed/${data.requestId}/resolve`, { resolution: { accept: data.decision } });
      outcome = alterationOutcome(answered, data.decision);
      // A resposta costuma trazer a decisão; sem ela, relê o pedido (recusar não gera aviso nenhum).
      if (outcome === "unknown") outcome = alterationOutcome(await call("GET", `/live_feed/${data.requestId}`).catch(() => ({})), data.decision);
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      await audit(e.kind);
      throw new Error(
        e.nothingHappened
          ? providerMessage(e, "Airbnb", "responder ao pedido")
          : "O Airbnb demorou a responder. Atualize a conversa e confira se o pedido ainda aparece antes de tentar de novo.",
      );
    }
    await audit(outcome === "confirmed" ? "sent" : outcome);
    if (outcome === "other") throw new Error("Este pedido já tinha sido respondido ou retirado no Airbnb. Confira a reserva por lá.");
    if (outcome === "unknown")
      throw new Error("O Airbnb recebeu a resposta, mas ainda não confirmou. Atualize a conversa e confira se o pedido ainda aparece.");
    return { ok: true, decision: data.decision };
  },
);
