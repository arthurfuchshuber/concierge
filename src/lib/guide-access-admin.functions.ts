import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const ListInput = z.object({
  propertyId: z.string().uuid(),
});

const SELECT_FIELDS =
  "id, guest_name, reservation_code, checkin_date, guest_phone, guest_phone_country, guest_arrival_time, guest_vehicles, guest_documents, user_agent, created_at";

type DocEntry = {
  guest_name?: string | null;
  file_url?: string | null;
  file_path?: string | null;
  file_name?: string | null;
  doc_type?: string | null;
  doc_number?: string | null;
  legible?: boolean | null;
};

/* Só assina arquivos da pasta do próprio imóvel da linha: o caminho salvo
   no registro pode ser editado e não pode apontar para outro imóvel. */
function pathBelongsTo(path: string, propertyId: string | null | undefined): boolean {
  return !!propertyId && path.startsWith(`${propertyId}/`) && !path.includes("..");
}

async function signGuestDocs<T extends { guest_documents: unknown; property_id?: string | null }>(
  rows: T[],
  fallbackPropertyId?: string,
): Promise<T[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const allPaths: string[] = [];
  for (const r of rows) {
    const docs = (r.guest_documents ?? []) as DocEntry[] | null;
    if (!docs) continue;
    const pid = r.property_id ?? fallbackPropertyId;
    for (const d of docs) if (d?.file_path && pathBelongsTo(d.file_path, pid)) allPaths.push(d.file_path);
  }
  if (allPaths.length === 0) return rows;
  const urlMap = new Map<string, string>();
  const { data } = await supabaseAdmin.storage
    .from("guest-documents")
    // Links curtos (1 min): quem perde o acesso não segue abrindo documentos.
    .createSignedUrls(allPaths, 60);
  (data ?? []).forEach((entry, i) => {
    const p = allPaths[i];
    if (entry?.signedUrl && p) urlMap.set(p, entry.signedUrl);
  });
  return rows.map((r) => {
    const docs = (r.guest_documents ?? []) as DocEntry[] | null;
    if (!docs) return r;
    const pid = r.property_id ?? fallbackPropertyId;
    const enriched = docs.map((d) => ({
      ...d,
      file_url:
        d.file_path && pathBelongsTo(d.file_path, pid) ? urlMap.get(d.file_path) ?? null : null,
    }));
    return { ...r, guest_documents: enriched };
  });
}

export const parseListGuideAccessLogs = (i: unknown) => ListInput.parse(i);
export const listGuideAccessLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListGuideAccessLogs)
  .handler(async ({ data, context }) => runListGuideAccessLogs(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListGuideAccessLogs = createServerOnlyFn(async (data: ReturnType<typeof parseListGuideAccessLogs>, context: ScreenContext) => {
    const { data: prop, error: propErr } = await context.supabase
      .from("properties")
      .select("id, name, owner_id, portaria_email")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (propErr) throw propErr;
    if (!prop || prop.owner_id !== context.userId) {
      throw new Error("not_found");
    }

    const { data: logs, error } = await context.supabase
      .from("guide_access_logs")
      .select(SELECT_FIELDS)
      .eq("property_id", data.propertyId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;

    type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
    type AccessLog = {
      id: string;
      guest_name: string;
      reservation_code: string | null;
      checkin_date: string;
      guest_phone: string | null;
      guest_phone_country: string | null;
      guest_arrival_time: string | null;
      guest_vehicles: JsonValue;
      guest_documents: JsonValue;
      user_agent: string | null;
      created_at: string;
    };
    const signedLogs = (await signGuestDocs(logs ?? [], data.propertyId)) as unknown as AccessLog[];
    return {
      property: {
        id: prop.id,
        name: prop.name as string | null,
        portaria_email: (prop as { portaria_email: string | null }).portaria_email ?? null,
      },
      logs: signedLogs,
    };
  });


/** Acima disto a leitura dos formulários de hóspedes vira `data.bulk_read` na auditoria (Fase 48). */
export const GUEST_FORMS_BULK_READ_THRESHOLD = 50;

export const GUEST_FORMS_ACCESS_DENIED = "Acesso negado: você não tem permissão para ver os dados dos hóspedes desta conta.";

/** Titular, ou membro com `clients_manage` ou `guests_view` (falha fechada: erro na consulta = recusa). */
async function requireGuestFormsReader(supabase: unknown, userId: string, accountId: string) {
  if (userId === accountId) return;
  const { hasMemberPermission } = await import("@/lib/member-permissions.server");
  for (const perm of ["clients_manage", "guests_view"] as const) {
    if (await hasMemberPermission(supabase as never, userId, accountId, perm)) return;
  }
  throw new Error(GUEST_FORMS_ACCESS_DENIED);
}

// Lista todos os formulários de acesso preenchidos por hóspedes,
// agregando todas as propriedades do anfitrião (owner) atual.
export const parseListOwnerGuestForms = (i: unknown) =>
    z.object({ accountOwnerId: z.string().uuid().optional().nullable() }).parse(i ?? {});
export const listOwnerGuestForms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListOwnerGuestForms)
  .handler(async ({ data, context }) => runListOwnerGuestForms(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListOwnerGuestForms = createServerOnlyFn(async (data: ReturnType<typeof parseListOwnerGuestForms>, context: ScreenContext) => {
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(
      context.supabase,
      context.userId,
      data.accountOwnerId,
    );
    // Fase 48: os formulários trazem telefone, documentos e placas dos hóspedes. Só o titular, quem gerencia
    // clientes ou quem tem "Ver hóspedes" lê a lista; o resto é recusado com uma frase simples.
    await requireGuestFormsReader(context.supabase, context.userId, accountId);
    const { data: props, error: propErr } = await context.supabase
      .from("properties")
      .select("id, name, portaria_email, owner_contact_id")
      .eq("owner_id", accountId);
    if (propErr) throw propErr;
    const propList = props ?? [];
    if (propList.length === 0) return { logs: [], properties: [] };

    // Nome do proprietário de cada imóvel (card do Cadastro de Hóspedes, mockup 01/12/2026).
    const ownerIds = [
      ...new Set(
        propList
          .map((p) => (p as { owner_contact_id: string | null }).owner_contact_id)
          .filter((x): x is string => !!x),
      ),
    ];
    const ownerName = new Map<string, string>();
    if (ownerIds.length) {
      const { data: owners } = await context.supabase
        .from("property_owners")
        .select("id, name, trade_name")
        .in("id", ownerIds);
      for (const o of (owners ?? []) as Array<{ id: string; name: string | null; trade_name: string | null }>) {
        const n = (o.trade_name || o.name || "").trim();
        if (n) ownerName.set(o.id, n);
      }
    }

    const propMap = new Map<string, { name: string | null; portaria_email: string | null; owner_name: string | null }>();
    for (const p of propList) {
      const oid = (p as { owner_contact_id: string | null }).owner_contact_id;
      propMap.set(p.id, {
        name: (p as { name: string | null }).name ?? null,
        portaria_email: (p as { portaria_email: string | null }).portaria_email ?? null,
        owner_name: oid ? (ownerName.get(oid) ?? null) : null,
      });
    }

    const { data: logs, error } = await context.supabase
      .from("guide_access_logs")
      .select(`${SELECT_FIELDS}, property_id`)
      .in("property_id", Array.from(propMap.keys()))
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw error;

    type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
    type EnrichedLog = {
      id: string;
      guest_name: string;
      reservation_code: string | null;
      checkin_date: string;
      guest_phone: string | null;
      guest_phone_country: string | null;
      guest_arrival_time: string | null;
      guest_vehicles: JsonValue;
      guest_documents: JsonValue;
      user_agent: string | null;
      created_at: string;
      property_id: string;
      property_name: string | null;
      portaria_email: string | null;
      owner_name: string | null;
    };
    const enriched: EnrichedLog[] = (logs ?? []).map((l) => {
      const p = propMap.get((l as { property_id: string }).property_id);
      return {
        ...(l as unknown as EnrichedLog),
        property_name: p?.name ?? null,
        portaria_email: p?.portaria_email ?? null,
        owner_name: p?.owner_name ?? null,
      };
    });
    const signed = (await signGuestDocs(enriched as unknown as { guest_documents: unknown }[])) as unknown as EnrichedLog[];

    // Fase 48 (DLP): leitura em massa de dados de hóspedes fica registrada (só a contagem, nunca o conteúdo).
    if (signed.length > GUEST_FORMS_BULK_READ_THRESHOLD) {
      const { writeAuditLog } = await import("@/lib/audit-log.server");
      await writeAuditLog("guest-forms-bulk-read", {
        action: "data.bulk_read",
        user_id: context.userId,
        table_name: "guide_access_logs",
        record_id: accountId,
        metadata: { account_owner_id: accountId, row_count: signed.length, source: "listOwnerGuestForms" },
      });
    }

    return {
      accountId,
      logs: signed,
      properties: propList.map((p) => ({
        id: p.id,
        name: (p as { name: string | null }).name ?? null,
        portaria_email: (p as { portaria_email: string | null }).portaria_email ?? null,
      })),
    };
  });


const SavePortariaEmail = z.object({
  propertyId: z.string().uuid(),
  email: z.string().trim().email().max(320).or(z.literal("")),
});

export const parseSavePortariaEmail = (i: unknown) => SavePortariaEmail.parse(i);
export const savePortariaEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSavePortariaEmail)
  .handler(async ({ data, context }) => runSavePortariaEmail(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSavePortariaEmail = createServerOnlyFn(async (data: ReturnType<typeof parseSavePortariaEmail>, context: ScreenContext) => {
    const { data: prop, error: propErr } = await context.supabase
      .from("properties")
      .select("id, owner_id")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (propErr) throw propErr;
    if (!prop || prop.owner_id !== context.userId) throw new Error("not_found");

    const { error } = await context.supabase
      .from("properties")
      .update({ portaria_email: data.email ? data.email : null } as never)
      .eq("id", data.propertyId);
    if (error) throw error;
    return { ok: true as const };
  });

