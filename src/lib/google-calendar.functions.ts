import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import type { GcalStatus, GcalEvent } from "@/lib/google-calendar.types";

export type { GcalStatus, GcalCalendar, GcalEvent, GcalAttachment } from "@/lib/google-calendar.types";

/**
 * A GOOGLE AGENDA É DE CADA PESSOA (28/12/2026, regra do titular): cada usuário conecta, consulta e desconecta a
 * PRÓPRIA conta Google, sem depender do titular. Nenhuma rotina daqui lê ou altera a agenda de outra pessoa:
 * a agenda é sempre a de `context.userId`. `ownerId` (conta em tela) só escolhe de qual conta vêm os cadastros
 * usados para vincular eventos.
 */
/** Status da conexão de quem está logado com o Google Agenda. */
export const getMyGoogleCalendarStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {}))
  .handler(async ({ data, context }): Promise<GcalStatus> => {
    void data;
    const ownerId = context.userId;
    const { getConnectionKeyForUser } = await import("@/lib/app-user-connections.server");
    const { CONNECTOR_ID, fetchCalendars } = await import("@/lib/google-calendar.server");
    const { rawKeeper } = await import("@/lib/integration-raw.server");
    const connectionAPIKey = await getConnectionKeyForUser(ownerId, CONNECTOR_ID);
    if (!connectionAPIKey) return { connected: false, email: null, calendarsCount: 0, error: null };
    try {
      const items = await fetchCalendars(ownerId, rawKeeper("gcal"));
      const primary = items.find((c) => c.primary) ?? items[0];
      return { connected: true, email: primary?.id ?? null, calendarsCount: items.length, error: null };
    } catch (e) {
      return {
        connected: true,
        email: null,
        calendarsCount: 0,
        error: await (await import("@/lib/google-calendar.server")).gcalMessage(e, "ler suas agendas"),
      };
    }
  });

/** Inicia o consentimento OAuth do anfitrião (modo redirect + code exchange). */
export const startGoogleCalendarConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertCalendarPerson } = await import("@/lib/google-calendar-mirror.server");
    await assertCalendarPerson(context.userId);
    const clientAPIKey = process.env['GOOGLE_CALENDAR_APP_USER_CONNECTOR_CLIENT_API_KEY'];
    if (!clientAPIKey) throw new Error("GOOGLE_CALENDAR_APP_USER_CONNECTOR_CLIENT_API_KEY is not set");

    const request = getRequest();
    if (!request) throw new Error("O OAuth precisa iniciar a partir de uma requisição do app.");
    const ALLOWED = new Set([
      "conciergeia.app", "www.conciergeia.app", "sigmaconcierge.lovable.app",
      "id-preview--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app", "localhost",
    ]);
    const reqHost = new URL(request.url).hostname;
    const base = ALLOWED.has(reqHost) || /^[a-z0-9-]+--c6a061b9-4ae8-4241-9a99-3375bda32242\.lovable\.app$/.test(reqHost)
      ? new URL(request.url).origin
      : "https://conciergeia.app";
    const returnUrl = new URL("/oauth/google-calendar/return", base).toString();

    const { GATEWAY_BASE_URL, CONNECTOR_ID, GCAL_SCOPES } = await import("@/lib/google-calendar.server");
    const { getConnectionKeyForUser } = await import("@/lib/app-user-connections.server");
    const existing = await getConnectionKeyForUser(context.userId, CONNECTOR_ID);

    const { authorizeAppUserOAuth } = await import("@/integrations/lovable/appUserConnector");
    const { authorizationUrl } = await authorizeAppUserOAuth({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectorId: CONNECTOR_ID,
      appUserId: context.userId,
      clientAPIKey,
      returnUrl,
      connectionAPIKey: existing ?? undefined,
      credentialsConfiguration: { scopes: GCAL_SCOPES },
    });
    return { authorizationUrl };
  });

/** Troca o código de uso único pela chave de conexão e guarda criptografada. */
export const completeGoogleCalendarConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ code: z.string().min(1).max(2000) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { assertCalendarPerson } = await import("@/lib/google-calendar-mirror.server");
    await assertCalendarPerson(context.userId);
    const { GATEWAY_BASE_URL, CONNECTOR_ID } = await import("@/lib/google-calendar.server");
    const { exchangeAppUserOAuthCode } = await import("@/integrations/lovable/appUserConnector");
    const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY_BASE_URL, data.code);
    if (connectorId !== CONNECTOR_ID) throw new Error("O OAuth retornou um conector inesperado.");
    const { saveConnectionKeyForUser } = await import("@/lib/app-user-connections.server");
    await saveConnectionKeyForUser(context.userId, connectorId, connectionAPIKey);
    const { auditIntegration } = await import("@/lib/audit/platform.server");
    await auditIntegration("integration_connected", {
      userId: context.userId,
      integration: "google_calendar",
      description: "Google Agenda conectado (agenda pessoal).",
    });
    return { ok: true };
  });

/** Remove a conexão do anfitrião (no gateway e localmente). */
export const disconnectMyGoogleCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertCalendarPerson } = await import("@/lib/google-calendar-mirror.server");
    await assertCalendarPerson(context.userId);
    const { GATEWAY_BASE_URL, CONNECTOR_ID } = await import("@/lib/google-calendar.server");
    const { getConnectionKeyForUser, deleteConnectionForUser } = await import(
      "@/lib/app-user-connections.server"
    );
    const connectionAPIKey = await getConnectionKeyForUser(context.userId, CONNECTOR_ID);
    if (connectionAPIKey) {
      const { disconnectAppUser } = await import("@/integrations/lovable/appUserConnector");
      try {
        await disconnectAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey, connectorId: CONNECTOR_ID });
      } catch {
        /* silent — calendar unlink local cleanup */
      }
    }
    await deleteConnectionForUser(context.userId, CONNECTOR_ID);
    const { forgetMirror } = await import("@/lib/google-calendar-mirror.server");
    await forgetMirror(context.userId);
    const { auditIntegration } = await import("@/lib/audit/platform.server");
    await auditIntegration("integration_disconnected", {
      userId: context.userId,
      integration: "google_calendar",
      description: "Google Agenda desconectado (agenda pessoal).",
      severity: "notice",
    });
    return { ok: true };
  });

/**
 * TODOS os eventos (sem recorte de período), com gravações/transcrições do Meet
 * e o vínculo com proprietário/prestador. `calendarId: "all"` percorre todas as agendas.
 */
export const listMyGoogleCalendarEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ calendarId: z.string().min(1).max(300).default("all"), ownerId: z.string().uuid().nullish() }).parse(raw ?? {}))
  .handler(async ({ data, context }): Promise<GcalEvent[]> => {
    // Agenda pessoal: os eventos são sempre os de quem está logado; a conta em tela só dá os cadastros do vínculo.
    const { assertCalendarPerson } = await import("@/lib/google-calendar-mirror.server");
    await assertCalendarPerson(context.userId);
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    const { fetchAllEvents, fetchEventsForCalendar, gcalMessage } = await import("@/lib/google-calendar.server");
    const { rawKeeper } = await import("@/lib/integration-raw.server");
    try {
      if (data.calendarId === "all") return await fetchAllEvents(context.supabase, context.userId, rawKeeper("gcal"), accountId);
      return await fetchEventsForCalendar(context.supabase, context.userId, data.calendarId, undefined, rawKeeper("gcal"), accountId);
    } catch (e) {
      throw new Error(await gcalMessage(e, "ler seus eventos"));
    }
  });

// ── Escrita (Fase 59, 22/12/2026): a agenda é sempre a de quem age ──────────

/** A agenda é pessoal: quem age mexe na própria. O que da operação pode ir para ela é decidido em `mirrorScope`. */
const authorizeCalendar = createServerOnlyFn(async (userId: string) => {
  const { assertCalendarPerson } = await import("@/lib/google-calendar-mirror.server");
  await assertCalendarPerson(userId);
});
const calendarId = z.string().min(1).max(300);
const moment = z.string().refine((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) || z.string().datetime({ offset: true }).safeParse(v).success) && !Number.isNaN(Date.parse(v)), "Informe uma data válida");

/** Situação do envio automático da operação e agendas que aceitam eventos. */
export const getCalendarMirror = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => runGetCalendarMirror(undefined, context));
export const parseGetCalendarMirror = (raw: unknown) => z.object({}).parse(raw ?? {});
export const runGetCalendarMirror = createServerOnlyFn(async (_data: ReturnType<typeof parseGetCalendarMirror> | undefined, context: ScreenContext) => {
  const { readMirror } = await import("@/lib/google-calendar-mirror.server");
  const { fetchCalendars, gcalMessage } = await import("@/lib/google-calendar.server");
  const { rawKeeper } = await import("@/lib/integration-raw.server");
  try {
    const [mirror, calendars] = await Promise.all([readMirror(context.userId), fetchCalendars(context.userId, rawKeeper("gcal"))]);
    return { ...mirror, calendars: calendars.filter((c) => c.writable).map((c) => ({ id: c.id, name: c.summary, primary: c.primary })) };
  } catch (e) {
    throw new Error(await gcalMessage(e, "ler suas agendas"));
  }
});

/** Liga (ou atualiza agora) o envio de check-ins, check-outs e limpezas para a agenda escolhida. */
export const parseStartCalendarMirror = (raw: unknown) => z.object({ calendarId }).parse(raw);
export const startCalendarMirror = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseStartCalendarMirror).handler(async ({ data, context }) => runStartCalendarMirror(data, context));
export const runStartCalendarMirror = createServerOnlyFn(async (data: ReturnType<typeof parseStartCalendarMirror>, context: ScreenContext) => {
  const { userId } = context;
  await authorizeCalendar(userId);
  const { fetchCalendars, gcalMessage } = await import("@/lib/google-calendar.server");
  const { rawKeeper } = await import("@/lib/integration-raw.server");
  const { startMirror } = await import("@/lib/google-calendar-mirror.server");
  try {
    const target = (await fetchCalendars(userId, rawKeeper("gcal"))).find((c) => c.id === data.calendarId);
    if (!target?.writable) throw new Error("Escolha uma agenda em que você pode criar eventos.");
    const result = await startMirror(userId, data.calendarId);
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("gcal", { action: "gcal.mirror_started", user_id: userId, table_name: "google_calendar_synced_events", record_id: null, metadata: { provider: "gcal", ...result } });
    return result;
  } catch (e) {
    throw new Error(await gcalMessage(e, "enviar a operação para a agenda"));
  }
});

/** Desliga o envio e tira da agenda os eventos que o sistema criou. */
export const parseStopCalendarMirror = (raw: unknown) => z.object({}).parse(raw ?? {});
export const stopCalendarMirror = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseStopCalendarMirror).handler(async ({ data, context }) => runStopCalendarMirror(data, context));
export const runStopCalendarMirror = createServerOnlyFn(async (_data: ReturnType<typeof parseStopCalendarMirror>, context: ScreenContext) => {
  const { userId } = context;
  await authorizeCalendar(userId);
  const { gcalMessage } = await import("@/lib/google-calendar.server");
  const { stopMirror } = await import("@/lib/google-calendar-mirror.server");
  try {
    const result = await stopMirror(userId);
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("gcal", { action: "gcal.mirror_stopped", user_id: userId, table_name: "google_calendar_synced_events", record_id: null, metadata: { provider: "gcal", ...result } });
    return result;
  } catch (e) {
    throw new Error(await gcalMessage(e, "retirar os eventos da agenda"));
  }
});

/** Evento avulso na agenda (API). O mesmo `requestId` atualiza o mesmo evento. */
export const parseSaveCalendarEvent = (raw: unknown) =>
  z
    .object({ requestId: z.string().uuid(), calendarId, title: z.string().trim().min(1).max(300), description: z.string().max(4_000).default(""), location: z.string().max(500).default(""), start: moment, end: moment })
    .refine((d) => d.start.length === 10 ? d.end.length === 10 : d.end.length > 10, { message: "Use o mesmo formato no início e no fim", path: ["end"] })
    .refine((d) => Date.parse(d.end) > Date.parse(d.start), { message: "O fim precisa ser depois do início", path: ["end"] })
    .parse(raw);
export const saveCalendarEvent = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseSaveCalendarEvent).handler(async ({ data, context }) => runSaveCalendarEvent(data, context));
const eventIdOf = (requestId: string) => `cia${requestId.replace(/-/g, "").toLowerCase()}`;
export const runSaveCalendarEvent = createServerOnlyFn(async (data: ReturnType<typeof parseSaveCalendarEvent>, context: ScreenContext) => {
  const { userId } = context;
  await authorizeCalendar(userId);
  const { upsertGoogleCalendarEvent, gcalMessage } = await import("@/lib/google-calendar.server");
  try {
    const saved = await upsertGoogleCalendarEvent(userId, data.calendarId, { id: eventIdOf(data.requestId), summary: data.title, description: data.description, location: data.location, start: data.start, end: data.end });
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("gcal", { action: "gcal.event_saved", user_id: userId, table_name: "google_calendar", record_id: data.requestId, metadata: { provider: "gcal", google_event_id: saved.id } });
    return saved;
  } catch (e) {
    throw new Error(await gcalMessage(e, "gravar o evento"));
  }
});

export const parseDeleteCalendarEvent = (raw: unknown) => z.object({ requestId: z.string().uuid(), calendarId }).parse(raw);
export const deleteCalendarEvent = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseDeleteCalendarEvent).handler(async ({ data, context }) => runDeleteCalendarEvent(data, context));
export const runDeleteCalendarEvent = createServerOnlyFn(async (data: ReturnType<typeof parseDeleteCalendarEvent>, context: ScreenContext) => {
  const { userId } = context;
  await authorizeCalendar(userId);
  const { deleteGoogleCalendarEvent, gcalMessage } = await import("@/lib/google-calendar.server");
  try {
    await deleteGoogleCalendarEvent(userId, data.calendarId, eventIdOf(data.requestId));
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("gcal", { action: "gcal.event_deleted", user_id: userId, table_name: "google_calendar", record_id: data.requestId, metadata: { provider: "gcal" } });
    return { ok: true };
  } catch (e) {
    throw new Error(await gcalMessage(e, "apagar o evento"));
  }
});
