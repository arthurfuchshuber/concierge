import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Leitura e atualização de QUALQUER integração registrada (contrato universal). A conta é sempre a de quem age. */
const provider = z.enum(["clicksign", "asaas", "focus_nfe", "gcal", "channex", "btg"]);

export const parseTestIntegration = (raw: unknown) => z.object({ provider }).parse(raw);
export const testIntegration = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseTestIntegration).handler(async ({ data, context }) => runTestIntegration(data, context));
export const runTestIntegration = createServerOnlyFn(async (data: ReturnType<typeof parseTestIntegration>, context: ScreenContext) => {
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(context.userId, "integracoes.write", {});
  const { INTEGRATIONS } = await import("./registry.server");
  return INTEGRATIONS[data.provider].testConnection(context);
});

export const parseSyncIntegration = (raw: unknown) => z.object({ provider }).parse(raw);
export const syncIntegration = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseSyncIntegration).handler(async ({ data, context }) => runSyncIntegration(data, context));
export const runSyncIntegration = createServerOnlyFn(async (data: ReturnType<typeof parseSyncIntegration>, context: ScreenContext) => {
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(context.userId, "integracoes.write", {});
  const { INTEGRATIONS } = await import("./registry.server");
  return INTEGRATIONS[data.provider].sync(context);
});

/** Conteúdo integral do fornecedor, com os campos que o sistema ainda não usa. Sem tipo, devolve o catálogo de campos. */
export const parseListIntegrationRecords = (raw: unknown) =>
  z.object({ provider, entityType: z.string().regex(/^[a-z_]{1,60}$/).optional(), remoteId: z.string().trim().max(300).optional(), limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).max(100_000).default(0) }).parse(raw);
export const listIntegrationRecords = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseListIntegrationRecords).handler(async ({ data, context }) => runListIntegrationRecords(data, context));
export const runListIntegrationRecords = createServerOnlyFn(async (data: ReturnType<typeof parseListIntegrationRecords>, context: ScreenContext) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let q = supabaseAdmin
    .from("integration_raw_records")
    .select("entity_type, remote_id, payload, first_seen_at, last_seen_at")
    .eq("account_owner_id", context.userId)
    .eq("provider", data.provider)
    .eq("entity_type", data.entityType ?? "_schema");
  if (data.remoteId) q = q.eq("remote_id", data.remoteId);
  const { data: rows, error } = await q.order("last_seen_at", { ascending: false }).range(data.offset, data.offset + data.limit - 1);
  if (error) throw new Error("Não foi possível ler os dados desta integração. Tente novamente.");
  return { records: (rows ?? []).map((r) => ({ entityType: r.entity_type, remoteId: r.remote_id, payload: r.payload, firstSeenAt: r.first_seen_at, lastSeenAt: r.last_seen_at })) };
});
