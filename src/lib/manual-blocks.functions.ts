import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { parseManualBlockInput } from "@/lib/manual-block-validation";

const ISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Imóveis do usuário em que ele pode editar a operação (dono, admin ou operation_edit). */
async function editableProperties(sb: any, userId: string, ownerId: string | null | undefined) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const tenantId = await resolveAuthorizedAccountOwnerId(sb as never, userId, ownerId ?? null);
  let allowed = tenantId === userId;
  if (!allowed) {
    const { data: isAdmin } = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
    allowed = !!isAdmin;
  }
  if (!allowed && tenantId) {
    const { data: can } = await sb.rpc("has_member_permission", { _user_id: userId, _owner_id: tenantId, _permission: "operation_edit" });
    allowed = !!can;
  }
  if (!allowed) return [] as string[];
  const { accessiblePropertyIds } = await import("@/lib/dashboard.functions");
  return accessiblePropertyIds(sb, tenantId, userId);
}

/**
 * Bloqueio manual só existe no Modo Full (17/10/2026): no Modo Leve a conta
 * bloqueia direto na plataforma de hospedagem, então nenhum botão/recurso
 * de bloqueio aparece e o servidor recusa a ação.
 */
async function isFullMode(sb: any, userId: string, ownerId: string | null | undefined) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const tenantId = await resolveAuthorizedAccountOwnerId(sb as never, userId, ownerId ?? null);
  if (!tenantId) return false;
  const { getAccountMode } = await import("@/lib/channex-mode.server");
  return (await getAccountMode(tenantId)).mode === "full";
}

/**
 * Trilha de auditoria dos bloqueios manuais (Fase 5, 08/12/2026): quem bloqueou, alterou ou liberou datas de um
 * imóvel. Melhor esforço: nunca desfaz nem aborta o bloqueio já gravado; falha vira `console.warn`
 * (ver `audit-log.server.ts`).
 */
async function auditBlock(row: import("@/lib/audit-log.server").AuditRow) {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("manual-block-audit", row);
}

/** Período atual do bloqueio (para o `old_data` da auditoria); nulo se não der para ler. */
async function currentBlock(sb: any, id: string, propertyId: string) {
  try {
    const { data } = await sb
      .from("property_reservations")
      .select("checkin_date, checkout_date, raw_summary")
      .eq("id", id)
      .eq("property_id", propertyId)
      .maybeSingle();
    return data ? { from: data.checkin_date as string, to: data.checkout_date as string, note: (data.raw_summary as string | null) ?? null } : null;
  } catch {
    return null;
  }
}

const LIGHT_MSG = "Bloqueio de datas só está disponível no Modo Full. No Modo Leve, bloqueie direto na plataforma de hospedagem.";

/**
 * PRAZO DE DATAS DO(S) ANÚNCIO(S) de cada imóvel: o calendário de bloqueio só limita o FIM pela janela máxima de
 * reservas (`maxDays`, em dias a partir de hoje); com mais de um anúncio (principal + gêmeos) vale o MAIOR máximo.
 * A antecedência mínima do hóspede (`booking_lead_time`) NÃO se aplica ao bloqueio do anfitrião: `minDays` vai
 * sempre `null`, e o início escolhível é hoje. Valor desconhecido = `null` (o calendário usa a janela padrão).
 */
async function propertyBookingWindows(sb: any, propertyIds: string[]) {
  const out: Record<string, { minDays: number | null; maxDays: number | null }> = {};
  if (!propertyIds.length) return out;
  try {
    const num = (v: unknown) => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
    const [{ data: raws }, { data: twins }] = await Promise.all([
      sb.from("property_listing_raw_data").select("property_id, raw_settings").in("property_id", propertyIds),
      sb.from("channex_twin_links").select("property_id, channel_id, twin_listing_id").in("property_id", propertyIds).eq("status", "active"),
    ]);
    const mins = new Map<string, number[]>();
    const maxs = new Map<string, number[]>();
    const add = (pid: string, mn: number | null, mx: number | null) => {
      if (mn != null) mins.set(pid, [...(mins.get(pid) ?? []), mn]);
      if (mx != null) maxs.set(pid, [...(maxs.get(pid) ?? []), mx]);
    };
    for (const r of (raws ?? []) as any[]) {
      const rule = r.raw_settings?.availability_rule ?? {};
      add(r.property_id, null, num(rule.max_days_notice));
    }
    const { listingAvailabilityRule } = await import("@/lib/channex-full-connect.server");
    await Promise.all(
      ((twins ?? []) as any[]).map(async (t) => {
        const rule = await listingAvailabilityRule(t.channel_id, t.twin_listing_id).catch(() => null);
        if (rule) add(t.property_id, null, rule.maxDays);
      }),
    );
    for (const pid of propertyIds) {
      const mn = mins.get(pid);
      const mx = maxs.get(pid);
      if (mn?.length || mx?.length) out[pid] = { minDays: null, maxDays: mx?.length ? Math.max(...mx) : null };
    }
  } catch (e) {
    console.error("[manual-block] prazo dos anúncios indisponível; usando o padrão", e);
  }
  return out;
}

export const parseListManualBlocks = (i: unknown) => z.object({ ownerId: z.string().uuid().nullable().optional() }).parse(i ?? {});
export const listManualBlocks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListManualBlocks)
  .handler(async ({ data, context }) => runListManualBlocks(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListManualBlocks = createServerOnlyFn(async (data: ReturnType<typeof parseListManualBlocks>, context: ScreenContext) => {
    const ids = await editableProperties(context.supabase, context.userId, data.ownerId);
    if (!ids.length || !(await isFullMode(context.supabase, context.userId, data.ownerId))) return { canEdit: false, windows: {} as Record<string, { minDays: number | null; maxDays: number | null }>, properties: [], blocks: [] };
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: props }, { data: blocks }] = await Promise.all([
      context.supabase.from("properties").select("id, name").in("id", ids).order("name"),
      context.supabase
        .from("property_reservations")
        .select("id, property_id, checkin_date, checkout_date, raw_summary")
        .in("property_id", ids)
        .eq("source", "manual")
        .eq("status", "blocked")
        .gte("checkout_date", today)
        .order("checkin_date"),
    ]);
    const windows = await propertyBookingWindows(context.supabase, ids);
    return {
      canEdit: true,
      windows,
      properties: (props ?? []) as Array<{ id: string; name: string }>,
      blocks: ((blocks ?? []) as any[]).map((b) => ({ id: b.id as string, propertyId: b.property_id as string, from: b.checkin_date as string, to: b.checkout_date as string, note: (b.raw_summary as string | null) ?? null })),
    };
  });

const BlockInput = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  propertyId: z.string().uuid(),
  from: ISO,
  to: ISO,
  note: z.string().max(200).nullable().optional(),
});

/**
 * Qualquer falha inesperada vira uma frase em português COM a etapa onde
 * ocorreu (17/10/2026: o aviso genérico "Um dos valores informados não é
 * válido" escondia a causa real do erro ao bloquear). A causa técnica completa
 * vai para o log do servidor; mensagens já em português do próprio fluxo
 * (conflito com reserva, data inválida, Modo Leve) passam intactas.
 */
async function blockStep<T>(etapa: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e ?? "");
    console.error(`[manual-block] falha na etapa "${etapa}":`, e);
    if (/[ãõçáéíóúâêôà]/i.test(msg) && !/[{}<>_]/.test(msg) && msg.length < 240) throw e;
    throw new Error(`Não foi possível bloquear agora (etapa: ${etapa}). Tente de novo em instantes.`);
  }
}

/**
 * Criar / alterar / liberar (06/12/2026): ao responder, os deltas de disponibilidade da mudança JÁ estão em
 * `channex_ari_outbox` (`enqueuePropertyAvailability`, dentro da mesma chamada); o envio à Channex segue em segundo
 * plano e pelo cron de 1 minuto. `syncBlockAvailabilityFn` continua como confirmação com aviso na tela, não como a
 * única chance de a mudança chegar ao Airbnb.
 */
export const createManualBlockFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => parseManualBlockInput(BlockInput, i, "create"))
  .handler(async ({ data, context }) => {
    const ids = await blockStep("permissão", () => editableProperties(context.supabase, context.userId, data.ownerId));
    if (!ids.includes(data.propertyId)) throw new Error("Sem permissão para bloquear este imóvel.");
    if (!(await blockStep("modo da conta", () => isFullMode(context.supabase, context.userId, data.ownerId)))) throw new Error(LIGHT_MSG);
    const res = await blockStep("gravação", async () => {
      const { createManualBlock } = await import("@/lib/manual-blocks.server");
      return createManualBlock({ ...data, userId: context.userId, push: false });
    });
    await auditBlock({
      action: "manual_block_create",
      user_id: context.userId,
      table_name: "property_reservations",
      record_id: res.id,
      new_data: { propertyId: data.propertyId, from: data.from, to: data.to, note: data.note ?? null },
      metadata: { propertyId: data.propertyId, merged: res.merged },
    });
    return res;
  });

const UpdateBlockInput = BlockInput.extend({ id: z.string().uuid() });

/** Alterar período e motivo de um bloqueio manual (03/11/2026). Mesmas travas de `createManualBlockFn`. */
export const updateManualBlockFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => parseManualBlockInput(UpdateBlockInput, i, "update"))
  .handler(async ({ data, context }) => {
    const ids = await blockStep("permissão", () => editableProperties(context.supabase, context.userId, data.ownerId));
    if (!ids.includes(data.propertyId)) throw new Error("Sem permissão para alterar este bloqueio.");
    if (!(await blockStep("modo da conta", () => isFullMode(context.supabase, context.userId, data.ownerId)))) throw new Error(LIGHT_MSG);
    const before = await currentBlock(context.supabase, data.id, data.propertyId);
    const res = await blockStep("alteração", async () => {
      const { updateManualBlock } = await import("@/lib/manual-blocks.server");
      return updateManualBlock({ ...data, userId: context.userId, push: false });
    });
    await auditBlock({
      action: "manual_block_update",
      user_id: context.userId,
      table_name: "property_reservations",
      record_id: data.id,
      old_data: before,
      new_data: { from: data.from, to: data.to, note: data.note ?? null },
      // Alteração que encostou em outro bloqueio pode ser absorvida por ele (`res.id` diferente do original).
      metadata: { propertyId: data.propertyId, resultId: res.id, merged: res.merged },
    });
    return res;
  });

export const removeManualBlockFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ ownerId: z.string().uuid().nullable().optional(), propertyId: z.string().uuid(), id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const ids = await editableProperties(context.supabase, context.userId, data.ownerId);
    if (!ids.includes(data.propertyId)) throw new Error("Sem permissão para desbloquear este imóvel.");
    if (!(await isFullMode(context.supabase, context.userId, data.ownerId))) throw new Error(LIGHT_MSG);
    const before = await currentBlock(context.supabase, data.id, data.propertyId);
    const { removeManualBlock } = await import("@/lib/manual-blocks.server");
    const res = await removeManualBlock({ ...data, userId: context.userId, push: false });
    await auditBlock({
      action: "manual_block_delete",
      user_id: context.userId,
      table_name: "property_reservations",
      record_id: data.id,
      old_data: before,
      metadata: { propertyId: data.propertyId },
    });
    return res;
  });

/**
 * Envio aos anúncios depois de gravar/liberar (a fila já foi gravada pela própria ação): recalcula a
 * disponibilidade do imóvel e de TODOS os anúncios ligados a ele (inclusive o gêmeo) na Channex, que
 * propaga ao Airbnb. Devolve `{ connected, ok }` — nunca lança por falha de envio.
 */
export const parseSyncBlockAvailabilityFn = (i: unknown) => z.object({ ownerId: z.string().uuid().nullable().optional(), propertyId: z.string().uuid() }).parse(i);
export const syncBlockAvailabilityFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSyncBlockAvailabilityFn)
  .handler(async ({ data, context }) => runSyncBlockAvailabilityFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSyncBlockAvailabilityFn = createServerOnlyFn(async (data: ReturnType<typeof parseSyncBlockAvailabilityFn>, context: ScreenContext) => {
    const ids = await editableProperties(context.supabase, context.userId, data.ownerId);
    if (!ids.includes(data.propertyId)) throw new Error("Sem permissão para este imóvel.");
    const { safePush } = await import("@/lib/manual-blocks.server");
    return safePush(data.propertyId, context.userId);
  });

