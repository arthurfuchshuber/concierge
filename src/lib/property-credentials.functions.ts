import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertRowsChanged } from "@/lib/confirmed-write";
import {
  ACCESS_METHODS,
  accessModeForMethod,
  lacksArrivalCredentials,
  methodFromLockLabel,
  shouldWriteLockLabel,
  type AccessMethodId,
} from "@/lib/property-credentials";

/**
 * COFRE DE CREDENCIAIS NO ONBOARDING (Fase 45, 12/12/2026).
 *
 * Três funções, todas com conferência de acesso ao imóvel; gravar exige a permissão de editar imóveis:
 *  - `listPropertiesMissingCredentials`: imóveis ativos da conta sem NENHUM dos três dados de chegada
 *    (código da porta, código do portão, senha do Wi-Fi). Só ids e contagem: nenhum valor secreto sai daqui.
 *  - `getQuickCredentialsData`: o que a janela "Credenciais rápidas" mostra por imóvel. Os códigos já
 *    cadastrados NUNCA voltam ao navegador; só a indicação de que existem (regra de 16/09/2026).
 *  - `savePropertyAccess`: grava nas MESMAS colunas do imóvel que o Dossiê, o Guia e a IA já leem
 *    (`lock_code`, `lock_instructions`, `lock_label`, `access_mode`, `wifi_ssid`, `wifi_password`).
 *    Campo vazio = mantém o que já existe. Auditoria sem valores (só nomes dos campos).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySb = any;

async function assertPropertyAccess(sb: AnySb, userId: string, propertyId: string) {
  const { data, error } = await sb.rpc("user_can_access_property", { _user_id: userId, _property_id: propertyId });
  if (error) throw new Error("Não conseguimos conferir seu acesso a este imóvel. Tente de novo.");
  if (!data) throw new Error("Você não tem acesso a este imóvel.");
}

const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";

export type MissingCredentialsSummary = { count: number; propertyIds: string[] };

export const parseListPropertiesMissingCredentials = (i: unknown) => z.object({ ownerId: z.string().uuid().nullable().optional() }).parse(i ?? {});
export const listPropertiesMissingCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListPropertiesMissingCredentials)
  .handler(async ({ data, context }) => runListPropertiesMissingCredentials(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListPropertiesMissingCredentials = createServerOnlyFn(async (data: ReturnType<typeof parseListPropertiesMissingCredentials>, context: ScreenContext): Promise<MissingCredentialsSummary> => {
    const sb = context.supabase as AnySb;
    const { accessiblePropertyIds } = await import("@/lib/dashboard.functions");
    const ids = await accessiblePropertyIds(sb as never, data.ownerId ?? null, context.userId);
    if (ids.length === 0) return { count: 0, propertyIds: [] };
    const { data: rows, error } = await sb
      .from("properties")
      .select("id, lock_code, gate_code, wifi_password, archived_at")
      .in("id", ids);
    if (error) throw new Error("Não conseguimos conferir as credenciais dos imóveis agora.");
    const missing = ((rows ?? []) as Array<Record<string, unknown>>)
      .filter((r) => !r.archived_at && lacksArrivalCredentials(r as Parameters<typeof lacksArrivalCredentials>[0]))
      .map((r) => String(r.id));
    return { count: missing.length, propertyIds: missing };
  });


export type QuickCredentialsProperty = {
  id: string;
  name: string;
  city: string | null;
  owner: { name: string | null; phone: string | null; country: string | null } | null;
  method: AccessMethodId | null;
  lockInstructions: string;
  wifiSsid: string;
  hasLockCode: boolean;
  hasWifiPassword: boolean;
  /** Rede e senha que o próprio anúncio público mostra (sugestão; nunca gravada sem o clique em Salvar). */
  wifiSuggestion: { ssid: string; password: string } | null;
};

export const parseGetQuickCredentialsData = (i: unknown) => z.object({ propertyIds: z.array(z.string().uuid()).min(1).max(100) }).parse(i);
export const getQuickCredentialsData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetQuickCredentialsData)
  .handler(async ({ data, context }) => runGetQuickCredentialsData(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetQuickCredentialsData = createServerOnlyFn(async (data: ReturnType<typeof parseGetQuickCredentialsData>, context: ScreenContext): Promise<QuickCredentialsProperty[]> => {
    const sb = context.supabase as AnySb;
    const ids = Array.from(new Set(data.propertyIds));
    for (const id of ids) await assertPropertyAccess(sb, context.userId, id);
    const [propsRes, rawRes] = await Promise.all([
      sb
        .from("properties")
        .select("id, name, city, owner_contact_id, access_mode, lock_label, lock_instructions, lock_code, wifi_ssid, wifi_password")
        .in("id", ids),
      sb.from("property_listing_raw_data").select("property_id, normalized").in("property_id", ids),
    ]);
    if (propsRes.error) throw new Error("Não conseguimos abrir os imóveis agora. Tente de novo.");
    const props = (propsRes.data ?? []) as Array<Record<string, unknown>>;
    const ownerIds = Array.from(new Set(props.map((p) => p.owner_contact_id).filter((v): v is string => typeof v === "string")));
    const ownersRes = ownerIds.length
      ? await sb.from("property_owners").select("id, name, trade_name, phone, phone_country").in("id", ownerIds)
      : { data: [], error: null };
    const owners = new Map<string, Record<string, unknown>>(
      ((ownersRes.error ? [] : ownersRes.data) ?? []).map((o: Record<string, unknown>) => [String(o.id), o]),
    );
    const wifiByProperty = new Map<string, { ssid: string; password: string }>();
    for (const r of ((rawRes.error ? [] : rawRes.data) ?? []) as Array<{ property_id: string; normalized: unknown }>) {
      const w = (r.normalized as { public_listing?: { detectedWifi?: { ssid?: unknown; password?: unknown } | null } } | null)
        ?.public_listing?.detectedWifi;
      const ssid = typeof w?.ssid === "string" ? w.ssid.trim() : "";
      const password = typeof w?.password === "string" ? w.password.trim() : "";
      if (ssid || password) wifiByProperty.set(r.property_id, { ssid, password });
    }
    const order = new Map(ids.map((id, i) => [id, i]));
    return props
      .sort((a, b) => (order.get(String(a.id)) ?? 0) - (order.get(String(b.id)) ?? 0))
      .map((p) => {
        const o = typeof p.owner_contact_id === "string" ? owners.get(p.owner_contact_id) : undefined;
        return {
          id: String(p.id),
          name: String(p.name ?? ""),
          city: (p.city as string | null) ?? null,
          owner: o
            ? {
                name: ((o.trade_name || o.name) as string | null) ?? null,
                phone: (o.phone as string | null) ?? null,
                country: (o.phone_country as string | null) ?? null,
              }
            : null,
          method: methodFromLockLabel(p.lock_label as string | null),
          lockInstructions: String(p.lock_instructions ?? ""),
          wifiSsid: String(p.wifi_ssid ?? ""),
          hasLockCode: !blank(p.lock_code),
          hasWifiPassword: !blank(p.wifi_password),
          wifiSuggestion: wifiByProperty.get(String(p.id)) ?? null,
        };
      });
  });

const SaveInput = z.object({
  propertyId: z.string().uuid(),
  method: z.enum(ACCESS_METHODS.map((m) => m.id) as [AccessMethodId, ...AccessMethodId[]]).nullable().optional(),
  lockCode: z.string().max(200).optional(),
  lockInstructions: z.string().max(4000).optional(),
  wifiSsid: z.string().max(200).optional(),
  wifiPassword: z.string().max(200).optional(),
});

export const savePropertyAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertPropertyAccess(context.supabase as AnySb, context.userId, data.propertyId);
    // Mesma permissão do Dossiê e do editor do imóvel; quem não a tem não grava.
    const editor = await (await import("@/lib/property-edit-access.server")).resolvePropertyEditor(context, [data.propertyId]);
    const sb = editor.db as AnySb;
    const { data: current, error: readErr } = await sb
      .from("properties")
      .select("lock_label, access_mode")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (readErr || !current) throw new Error("Não conseguimos abrir este imóvel agora. Tente de novo.");

    const patch: Record<string, unknown> = {};
    const text = (v: string | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);
    if (text(data.lockCode)) patch.lock_code = text(data.lockCode);
    if (text(data.lockInstructions)) patch.lock_instructions = text(data.lockInstructions);
    if (text(data.wifiSsid)) patch.wifi_ssid = text(data.wifiSsid);
    if (text(data.wifiPassword)) patch.wifi_password = text(data.wifiPassword);
    if (data.method) {
      const label = ACCESS_METHODS.find((m) => m.id === data.method)!.label;
      if (shouldWriteLockLabel(current.lock_label as string | null)) patch.lock_label = label;
      const mode = accessModeForMethod(data.method, current.access_mode as string | null);
      if (mode !== current.access_mode) patch.access_mode = mode;
    }
    const fields = Object.keys(patch);
    if (fields.length === 0) return { ok: true, saved: [] as string[] };

    (await import("@/lib/credential-write-guard")).assertCredentialsWritable(patch); // M7.1-CREDS-02
    const { data: changed, error } = await sb.from("properties").update(patch).eq("id", data.propertyId).select("id");
    if (error) throw new Error("Não conseguimos salvar as credenciais agora. Tente de novo.");
    assertRowsChanged(changed); // M7.5.76: antes da trilha, que não registra o que não foi gravado

    // Auditoria: só os NOMES dos campos e o método escolhido; nunca códigos nem senhas.
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("property-credentials-audit", {
      action: "property.credentials.update",
      user_id: context.userId,
      table_name: "properties",
      record_id: data.propertyId,
      metadata: { fields, method: data.method ?? null, source: "credenciais-rapidas" },
    });
    await (await import("@/lib/listing-latest-wins.server")).compareDossierWithStoredListing(data.propertyId);
    return { ok: true, saved: fields };
  });
