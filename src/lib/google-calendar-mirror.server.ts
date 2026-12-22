/**
 * OPERAÇÃO NO GOOGLE AGENDA (Fase 59, 22/12/2026): check-ins, check-outs e limpezas dos próximos 7 dias, montados pela
 * MESMA esteira do painel (`buildArrivalRows`), para a agenda nunca dizer algo diferente da tela.
 *
 * Controle em `google_calendar_synced_events`: uma linha por evento, com o resumo do conteúdo (só regrava o que mudou),
 * mais uma linha `settings` por conta com a agenda escolhida e a situação do último envio.
 */
import { createHash } from "node:crypto";
import type { ArrivalRow } from "@/lib/dashboard-arrival-types";
import type { GoogleEventData } from "@/lib/google-calendar.server";

const SETTINGS = "settings";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAYS = 7;

export type MirrorEvent = { type: "checkin" | "checkout" | "cleaning"; entityId: string; event: Omit<GoogleEventData, "id"> };
type SyncedRow = { id: string; entity_type: string; entity_id: string; calendar_id: string; google_event_id: string; last_synced_hash: string | null };

const db = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
export const hashOf = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const mirrorEventId = (owner: string, type: string, entityId: string) => `cia${hashOf([owner, type, entityId]).slice(0, 40)}`;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const hour = (v: string | null | undefined) => /^([01]\d|2[0-3]):[0-5]\d/.exec(v ?? "")?.[0] ?? null;

/** Com hora, um bloco; sem hora conhecida, o dia inteiro (nunca inventa horário). */
export function slot(date: string, from: string | null, to: string | null, minutes = 30): { start: string; end: string } {
  if (!from) return { start: date, end: addDays(date, 1) };
  const start = `${date}T${from}:00-03:00`;
  const end = to && to > from ? `${date}T${to}:00-03:00` : new Date(Date.parse(start) + minutes * 60_000).toISOString();
  return { start, end };
}

export function buildMirrorEvents(input: {
  checkins: ArrivalRow[];
  checkouts: ArrivalRow[];
  manual: ArrivalRow[];
  /** Prestador escalado por reserva ou por limpeza manual. */
  providers: Map<string, string>;
  site: string;
}): MirrorEvent[] {
  const out: MirrorEvent[] = [];
  const base = (r: ArrivalRow) => ({ location: r.propertyAddress ?? "", sourceUrl: `${input.site}/admin` });
  const property = (r: ArrivalRow) => r.propertyName ?? "Imóvel";
  const lines = (...l: Array<string | null>) => l.filter(Boolean).join("\n");
  const stay = (r: ArrivalRow) =>
    lines(
      `Hóspede: ${r.guestName}`,
      r.guestPhone ? `Telefone: ${r.guestPhone}` : null,
      r.reservationCode ? `Reserva: ${r.reservationCode}` : null,
      r.reservationCode && /^HM/i.test(r.reservationCode) ? `https://www.airbnb.com.br/hosting/reservations/details/${r.reservationCode}` : null,
      `Abrir no ConciergeIA: ${input.site}/admin`,
    );
  const idOf = (r: ArrivalRow) => (r.reservationId && UUID.test(r.reservationId) ? r.reservationId : UUID.test(r.logId) ? r.logId : null);

  for (const r of input.checkins) {
    const id = idOf(r);
    if (!id) continue;
    const at = hour(r.arrivalTimeOverride) ?? hour(r.guestArrivalTime) ?? hour(r.standardTime);
    out.push({ type: "checkin", entityId: id, event: { ...base(r), summary: `Check-in: ${r.guestName} · ${property(r)}`, description: stay(r), ...slot(r.arrivalDateOverride ?? r.date, at, null) } });
  }
  const cleaning = (r: ArrivalRow, id: string, date: string) => {
    const provider = input.providers.get(id) ?? null;
    const from = hour(r.propertyCheckoutTime);
    out.push({
      type: "cleaning",
      entityId: id,
      event: {
        ...base(r),
        summary: `Limpeza: ${property(r)}${provider ? ` · ${provider}` : ""}`,
        description: lines(`Imóvel: ${property(r)}`, `Prestador: ${provider ?? "ainda não definido"}`, `Abrir no ConciergeIA: ${input.site}/admin`),
        ...slot(date, from, hour(r.propertyCheckinTime), 120),
      },
    });
  };
  for (const r of input.checkouts) {
    const id = idOf(r);
    if (!id) continue;
    const date = r.arrivalDateOverride ?? r.date;
    out.push({ type: "checkout", entityId: id, event: { ...base(r), summary: `Check-out: ${r.guestName} · ${property(r)}`, description: stay(r), ...slot(date, hour(r.arrivalTimeOverride) ?? hour(r.standardTime), null) } });
    cleaning(r, id, date);
  }
  for (const r of input.manual) if (r.manual && UUID.test(r.manual.id)) cleaning(r, r.manual.id, r.date);
  // Uma linha por evento: a esteira pode repetir a estadia (acompanhantes).
  return [...new Map(out.map((e) => [`${e.type}:${e.entityId}`, e])).values()];
}

async function currentEvents(owner: string): Promise<MirrorEvent[]> {
  const sb = await db();
  const { data: props, error } = await sb.from("properties").select("id").eq("owner_id", owner);
  if (error) throw new Error("Não foi possível ler os imóveis agora.");
  const propIds = (props ?? []).map((p) => p.id);
  if (!propIds.length) return [];
  const { buildArrivalRows } = await import("@/lib/arrival-board.server");
  const { buildManualCleaningRows } = await import("@/lib/manual-cleaning.server");
  const shared = new Map();
  const [ci, co, manual] = await Promise.all([
    buildArrivalRows(sb as never, { kind: "checkin", range: "7d", propIds, skipReconcile: true, shared }),
    buildArrivalRows(sb as never, { kind: "checkout", range: "7d", propIds, skipReconcile: true, shared }),
    buildManualCleaningRows(sb, propIds, addDays(today(), DAYS - 1)),
  ]);
  const { data: cards } = await sb
    .from("guest_arrival_status")
    .select("id, reservation_id, log_id, manual, assigned_provider_id")
    .in("property_id", propIds)
    .not("assigned_provider_id", "is", null)
    .gte("updated_at", new Date(Date.now() - 90 * 86_400_000).toISOString())
    .limit(2_000);
  const ids = [...new Set((cards ?? []).map((c) => c.assigned_provider_id!))];
  const { data: people } = ids.length ? await sb.from("service_providers").select("id, name, trade_name").eq("account_owner_id", owner).in("id", ids) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.id, p.trade_name || p.name]));
  const providers = new Map<string, string>();
  for (const c of cards ?? []) {
    const name = names.get(c.assigned_provider_id!);
    const key = c.manual ? c.id : (c.reservation_id ?? c.log_id);
    if (name && key) providers.set(key, name);
  }
  const { siteUrl } = await import("@/lib/site-url");
  return buildMirrorEvents({ checkins: ci.rows, checkouts: co.rows, manual, providers, site: siteUrl() });
}

/** Eventos que saíram da lista e não valem mais: reserva cancelada/apagada ou levada para fora da janela. Os que já passaram ficam. */
async function obsolete(rows: SyncedRow[]): Promise<SyncedRow[]> {
  if (!rows.length) return [];
  const sb = await db();
  const ids = [...new Set(rows.map((r) => r.entity_id))];
  const [res, logs, manual] = await Promise.all([
    sb.from("property_reservations").select("id, status, checkin_date, checkout_date").in("id", ids),
    sb.from("guide_access_logs").select("id, checkin_date, checkout_date").in("id", ids),
    sb.from("guest_arrival_status").select("id, manual_date").eq("manual", true).in("id", ids),
  ]);
  // Leitura com falha não é prova de cancelamento: nada é apagado.
  if (res.error || logs.error || manual.error) return [];
  const limit = addDays(today(), DAYS - 1);
  const known = new Map<string, { gone: boolean; in: string | null; out: string | null }>();
  for (const r of res.data ?? []) known.set(r.id, { gone: /cancel/i.test(r.status ?? ""), in: r.checkin_date, out: r.checkout_date });
  for (const r of logs.data ?? []) if (!known.has(r.id)) known.set(r.id, { gone: false, in: r.checkin_date, out: r.checkout_date });
  for (const r of manual.data ?? []) known.set(r.id, { gone: false, in: r.manual_date, out: r.manual_date });
  return rows.filter((r) => {
    const k = known.get(r.entity_id);
    if (!k || k.gone) return true;
    const date = r.entity_type === "checkin" ? k.in : k.out;
    return !!date && date > limit;
  });
}

async function syncedRows(owner: string): Promise<SyncedRow[]> {
  const { data, error } = await (await db())
    .from("google_calendar_synced_events")
    .select("id, entity_type, entity_id, calendar_id, google_event_id, last_synced_hash")
    .eq("account_owner_id", owner)
    .neq("entity_type", SETTINGS)
    .gte("synced_at", new Date(Date.now() - 60 * 86_400_000).toISOString())
    .order("synced_at", { ascending: false })
    .limit(1_000);
  if (error) throw new Error("Não foi possível ler os eventos já enviados.");
  return data ?? [];
}

const removeRow = async (owner: string, id: string) => {
  const { error } = await (await db()).from("google_calendar_synced_events").delete().eq("id", id).eq("account_owner_id", owner);
  if (error) throw new Error("Não foi possível atualizar os eventos enviados.");
};

async function pushAll(owner: string, calendarId: string): Promise<{ sent: number; unchanged: number; removed: number }> {
  const { upsertGoogleCalendarEvent, deleteGoogleCalendarEvent } = await import("@/lib/google-calendar.server");
  const sb = await db();
  const [events, rows] = await Promise.all([currentEvents(owner), syncedRows(owner)]);
  const byKey = new Map(rows.map((r) => [`${r.entity_type}:${r.entity_id}`, r]));
  const wanted = new Set(events.map((e) => `${e.type}:${e.entityId}`));
  let sent = 0;
  let unchanged = 0;
  for (const e of events) {
    const prior = byKey.get(`${e.type}:${e.entityId}`);
    const hash = hashOf(e.event);
    if (prior && prior.calendar_id === calendarId && prior.last_synced_hash === hash) {
      unchanged++;
      continue;
    }
    const id = mirrorEventId(owner, e.type, e.entityId);
    if (prior && prior.calendar_id !== calendarId) await deleteGoogleCalendarEvent(owner, prior.calendar_id, prior.google_event_id);
    await upsertGoogleCalendarEvent(owner, calendarId, { id, ...e.event });
    const { error } = await sb.from("google_calendar_synced_events").upsert(
      { account_owner_id: owner, entity_type: e.type, entity_id: e.entityId, calendar_id: calendarId, google_event_id: id, last_synced_hash: hash, synced_at: new Date().toISOString() },
      { onConflict: "account_owner_id,entity_type,entity_id" },
    );
    if (error) throw new Error("Não foi possível registrar o evento enviado.");
    sent++;
  }
  const gone = await obsolete(rows.filter((r) => !wanted.has(`${r.entity_type}:${r.entity_id}`)));
  for (const r of gone) {
    await deleteGoogleCalendarEvent(owner, r.calendar_id, r.google_event_id);
    await removeRow(owner, r.id);
  }
  return { sent, unchanged, removed: gone.length };
}

async function saveSettings(owner: string, calendarId: string, state: "ok" | "reconnect" | "error") {
  const { error } = await (await db()).from("google_calendar_synced_events").upsert(
    { account_owner_id: owner, entity_type: SETTINGS, entity_id: owner, calendar_id: calendarId, google_event_id: "auto", last_synced_hash: state, synced_at: new Date().toISOString() },
    { onConflict: "account_owner_id,entity_type,entity_id" },
  );
  if (error) throw new Error("Não foi possível guardar a agenda escolhida.");
}

export async function readMirror(owner: string) {
  const { data } = await (await db())
    .from("google_calendar_synced_events")
    .select("calendar_id, last_synced_hash, synced_at")
    .eq("account_owner_id", owner)
    .eq("entity_type", SETTINGS)
    .maybeSingle();
  return { active: !!data, calendarId: data?.calendar_id ?? null, state: (data?.last_synced_hash ?? null) as "ok" | "reconnect" | "error" | null, lastRunAt: data?.synced_at ?? null };
}

export async function startMirror(owner: string, calendarId: string) {
  // Só liga depois de um envio completo: sem permissão de escrita, nada fica "ligado" sem funcionar.
  const result = await pushAll(owner, calendarId);
  await saveSettings(owner, calendarId, "ok");
  return result;
}

export async function stopMirror(owner: string): Promise<{ removed: number }> {
  const sb = await db();
  const { deleteGoogleCalendarEvent } = await import("@/lib/google-calendar.server");
  const { error } = await sb.from("google_calendar_synced_events").delete().eq("account_owner_id", owner).eq("entity_type", SETTINGS);
  if (error) throw new Error("Não foi possível desligar o envio. Tente novamente.");
  const rows = await syncedRows(owner);
  for (const r of rows) {
    await deleteGoogleCalendarEvent(owner, r.calendar_id, r.google_event_id);
    await removeRow(owner, r.id);
  }
  return { removed: rows.length };
}

/** Conta desconectada do Google: esquece o controle. Os eventos ficam na agenda, porque já não há acesso a ela. */
export async function forgetMirror(owner: string) {
  const { error } = await (await db()).from("google_calendar_synced_events").delete().eq("account_owner_id", owner);
  if (error) console.error("[gcal] controle de eventos não limpo", error.code);
}

/** Atualiza a agenda de todas as contas que ligaram o envio. Falha de uma não para as outras. */
export async function refreshAllMirrors(): Promise<number> {
  const { data } = await (await db()).from("google_calendar_synced_events").select("account_owner_id, calendar_id").eq("entity_type", SETTINGS).limit(500);
  const { ProviderError } = await import("@/lib/provider-http.server");
  let done = 0;
  for (const s of data ?? []) {
    try {
      await pushAll(s.account_owner_id, s.calendar_id);
      await saveSettings(s.account_owner_id, s.calendar_id, "ok");
      done++;
    } catch (e) {
      const auth = e instanceof ProviderError && e.kind === "auth";
      console.error("[gcal] agenda não atualizada", { motivo: auth ? "reconectar" : "falha" });
      await saveSettings(s.account_owner_id, s.calendar_id, auth ? "reconnect" : "error").catch(() => {
        /* silent — the next scheduled run records the state again */
      });
    }
  }
  return done;
}
