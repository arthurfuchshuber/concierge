/**
 * OPERAÇÃO NO GOOGLE AGENDA (Fase 59, 22/12/2026): check-ins, check-outs e limpezas dos próximos 7 dias, montados pela
 * MESMA esteira do painel (`buildArrivalRows`), para a agenda nunca dizer algo diferente da tela.
 *
 * Controle em `google_calendar_synced_events`: uma linha por evento, com o resumo do conteúdo (só regrava o que mudou),
 * mais uma linha `settings` por pessoa com a agenda escolhida e a situação do último envio.
 *
 * A AGENDA É DE CADA PESSOA (28/12/2026, regra do titular): `account_owner_id` nesta tabela é o DONO DA AGENDA
 * (titular ou membro da equipe), não a conta. O que cada um recebe é recalculado a cada envio por `mirrorScope`:
 * o titular recebe a conta inteira; o membro, só os imóveis que atende, e só enquanto puder ver a operação.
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

/** O que a pessoa pode levar para a própria agenda. `guestContacts` = pode ver o telefone do hóspede. */
export type MirrorScope = { accountId: string; propIds: string[]; guestContacts: boolean };
export const MIRROR_DENIED_MESSAGE = "Seu acesso não inclui a operação da conta. Peça ao titular para liberar.";
export class MirrorAccessError extends Error {
  constructor() {
    super(MIRROR_DENIED_MESSAGE);
    this.name = "MirrorAccessError";
  }
}

/** Prestador de serviço não usa a agenda do painel (fronteira da Fase 52: só os cards de limpeza). */
export async function assertCalendarPerson(userId: string): Promise<void> {
  const { data, error } = await (await db()).from("service_providers").select("id").eq("member_user_id", userId).limit(1);
  if (error) throw new Error("Não foi possível validar o acesso agora. Tente novamente.");
  if ((data ?? []).length > 0) throw new Error("A Google Agenda do painel não está disponível para prestadores de serviço.");
}

/**
 * Alcance de quem é dono da agenda, lido do banco a cada chamada (sem cache: mudou a permissão ou os imóveis da
 * pessoa, o próximo envio já segue). `null` = a pessoa não pode receber a operação (prestador, sem permissão de
 * ver a operação, ou vínculo com mais de uma conta, em que não há como saber qual enviar).
 */
export async function mirrorScope(person: string): Promise<MirrorScope | null> {
  const sb = await db();
  const own = await sb.from("properties").select("id").eq("owner_id", person);
  if (own.error) throw new Error("Não foi possível ler os imóveis agora.");
  if ((own.data ?? []).length > 0) return { accountId: person, propIds: (own.data ?? []).map((p) => p.id), guestContacts: true };
  const [members, provider] = await Promise.all([
    sb.from("account_members").select("owner_id, role").eq("member_user_id", person).eq("status", "active"),
    sb.from("service_providers").select("id").eq("member_user_id", person).limit(1),
  ]);
  if (members.error || provider.error) throw new Error("Não foi possível validar o acesso à conta.");
  if ((provider.data ?? []).length > 0) return null;
  const rows = members.data ?? [];
  // Conta própria ainda sem imóveis: nada a enviar, mas a agenda é dela.
  if (rows.length === 0) return { accountId: person, propIds: [], guestContacts: true };
  if (new Set(rows.map((m) => String(m.owner_id))).size !== 1) return null;
  const accountId = String(rows[0]!.owner_id);
  const role = (rows[0]!.role as string | null) ?? null;
  const grants = await sb.from("account_member_permissions").select("permission, granted").eq("owner_id", accountId).eq("member_user_id", person).in("permission", ["operation_view", "guests_view"]);
  if (grants.error) throw new Error("Não foi possível validar o acesso à conta.");
  const explicit = new Map((grants.data ?? []).map((g) => [String(g.permission), !!g.granted]));
  const { resolveMemberPermission } = await import("@/lib/member-permission-resolver");
  const can = (p: string) => resolveMemberPermission(p, { isAccountOwner: false, memberRole: role, isServiceProvider: false, explicitGrant: explicit.get(p) });
  if (!can("operation_view")) return null;
  const all = await sb.from("properties").select("id").eq("owner_id", accountId);
  if (all.error) throw new Error("Não foi possível ler os imóveis agora.");
  const { visiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
  const allowed = await visiblePropertyIds(person, accountId);
  const reach = allowed ? new Set(allowed) : null;
  return { accountId, propIds: (all.data ?? []).map((p) => p.id).filter((id) => !reach || reach.has(id)), guestContacts: can("guests_view") };
}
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

async function currentEvents(scope: MirrorScope): Promise<MirrorEvent[]> {
  const sb = await db();
  const owner = scope.accountId;
  const propIds = scope.propIds;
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
  // Sem permissão de ver hóspedes, o telefone não vai para a agenda da pessoa.
  const safe = (rows: ArrivalRow[]) => (scope.guestContacts ? rows : rows.map((r) => ({ ...r, guestPhone: null })));
  return buildMirrorEvents({ checkins: safe(ci.rows), checkouts: safe(co.rows), manual, providers, site: siteUrl() });
}

/**
 * Eventos que saíram da lista e não valem mais: reserva cancelada/apagada, levada para fora da janela, ou de um
 * imóvel que a pessoa deixou de atender. Os que já passaram (de imóvel ainda no alcance) ficam.
 */
async function obsolete(rows: SyncedRow[], reach: Set<string>): Promise<SyncedRow[]> {
  if (!rows.length) return [];
  const sb = await db();
  const ids = [...new Set(rows.map((r) => r.entity_id))];
  const [res, logs, manual] = await Promise.all([
    sb.from("property_reservations").select("id, property_id, status, checkin_date, checkout_date").in("id", ids),
    sb.from("guide_access_logs").select("id, property_id, checkin_date, checkout_date").in("id", ids),
    sb.from("guest_arrival_status").select("id, property_id, manual_date").eq("manual", true).in("id", ids),
  ]);
  // Leitura com falha não é prova de cancelamento: nada é apagado.
  if (res.error || logs.error || manual.error) return [];
  const limit = addDays(today(), DAYS - 1);
  const known = new Map<string, { gone: boolean; in: string | null; out: string | null }>();
  const out = (propertyId: string | null) => !propertyId || !reach.has(propertyId);
  for (const r of res.data ?? []) known.set(r.id, { gone: /cancel/i.test(r.status ?? "") || out(r.property_id), in: r.checkin_date, out: r.checkout_date });
  for (const r of logs.data ?? []) if (!known.has(r.id)) known.set(r.id, { gone: out(r.property_id), in: r.checkin_date, out: r.checkout_date });
  for (const r of manual.data ?? []) known.set(r.id, { gone: out(r.property_id), in: r.manual_date, out: r.manual_date });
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
  const scope = await mirrorScope(owner);
  if (!scope) throw new MirrorAccessError();
  const [events, rows] = await Promise.all([currentEvents(scope), syncedRows(owner)]);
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
  const gone = await obsolete(rows.filter((r) => !wanted.has(`${r.entity_type}:${r.entity_id}`)), new Set(scope.propIds));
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
      if (e instanceof MirrorAccessError) {
        // A pessoa perdeu o acesso à operação: o envio desliga e os eventos saem da agenda dela.
        await stopMirror(s.account_owner_id).catch(() => {
          /* silent — the next scheduled run tries to remove the events again */
        });
        continue;
      }
      const auth = e instanceof ProviderError && e.kind === "auth";
      console.error("[gcal] agenda não atualizada", { motivo: auth ? "reconectar" : "falha" });
      await saveSettings(s.account_owner_id, s.calendar_id, auth ? "reconnect" : "error").catch(() => {
        /* silent — the next scheduled run records the state again */
      });
    }
  }
  return done;
}
