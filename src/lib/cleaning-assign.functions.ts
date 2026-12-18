import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * DIRECIONAMENTO PONTUAL DE LIMPEZA (pedido explícito, 29/09/2026).
 * `guest_arrival_status.assigned_provider_id` vale só para aquela limpeza;
 * sem ele, o responsável é o prestador vinculado ao imóvel.
 */

type CleaningProvider = { id: string; name: string; avatarUrl: string | null };

const VALIDATION_FAILED = "Não foi possível validar as permissões.";
const NOT_OF_ACCOUNT = "Este prestador não pertence à conta deste imóvel.";

/**
 * H3-a (H1-N3): situações de cadastro que NÃO recebem limpeza: cancelado (inclusive a grafia antiga "cancelado", a
 * mesma que a lista do quadro já esconde) e inativo. Estados de entrada (documentação, contrato, assinatura),
 * pausado e "cancelando" (cancelamento agendado, ainda vigente) seguem como antes.
 */
const PROVIDER_BLOCKED_STATUSES = new Set([
  "canceled",
  "cancelled",
  "cancelado",
  "inactive",
  "inativo",
]);
export function providerCanReceiveCleaning(status: string | null | undefined): boolean {
  return !PROVIDER_BLOCKED_STATUSES.has(
    String(status ?? "")
      .trim()
      .toLowerCase(),
  );
}

export const parseGetCleaningProviderBoard = (i: unknown) =>
    z
      .object({
        propertyIds: z.array(z.string().uuid()).max(2000).optional(),
        ownerId: z.string().uuid().nullable().optional(),
      })
      .parse(i ?? {});
export const getCleaningProviderBoard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetCleaningProviderBoard)
  .handler(async ({ data, context }) => runGetCleaningProviderBoard(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetCleaningProviderBoard = createServerOnlyFn(async (data: ReturnType<typeof parseGetCleaningProviderBoard>, context: ScreenContext) => {
    const sb = context.supabase;
    // ISOLAMENTO POR CONTA: tudo aqui fica restrito à conta ativa validada.
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(sb, context.userId, data.ownerId ?? null);
    const empty = {
      providers: [] as CleaningProvider[],
      defaults: {} as Record<string, string>,
      assigned: {} as Record<string, string>,
    };
    const q = sb.from("properties").select("id, owner_id").eq("owner_id", ownerId).limit(2000);
    const { data: props } = data.propertyIds ? await q.in("id", data.propertyIds) : await q;
    const propIds = (props ?? []).map((p) => p.id as string);
    if (propIds.length === 0) return empty;

    const [{ data: provs }, { data: links }, { data: rows }] = await Promise.all([
      sb
        .from("service_providers")
        .select("id, name, trade_name, member_user_id, status")
        .eq("account_owner_id", ownerId)
        .order("name"),
      sb.from("property_providers").select("property_id, provider_id").in("property_id", propIds),
      sb
        .from("guest_arrival_status")
        .select("id, log_id, reservation_id, assigned_provider_id")
        .in("property_id", propIds)
        .eq("kind", "checkout")
        .not("assigned_provider_id", "is", null)
        .limit(5000),
    ]);

    // Usuários de limpeza (membros com recorte) nem sempre podem ler a lista
    // de prestadores pela RLS — o avatar ficava "?". Completa SÓ os prestadores
    // já atribuídos/padrão dos imóveis que este usuário enxerga, da MESMA conta
    // já validada, e só id/nome/status (nada de contato).
    const visible = [...(provs ?? [])];
    {
      const have = new Set(visible.map((p) => p.id));
      const wanted = new Set<string>();
      for (const l of links ?? []) if (l.provider_id && !have.has(l.provider_id)) wanted.add(l.provider_id);
      for (const r of rows ?? [])
        if (r.assigned_provider_id && !have.has(r.assigned_provider_id)) wanted.add(r.assigned_provider_id as string);
      if (wanted.size > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: extra } = await supabaseAdmin
          .from("service_providers")
          .select("id, name, trade_name, member_user_id, status")
          .eq("account_owner_id", ownerId)
          .in("id", Array.from(wanted));
        for (const p of extra ?? []) visible.push(p);
      }
    }
    const provIds = new Set(visible.map((p) => p.id));
    const list = visible.filter((p) => (p.status ?? "").toLowerCase() !== "cancelado" && (p.status ?? "") !== "canceled");
    const userIds = list.map((p) => p.member_user_id).filter(Boolean) as string[];
    const avatars = new Map<string, string | null>();
    if (userIds.length) {
      const { data: profs } = await sb.from("profiles").select("id, avatar_url").in("id", userIds);
      const { freshAvatarUrl } = await import("@/lib/avatar-url.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await Promise.all((profs ?? []).map(async (p) => avatars.set(p.id, await freshAvatarUrl(supabaseAdmin as never, p.avatar_url, p.id))));
    }
    const providers: CleaningProvider[] = list.map((p) => ({
      id: p.id,
      name: (p.trade_name || p.name || "Prestador").trim(),
      avatarUrl: p.member_user_id ? (avatars.get(p.member_user_id) ?? null) : null,
    }));
    const defaults: Record<string, string> = {};
    for (const l of links ?? [])
      if (!defaults[l.property_id] && provIds.has(l.provider_id)) defaults[l.property_id] = l.provider_id;
    const assigned: Record<string, string> = {};
    for (const r of rows ?? []) {
      if (r.reservation_id) assigned[`r:${r.reservation_id}`] = r.assigned_provider_id as string;
      if (r.log_id) assigned[`l:${r.log_id}`] = r.assigned_provider_id as string;
      // Limpeza criada manualmente (02/10/2026): não tem reserva nem
      // formulário, então a chave é a própria linha.
      if (!r.reservation_id && !r.log_id) assigned[`s:${r.id}`] = r.assigned_provider_id as string;
    }
    return { providers, defaults, assigned };
  });

export const setCleaningAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        logId: z.string().uuid().nullable().optional(),
        reservationId: z.string().uuid().nullable().optional(),
        // Limpeza criada manualmente: direcionada pela própria linha.
        statusId: z.string().uuid().nullable().optional(),
        providerId: z.string().uuid().nullable(),
      })
      .refine((v) => !!v.logId || !!v.reservationId || !!v.statusId)
      .parse(i),
  )
  .handler(async ({ data, context }) => runSetCleaningAssignment(data, context));

/**
 * Corpo de `setCleaningAssignment`, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela.
 * `context.supabase` é a sessão de quem está logado (tela) ou o cliente de serviço com o titular da chave (API,
 * que confere a conta e o imóvel antes de chegar aqui). Nenhuma regra muda entre os dois caminhos.
 */
export async function runSetCleaningAssignment(
  data: { propertyId: string; logId?: string | null | undefined; reservationId?: string | null | undefined; statusId?: string | null | undefined; providerId: string | null },
  context: { supabase: SupabaseClient<Database>; userId: string },
) {
  const sb = context.supabase;
  // H3-a (F1-07, D-H3-3, 07/12/2026): direcionar OU retirar o prestador de uma limpeza é gestão da operação —
  // titular, membro com operation_edit que vê o imóvel ou admin SaaS membro ativo da conta. `clients_manage`
  // sozinho não basta, e `providerId: null` (retirar) passa pela MESMA trava. Antes de qualquer leitura de alvo.
  const { requireOperationEditForProperty } = await import("./operation-authz.server");
  await requireOperationEditForProperty(sb as never, context.userId, data.propertyId);

  // Leituras de conferência com a sessão (a RLS dela não amplia o que a pessoa já via); erro = recusa.
  const { data: prop, error: propErr } = await sb
    .from("properties")
    .select("owner_id")
    .eq("id", data.propertyId)
    .maybeSingle();
  if (propErr) throw new Error(VALIDATION_FAILED);
  if (!prop?.owner_id) throw new Error(NOT_OF_ACCOUNT);

  // Prestador precisa ser da MESMA conta do imóvel — nunca cruza contas — e estar vigente (H1-N3).
  if (data.providerId) {
    const { data: prov, error: provErr } = await sb
      .from("service_providers")
      .select("account_owner_id, status")
      .eq("id", data.providerId)
      .maybeSingle();
    if (provErr) throw new Error(VALIDATION_FAILED);
    if (!prov || prov.account_owner_id !== prop.owner_id) throw new Error(NOT_OF_ACCOUNT);
    if (!providerCanReceiveCleaning(prov.status)) {
      throw new Error("Este prestador está cancelado ou inativo e não pode receber limpezas.");
    }
  }

  // H3-N1: a reserva e o registro do guia informados têm de ser DESTE imóvel. Sem isso, uma linha de check-out
  // com o imóvel de quem chama e a reserva de outro imóvel/conta ocupava a chave única (reservation_id, kind) e
  // tirava da Fila de Limpeza a saída verdadeira daquela reserva.
  for (const [table, id] of [
    ["property_reservations", data.reservationId],
    ["guide_access_logs", data.logId],
  ] as const) {
    if (!id) continue;
    const { data: stay, error: stayErr } = await sb
      .from(table)
      .select("property_id")
      .eq("id", id)
      .maybeSingle();
    if (stayErr) throw new Error(VALIDATION_FAILED);
    if (!stay || stay.property_id !== data.propertyId) {
      throw new Error("Esta estadia não pertence a este imóvel.");
    }
  }

  if (data.statusId) {
    // Só linha MANUAL e do mesmo imóvel: este caminho nunca alcança a
    // limpeza da saída de uma reserva.
    const { error: manualErr, data: touched } = await sb
      .from("guest_arrival_status")
      .update({ assigned_provider_id: data.providerId } as never)
      .eq("id", data.statusId)
      .eq("property_id", data.propertyId)
      .eq("manual" as never, true as never)
      .select("id");
    if (manualErr || !touched?.length) {
      throw new Error("Você não tem permissão para direcionar esta limpeza.");
    }
    return { ok: true };
  }
  let existingId: string | null = null;
  for (const [col, val] of [
    ["reservation_id", data.reservationId],
    ["log_id", data.logId],
  ] as const) {
    if (!val || existingId) continue;
    const { data: r, error: findErr } = await sb
      .from("guest_arrival_status")
      .select("id")
      .eq(col, val)
      .eq("kind", "checkout")
      .eq("property_id", data.propertyId)
      .limit(1);
    if (findErr) throw new Error(VALIDATION_FAILED);
    existingId = r?.[0]?.id ?? null;
  }
  const patch = { assigned_provider_id: data.providerId } as never;
  const { error } = existingId
    ? await sb.from("guest_arrival_status").update(patch).eq("id", existingId)
    : await sb.from("guest_arrival_status").insert({
        property_id: data.propertyId,
        kind: "checkout",
        status: "pending",
        log_id: data.logId ?? null,
        reservation_id: data.reservationId ?? null,
        assigned_provider_id: data.providerId,
      } as never);
  if (error) throw new Error("Você não tem permissão para direcionar esta limpeza.");
  try {
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("cleaning-assign-audit", {
      user_id: context.userId,
      action: "cleaning_assign_provider",
      table_name: "guest_arrival_status",
      record_id: existingId,
      new_data: {
        providerId: data.providerId,
        reservationId: data.reservationId ?? null,
        logId: data.logId ?? null,
        propertyId: data.propertyId,
      },
    });
  } catch (err) {
    console.warn("[cleaning-assign-audit] falha ao gravar log de auditoria", err);
  }
  return { ok: true };
}
