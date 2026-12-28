// Acesso server-only ao Google Agenda via connector gateway + vínculo com stakeholders.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GcalCalendar, GcalEvent, GcalAttachment } from "@/lib/google-calendar.types";
import {
  buildMatchIndex,
  resolveStakeholder,
  emailDomain,
  type MatchIndex,
} from "@/lib/stakeholder-matching.server";

export const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
export const CONNECTOR_ID = "google_calendar";

export const GCAL_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/calendar.readonly",
  // Fase 59: criar e atualizar eventos. Quem conectou antes precisa reconectar para liberar.
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/drive.readonly",
];

export const RECONNECT_MESSAGE = "Reconecte o Google Agenda para permitir a criação de eventos.";

async function gcal(
  userId: string,
  path: string,
  write?: { method: "POST" | "PUT" | "DELETE"; body?: unknown },
): Promise<Record<string, unknown>> {
  const { getConnectionKeyForUser } = await import("@/lib/app-user-connections.server");
  const { ProviderError, kindOfStatus } = await import("@/lib/provider-http.server");
  const connectionAPIKey = await getConnectionKeyForUser(userId, CONNECTOR_ID);
  if (!connectionAPIKey) throw new Error("Google Agenda não está conectado para este usuário.");
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  let res: Response;
  try {
    res = await callAsAppUser({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectionAPIKey,
      connectorId: CONNECTOR_ID,
      path,
      ...(write
        ? {
            init: {
              method: write.method,
              signal: AbortSignal.timeout(20_000),
              ...(write.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(write.body) }),
            },
          }
        : {}),
    });
  } catch {
    throw new ProviderError("Google Agenda", "unknown", null);
  }
  // O texto do Google não vai para a tela nem para o log: só o código.
  if (!res.ok) throw new ProviderError("Google Agenda", kindOfStatus(res.status), res.status);
  if (res.status === 204) return {};
  return res.json() as Promise<Record<string, unknown>>;
}

/** Frase para a tela a partir de uma falha do Google. */
export async function gcalMessage(e: unknown, what: string): Promise<string> {
  const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
  if (e instanceof ProviderError && e.kind === "auth") return RECONNECT_MESSAGE;
  if (e instanceof ProviderError) return providerMessage(e, "Google Agenda", what);
  return e instanceof Error ? e.message : `Não foi possível ${what}. Tente novamente.`;
}

export type GoogleEventData = {
  /** Id do evento, escolhido por nós (`cia…`). Repetir a mesma gravação nunca cria um segundo evento. */
  id: string;
  summary: string;
  description?: string;
  location?: string;
  /** `YYYY-MM-DD` (dia inteiro) ou data e hora com fuso. */
  start: string;
  end: string;
  sourceUrl?: string;
};

const OUR_EVENT = /^cia[0-9a-v]{5,200}$/;
const eventsPath = (calendarId: string, eventId?: string) =>
  `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;
const when = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? { date: v } : { dateTime: v, timeZone: "America/Sao_Paulo" });

/** Cria ou atualiza um evento NOSSO. Evento pessoal do titular nunca é tocado. */
export async function upsertGoogleCalendarEvent(userId: string, calendarId: string, eventData: GoogleEventData): Promise<{ id: string; htmlLink: string | null }> {
  if (!OUR_EVENT.test(eventData.id)) throw new Error("Só é possível alterar eventos criados pelo ConciergeIA.");
  const { ProviderError } = await import("@/lib/provider-http.server");
  const body = {
    id: eventData.id,
    status: "confirmed",
    summary: eventData.summary,
    description: eventData.description ?? "",
    location: eventData.location ?? "",
    start: when(eventData.start),
    end: when(eventData.end),
    ...(eventData.sourceUrl ? { source: { title: "ConciergeIA", url: eventData.sourceUrl } } : {}),
    extendedProperties: { private: { conciergeia: "1" } },
  };
  let saved: Record<string, unknown>;
  try {
    saved = await gcal(userId, eventsPath(calendarId, eventData.id), { method: "PUT", body });
  } catch (e) {
    if (!(e instanceof ProviderError) || (e.kind !== "not_found" && e.status !== 410)) throw e;
    saved = await gcal(userId, eventsPath(calendarId), { method: "POST", body });
  }
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  await saveIntegrationRawRecord(userId, "gcal", "event", eventData.id, saved);
  return { id: eventData.id, htmlLink: typeof saved["htmlLink"] === "string" ? saved["htmlLink"] : null };
}

/** Apaga um evento NOSSO. Já apagado conta como feito. */
export async function deleteGoogleCalendarEvent(userId: string, calendarId: string, googleEventId: string): Promise<void> {
  if (!OUR_EVENT.test(googleEventId)) throw new Error("Só é possível apagar eventos criados pelo ConciergeIA.");
  const { ProviderError } = await import("@/lib/provider-http.server");
  try {
    await gcal(userId, eventsPath(calendarId, googleEventId), { method: "DELETE" });
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === "not_found" || e.status === 410)) return;
    throw e;
  }
}

/**
 * Guarda a resposta inteira no cofre bruto. Quem chama entrega (`rawKeeper("gcal")`), porque esta leitura também serve
 * ao Assistente do Painel, que não pode alcançar gravação com acesso administrativo: ele lê sem gravar.
 */
export type KeepRaw = (ownerId: string, records: Array<{ entityType: string; remoteId: string; payload: unknown }>) => Promise<unknown>;

export async function fetchCalendars(userId: string, keep?: KeepRaw): Promise<GcalCalendar[]> {
  const json = (await gcal(userId, "/calendar/v3/users/me/calendarList?maxResults=250")) as {
    items?: Array<{ id: string; summary?: string; primary?: boolean; timeZone?: string; accessRole?: string }>;
  };
  await keep?.(userId, (json.items ?? []).map((c) => ({ entityType: "calendar", remoteId: c.id, payload: c })));
  return (json.items ?? []).map((c) => ({
    id: c.id,
    summary: c.summary ?? c.id,
    primary: Boolean(c.primary),
    timeZone: c.timeZone ?? null,
    writable: c.accessRole === "owner" || c.accessRole === "writer",
  }));
}

function classifyAttachment(title: string, mimeType: string): GcalAttachment["kind"] {
  const t = title.toLowerCase();
  if (t.includes("transcri")) return "transcript";
  if (t.includes("gravaç") || t.includes("recording") || mimeType.startsWith("video/")) return "recording";
  return "file";
}

/** Índice de vínculo (cadastros + apelidos aprendidos) da conta. */
async function loadMatchIndex(
  supabase: SupabaseClient,
  accountOwnerId: string,
): Promise<MatchIndex> {
  const [{ data: owners }, { data: providers }, { data: aliases }] = await Promise.all([
    supabase
      .from("property_owners")
      .select("id, name, trade_name, email, doc, phone")
      .eq("account_owner_id", accountOwnerId),
    supabase
      .from("service_providers")
      .select("id, name, trade_name, email, doc, phone")
      .eq("account_owner_id", accountOwnerId),
    supabase
      .from("stakeholder_link_aliases")
      .select("alias_kind, alias_value, stakeholder_type, stakeholder_id")
      .eq("account_owner_id", accountOwnerId),
  ]);
  return buildMatchIndex((owners ?? []) as never, (providers ?? []) as never, (aliases ?? []) as never);
}

/** Busca TODOS os eventos brutos de uma agenda (sem recorte de período). */
async function fetchRawEvents(userId: string, calendarId: string, keep?: KeepRaw) {
  const base =
    `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events` +
    `?singleEvents=true&orderBy=startTime&maxResults=2500&showDeleted=false`;
  const items: Array<Record<string, unknown>> = [];
  let pageToken: string | null = null;
  for (let page = 0; page < 40; page++) {
    const path: string = pageToken ? `${base}&pageToken=${encodeURIComponent(pageToken)}` : base;
    const json = (await gcal(userId, path)) as {
      items?: Array<Record<string, unknown>>;
      nextPageToken?: string;
    };
    items.push(...(json.items ?? []));
    pageToken = json.nextPageToken ?? null;
    if (!pageToken) break;
  }
  await keep?.(userId, items.filter((i) => i["id"]).map((i) => ({ entityType: "event", remoteId: String(i["id"]), payload: i })));
  return items;
}

const CONFERENCE_URL_RE =
  /(meet\.google\.com|zoom\.us\/j\/|teams\.microsoft\.com\/l\/meetup-join|whereby\.com|meet\.jit\.si|webex\.com\/meet)/i;

/** Extrai o link de conferência de um evento (Meet nativo ou link em outros campos). */
function extractConferenceLink(raw: Record<string, unknown>): string | null {
  const hangout = raw['hangoutLink'] as string | undefined;
  if (hangout) return hangout;

  const conference = raw['conferenceData'] as
    | { entryPoints?: Array<{ entryPointType?: string; uri?: string }> }
    | undefined;
  const video = conference?.entryPoints?.find((e) => e.entryPointType === "video" && e.uri);
  if (video?.uri) return video.uri;

  for (const field of ["location", "description"] as const) {
    const value = raw[field] as string | undefined;
    if (!value) continue;
    const match = value.match(/https?:\/\/[^\s<>"')]+/g)?.find((u) => CONFERENCE_URL_RE.test(u));
    if (match) return match;
  }
  return null;
}

/** Somente reuniões reais: precisam ter um link de conferência ativo. */
function isMeeting(raw: Record<string, unknown>): boolean {
  if (raw['status'] === "cancelled") return false;
  // Feriados / aniversários e afins nunca têm conferência, mas descartamos explicitamente.
  const type = raw['eventType'] as string | undefined;
  if (type && type !== "default" && type !== "outOfOffice" && type !== "focusTime") return false;
  return extractConferenceLink(raw) !== null;
}

function mapEvent(
  raw: Record<string, unknown>,
  calendarId: string,
  calendarName: string,
  index: MatchIndex,
): GcalEvent {
  const start = raw['start'] as { dateTime?: string; date?: string } | undefined;
  const end = raw['end'] as { dateTime?: string; date?: string } | undefined;
  const attendeeList =
    (raw['attendees'] as Array<{ email?: string; self?: boolean; organizer?: boolean }> | undefined) ?? [];
  const organizer = raw['organizer'] as { email?: string; self?: boolean } | undefined;
  const attachments =
    (raw['attachments'] as Array<{ title?: string; fileUrl?: string; mimeType?: string }> | undefined) ?? [];
  const summary = String(raw['summary'] ?? "(sem título)");
  const description = (raw['description'] as string) ?? null;
  const location = (raw['location'] as string) ?? null;
  const id = String(raw['id'] ?? "");

  const externalEmails = attendeeList.filter((a) => !a.self && a.email).map((a) => a.email!.toLowerCase());
  if (organizer?.email && !organizer.self) externalEmails.push(organizer.email.toLowerCase());

  const link = resolveStakeholder(index, {
    emails: externalEmails,
    texts: [summary, description ?? "", location ?? ""],
    eventIds: [id],
    titles: [summary],
  });

  const firstEmail = externalEmails[0] ?? null;
  const domain = firstEmail ? emailDomain(firstEmail) : null;

  return {
    id,
    calendarId,
    calendarName,
    summary,
    description,
    location,
    start: start?.dateTime ?? start?.date ?? null,
    end: end?.dateTime ?? end?.date ?? null,
    hangoutLink: extractConferenceLink(raw),
    htmlLink: (raw['htmlLink'] as string) ?? null,
    attendees: attendeeList.map((a) => a.email ?? "").filter(Boolean),
    attachments: attachments
      .filter((a) => a.fileUrl)
      .map((a) => ({
        title: a.title ?? "Anexo",
        url: a.fileUrl!,
        kind: classifyAttachment(a.title ?? "", a.mimeType ?? ""),
      })),
    link: link ? { type: link.type, id: link.id, label: link.label, via: link.via } : null,
    suggestedAlias: domain
      ? ({ kind: "domain", value: domain } as const)
      : firstEmail
        ? ({ kind: "email", value: firstEmail } as const)
        : null,
  };
}

/** Todos os eventos de uma agenda, já vinculados. */
export async function fetchEventsForCalendar(
  supabase: SupabaseClient,
  userId: string,
  calendarId: string,
  calendarName?: string,
  keep?: KeepRaw,
  /** Conta cujos cadastros servem de vínculo. A agenda é sempre a de `userId`. */
  accountOwnerId: string = userId,
): Promise<GcalEvent[]> {
  const [raws, index] = await Promise.all([
    fetchRawEvents(userId, calendarId, keep),
    loadMatchIndex(supabase, accountOwnerId),
  ]);
  return raws.filter(isMeeting).map((r) => mapEvent(r, calendarId, calendarName ?? calendarId, index));
}

/** Todos os eventos de TODAS as agendas da pessoa conectada (`userId`); os vínculos vêm dos cadastros de `accountOwnerId`. */
export async function fetchAllEvents(supabase: SupabaseClient, userId: string, keep?: KeepRaw, accountOwnerId: string = userId): Promise<GcalEvent[]> {
  const [calendars, index] = await Promise.all([fetchCalendars(userId, keep), loadMatchIndex(supabase, accountOwnerId)]);
  const out: GcalEvent[] = [];
  for (const cal of calendars) {
    try {
      const raws = await fetchRawEvents(userId, cal.id, keep);
      out.push(...raws.filter(isMeeting).map((r) => mapEvent(r, cal.id, cal.summary, index)));
    } catch {
      /* silent — individual calendar failure does not abort full sync */
    }
  }
  return out.sort((a, b) => (b.start ?? "").localeCompare(a.start ?? ""));
}
