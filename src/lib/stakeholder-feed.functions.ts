import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type StakeholderFeedEvent = {
  id: string;
  source: "calendar";
  title: string;
  at: string | null;
  calendarName: string;
  htmlLink: string | null;
  hangoutLink: string | null;
  attendees: string[];
  attachments: Array<{ title: string; url: string; kind: "recording" | "transcript" | "file" }>;
  via: string;
};

type StakeholderFeedDocument = {
  id: string;
  source: "clicksign";
  name: string;
  status: string | null;
  // Mantido por compatibilidade — mesma prioridade de antes (finished_at,
  // senão synced_at), só que agora o card não usa mais só isso: ver
  // `finishedAt`/`syncedAt` abaixo, que separam "assinatura concluída" de
  // "só importado" — o `at` sozinho fazia o documento PARECER assinado
  // mesmo quando só tinha sido importado (synced_at mascarado de data de
  // assinatura), o que escondia exatamente por que a Vigência não puxava.
  at: string | null;
  finishedAt: string | null;
  syncedAt: string | null;
  urlSigned: string | null;
  urlOriginal: string | null;
  signers: Array<{ name?: string; email?: string; status?: string }>;
};

export type StakeholderFeed = {
  events: StakeholderFeedEvent[];
  documents: StakeholderFeedDocument[];
  calendarError: string | null;
  /** E-mail da conta Google conectada — usado para abrir os links na conta certa. */
  accountEmail: string | null;
};

const INPUT = z.object({
  type: z.enum(["owner", "provider"]),
  id: z.string().uuid(),
});

/**
 * Puxa TUDO que as integrações já vincularam a este cadastro:
 * eventos/gravações/transcrições do Google Agenda e documentos do ClickSign.
 */
export const parseGetStakeholderIntegrationFeed = (raw: unknown) => INPUT.parse(raw);
export const getStakeholderIntegrationFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetStakeholderIntegrationFeed)
  .handler(async ({ data, context }) => runGetStakeholderIntegrationFeed(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetStakeholderIntegrationFeed = createServerOnlyFn(async (data: ReturnType<typeof parseGetStakeholderIntegrationFeed>, context: ScreenContext): Promise<StakeholderFeed> => {
    const { supabase, userId } = context;

    const docsPromise = supabase
      .from("clicksign_documents")
      .select("id, name, status, url_signed, url_original, finished_at, signers, synced_at")
      .eq("account_owner_id", userId)
      .eq("stakeholder_type", data.type)
      .eq("stakeholder_id", data.id)
      .order("synced_at", { ascending: false });

    let events: StakeholderFeedEvent[] = [];
    let calendarError: string | null = null;
    let accountEmail: string | null = null;
    try {
      const { getConnectionKeyForUser } = await import("@/lib/app-user-connections.server");
      const { CONNECTOR_ID, fetchAllEvents } = await import("@/lib/google-calendar.server");
      const { rawKeeper } = await import("@/lib/integration-raw.server");
      const key = await getConnectionKeyForUser(userId, CONNECTOR_ID);
      if (key) {
        try {
          const { fetchCalendars } = await import("@/lib/google-calendar.server");
          const cals = await fetchCalendars(userId, rawKeeper("gcal"));
          const primary = cals.find((c) => c.primary);
          accountEmail = primary?.id?.includes("@") ? primary.id : null;
        } catch {
          accountEmail = null;
        }
        const all = await fetchAllEvents(supabase, userId, rawKeeper("gcal"));
        events = all
          .filter((e) => e.link && e.link.type === data.type && e.link.id === data.id)
          .map((e) => ({
            id: e.id,
            source: "calendar" as const,
            title: e.summary,
            at: e.start,
            calendarName: e.calendarName,
            htmlLink: e.htmlLink,
            hangoutLink: e.hangoutLink,
            attendees: e.attendees,
            attachments: e.attachments,
            via: e.link!.via,
          }));
      }
    } catch (e) {
      calendarError = e instanceof Error ? e.message : String(e);
    }

    const { data: docs } = await docsPromise;
    const documents: StakeholderFeedDocument[] = (docs ?? []).map((d) => ({
      id: d.id as string,
      source: "clicksign" as const,
      name: (d.name as string) ?? "Documento",
      status: (d.status as string) ?? null,
      at: ((d.finished_at as string) ?? (d.synced_at as string)) ?? null,
      finishedAt: (d.finished_at as string) ?? null,
      syncedAt: (d.synced_at as string) ?? null,
      urlSigned: (d.url_signed as string) ?? null,
      urlOriginal: (d.url_original as string) ?? null,
      signers: Array.isArray(d.signers) ? (d.signers as StakeholderFeedDocument["signers"]) : [],
    }));

    return { events, documents, calendarError, accountEmail };
  });

