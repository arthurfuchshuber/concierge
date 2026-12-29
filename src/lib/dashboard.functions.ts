import { resolveReservationIdentity, RESERVATION_IDENTITY_COLUMNS } from "@/lib/reservation-identity";
import type { ScreenContext } from "@/lib/screen-routine";
import {
  isDeadReservationStatus,
  MSG_NO_SHOW_NOT_LIVE,
  NO_SHOW_PAIR_PROBE,
  NO_SHOW_PAIR_STATUSES,
  uniqueLiveReservationId,
} from "@/lib/no-show-pairing";
import { noShowBlocksCheckin } from "@/lib/no-show-block";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// ----- helpers -----

function todayISO(): string {
  // Operational day follows the properties' business timezone. Near midnight
  // UTC this avoids showing tomorrow's iCal reservations as "today" in Brazil.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}
function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

const ScopeInput = z.object({ ownerId: z.string().uuid().nullable().optional() }).optional();

function isPlaceholderGuest(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === "hóspede pendente";
}

function isRealReservation(row: { status?: string | null; raw_summary?: string | null }): boolean {
  const status = (row.status ?? "").toLowerCase();
  const summary = (row.raw_summary ?? "").toLowerCase();
  if (status.includes("cancel")) return false;
  if (status.includes("block")) return false;
  if (
    summary.includes("not available") ||
    summary.includes("unavailable") ||
    summary.includes("bloqueado")
  )
    return false;
  return true;
}

/**
 * Some proprietário com cadastro CANCELADO (status "canceled" em
 * property_owners — diferente de "canceling", que ainda é um vínculo válido
 * em uso) some destes painéis operacionais (Dashboard/Kanban/Calendário),
 * embora o imóvel continue existindo e editável normalmente em "Guias".
 * Só o status terminal esconde; "canceling" continua aparecendo.
 */
async function excludeCanceledOwnerProperties(
  supabase: {
    from: (t: string) => unknown;
  },
  rows: Array<{ id: string; owner_contact_id: string | null }>,
  ids: string[],
): Promise<string[]> {
  const idSet = new Set(ids);
  const ownerByProp = new Map(
    rows.filter((r) => idSet.has(r.id)).map((r) => [r.id, r.owner_contact_id]),
  );
  const ownerIds = Array.from(
    new Set(Array.from(ownerByProp.values()).filter((v): v is string => !!v)),
  );
  if (ownerIds.length === 0) return ids;
  const { data: canceledOwners } = await (
    supabase as unknown as {
      from: (t: string) => {
        select: (s: string) => {
          in: (
            c: string,
            v: string[],
          ) => {
            eq: (c: string, v: string) => Promise<{ data: Array<{ id: string }> | null }>;
          };
        };
      };
    }
  )
    .from("property_owners")
    .select("id")
    .in("id", ownerIds)
    .eq("status", "canceled");
  const canceledSet = new Set((canceledOwners ?? []).map((r) => r.id));
  if (canceledSet.size === 0) return ids;
  return ids.filter((pid) => {
    const oid = ownerByProp.get(pid);
    return !oid || !canceledSet.has(oid);
  });
}

export async function accessiblePropertyIds(
  supabase: {
    from: (t: string) => unknown;
  },
  ownerId?: string | null,
  userId?: string | null,
): Promise<string[]> {
  let authorizedOwnerId = ownerId ?? null;
  if (userId) {
    // Sempre fixa UMA conta (nunca mistura empresas quando a pessoa participa
    // de várias): a informada e autorizada, ou a conta padrão do usuário.
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    authorizedOwnerId = await resolveAuthorizedAccountOwnerId(
      supabase as never,
      userId,
      ownerId ?? null,
    );
  }
  // RLS on properties already scopes to owner + active account members.
  const query = (
    supabase as unknown as {
      from: (t: string) => {
        select: (s: string) => {
          eq: (
            c: string,
            v: string,
          ) => Promise<{ data: Array<{ id: string; owner_contact_id: string | null }> | null }>;
        } & Promise<{ data: Array<{ id: string; owner_contact_id: string | null }> | null }>;
      };
    }
  )
    .from("properties")
    .select("id, owner_contact_id");
  const { data } = authorizedOwnerId ? await query.eq("owner_id", authorizedOwnerId) : await query;
  const rows = data ?? [];
  let ids = rows.map((r) => r.id);
  if (userId) {
    // Recorte por residências atendidas NA CONTA ATIVA: sem vínculo, nada.
    const { filterVisiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
    ids = await filterVisiblePropertyIds(userId, ids, authorizedOwnerId);
  }
  return await excludeCanceledOwnerProperties(supabase, rows, ids);
}

/** Imóvel livre no dia aberto, com o que a janela "Imóveis livres" mostra. */
export type FreeProperty = {
  id: string;
  name: string;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  propertyAddress: string | null;
  mapsUrl: string | null;
  garageMapsUrl: string | null;
};

// ----- Estatísticas de limpeza (cards "Limpezas Realizadas" / "Custo Total Limpeza") -----
// Padrão "Hoje" (fuso de São Paulo), reinicia diariamente — mesmo padrão dos
// outros KPIs "tempo real" do dashboard — mas aceita um período e uma lista
// de imóveis explícitos: os filtros de Período/Proprietário/Cidade do
// dashboard também recalculam estes 2 cards, não só a agenda de ocupação.
// Conta limpezas concluídas (guest_arrival_status.kind="checkout" com
// cleaning_type preenchido) cujo "concluded_at" caiu dentro do intervalo, e
// soma o snapshot de preço gravado no momento da conclusão de cada uma.
export type CleaningBreakdownItem = {
  propertyId: string;
  propertyName: string;
  ownerName: string | null;
  ownerPhone?: string | null;
  ownerPhoneCountry?: string | null;
  propertyAddress: string | null;
  mapsUrl: string | null;
  garageMapsUrl: string | null;
  count: number;
  totalCents: number;
};
export type CleaningDailyPoint = { date: string; count: number; totalCents: number };
/**
 * UMA limpeza do período — alimenta a tabela que abre ao tocar numa barra ou
 * num ponto dos gráficos da aba Limpeza (mockup aprovado, 17/09/2026).
 * `date` é o dia local (SP) da conclusão, o mesmo usado na série diária.
 * As completas pendentes vêm junto, marcadas, para a tabela mostrar
 * "em análise" — mas continuam fora dos totais.
 */
export type CleaningDayItem = {
  id: string;
  date: string;
  propertyId: string;
  propertyName: string;
  ownerName: string | null;
  ownerPhone?: string | null;
  ownerPhoneCountry?: string | null;
  cleaningType: "normal" | "completa" | null;
  priceCents: number | null;
  pending: boolean;
  concludedAt: string | null;
  doneByName: string | null;
  logId: string | null;
  reservationId: string | null;
};

// "Sem prestador informado" (mockup aprovado, 23/09/2026) — valor sentinela
// dentro de `providerNames` que representa limpezas SEM `cleaning_done_by`
// resolvido para um prestador cadastrado (nenhum registro, ou registro sem
// cadastro de prestador vinculado ao login).
export const NO_PROVIDER_LABEL = "Sem prestador informado";

const CleaningStatsInput = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  // ids já resolvidos no cliente a partir do filtro de Proprietário/Cidade
  // (ver ownerOptions/cityOptions em OperationWorkspace) — ausente quando
  // nenhum dos dois filtros está ativo (aí conta todos os imóveis acessíveis).
  propertyIds: z.array(z.string().uuid()).optional(),
  rangeStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  rangeEnd: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  // Filtro de Prestador: a realizada conta para o prestador VINCULADO
  // (atribuição pontual → padrão do imóvel), nunca para quem clicou em
  // "Finalizar Limpeza" (regra do titular, 10/12/2026; ver
  // `resolveCleaningProviderId`). Ausente/vazio = todos.
  providerNames: z.array(z.string()).optional(),
});

export const parseGetCleaningStats = (i: unknown) => CleaningStatsInput.parse(i ?? {});
export const getCleaningStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetCleaningStats)
  .handler(async ({ data, context }) => runGetCleaningStats(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetCleaningStats = createServerOnlyFn(async (data: ReturnType<typeof parseGetCleaningStats>, context: ScreenContext) => {
    let propIds = await accessiblePropertyIds(
      context.supabase as never,
      data.ownerId ?? null,
      context.userId,
    );
    if (data.propertyIds) {
      const allowed = new Set(data.propertyIds);
      propIds = propIds.filter((id) => allowed.has(id));
    }
    const day0 = data.rangeStart ?? todayISO();
    const day1 = data.rangeEnd ?? day0;
    // Lista de dias do intervalo, pré-preenchida com zero — assim o gráfico
    // de tendência mostra todo dia do período, mesmo os sem limpeza.
    const emptyDaily: CleaningDailyPoint[] = [];
    for (let d = day0; d <= day1; d = addDaysISO(d, 1)) {
      emptyDaily.push({ date: d, count: 0, totalCents: 0 });
      if (emptyDaily.length > 366) break; // segurança: nunca itera indefinidamente
    }
    if (propIds.length === 0) {
      return {
        cleaningsDone: 0,
        totalCents: 0,
        breakdown: [] as CleaningBreakdownItem[],
        daily: emptyDaily,
        pendingApproval: { count: 0, totalCents: 0 },
        items: [] as CleaningDayItem[],
      };
    }
    // Brasil não observa mais horário de verão (abolido em 2019) — São Paulo
    // é sempre UTC-3, então "dia 00:00 SP" = "dia 03:00 UTC".
    const rangeStart = `${day0}T03:00:00.000Z`;
    const rangeEnd = `${addDaysISO(day1, 1)}T03:00:00.000Z`;

    const { data: rows, error } = await context.supabase
      .from("guest_arrival_status")
      .select(
        "id, property_id, cleaning_type, cleaning_price_cents, concluded_at, cleaning_approval_status, cleaning_done_by, assigned_provider_id, log_id, reservation_id",
      )
      .in("property_id", propIds)
      .eq("kind", "checkout")
      .not("cleaning_type", "is", null)
      .gte("concluded_at", rangeStart)
      .lt("concluded_at", rangeEnd)
      .limit(5000);
    if (error) throw new Error(error.message);

    type Row = {
      id: string;
      property_id: string;
      cleaning_type: string | null;
      cleaning_price_cents: number | null;
      concluded_at: string | null;
      cleaning_approval_status: string | null;
      cleaning_done_by: string | null;
      assigned_provider_id: string | null;
      log_id: string | null;
      reservation_id: string | null;
    };
    // LIMPEZA COMPLETA SÓ CONTA DEPOIS DE APROVADA (pedido explícito,
    // 17/09/2026): as pendentes ficam fora de TODOS os números desta função
    // (cards, gráficos e ranking) e voltam separadas, só para o aviso
    // "+N aguardando aprovação" embaixo dos cards.
    const rawAll = (rows ?? []) as Row[];

    // Nome de quem concluiu — resolvido AQUI, antes de qualquer filtro, para
    // o filtro de Prestador (abaixo) poder decidir por nome. Mesma consulta
    // que já existia mais adiante nesta função (só adiantada).
    const doneByIds = Array.from(
      new Set(rawAll.map((r) => r.cleaning_done_by).filter((v): v is string => !!v)),
    );
    const providerNameByUser = new Map<string, string>();
    const displayNameByUser = new Map<string, string>();
    const { scopeDoneByIds } = await import("@/lib/done-by-scope.server");
    const scoped = await scopeDoneByIds(
      Array.from(new Set(rawAll.map((r) => r.property_id))),
      doneByIds,
    );
    if (scoped.allowed.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [{ data: providers }, { data: profs }] = await Promise.all([
        supabaseAdmin
          .from("service_providers")
          .select("member_user_id, name, trade_name")
          .in("account_owner_id", scoped.ownerIds)
          .in("member_user_id", scoped.allowed),
        supabaseAdmin.from("profiles").select("id, full_name, trade_name").in("id", scoped.allowed),
      ]);
      for (const pf of (profs ?? []) as Array<{
        id: string;
        full_name: string | null;
        trade_name: string | null;
      }>) {
        const label = (pf.trade_name || pf.full_name || "").trim();
        if (label) displayNameByUser.set(pf.id, label);
      }
      // Prestador cadastrado tem prioridade na exibição e é o único usado no filtro.
      for (const pr of (providers ?? []) as Array<{
        member_user_id: string | null;
        name: string | null;
        trade_name: string | null;
      }>) {
        const label = (pr.trade_name || pr.name || "").trim();
        if (pr.member_user_id && label) {
          providerNameByUser.set(pr.member_user_id, label);
          displayNameByUser.set(pr.member_user_id, label);
        }
      }
    }

    // Filtro de Prestador — aplicado ANTES de separar aprovadas/pendentes.
    // Regra do titular (10/12/2026): o valor vai para o prestador VINCULADO à
    // limpeza (atribuição pontual → padrão do imóvel), nunca para quem clicou
    // em "Finalizar Limpeza"; quem concluiu só decide quando não há vínculo.
    let all = rawAll;
    if (data.providerNames && data.providerNames.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const rowPropIds = Array.from(new Set(rawAll.map((r) => r.property_id)));
      const { data: ownerRows } = await supabaseAdmin
        .from("properties")
        .select("owner_id")
        .in("id", rowPropIds);
      const accountIds = Array.from(
        new Set(((ownerRows ?? []) as Array<{ owner_id: string | null }>).map((o) => o.owner_id).filter((v): v is string => !!v)),
      );
      const [{ data: links }, { data: provs }] = await Promise.all([
        supabaseAdmin.from("property_providers").select("property_id, provider_id").in("property_id", rowPropIds),
        accountIds.length > 0
          ? supabaseAdmin
              .from("service_providers")
              .select("id, member_user_id, name, trade_name")
              .in("account_owner_id", accountIds)
          : Promise.resolve({ data: [] as Array<{ id: string; member_user_id: string | null; name: string | null; trade_name: string | null }> }),
      ]);
      const provNameById = new Map<string, string>();
      const provIdByUser = new Map<string, string>();
      for (const pr of (provs ?? []) as Array<{ id: string; member_user_id: string | null; name: string | null; trade_name: string | null }>) {
        const label = (pr.trade_name || pr.name || "").trim();
        if (label) provNameById.set(pr.id, label);
        if (pr.member_user_id) provIdByUser.set(pr.member_user_id, pr.id);
      }
      const defaultByProperty = new Map<string, string>();
      for (const l of (links ?? []) as Array<{ property_id: string; provider_id: string }>)
        if (!defaultByProperty.has(l.property_id) && provNameById.has(l.provider_id))
          defaultByProperty.set(l.property_id, l.provider_id);
      const { resolveCleaningProviderId } = await import("@/lib/cleaning-provider-attribution");
      const wanted = new Set(data.providerNames);
      const wantsNone = wanted.has(NO_PROVIDER_LABEL);
      all = rawAll.filter((r) => {
        const providerId = resolveCleaningProviderId({
          assignedProviderId: r.assigned_provider_id && provNameById.has(r.assigned_provider_id) ? r.assigned_provider_id : null,
          propertyProviderId: defaultByProperty.get(r.property_id) ?? null,
          doneByProviderId: r.cleaning_done_by ? (provIdByUser.get(r.cleaning_done_by) ?? null) : null,
        });
        const name = providerId ? provNameById.get(providerId) : undefined;
        return name ? wanted.has(name) : wantsNone;
      });
    }

    const list = all.filter((r) => r.cleaning_approval_status !== "pending");
    const pendingList = all.filter((r) => r.cleaning_approval_status === "pending");
    const pendingApproval = {
      count: pendingList.length,
      totalCents: pendingList.reduce((sum, r) => sum + (r.cleaning_price_cents ?? 0), 0),
    };
    const cleaningsDone = list.length;
    const totalCents = list.reduce((sum, r) => sum + (r.cleaning_price_cents ?? 0), 0);

    // Série diária (gráficos "Limpezas por dia"/"Custo total por dia") — cada
    // registro cai no dia local (SP, UTC-3) do momento em que foi concluído.
    const dailyByDate = new Map(emptyDaily.map((p) => [p.date, p]));
    const localDateOf = (iso: string) =>
      new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
    for (const r of list) {
      if (!r.concluded_at) continue;
      const localDate = localDateOf(r.concluded_at);
      const point = dailyByDate.get(localDate);
      if (point) {
        point.count += 1;
        point.totalCents += r.cleaning_price_cents ?? 0;
      }
    }
    const daily = Array.from(dailyByDate.values());

    // Detalhe por imóvel — alimenta o tooltip "quais imóveis foram
    // executados" nos cards "Limpezas Realizadas"/"Custo Total Limpeza"
    // (mesmo padrão do tooltip de engajamento) e o ranking "Top imóveis".
    const byProperty = new Map<string, { count: number; cents: number }>();
    for (const r of list) {
      const cur = byProperty.get(r.property_id) ?? { count: 0, cents: 0 };
      cur.count += 1;
      cur.cents += r.cleaning_price_cents ?? 0;
      byProperty.set(r.property_id, cur);
    }
    let breakdown: CleaningBreakdownItem[] = [];
    let items: CleaningDayItem[] = [];
    if (all.length > 0) {
      // Imóveis de TODAS as linhas (inclusive pendentes): a tabela do dia
      // precisa do nome de cada uma, não só das que entraram no ranking.
      const { data: props } = await context.supabase
        .from("properties")
        .select("id, name, address, maps_url, garage_maps_url, owner_contact_id")
        .in("id", Array.from(new Set(all.map((r) => r.property_id))));
      type PropRow = {
        id: string;
        name: string | null;
        address: string | null;
        maps_url: string | null;
        garage_maps_url: string | null;
        owner_contact_id: string | null;
      };
      const propArr = (props ?? []) as PropRow[];
      const propById = new Map(propArr.map((p) => [p.id, p]));
      const ownerIds = Array.from(
        new Set(propArr.map((p) => p.owner_contact_id).filter((v): v is string => !!v)),
      );
      const ownerNameById = new Map<string, string>();
      const ownerPhoneById = new Map<string, { phone: string | null; country: string | null }>();
      if (ownerIds.length > 0) {
        const { data: owners } = await context.supabase
          .from("property_owners")
          .select("id, name, trade_name, phone, phone_country")
          .in("id", ownerIds);
        for (const o of (owners ?? []) as Array<{
          id: string;
          name: string | null;
          trade_name: string | null;
          phone: string | null;
          phone_country: string | null;
        }>) {
          const label = (o.trade_name || o.name || "").trim();
          if (label) ownerNameById.set(o.id, label);
          ownerPhoneById.set(o.id, { phone: o.phone ?? null, country: o.phone_country ?? null });
        }
      }
      breakdown = Array.from(byProperty.entries())
        .map(([propertyId, v]) => {
          const p = propById.get(propertyId);
          return {
            propertyId,
            propertyName: p?.name ?? "Imóvel",
            ownerName: p?.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
            ownerPhone: p?.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.phone ?? null) : null,
            ownerPhoneCountry: p?.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.country ?? null) : null,
            propertyAddress: p?.address ?? null,
            mapsUrl: p?.maps_url ?? null,
            garageMapsUrl: p?.garage_maps_url ?? null,
            count: v.count,
            totalCents: v.cents,
          };
        })
        .sort((a, b) => b.count - a.count || a.propertyName.localeCompare(b.propertyName, "pt-BR"));

      // Quem concluiu: nome do cadastro de prestador ligado ao login (mesma
      // regra do aviso "Finalizado por") — `providerNameByUser` já foi
      // resolvido no topo da função, antes do filtro de Prestador.
      items = all
        .filter((r) => !!r.concluded_at)
        .map((r): CleaningDayItem => {
          const p = propById.get(r.property_id);
          return {
            id: r.id,
            date: localDateOf(r.concluded_at!),
            propertyId: r.property_id,
            propertyName: p?.name ?? "Imóvel",
            ownerName: p?.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
            ownerPhone: p?.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.phone ?? null) : null,
            ownerPhoneCountry: p?.owner_contact_id ? (ownerPhoneById.get(p.owner_contact_id)?.country ?? null) : null,
            cleaningType:
              r.cleaning_type === "completa" || r.cleaning_type === "normal"
                ? r.cleaning_type
                : null,
            priceCents: r.cleaning_price_cents,
            pending: r.cleaning_approval_status === "pending",
            concludedAt: r.concluded_at,
            doneByName: r.cleaning_done_by
              ? (displayNameByUser.get(r.cleaning_done_by) ?? null)
              : null,
            logId: r.log_id,
            reservationId: r.reservation_id,
          };
        })
        .sort((a, b) => (b.concludedAt ?? "").localeCompare(a.concludedAt ?? ""));
    }
    return { cleaningsDone, totalCents, breakdown, daily, pendingApproval, items };
  });

const EarliestCleaningInput = z.object({ ownerId: z.string().uuid().nullable().optional() });

/**
 * Data (dia local, SP) da limpeza CONCLUÍDA mais antiga que existe —
 * ignorando qualquer período/filtro de tela. Serve só pra limitar o
 * calendário de "Período" da aba Limpeza (pedido explícito, 23/09/2026:
 * "restringir tanto para trás, quanto para a frente"), pra não deixar
 * escolher uma data sem nenhum histórico por trás. Mesma regra de aprovação
 * do resto da aba: limpeza pendente de aprovação não conta como "realizada".
 */
export const parseGetEarliestCleaningDate = (i: unknown) => EarliestCleaningInput.parse(i ?? {});
export const getEarliestCleaningDate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetEarliestCleaningDate)
  .handler(async ({ data, context }) => runGetEarliestCleaningDate(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetEarliestCleaningDate = createServerOnlyFn(async (data: ReturnType<typeof parseGetEarliestCleaningDate>, context: ScreenContext) => {
    const propIds = await accessiblePropertyIds(
      context.supabase as never,
      data.ownerId ?? null,
      context.userId,
    );
    if (propIds.length === 0) return { date: null as string | null };
    const { data: row, error } = await context.supabase
      .from("guest_arrival_status")
      .select("concluded_at")
      .in("property_id", propIds)
      .eq("kind", "checkout")
      .not("cleaning_type", "is", null)
      .neq("cleaning_approval_status", "pending")
      .not("concluded_at", "is", null)
      .order("concluded_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const concluded = (row as { concluded_at: string } | null)?.concluded_at ?? null;
    if (!concluded) return { date: null as string | null };
    // Mesma conversão pro dia local (SP, UTC-3) usada em getCleaningStats.
    const date = new Date(new Date(concluded).getTime() - 3 * 3600_000).toISOString().slice(0, 10);
    return { date };
  });

// ----- Engagement -----

type EventRow = { property_id: string; guest_name: string | null; guest_phone: string | null };
type GuestMark = {
  name: string;
  property: string;
  owner?: string;
  /** Contatos para o ícone de chat ao lado do nome (proprietário e hóspede). */
  ownerPhone?: string | null;
  ownerCountry?: string | null;
  guestPhone?: string | null;
  time?: string | null;
};

const EngagementInput = z.object({
  range: z.enum(["today", "tomorrow", "7d", "30d"]).default("today"),
});

export const parseGetGuideEngagement = (i: unknown) => EngagementInput.merge(ScopeInput.unwrap()).parse(i);
export const getGuideEngagement = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetGuideEngagement)
  .handler(async ({ data, context }) => runGetGuideEngagement(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetGuideEngagement = createServerOnlyFn(async (data: ReturnType<typeof parseGetGuideEngagement>, context: ScreenContext) => {
    const propIds = await accessiblePropertyIds(
      context.supabase as never,
      data.ownerId ?? null,
      context.userId,
    );
    if (propIds.length === 0) {
      return {
        guideOpens: 0,
        checkinTabOpens: 0,
        checkinsInPeriod: 0,
        codesTabOpens: 0,
        checkinsWithCodes: 0,
        checkinBreakdown: { viewed: [] as GuestMark[], notViewed: [] as GuestMark[] },
        codesBreakdown: { viewed: [] as GuestMark[], notViewed: [] as GuestMark[] },
      };
    }
    const today = todayISO();
    let from = today;
    let to = today;
    // "Hoje" espelha o Kanban: inclui os check-ins ATRASADOS ainda pendentes
    // dentro da mesma janela operacional de 30 dias usada pelos cards.
    const overdueFrom = addDaysISO(today, -30);
    if (data.range === "today") {
      from = overdueFrom;
      to = today;
    } else if (data.range === "tomorrow") {
      from = addDaysISO(today, 1);
      to = from;
    } else if (data.range === "7d") {
      from = today;
      to = addDaysISO(today, 6);
    } else if (data.range === "30d") {
      from = today;
      to = addDaysISO(today, 29);
    }
    // Janela alargada: a previsão informada pelo anfitrião
    // (arrival_date_override) pode mover um check-in para dentro ou para fora
    // do período, então buscamos uma margem e filtramos em memória pela data
    // efetiva — exatamente como o Kanban e os cards de KPI fazem.
    const fetchFrom = addDaysISO(from, -30);
    const fetchTo = addDaysISO(to, 30);
    const [{ data: props }, { data: reservations }, { data: logs }, { data: allStatuses }] =
      await Promise.all([
        context.supabase
          .from("properties")
          .select(
            "id, name, lock_code, gate_code, owner_contact_id, checkin_instructions",
          )
          .in("id", propIds),
        context.supabase
          .from("property_reservations")
          .select("id, property_id, checkin_date, checkout_date, status, raw_summary, guest_hint, source")
          .in("property_id", propIds)
          .in("source", ["airbnb", "channex"])
          .gte("checkin_date", fetchFrom)
          .lte("checkin_date", fetchTo)
          .gte("checkout_date", today)
          .limit(5000),
        context.supabase
          .from("guide_access_logs")
          .select(
            "id, property_id, guest_name, guest_phone, guest_arrival_time, checkin_date, checkout_date, reservation_code, created_at",
          )
          .in("property_id", propIds)
          .gte("checkin_date", fetchFrom)
          .lte("checkin_date", fetchTo)
          .order("created_at", { ascending: true })
          .limit(2000),
        context.supabase
          .from("guest_arrival_status")
          .select("reservation_id, log_id, kind, status, arrival_date_override, concluded_at")
          .in("property_id", propIds)
          .limit(5000),
      ]);

    // Check-ins já concluídos (ou marcados como "não compareceu") saem da base
    // de engajamento — o quadrante segue apenas os check-ins PENDENTES, igual
    // aos cards do Kanban. Guardamos também a previsão de data informada e
    // quais registros já tiveram alguma interação: check-in de data passada só
    // continua contando quando alguém mexeu nele (mesma regra dos KPIs).
    const doneReservations = new Set<string>();
    const doneLogs = new Set<string>();
    const touchedReservations = new Set<string>();
    const touchedLogs = new Set<string>();
    const overrideReservation = new Map<string, string>();
    const overrideLog = new Map<string, string>();
    // Saída já resolvida = a estadia não é mais check-in pendente (regra da esteira).
    const checkoutDoneReservations = new Set<string>();
    const checkoutDoneLogs = new Set<string>();
    for (const s of (allStatuses ?? []) as Array<{
      reservation_id: string | null;
      log_id: string | null;
      kind: string;
      status: string;
      arrival_date_override: string | null;
      concluded_at: string | null;
    }>) {
      if (s.kind === "checkout") {
        if (s.status === "done" || s.status === "no_show" || s.concluded_at) {
          if (s.reservation_id) checkoutDoneReservations.add(s.reservation_id);
          if (s.log_id) checkoutDoneLogs.add(s.log_id);
        }
        continue;
      }
      if (s.reservation_id) touchedReservations.add(s.reservation_id);
      if (s.log_id) touchedLogs.add(s.log_id);
      if (s.arrival_date_override) {
        if (s.reservation_id) overrideReservation.set(s.reservation_id, s.arrival_date_override);
        if (s.log_id) overrideLog.set(s.log_id, s.arrival_date_override);
      }
      if (s.status !== "done" && s.status !== "no_show" && !s.concluded_at) continue;
      if (s.reservation_id) doneReservations.add(s.reservation_id);
      if (s.log_id) doneLogs.add(s.log_id);
    }

    // Data efetiva do check-in + regra de janela (inclui atrasados só quando
    // já houve interação registrada).
    function inWindow(date: string | null | undefined, touched: boolean): boolean {
      if (!date) return false;
      if (date < from || date > to) return false;
      if (date < today && !touched) return false;
      return true;
    }

    // Imóveis com reserva oficial no recorte: o check-in pendente vem da
    // reserva (mesma regra do Kanban); os demais caem no formulário do hóspede.
    const feedProps = new Set(
      ((reservations ?? []) as Array<{ property_id: string }>).map((r) => r.property_id),
    );

    // Sem guia criado, não existe "instruções" nem "senhas" pra ninguém ver —
    // o imóvel nem deveria contar como candidato aos dois quadrantes abaixo.
    // "Viram instruções de check-in" só faz sentido para quem TEM guia criado
    // E instruções de check-in preenchidas — sem isso não há o que ver.
    const checkinInstructionsProps = new Set(
      (
        (props ?? []) as Array<{
          id: string;
          checkin_instructions?: string | null;
        }>
      )
        .filter((p) => !!p.checkin_instructions?.trim())
        .map((p) => p.id),
    );

    type LogRow = {
      id: string;
      property_id: string;
      guest_name: string | null;
      guest_phone: string | null;
      guest_arrival_time?: string | null;
      checkin_date: string;
      checkout_date: string | null;
      reservation_code: string | null;
      created_at: string;
    };
    const allLogs = ((logs ?? []) as LogRow[]).filter((r) => !isPlaceholderGuest(r.guest_name));
    // Casamento reserva→hóspede (código HM + datas), a MESMA lógica usada
    // pelo Kanban (import dinâmico: arrival-board.server é server-only) —
    // sem isso, este agregado podia atribuir a reserva a um hóspede diferente
    // do que aparece no card, fazendo a barra do topo do Dashboard divergir
    // do "ENGAJAMENTO" mostrado no card daquele check-in.
    const { dedupeFormLogs, findLogsForReservation } = await import("@/lib/arrival-board.server");
    const uniqueLogs = dedupeFormLogs(allLogs);

    // Uma entrada por check-in PENDENTE do período (mesma base usada no contador).
    type Entry = { property_id: string; name: string; phone: string | null; time: string | null };
    const entries: Entry[] = [];

    // Mesma estadia em duas fontes (histórico do Airbnb + API) = UMA reserva, igual ao KPI.
    const { dedupeStays: dedupeEngStays } = await import("@/lib/arrival-board.server");
    type EngRes = {
      id: string;
      property_id: string;
      checkin_date: string;
      checkout_date: string | null;
      status: string | null;
      raw_summary: string | null;
      guest_hint: string | null;
    };
    const engReservations = dedupeEngStays(
      ((reservations ?? []) as EngRes[]).filter((r) => !!r.checkin_date),
      (id) => touchedReservations.has(id),
    );
    for (const r of engReservations) {
      if (!feedProps.has(r.property_id) || !isRealReservation(r)) continue;
      const matched: LogRow | null =
        r.checkin_date && r.checkout_date
          ? findLogsForReservation(
              uniqueLogs,
              {
                property_id: r.property_id,
                checkin_date: r.checkin_date,
                checkout_date: r.checkout_date,
                guest_hint: r.guest_hint,
              },
              "checkin",
            ).primary
          : null;
      if (doneReservations.has(r.id) || (matched && doneLogs.has(matched.id))) continue;
      // Chegou o dia da saída ou a saída já foi feita: não é mais check-in pendente.
      if (r.checkout_date && r.checkout_date <= today) continue;
      if (checkoutDoneReservations.has(r.id) || (matched && checkoutDoneLogs.has(matched.id))) continue;
      const resTouched =
        touchedReservations.has(r.id) || (matched ? touchedLogs.has(matched.id) : false);
      const resDate =
        overrideReservation.get(r.id) ??
        (matched ? overrideLog.get(matched.id) : undefined) ??
        r.checkin_date;
      if (!inWindow(resDate, resTouched)) continue;
      entries.push({
        property_id: r.property_id,
        name: (matched?.guest_name || "").trim() || "Hóspede pendente",
        phone: matched?.guest_phone ?? null,
        time: matched?.guest_arrival_time ?? null,
      });
    }

    // Check-ins de imóveis sem reserva oficial no recorte (apenas formulários), deduplicados.
    const seenFallback = new Set<string>();
    for (const l of allLogs) {
      if (feedProps.has(l.property_id)) continue;
      if (doneLogs.has(l.id) || checkoutDoneLogs.has(l.id)) continue;
      if (l.checkout_date && l.checkout_date <= today) continue;
      const logDate = overrideLog.get(l.id) ?? l.checkin_date;
      if (!inWindow(logDate, touchedLogs.has(l.id))) continue;
      const key = `${l.property_id}|${(l.guest_name || "").trim().toLowerCase()}|${(l.guest_phone || "").replace(/\D/g, "")}|${logDate ?? ""}`;

      if (seenFallback.has(key)) continue;
      seenFallback.add(key);
      entries.push({
        property_id: l.property_id,
        name: (l.guest_name || "").trim() || "Hóspede pendente",
        phone: l.guest_phone,
        time: l.guest_arrival_time ?? null,
      });
    }

    // "Viram instruções de check-in": só entram check-ins de imóveis com guia
    // criado E com as instruções de check-in de fato preenchidas.
    // Mesmo hóspede nunca é "desmembrado": dentro do imóvel, entradas com o
    // mesmo telefone (8 últimos dígitos) OU mesmo nome normalizado viram uma só.
    {
      const normName = (s: string) =>
        s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
      const seenKeys = new Set<string>();
      const merged: Entry[] = [];
      for (const e of entries) {
        const pending = e.name === "Hóspede pendente";
        const digits = (e.phone || "").replace(/\D/g, "");
        const keys: string[] = [];
        if (digits.length >= 8) keys.push(`${e.property_id}|p|${digits.slice(-8)}`);
        if (!pending) keys.push(`${e.property_id}|n|${normName(e.name)}`);
        if (keys.length > 0 && keys.some((k) => seenKeys.has(k))) {
          keys.forEach((k) => seenKeys.add(k));
          continue;
        }
        keys.forEach((k) => seenKeys.add(k));
        merged.push(e);
      }
      entries.length = 0;
      entries.push(...merged);
    }
    const checkinEntries = entries.filter((e) => checkinInstructionsProps.has(e.property_id));
    const checkinsInPeriod = checkinEntries.length;
    const guideOpens = allLogs.filter((l) => {
      const d = overrideLog.get(l.id) ?? l.checkin_date;
      return !!d && d >= from && d <= to;
    }).length;

    // Guias com senha de acesso (fechadura ou portão) configurada — e, como
    // acima, só conta quem já tem guia criado.
    const codesProps = new Set(
      (
        (props ?? []) as Array<{
          id: string;
          lock_code: string | null;
          gate_code: string | null;
        }>
      )
        .filter((p) => !!(p.lock_code?.trim() || p.gate_code?.trim()))
        .map((p) => p.id),
    );
    const codeEntries = entries.filter((e) => codesProps.has(e.property_id));
    const checkinsWithCodes = codeEntries.length;

    // Aberturas por seção — sem janela de tempo: o hóspede costuma abrir o guia
    // dias antes do check-in, então filtrar por created_at zerava o engajamento.
    const { fetchEngagementSectionEvents } = await import("@/lib/engagement-events.server");
    const engagementEvents = await fetchEngagementSectionEvents(context.supabase, propIds, [
      "checkin-lido",
      "senhas",
      "senhas:lock",
      "senhas:gate",
      "senhas:onboarding",
    ]);
    // "Leu" = permaneceu ao menos 5s na aba Chegada (mesma regra dos cards).
    const evs = engagementEvents.filter((event) => event.section === "checkin-lido");
    const codeEvs = engagementEvents.filter(
      (event) =>
        event.section === "senhas" ||
        event.section === "senhas:lock" ||
        event.section === "senhas:gate" ||
        event.section === "senhas:onboarding",
    );

    // Quem viu / quem não viu.
    const propRows = (props ?? []) as Array<{
      id: string;
      name?: string | null;
      owner_contact_id?: string | null;
    }>;
    const propName = new Map(propRows.map((p) => [p.id, p.name ?? ""]));
    // Nome do proprietário — usado para espelhar a ordenação dos cards do Kanban.
    const ownerIds = Array.from(
      new Set(propRows.map((p) => p.owner_contact_id).filter((v): v is string => !!v)),
    );
    const ownerByProp = new Map<string, string>();
    const ownerContactByProp = new Map<string, { phone: string | null; country: string | null }>();
    if (ownerIds.length > 0) {
      const { data: owners } = await context.supabase
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", ownerIds);
      const ownerRows = (owners ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>;
      const label = new Map(ownerRows.map((o) => [o.id, (o.trade_name || o.name || "").trim()]));
      const contact = new Map(ownerRows.map((o) => [o.id, { phone: o.phone, country: o.phone_country }]));
      for (const p of propRows) {
        if (p.owner_contact_id) {
          ownerByProp.set(p.id, label.get(p.owner_contact_id) ?? "");
          ownerContactByProp.set(p.id, contact.get(p.owner_contact_id) ?? { phone: null, country: null });
        }
      }
    }
    const identity = (propertyId: string, name?: string | null, phone?: string | null) =>
      `${propertyId}|${(name || "").trim().toLowerCase()}|${(phone || "").replace(/\D/g, "")}`;
    const looseIdentity = (propertyId: string, name?: string | null) =>
      `${propertyId}|${(name || "").trim().toLowerCase()}`;

    function seenSets(rows: EventRow[] | null | undefined) {
      const strict = new Set<string>();
      const loose = new Set<string>();
      const phones = new Set<string>();
      for (const e of (rows ?? []) as EventRow[]) {
        if (!e.property_id) continue;
        strict.add(identity(e.property_id, e.guest_name, e.guest_phone));
        if ((e.guest_name || "").trim()) loose.add(looseIdentity(e.property_id, e.guest_name));
        const digits = (e.guest_phone || "").replace(/\D/g, "");
        if (digits.length >= 8) phones.add(`${e.property_id}|${digits.slice(-8)}`);
      }
      return { strict, loose, phones };
    }
    const checkinSeen = seenSets(evs as EventRow[] | null);
    // Senhas: só conta como "viu" quem abriu TODAS as senhas de acesso
    // configuradas no imóvel (fechadura e/ou portão). Wi-Fi não entra.
    const codeEvRows = codeEvs as Array<EventRow & { section?: string }>;
    const codesSeen = seenSets(codeEvRows);
    // "senhas:onboarding" = concluiu a etapa de senhas do onboarding (viu tudo).
    const lockSeen = seenSets(codeEvRows.filter((e) => e.section === "senhas:lock" || e.section === "senhas:onboarding"));
    const gateSeen = seenSets(codeEvRows.filter((e) => e.section === "senhas:gate" || e.section === "senhas:onboarding"));
    const accessCodesByProp = new Map<string, Array<"lock" | "gate">>();
    for (const p of (props ?? []) as Array<{
      id: string;
      lock_code: string | null;
      gate_code: string | null;
    }>) {
      const codes: Array<"lock" | "gate"> = [];
      if (p.lock_code?.trim()) codes.push("lock");
      if (p.gate_code?.trim()) codes.push("gate");
      accessCodesByProp.set(p.id, codes);
    }

    type Seen = { strict: Set<string>; loose: Set<string>; phones: Set<string> };
    const seenHas = (seen: Seen, propertyId: string, name: string, phone: string | null) => {
      const digits = (phone || "").replace(/\D/g, "");
      return (
        seen.strict.has(identity(propertyId, name, phone)) ||
        seen.loose.has(looseIdentity(propertyId, name)) ||
        (digits.length >= 8 && seen.phones.has(`${propertyId}|${digits.slice(-8)}`))
      );
    };
    /** Viu todas as senhas de acesso configuradas no imóvel. */
    const sawAllCodes = (propertyId: string, name: string, phone: string | null) => {
      const codes = accessCodesByProp.get(propertyId) ?? [];
      if (codes.length === 0) return true;
      // Eventos antigos gravavam apenas "senhas" (sem detalhar qual).
      if (codes.length === 1 && seenHas(codesSeen, propertyId, name, phone)) return true;
      return codes.every((c) =>
        seenHas(c === "lock" ? lockSeen : gateSeen, propertyId, name, phone),
      );
    };

    function breakdown(
      seen: { strict: Set<string>; loose: Set<string>; phones: Set<string> },
      list: Entry[],
      hitFn?: (propertyId: string, name: string, phone: string | null) => boolean,
    ) {
      type Item = { mark: GuestMark; propertyId: string };
      const viewed: Item[] = [];
      const notViewed: Item[] = [];
      for (const e of list) {
        const mark: GuestMark = {
          name: e.name,
          property: propName.get(e.property_id) || "",
          owner: ownerByProp.get(e.property_id) || "",
          ownerPhone: ownerContactByProp.get(e.property_id)?.phone ?? null,
          ownerCountry: ownerContactByProp.get(e.property_id)?.country ?? null,
          guestPhone: e.phone ?? null,
          time: e.time ?? null,
        };
        const hit =
          e.name !== "Hóspede pendente" &&
          (hitFn
            ? hitFn(e.property_id, e.name, e.phone)
            : seenHas(seen, e.property_id, e.name, e.phone));
        (hit ? viewed : notViewed).push({ mark, propertyId: e.property_id });
      }
      // Mesma ordenação dos cards do Kanban: horário previsto (mais cedo
      // primeiro, sem horário por último) → proprietário A→Z → anúncio A→Z.
      // Dentro do imóvel mantém a ordem de acesso (1º a acessar = principal).
      const txt = (a?: string | null, b?: string | null) =>
        (a ?? "").localeCompare(b ?? "", "pt-BR", { sensitivity: "base" });
      const sortMarks = (items: Item[]) => {
        const earliest = new Map<string, string | null>();
        items.forEach(({ mark, propertyId }, i) => {
          const cur = earliest.get(propertyId);
          if (!earliest.has(propertyId) || (mark.time && (!cur || mark.time < cur))) {
            earliest.set(propertyId, mark.time ?? cur ?? null);
          }
          void i;
        });
        return items
          .map((it, i) => ({ it, i }))
          .sort((a, b) => {
            const ta = earliest.get(a.it.propertyId) ?? null;
            const tb = earliest.get(b.it.propertyId) ?? null;
            if (ta && tb && ta !== tb) return ta.localeCompare(tb);
            if (!!ta !== !!tb) return ta ? -1 : 1;
            return (
              txt(a.it.mark.owner, b.it.mark.owner) ||
              txt(a.it.mark.property, b.it.mark.property) ||
              a.i - b.i
            );
          })
          .map((x) => x.it.mark);
      };
      return { viewed: sortMarks(viewed), notViewed: sortMarks(notViewed) };
    }

    const checkinBreakdown = breakdown(checkinSeen, checkinEntries);
    const codesBreakdown = breakdown(codesSeen, codeEntries, sawAllCodes);

    return {
      guideOpens,
      checkinTabOpens: checkinBreakdown.viewed.length,
      checkinsInPeriod,
      codesTabOpens: codesBreakdown.viewed.length,
      checkinsWithCodes,
      checkinBreakdown,
      codesBreakdown,
    };
  });


// ----- Arrivals list -----

export type { ArrivalRow } from "@/lib/dashboard-arrival-types";
import type { ArrivalRow } from "@/lib/dashboard-arrival-types";

/**
 * LOTE DO PAINEL (02/11/2026): única consulta das listas do painel. As listas
 * pedidas ao mesmo tempo pela tela viajam numa única chamada — permissões e reconciliação de estadias rodam
 * UMA vez, e as listas são montadas em paralelo, só lendo o banco interno.
 */
const BatchInput = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  requests: z
    .array(z.object({ kind: z.enum(["checkin", "checkout"]), range: z.enum(["today", "tomorrow", "7d", "all"]) }))
    .min(1)
    .max(12),
});

/**
 * REGRA (titular, 14/12/2026): informação financeira NUNCA aparece para usuário externo. Sem `financial_view`
 * (o titular sempre tem), o card não recebe repasse nem os dados financeiros da reserva; a taxa de limpeza
 * (informação de limpeza) continua para a equipe. Falha na consulta da permissão = sem financeiro (falha fechada).
 * Fase 52: prestador de serviço também não recebe a taxa de limpeza da reserva (o preço da própria limpeza fica: a
 * escolha Normal/Completa ao finalizar depende dele). A conta conferida é a MESMA que `accessiblePropertyIds` usou:
 * sem conta informada, vale a conta em que a pessoa atua, nunca a própria pessoa como se fosse titular.
 */
async function stripArrivalFinancials(
  context: { supabase: unknown; userId: string },
  ownerId: string | null | undefined,
  rows: ArrivalRow[],
): Promise<ArrivalRow[]> {
  if (rows.length === 0) return rows;
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountId = await resolveAuthorizedAccountOwnerId(context.supabase as never, context.userId, ownerId ?? null);
  const { hasMemberPermission } = await import("@/lib/member-permissions.server");
  const allowed = await hasMemberPermission(context.supabase as never, context.userId, accountId, "financial_view");
  if (allowed) return rows;
  const { isServiceProviderIn } = await import("@/lib/provider-boundary.server");
  const isProvider = await isServiceProviderIn(context.userId, accountId).catch(() => true);
  return rows.map((r) => ({
    ...r,
    ...(isProvider ? { cleaningFee: null } : {}),
    platformDetails: [],
    payoutAmount: null,
    netTotal: null,
    hostNetPayout: null,
    cohostPayout: null,
  }));
}

export const parseListDashboardArrivalsBatch = (i: unknown) => BatchInput.parse(i);
export const listDashboardArrivalsBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListDashboardArrivalsBatch)
  .handler(async ({ data, context }) => runListDashboardArrivalsBatch(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListDashboardArrivalsBatch = createServerOnlyFn(async (data: ReturnType<typeof parseListDashboardArrivalsBatch>, context: ScreenContext): Promise<{ results: Array<{ rows: ArrivalRow[] }> }> => {
    const propIds = await accessiblePropertyIds(context.supabase as never, data.ownerId ?? null, context.userId);
    if (propIds.length === 0) return { results: data.requests.map(() => ({ rows: [] })) };
    const today = todayISO();
    const recon = await import("@/lib/stay-reconciliation.server");
    // H3-a (H3-N2): a sessão só LÊ as reservas (prova de escopo pela RLS dela); o client de serviço grava, restrito
    // aos imóveis dessas reservas. Falha em qualquer etapa: não reconcilia (o quadro segue só lendo).
    try {
      const writer = await recon.reconciliationWriter();
      await recon.reconcileSupersededStays(context.supabase as never, propIds, today, {
        writer,
        viewerId: context.userId,
      });
    } catch (e) {
      console.error("[arrivals-batch] falha ao reconciliar estadias consecutivas", e);
    }
    try {
      const writer = await recon.reconciliationWriter();
      await recon.reconcilePostponedCheckouts(context.supabase as never, propIds, today, {
        writer,
        viewerId: context.userId,
      });
    } catch (e) {
      console.error("[arrivals-batch] falha ao reconciliar saídas adiadas", e);
    }
    const { buildArrivalRows } = await import("@/lib/arrival-board.server");
    const needsManual = data.requests.some((r) => r.kind === "checkout" && r.range !== "tomorrow");
    const manualP = needsManual
      ? import("@/lib/manual-cleaning.server").then((m) => m.buildManualCleaningRows(context.supabase, propIds, today))
      : Promise.resolve([] as ArrivalRow[]);
    const shared = new Map<string, Promise<any>>();
    const [manual, ...built] = await Promise.all([
      manualP,
      ...data.requests.map((r) =>
        buildArrivalRows(context.supabase as never, { kind: r.kind, range: r.range, propIds, skipReconcile: true, shared }),
      ),
    ]);
    // LIMPEZAS CRIADAS MANUALMENTE (02/10/2026): somadas só aqui, na lista do
    // painel — ver `manual-cleaning.server.ts`. Ficam fora da lista de
    // "amanhã": a tela trata uma saída de amanhã já liberada como check-out
    // antecipado e a puxaria para a fila de hoje, e a manual só pode aparecer
    // a partir do dia marcado.
    const results = built.map((b, i) => {
      const r = data.requests[i];
      if (r.kind !== "checkout" || r.range === "tomorrow" || manual.length === 0) return b;
      return { rows: [...b.rows, ...manual] };
    });
    // Uma conferência só para o lote inteiro; as linhas voltam para a lista de onde saíram.
    const gated = await stripArrivalFinancials(context, data.ownerId, results.flatMap((g) => g.rows));
    let at = 0;
    return { results: results.map((g) => ({ ...g, rows: gated.slice(at, (at += g.rows.length)) })) };
  });

// ----- Mutations -----

const UpsertInput = z
  .object({
    logId: z.string().uuid().optional(),
    reservationId: z.string().uuid().optional(),
    kind: z.enum(["checkin", "checkout"]),
    // H3-a (H1-N1): sem `status`. Mudar a etapa só pelas rotas próprias (advanceArrival, revertArrival,
    // markNoShow), cada uma com as travas e a autoridade dela. Aqui ficam previsão, nota e silenciar.
    note: z.string().max(500).nullable().optional(),
    arrivalTimeOverride: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .nullable()
      .optional(),
    arrivalDateOverride: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    mutedUntil: z.string().datetime().nullable().optional(),
  })
  .refine((v) => !!v.logId || !!v.reservationId, {
    message: "Informe a reserva ou o registro do hóspede.",
  });

/**
 * H3-a (H1-N1): pedido com `status` é recusado (não só ignorado), para nenhum chamador achar que mudou a etapa.
 * Exportado para o teste conferir o validador real.
 */
export function parseUpsertArrivalInput(i: unknown) {
  if (i && typeof i === "object" && "status" in i)
    throw new Error("A etapa do card não muda por aqui. Use a ação da própria etapa.");
  return UpsertInput.parse(i);
}

export const parseUpsertArrivalStatus = parseUpsertArrivalInput;
export const upsertArrivalStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpsertArrivalStatus)
  .handler(async ({ data, context }) => runUpsertArrivalStatus(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpsertArrivalStatus = createServerOnlyFn(async (data: ReturnType<typeof parseUpsertArrivalStatus>, context: ScreenContext) => {
    let propertyId: string | null = null;
    // Datas confirmadas da estadia (reserva quando disponível, senão o
    // registro do guia) — usadas abaixo pra validar a previsão no servidor,
    // não só no seletor do navegador (que dá pra contornar). Pedido
    // explícito, 04/09/2026: checkin nunca antes da reserva; checkout nunca
    // depois da reserva confirmada.
    let stayCheckinDate: string | null = null;
    let stayCheckoutDate: string | null = null;
    if (data.reservationId) {
      const { data: reservation, error: reservationErr } = await context.supabase
        .from("property_reservations")
        .select("id, property_id, checkin_date, checkout_date")
        .eq("id", data.reservationId)
        .maybeSingle();
      if (reservationErr || !reservation) throw new Error("Reserva não encontrada.");
      const res = reservation as {
        property_id: string;
        checkin_date: string;
        checkout_date: string;
      };
      propertyId = res.property_id;
      stayCheckinDate = res.checkin_date;
      stayCheckoutDate = res.checkout_date;
    } else if (data.logId) {
      const { data: log, error: logErr } = await context.supabase
        .from("guide_access_logs")
        .select("id, property_id, checkin_date, checkout_date")
        .eq("id", data.logId)
        .maybeSingle();
      if (logErr || !log) throw new Error("Registro não encontrado.");
      const l = log as { property_id: string; checkin_date: string; checkout_date: string | null };
      propertyId = l.property_id;
      stayCheckinDate = l.checkin_date;
      stayCheckoutDate = l.checkout_date;
    }
    if (!propertyId) throw new Error("Registro não encontrado.");

    // Trava no servidor a mesma regra do seletor de data no Kanban (não é só
    // enfeite do navegador — sem isso, nada impede um bypass): checkin não
    // pode ser previsto ANTES da data confirmada da reserva (chegar depois é
    // permitido); checkout não pode ser previsto DEPOIS da data confirmada
    // (sair antes é permitido, mas "esticar" a estadia sozinho por aqui não).
    if (typeof data.arrivalDateOverride === "string" && stayCheckinDate) {
      if (data.kind === "checkin" && data.arrivalDateOverride < stayCheckinDate) {
        throw new Error("A previsão de check-in não pode ser antes da data confirmada da reserva.");
      }
      if (data.kind === "checkout" && data.arrivalDateOverride < stayCheckinDate) {
        throw new Error("A previsão de check-out não pode ser antes do check-in.");
      }
      if (
        data.kind === "checkout" &&
        stayCheckoutDate &&
        data.arrivalDateOverride > stayCheckoutDate
      ) {
        throw new Error(
          "A previsão de check-out não pode ser depois da data confirmada da reserva.",
        );
      }
      // Mesmo teto já aplicado no seletor do Kanban: check-in não pode cair
      // no dia do check-out (ou depois) — não faz sentido entrar e sair no
      // mesmo dia previsto como check-out.
      if (
        data.kind === "checkin" &&
        stayCheckoutDate &&
        data.arrivalDateOverride >= stayCheckoutDate
      ) {
        throw new Error("A previsão de check-in não pode ser no dia do check-out ou depois.");
      }
    }

    const patch: {
      log_id?: string;
      reservation_id?: string;
      property_id: string;
      kind: "checkin" | "checkout";
      note?: string | null;
      arrival_time_override?: string | null;
      arrival_date_override?: string | null;
      arrival_date_base?: string | null;
      arrival_time_source?: "staff";
      muted_until?: string | null;
      manual_created_by?: string;
    } = {
      property_id: propertyId,
      kind: data.kind,
    };
    if (data.logId) patch.log_id = data.logId;
    if (data.reservationId) patch.reservation_id = data.reservationId;
    if (typeof data.note !== "undefined") patch.note = data.note;
    if (typeof data.arrivalTimeOverride !== "undefined")
      patch.arrival_time_override = data.arrivalTimeOverride;
    if (typeof data.arrivalDateOverride !== "undefined") {
      patch.arrival_date_override = data.arrivalDateOverride;
      // Data da reserva sobre a qual esta previsão foi dada (ver
      // arrival-date-base.ts): se a reserva mudar de data depois, a previsão
      // antiga deixa de valer.
      patch.arrival_date_base =
        data.arrivalDateOverride === null
          ? null
          : data.kind === "checkout"
            ? stayCheckoutDate
            : stayCheckinDate;
    }
    // Este editor é o do PAINEL (equipe) — toda vez que a equipe grava uma
    // previsão aqui, marcamos a origem como "staff" em guest_arrival_status,
    // pra distinguir de um horário que o próprio hóspede informou. Só essa
    // origem pode destravar a faixa "Já acessei o Airbnb!" mais cedo (pedido
    // explícito, 24/09/2026).
    if (
      typeof data.arrivalTimeOverride !== "undefined" ||
      typeof data.arrivalDateOverride !== "undefined"
    ) {
      patch.arrival_time_source = "staff";
      // Autor da previsão para o Histórico da reserva (02/11/2026): sem isto a
      // etapa "Previsão informada" saía como "Autor não registrado".
      patch.manual_created_by = context.userId;
    }
    if (typeof data.mutedUntil !== "undefined") patch.muted_until = data.mutedUntil;

    // Upsert atômico direto no banco quando só 1 identificador está
    // disponível (o caso mais comum) — em vez de "buscar se existe, depois
    // decidir insert ou update", que tinha uma janela de corrida real: dois
    // cliques quase simultâneos podiam os dois "não encontrar" a linha
    // existente e os dois tentarem inserir, criando duplicata.
    //
    // Quando os DOIS identificadores estão disponíveis (reserva iCal já
    // casada com um log de acesso), um upsert atômico mirando só UM
    // onConflict não é seguro: a linha já pode existir criada ANTES do
    // casamento, com só um dos dois IDs setado — mirar só reservation_id
    // (ou só log_id) não encontra essa linha e tenta inserir de novo,
    // violando a constraint única do OUTRO identificador. Foi exatamente
    // isso que causou o erro real "duplicate key value violates unique
    // constraint guest_arrival_status_log_id_kind_key" ao concluir uma
    // limpeza. Nesse caso (só quando os dois IDs coexistem) vale a consulta
    // extra pra buscar por QUALQUER um dos dois antes de decidir.
    if (data.logId && data.reservationId) {
      const { data: existing, error: findErr } = await context.supabase
        .from("guest_arrival_status")
        .select("id")
        .eq("kind", data.kind)
        .or(`log_id.eq.${data.logId},reservation_id.eq.${data.reservationId}`)
        .limit(1);
      if (findErr) throw new Error(findErr.message);
      const existingId = (existing?.[0] as { id: string } | undefined)?.id;
      const { error } = existingId
        ? await context.supabase.from("guest_arrival_status").update(patch).eq("id", existingId)
        : await context.supabase.from("guest_arrival_status").insert(patch);
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    const { error } = data.reservationId
      ? await context.supabase
          .from("guest_arrival_status")
          .upsert(patch, { onConflict: "reservation_id,kind" })
      : await context.supabase
          .from("guest_arrival_status")
          .upsert(patch, { onConflict: "log_id,kind" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// ----- Inline edit: correct stay dates on a guest access log -----

const UpdateStayDatesInput = z.object({
  logId: z.string().uuid(),
  checkinDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  checkoutDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export const parseUpdateGuestStayDates = (i: unknown) => UpdateStayDatesInput.parse(i);
export const updateGuestStayDates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpdateGuestStayDates)
  .handler(async ({ data, context }) => runUpdateGuestStayDates(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpdateGuestStayDates = createServerOnlyFn(async (data: ReturnType<typeof parseUpdateGuestStayDates>, context: ScreenContext) => {
    if (typeof data.checkinDate === "undefined" && typeof data.checkoutDate === "undefined") {
      return { ok: true };
    }
    if (data.checkinDate && data.checkoutDate && data.checkoutDate < data.checkinDate) {
      throw new Error("Data de saída não pode ser anterior à de entrada.");
    }
    // H3-c (D-H3-5, titular 07/12): as datas oficiais do guia são gestão. Mudar a entrada ou a saída
    // muda o dia do cartão, a saída e a janela das senhas, então exige `operation_edit` no imóvel
    // (titular, membro com operation_edit ou admin SaaS membro ativo da conta), com ou sem "Não compareceu".
    // O imóvel vem da leitura pela sessão (RLS): quem não vê o registro recebe "Registro não encontrado.".
    const { data: log } = await context.supabase
      .from("guide_access_logs")
      .select("property_id")
      .eq("id", data.logId)
      .maybeSingle();
    const propertyId = (log as { property_id?: string } | null)?.property_id ?? null;
    if (!propertyId) throw new Error("Registro não encontrado.");
    const { requireOperationEditForProperty } = await import("./operation-authz.server");
    await requireOperationEditForProperty(context.supabase as never, context.userId, propertyId);

    const patch: { checkin_date?: string; checkout_date?: string | null } = {};
    if (typeof data.checkinDate !== "undefined") patch.checkin_date = data.checkinDate;
    if (typeof data.checkoutDate !== "undefined") patch.checkout_date = data.checkoutDate;

    // Gravação pelo servidor só DEPOIS da autorização acima (H3-c S2 retira o UPDATE das datas do
    // papel `authenticated`), presa ao registro e ao imóvel autorizados.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error } = await supabaseAdmin
      .from("guide_access_logs")
      .update(patch)
      .eq("id", data.logId)
      .eq("property_id", propertyId)
      .select("id");
    if (error) throw new Error("Não foi possível salvar as datas. Tente de novo.");
    if ((updated ?? []).length !== 1) throw new Error("Registro não encontrado.");
    return { ok: true };
  });


// ----- H3-c S3: imóveis em que a pessoa pode corrigir as datas oficiais do guia -----
// Só orienta a tela (esconde "Usar Airbnb" de quem não pode); quem decide é `updateGuestStayDates`,
// pela mesma `requireOperationEditForProperty`. Erro de validação conta como "não pode" (falha fechada).

export const parseListStayDateEditablePropertyIds = (i: unknown) =>
    z.object({ ownerId: z.string().uuid().nullable().optional() }).parse(i ?? {});
export const listStayDateEditablePropertyIds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListStayDateEditablePropertyIds)
  .handler(async ({ data, context }) => runListStayDateEditablePropertyIds(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListStayDateEditablePropertyIds = createServerOnlyFn(async (data: ReturnType<typeof parseListStayDateEditablePropertyIds>, context: ScreenContext) => {
    const ids = await accessiblePropertyIds(context.supabase, data.ownerId ?? null, context.userId);
    const { requireOperationEditForProperty } = await import("./operation-authz.server");
    // Todos os imóveis conferidos ao mesmo tempo (29/12/2026): em fila, 15 imóveis custavam 55 idas ao banco
    // uma atrás da outra (6 s medidos). A conferência de cada imóvel é a mesma; a ordem da lista é preservada.
    const checks = await Promise.all(
      ids.map(async (id) => {
        try {
          await requireOperationEditForProperty(context.supabase as never, context.userId, id);
          return id;
        } catch {
          /* silent — sem permissão ou validação indisponível: o controle não aparece (falha fechada) */
          return null;
        }
      }),
    );
    return { propertyIds: checks.filter((id): id is string => id !== null) };
  });


// ----- Inline edit: correct arrival time on the guide access log -----

const UpdateArrivalTimeInput = z.object({
  logId: z.string().uuid(),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
});

export const parseUpdateGuestArrivalTime = (i: unknown) => UpdateArrivalTimeInput.parse(i);
export const updateGuestArrivalTime = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpdateGuestArrivalTime)
  .handler(async ({ data, context }) => runUpdateGuestArrivalTime(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpdateGuestArrivalTime = createServerOnlyFn(async (data: ReturnType<typeof parseUpdateGuestArrivalTime>, context: ScreenContext) => {
    // H3-c (D-H3b-2, titular 17/12): o horário previsto de chegada é execução. Toda a equipe que vê o
    // imóvel pode alterá-lo; a sessão (RLS `user_can_access_property`) decide quem vê. Nada de serviço
    // aqui: a gravação continua pela sessão, e a H3-c S2 deixa `authenticated` com UPDATE só nesta coluna.
    const { data: updated, error } = await context.supabase
      .from("guide_access_logs")
      .update({ guest_arrival_time: data.time })
      .eq("id", data.logId)
      .select("id");
    if (error) throw new Error("Não foi possível salvar o horário. Tente de novo.");
    if ((updated ?? []).length !== 1) throw new Error("Registro não encontrado.");
    return { ok: true };
  });


// ----- Advance an arrival card through the funnel -----
// Funnel: Checkin -> Em Estadia -> Checkout -> Em Limpeza -> Concluído
// Given the bucket the card is currently in and its stay dates, the server
// upserts the correct status rows so late cards jump straight to the funnel
// stage that matches today's date.

const AdvanceInput = z
  .object({
    logId: z.string().uuid().optional(),
    reservationId: z.string().uuid().optional(),
    from: z.enum(["checkin", "stay", "checkout", "cleaning"]),
    // Tipo de limpeza escolhido pela pessoa no momento em que conclui a
    // faxina (pergunta feita na hora do avanço "cleaning" → "Concluído").
    // Opcional para não quebrar chamadas antigas/outros "from"; quando
    // ausente no avanço de limpeza, cai no fallback "normal".
    cleaningType: z.enum(["normal", "completa"]).optional(),
    // "Limpeza não será realizada" (menu ⋮ do card): conclui a estadia
    // direto, sem gravar tipo/preço de limpeza — assim o card sai da esteira
    // sem entrar nos totais de "Limpezas Realizadas"/"Custo Total Limpeza".
    skipCleaning: z.boolean().optional(),
  })
  .refine((v) => !!v.logId || !!v.reservationId, {
    message: "Informe a reserva ou o registro do hóspede.",
  });

/**
 * Corpo de `advanceArrival`, extraído pra função independente (pedido
 * explícito, 06/09/2026): reaproveitado tanto pelo clique manual em
 * "Confirmar checkout" (via `advanceArrival` abaixo, com o client de sessão
 * do usuário) quanto pela confirmação automática de checkout no corte
 * oficial do imóvel (`runAutoCheckoutScan`, em `auto-checkout.server.ts`, com
 * `supabaseAdmin` — sem sessão de usuário, roda por cron). Aceita qualquer
 * `SupabaseClient<Database>`: um client de sessão (RLS do usuário) ou o
 * admin (bypassa RLS, usado pelo cron). `byUserId` só é usado no avanço de
 * limpeza (`from: "cleaning"`), pra registrar quem concluiu — omitido no
 * cron, que não tem um usuário humano por trás da ação.
 */
type StageRow = {
  status: string | null;
  done_at: string | null;
  concluded_at: string | null;
  note: string | null;
};

/**
 * A etapa pedida já foi concluída por alguém? Devolve a linha que comprova (para a tela dizer quem e
 * quando), ou `null` para seguir com o avanço normal. Regras:
 *  - check-in: linha de check-in `done` (no-show NÃO conta: segue o fluxo de sempre);
 *  - estadia/check-out: linha de check-out `done`;
 *  - limpeza e "limpeza não será realizada": linha de check-out com `concluded_at`.
 * "Desfazer" (revertArrival) volta essas colunas para pendente/nulo, então refazer depois de desfazer funciona.
 */
export function alreadyAdvanced(
  data: { from: "checkin" | "stay" | "checkout" | "cleaning"; skipCleaning?: boolean },
  rows: { checkin?: StageRow; checkout?: StageRow },
): StageRow | null {
  const { checkin, checkout } = rows;
  if (data.skipCleaning || data.from === "cleaning") return checkout?.concluded_at ? checkout : null;
  if (data.from === "checkin") return checkin?.status === "done" ? checkin : null;
  return checkout?.status === "done" ? checkout : null;
}

/**
 * Entrega os avisos de um avanço de etapa em segundo plano (ver comentário em `runAdvanceArrival`). Cada aviso é
 * isolado com o próprio `.catch`; a promessa devolvida resolve sem esperar os avisos quando há ciclo de vida de
 * requisição e nunca rejeita.
 */
export async function dispatchArrivalPushes(pushes: Array<() => Promise<unknown>>): Promise<void> {
  const all = () =>
    Promise.all(
      pushes.map((p) =>
        Promise.resolve()
          .then(p)
          .catch((err) => console.error("[advanceArrival] falha ao enviar push em background:", err)),
      ),
    );
  try {
    const { runInBackground } = await import("@/lib/background.server");
    await runInBackground(all);
  } catch (err) {
    /* silent — lifecycle module unavailable, notifications delivered inline */
    console.error("[advanceArrival] runInBackground indisponível; avisos enviados em linha:", err);
    await all();
  }
}

/** O painel recusou a entrada porque a estadia anterior do imóvel ainda tem saída ou limpeza em aberto. */
export class PreviousStayOpenError extends Error {}

export async function runAdvanceArrival(
  supabase: SupabaseClient<Database>,
  data: z.infer<typeof AdvanceInput>,
  opts?: {
    byUserId?: string | null;
    /** Hóspede confirmou pelo guia: o guia manda o próprio aviso, então o painel NÃO manda o da equipe (08/10/2026: eram 2 pushes). */
    skipStaffPush?: boolean;
    /** Quem fez o avanço: grava a origem em `note` do carimbo "feito" (histórico da reserva). */
    /** "api" = feito por uma chave da API do ConciergeIA (17/12/2026), em nome da conta. */
    origin?: "guest" | "staff" | "system" | "ai" | "api";
    /**
     * M7.5.38: a baixa só é gravada se o card AINDA estiver pendente no momento da escrita (condição no próprio UPDATE).
     * Duas baixas ao mesmo tempo ⇒ uma grava e a outra devolve `alreadyDone`, sem reescrever nem avisar de novo.
     */
    onlyIfPending?: boolean;
    /** M7.5.72: com `onlyIfPending`, exige também que o card ainda tenha esta nota (a espera não foi desfeita). */
    onlyIfNote?: string;
    /** M7.5.72: hora em que a entrada foi reconhecida, quando a baixa só pôde ser dada depois (só na entrada). */
    doneAt?: Date;
  },
) {
  // Resolve property + stay dates from the source record.
  let propertyId: string | null = null;
  let checkinDate: string | null = null;
  let checkoutDate: string | null = null;

  if (data.logId) {
    const { data: log } = await supabase
      .from("guide_access_logs")
      .select("property_id, checkin_date, checkout_date")
      .eq("id", data.logId)
      .maybeSingle();
    if (log) {
      propertyId = (log as { property_id: string }).property_id;
      checkinDate = (log as { checkin_date: string }).checkin_date;
      checkoutDate = (log as { checkout_date: string | null }).checkout_date ?? null;
    }
  }
  // A reserva do iCal é a fonte AUTORITATIVA das datas da estadia: o
  // formulário do hóspede (guide_access_logs) frequentemente traz a data de
  // saída errada/desatualizada. Quando os dois existem, as datas da reserva
  // mandam — sem isso, um checkout de HOJE casado com um log antigo era
  // tratado como "limpeza vencida" e o card ia direto para Concluídos,
  // sumindo da Fila de Limpeza.
  if (data.reservationId) {
    const { data: res } = await supabase
      .from("property_reservations")
      .select("property_id, checkin_date, checkout_date")
      .eq("id", data.reservationId)
      .maybeSingle();
    if (res) {
      propertyId = (res as { property_id: string }).property_id;
      checkinDate = (res as { checkin_date: string }).checkin_date;
      checkoutDate = (res as { checkout_date: string | null }).checkout_date ?? null;
    }
  }

  if (!propertyId) throw new Error("Registro não encontrado.");

  const nowIso = new Date().toISOString();
  const today = todayISO();

  // IDEMPOTÊNCIA (09/11/2026, bug real): a IA concluiu o check-out do Studio 102 às 09:55 e, 3 min depois,
  // um clique da equipe numa tela aberta com a "última visão salva" reescreveu o carimbo e trocou a nota
  // "Confirmado pela IA…" por "Confirmado pela equipe" (e mandou de novo o push). Etapa já concluída = nada
  // a fazer: devolve sucesso com `alreadyDone`, sem reescrever nota/horário/autor nem disparar avisos. Vale
  // para equipe, hóspede, IA, cron e a fila offline de limpezas (reenvio depois de um sucesso).
  {
    let q = supabase
      .from("guest_arrival_status")
      .select("kind, status, done_at, concluded_at, note");
    q =
      data.reservationId && data.logId
        ? q.or(`log_id.eq.${data.logId},reservation_id.eq.${data.reservationId}`)
        : data.reservationId
          ? q.eq("reservation_id", data.reservationId)
          : q.eq("log_id", data.logId!);
    const { data: current, error: curErr } = await q;
    if (curErr) throw new Error(curErr.message);
    const rows = (current ?? []) as Array<{
      kind: string;
      status: string | null;
      done_at: string | null;
      concluded_at: string | null;
      note: string | null;
    }>;
    const checkinRow = rows.find((r) => r.kind === "checkin");
    const checkoutRow = rows.find((r) => r.kind === "checkout");
    const already = alreadyAdvanced(data, { checkin: checkinRow, checkout: checkoutRow });
    if (already) {
      return {
        ok: true,
        alreadyDone: true as const,
        doneAt: already.done_at ?? already.concluded_at ?? null,
        doneNote: already.note ?? null,
      };
    }
  }

  async function upsertStatus(
    kind: "checkin" | "checkout",
    patch: {
      status?: "pending" | "done";
      done_at?: string | null;
      concluded_at?: string | null;
      cleaning_type?: "normal" | "completa" | null;
      cleaning_price_cents?: number | null;
      cleaning_approval_status?: "pending" | null;
      cleaning_done_by?: string | null;
      cleaning_price_original_cents?: number | null;
    },
    pendingOnly = false,
    onlyIfNote?: string,
  ): Promise<boolean> {
    const body: {
      property_id: string;
      kind: "checkin" | "checkout";
      log_id?: string;
      reservation_id?: string;
      status?: "pending" | "done";
      done_at?: string | null;
      concluded_at?: string | null;
      cleaning_type?: "normal" | "completa" | null;
      cleaning_price_cents?: number | null;
      cleaning_approval_status?: "pending" | null;
      cleaning_done_by?: string | null;
      cleaning_price_original_cents?: number | null;
      note?: string | null;
      manual_created_by?: string;
    } = { property_id: propertyId!, kind, ...patch };
    // Origem do "feito": o histórico da reserva usa isto para mostrar o autor
    // (Hóspede x Equipe) — não há mais tabela de eventos com o autor.
    if (patch.status === "done" && patch.done_at && opts?.origin) {
      body.note =
        opts.origin === "guest"
          ? "Confirmado pelo hóspede via Guia Digital"
          : opts.origin === "system"
            ? "Confirmado automaticamente"
            : opts.origin === "ai"
              ? "Confirmado pela IA a partir da mensagem do hóspede"
              : opts.origin === "api"
                ? "Confirmado pela API do ConciergeIA"
                : "Confirmado pela equipe";
      // Quem da equipe confirmou (02/11/2026): o Histórico da reserva mostra o
      // nome em vez de "Autor não registrado". Só para a equipe — hóspede e
      // sistema já são identificados pela nota.
      if (opts.origin === "staff" && opts.byUserId) body.manual_created_by = opts.byUserId;
    }
    if (data.logId) body.log_id = data.logId;
    if (data.reservationId) body.reservation_id = data.reservationId;

    // Baixa condicional: o UPDATE leva a condição; sem linha pendente, o INSERT só passa se não houver linha nenhuma
    // (a chave única reserva + etapa recusa a corrida).
    if (pendingOnly && data.reservationId) {
      const pending = supabase
        .from("guest_arrival_status")
        .update(body)
        .eq("reservation_id", data.reservationId)
        .eq("kind", kind)
        .eq("status", "pending")
        .is("done_at", null);
      const upd = await (onlyIfNote ? pending.eq("note", onlyIfNote) : pending).select("id");
      if (upd.error) throw new Error(upd.error.message);
      if ((upd.data ?? []).length > 0) return true;
      if (onlyIfNote) return false;
      const ins = await supabase.from("guest_arrival_status").insert(body);
      if (!ins.error) return true;
      if (ins.error.code === "23505") return false;
      throw new Error(ins.error.message);
    }

    // Ver upsertArrivalStatus (mais acima neste arquivo) para a explicação
    // completa: upsert atômico quando só 1 identificador existe (evita a
    // janela de corrida de "buscar depois decidir" entre 2 cliques quase
    // simultâneos); quando os DOIS coexistem (reserva iCal já casada com
    // um log), busca por QUALQUER um dos dois antes de decidir — um
    // onConflict só não é seguro nesse caso (bug real: "duplicate key
    // value violates unique constraint guest_arrival_status_log_id_kind_key"
    // ao concluir limpeza de um card já casado com log + reserva).
    if (data.logId && data.reservationId) {
      const { data: existing, error: findErr } = await supabase
        .from("guest_arrival_status")
        .select("id")
        .eq("kind", kind)
        .or(`log_id.eq.${data.logId},reservation_id.eq.${data.reservationId}`)
        .limit(1);
      if (findErr) throw new Error(findErr.message);
      const existingId = (existing?.[0] as { id: string } | undefined)?.id;
      const { error } = existingId
        ? await supabase.from("guest_arrival_status").update(body).eq("id", existingId)
        : await supabase.from("guest_arrival_status").insert(body);
      if (error) throw new Error(error.message);
      return true;
    }

    const { error } = data.reservationId
      ? await supabase
          .from("guest_arrival_status")
          .upsert(body, { onConflict: "reservation_id,kind" })
      : await supabase.from("guest_arrival_status").upsert(body, { onConflict: "log_id,kind" });
    if (error) throw new Error(error.message);
    return true;
  }
  const lostRace = { ok: true, alreadyDone: true as const, doneAt: null, doneNote: null };
  // Check-in confirmado enquanto o imóvel estava em limpeza (espera): conclui quando a estadia anterior termina.
  const releaseWaitingCheckins = async () => {
    try {
      const { releaseStandbyCheckins } = await import("@/lib/host-milestone/standby.server");
      await releaseStandbyCheckins(propertyId!);
    } catch (err) {
      console.error("[advanceArrival] falha ao liberar check-in em espera:", err);
    }
  };

  // INVARIANTE DA FILA DE LIMPEZA (titular, 04/12/2026): todo check-out confirmado passa pela Fila de Limpeza,
  // mesmo confirmado dias depois da data (antes ia direto para Concluído). Só sai por "Finalizar Limpeza" ou
  // "Limpeza não será realizada"; a única estadia sem limpeza é o "Não Compareceu" (não gera linha de check-out).

  // "Limpeza não será realizada": conclui a estadia de qualquer etapa da
  // esteira, sem snapshot de tipo/preço — o card vai para Concluídos e
  // NÃO entra nos totais de limpeza (getCleaningStats exige cleaning_type).
  if (data.skipCleaning) {
    await upsertStatus("checkout", {
      status: "done",
      done_at: nowIso,
      concluded_at: nowIso,
      cleaning_type: null,
      cleaning_price_cents: null,
      cleaning_approval_status: null,
    });
    await upsertStatus("checkin", { status: "done", done_at: nowIso, concluded_at: nowIso });
    await releaseWaitingCheckins();
    return { ok: true };
  }

  // Bucket-aware progression.
  if (data.from === "checkin") {
    // Trava operacional: não é possível dar check-in num imóvel que ainda
    // tem a estadia anterior em aberto (checkout pendente ou limpeza não
    // concluída). Isso já é bloqueado na tela, mas a tela só enxerga os
    // cards do filtro atual — a regra precisa valer no servidor.
    // Olhamos as DUAS pontas da esteira, não só o checkout: quando a
    // estadia anterior nunca chegou a ter linha de checkout (ninguém
    // avançou o card ainda), só existe a linha de CHECK-IN concluída, com
    // concluded_at nulo — ou seja, hóspede ainda dentro do imóvel. Antes
    // olhávamos apenas `kind = checkout`, então esse caso passava batido e
    // o novo check-in era liberado sem o check-out anterior (bug real
    // relatado em 15/09/2026).
    const { data: openRows } = await supabase
      .from("guest_arrival_status")
      .select("log_id, reservation_id, kind, status, done_at, concluded_at")
      .eq("property_id", propertyId)
      .is("concluded_at", null);

    const abertos = (openRows ?? []).filter((r) => {
      const row = r as {
        log_id: string | null;
        reservation_id: string | null;
        kind: string;
        status: string;
        done_at: string | null;
      };
      if (data.logId && row.log_id === data.logId) return false;
      if (data.reservationId && row.reservation_id === data.reservationId) return false;
      // Check-in de OUTRA estadia só bloqueia quando de fato aconteceu
      // (hóspede no imóvel). Linhas "pending" de reservas futuras não
      // podem travar nada.
      if (row.kind === "checkin") return row.status === "done" || !!row.done_at;
      return true;
    }) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      kind: string;
      status: string;
    }>;

    /**
     * CORREÇÃO (16/09/2026): a trava não tinha recorte de data. Uma estadia
     * antiga que ficou sem conclusão na esteira (ninguém arrastou o card até
     * "Concluído") travava PARA SEMPRE todo check-in futuro do imóvel, sem
     * forma de limpar pela tela. A regra só vale enquanto a estadia anterior
     * ainda está em curso: se a saída dela já passou, o imóvel está livre.
     */
    let others: Array<{ kind: string; status: string }> = [];
    if (abertos.length > 0) {
      const resIds = abertos.map((r) => r.reservation_id).filter((i): i is string => !!i);
      const logIds2 = abertos.map((r) => r.log_id).filter((i): i is string => !!i);
      const [resRes2, logRes2] = await Promise.all([
        resIds.length
          ? supabase.from("property_reservations").select("id, checkin_date, checkout_date").in("id", resIds)
          : Promise.resolve({ data: [] as unknown[] }),
        logIds2.length
          ? supabase.from("guide_access_logs").select("id, checkin_date, checkout_date").in("id", logIds2)
          : Promise.resolve({ data: [] as unknown[] }),
      ]);
      type Datas = { id: string; checkin_date: string | null; checkout_date: string | null };
      const saidaRes = new Map(((resRes2.data ?? []) as Datas[]).map((r) => [r.id, r]));
      const saidaLog = new Map(((logRes2.data ?? []) as Datas[]).map((l) => [l.id, l]));
      others = abertos.filter((row) => {
        const d =
          (row.reservation_id ? saidaRes.get(row.reservation_id) : null) ??
          (row.log_id ? saidaLog.get(row.log_id) : null) ??
          null;
        // Sem data conhecida, não trava o imóvel indefinidamente.
        if (!d?.checkout_date || d.checkout_date < today) return false;
        // Mesma estadia (registro gêmeo iCal/Channex, mesmas datas) nunca
        // trava a si mesma.
        if (checkinDate && d.checkin_date === checkinDate && d.checkout_date === checkoutDate) return false;
        // CORREÇÃO (25/10/2026): só estadias que JÁ começaram podem travar.
        // Uma reserva futura (ex.: novembro) com linha de saída "pending"
        // gerava falso "check-out pendente" e bloqueava o check-in de hoje.
        if (!d.checkin_date || d.checkin_date > today) return false;
        return true;
      });
    }

    if (others.length > 0) {
      // Qualquer estadia anterior ainda em aberto (hóspede no imóvel ou
      // limpeza não concluída) bloqueia o novo check-in — a esteira é
      // sequencial: chegada → estadia → saída → limpeza → concluído.
      // Prioriza a mensagem mais grave: hóspede ainda hospedado.
      const stayOpen = others.find((r) => r.kind === "checkin");
      const checkoutRow = others.find((r) => r.kind === "checkout");

      if (stayOpen) {
        throw new PreviousStayOpenError(
          "Este imóvel ainda tem uma estadia em andamento. Registre a saída e a limpeza da estadia anterior antes de liberar o check-in.",
        );
      }
      if (checkoutRow) {
        throw new PreviousStayOpenError(
          checkoutRow.status === "done"
            ? "Este imóvel ainda está em limpeza. Conclua a limpeza da estadia anterior antes de liberar o check-in."
            : "Este imóvel ainda tem um check-out pendente. Finalize a saída e a limpeza antes de liberar o check-in.",
        );
      }
    }

    /**
     * "Não Compareceu" NÃO libera o imóvel (pedido explícito, 15/09/2026).
     * A estadia continua ocupando o imóvel até que a reserva seja de fato
     * cancelada no sistema — só então a próxima chegada é liberada. Como
     * markNoShow grava concluded_at, essas linhas não aparecem na consulta
     * acima; por isso olhamos para elas separadamente.
     *
     * CORREÇÃO (15/09/2026): a trava não tinha recorte de data. Um "Não
     * Compareceu" do mês passado, cuja reserva importada por iCal continua
     * "confirmed" para sempre, travava TODA chegada futura daquele imóvel,
     * sem nenhuma forma de limpar. A regra só faz sentido enquanto a estadia
     * do no-show ainda está em curso: se a data de saída dela já passou, o
     * imóvel está livre, independentemente do status da reserva.
     */
    const { data: noShowRows } = await supabase
      .from("guest_arrival_status")
      .select("log_id, reservation_id")
      .eq("property_id", propertyId)
      .eq("kind", "checkin")
      .eq("status", "no_show");

    const outrosNoShow = (noShowRows ?? []).filter((r) => {
      const row = r as { log_id: string | null; reservation_id: string | null };
      if (data.logId && row.log_id === data.logId) return false;
      if (data.reservationId && row.reservation_id === data.reservationId) return false;
      return true;
    }) as Array<{ log_id: string | null; reservation_id: string | null }>;

    if (outrosNoShow.length > 0) {
      const reservaIds = outrosNoShow
        .map((r) => r.reservation_id)
        .filter((id): id is string => !!id);
      const logIds = outrosNoShow.map((r) => r.log_id).filter((id): id is string => !!id);

      const [reservasRes, logsRes] = await Promise.all([
        reservaIds.length
          ? supabase
              .from("property_reservations")
              .select("id, status, checkout_date")
              .in("id", reservaIds)
          : Promise.resolve({ data: [] as unknown[] }),
        logIds.length
          ? supabase.from("guide_access_logs").select("id, checkout_date").in("id", logIds)
          : Promise.resolve({ data: [] as unknown[] }),
      ]);

      const reservaById = new Map(
        (
          (reservasRes.data ?? []) as Array<{
            id: string;
            status: string | null;
            checkout_date: string | null;
          }>
        ).map((r) => [r.id, r]),
      );
      const logById = new Map(
        ((logsRes.data ?? []) as Array<{ id: string; checkout_date: string | null }>).map((l) => [
          l.id,
          l,
        ]),
      );

      // Regra única e testada em no-show-block.ts: só trava se a estadia do no-show invade a entrada do novo hóspede.
      const bloqueia = outrosNoShow.some((row) => {
        const saida =
          (row.reservation_id ? reservaById.get(row.reservation_id)?.checkout_date : null) ??
          (row.log_id ? logById.get(row.log_id)?.checkout_date : null) ??
          null;
        return noShowBlocksCheckin(
          {
            checkoutDate: saida,
            hasReservation: !!row.reservation_id,
            reservationStatus: row.reservation_id ? (reservaById.get(row.reservation_id)?.status ?? null) : null,
          },
          checkinDate,
          today,
        );
      });

      if (bloqueia) {
        throw new Error(
          "Este imóvel tem uma estadia marcada como “Não Compareceu” que ainda não foi cancelada no sistema. Cancele a reserva anterior antes de liberar o check-in.",
        );
      }
    }

    const entered = { status: "done" as const, done_at: opts?.doneAt?.toISOString() ?? nowIso };
    if (!(await upsertStatus("checkin", entered, opts?.onlyIfPending, opts?.onlyIfNote))) return lostRace;
    // Só pula estadia/limpeza quando o checkout já ficou no PASSADO
    // (today > checkoutDate). Quando checkout é hoje, o hóspede ainda
    // está no imóvel — precisa aparecer em Checkouts como pendente.
    if (checkoutDate && today > checkoutDate) {
      // Guest already left → also mark checkout done and hide checkin from Estadia.
      await upsertStatus("checkout", { status: "done", done_at: nowIso });
      await upsertStatus("checkin", { concluded_at: nowIso });
    }
  } else if (data.from === "stay" || data.from === "checkout") {
    if (!(await upsertStatus("checkout", { status: "done", done_at: nowIso }, opts?.onlyIfPending))) return lostRace;
    await upsertStatus("checkin", { concluded_at: nowIso });
  } else if (data.from === "cleaning") {
    // Em Limpeza → conclude the stay (hidden from all kanbans).
    // status:'done' evita que um upsert-insert (sem linha prévia) grave
    // 'pending' e faça o card reaparecer em Checkouts.
    //
    // Snapshot do tipo/valor de limpeza: a pessoa é questionada na tela no
    // momento do avanço sobre qual limpeza foi realizada (normal/completa).
    // Gravamos o preço vigente do imóvel NAQUELE momento — se o valor
    // configurado mudar depois, os totais já registrados não se alteram.
    const cleaningType = data.cleaningType ?? "normal";
    const { data: propPrices } = await supabase
      .from("properties")
      .select("cleaning_price_normal_cents, cleaning_price_full_cents")
      .eq("id", propertyId)
      .maybeSingle();
    // Valor ajustado antes da conclusão (cleaning-price.functions.ts) vence
    // o preço cadastrado do imóvel.
    let overrideCents: number | null = null;
    {
      let q = supabase
        .from("guest_arrival_status")
        .select("cleaning_price_override_cents")
        .eq("kind", "checkout");
      q =
        data.reservationId && data.logId
          ? q.or(`log_id.eq.${data.logId},reservation_id.eq.${data.reservationId}`)
          : data.reservationId
            ? q.eq("reservation_id", data.reservationId)
            : q.eq("log_id", data.logId!);
      const { data: ov } = await q.limit(1);
      overrideCents =
        (ov?.[0] as { cleaning_price_override_cents: number | null } | undefined)
          ?.cleaning_price_override_cents ?? null;
    }
    const propertyPriceCents =
      cleaningType === "completa"
        ? ((propPrices as { cleaning_price_full_cents: number | null } | null)
            ?.cleaning_price_full_cents ?? null)
        : ((propPrices as { cleaning_price_normal_cents: number | null } | null)
            ?.cleaning_price_normal_cents ?? null);
    const cleaningPriceCents = overrideCents ?? propertyPriceCents;

    await upsertStatus("checkout", {
      status: "done",
      done_at: nowIso,
      concluded_at: nowIso,
      cleaning_type: cleaningType,
      cleaning_price_cents: cleaningPriceCents,
      ...(overrideCents != null ? { cleaning_price_original_cents: propertyPriceCents } : {}),
      // Completa entra PENDENTE: só soma no custo depois que o gestor
      // aprovar (cleaning-approval.functions.ts). Gravar "pending" também
      // derruba uma aprovação antiga quando a limpeza é concluída de novo
      // depois de um "voltar etapa". O gatilho do banco garante o mesmo.
      cleaning_approval_status: cleaningType === "completa" ? "pending" : null,
      cleaning_done_by: opts?.byUserId ?? null,
    });
    // A limpeza já está gravada com a sessão de quem clicou. Fechar o check-in da mesma estadia é consequência dela,
    // feita pela rotina do servidor: o `upsert` de antes era recusado ao prestador pela trava de conclusão de
    // check-in em todo card sem ficha do hóspede (ver `close-checkin-after-cleaning.server.ts`).
    {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { closeCheckinAfterCleaning } = await import("@/lib/close-checkin-after-cleaning.server");
      await closeCheckinAfterCleaning(supabaseAdmin, {
        propertyId: propertyId!,
        logId: data.logId ?? null,
        reservationId: data.reservationId ?? null,
        nowIso,
      });
    }
    await releaseWaitingCheckins();
  }

  // PUSH FORA DO CAMINHO CRÍTICO (08/12/2026): os avisos abaixo consultam o banco e falam com os provedores de push
  // (FCM/APNs/Mozilla), o que somava 1,5–4 s a cada avanço de card no 4G. A etapa já está gravada neste ponto, então
  // a resposta sai agora e os avisos seguem em segundo plano por `runInBackground` (`background.server.ts`): no
  // Worker vão para o `waitUntil` (não são cortados com a resposta); sem `waitUntil`, `src/server.ts` os aguarda
  // depois do handler; fora de requisição (scripts/testes) a promessa só resolve quando terminam. NUNCA promessa
  // solta (`void …`): no Cloudflare ela pode morrer junto com a resposta e o aviso se perde em silêncio.
  // Cada aviso tem o próprio `catch`: falha ou demora de um push nunca derruba a resposta nem os demais avisos.
  const pushes: Array<() => Promise<unknown>> = [];

  // Check-in / check-out confirmado por usuário → avisa os demais da equipe.
  const stayStepKind =
    data.from === "checkin"
      ? ("checkin" as const)
      : data.from === "stay" || data.from === "checkout"
        ? ("checkout" as const)
        : null;
  // Baixa AUTOMÁTICA por regra de horário (cron) não gera push (pedido
  // explícito, 07/11/2026): ninguém fez nada; a rodada do cron manda um
  // único aviso em massa "Aguardando Limpeza" (`notifyAutoCheckoutBatch`).
  if (stayStepKind && !opts?.skipStaffPush && opts?.origin !== "system") {
    pushes.push(async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyStaffArrivalStep } = await import("@/lib/ops-push.server");
      await notifyStaffArrivalStep(supabaseAdmin as never, {
        propertyId: propertyId!,
        kind: stayStepKind,
        stayKey: data.reservationId ?? data.logId ?? today,
        byUserId: opts?.byUserId ?? null,
        logId: data.logId ?? null,
        reservationId: data.reservationId ?? null,
      });
    });
  }

  // Notificações de limpeza.
  const refKey = data.reservationId ?? data.logId ?? today;
  const isCheckoutConfirmed =
    data.from === "stay" ||
    data.from === "checkout" ||
    (data.from === "checkin" && !!checkoutDate && today > checkoutDate);
  if (data.from === "cleaning") {
    pushes.push(async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyCleaningDone } = await import("@/lib/ops-push.server");
      await notifyCleaningDone(supabaseAdmin as never, {
        propertyId: propertyId!,
        refKey,
        byUserId: opts?.byUserId ?? null,
      });
    });
    pushes.push(async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyGuestCheckinReleased } = await import("@/lib/ops-push.server");
      await notifyGuestCheckinReleased(supabaseAdmin as never, { propertyId: propertyId! });
    });
  } else if (isCheckoutConfirmed) {
    pushes.push(async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyCleaningReady } = await import("@/lib/ops-push.server");
      await notifyCleaningReady(supabaseAdmin as never, { propertyId: propertyId!, refKey });
    });
  }

  if (pushes.length > 0) await dispatchArrivalPushes(pushes);

  return { ok: true };
}

export const advanceArrival = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => AdvanceInput.parse(i))
  .handler(async ({ data, context }) => {
    // H3-a (F1-02, 07/12/2026): "Limpeza não será realizada" é decisão de gestão, não execução: tira a estadia da
    // Fila de Limpeza sem tipo/preço. Exige a mesma autoridade de desfazer etapa (titular, membro com
    // operation_edit que vê o imóvel, ou admin SaaS membro ativo da conta). O avanço normal (check-in, check-out,
    // concluir limpeza com tipo) segue aberto a quem vê o imóvel, como antes.
    if (data.skipCleaning) {
      const { requireOperationEditForProperty, propertyOfStay } =
        await import("./operation-authz.server");
      const propertyId = await propertyOfStay(context.supabase as never, data);
      await requireOperationEditForProperty(context.supabase as never, context.userId, propertyId);
    }
    return runAdvanceArrival(context.supabase, data, {
      byUserId: context.userId,
      origin: "staff",
    });
  });

// ----- Undo a check-advance (from destination list) -----
// Reverts a card one step back in the funnel: stay → Chegadas,
// cleaning → Saídas.
const RevertInput = z
  .object({
    logId: z.string().uuid().optional(),
    reservationId: z.string().uuid().optional(),
    // "no_show" desfaz o "Não Compareceu" (ver markNoShow logo abaixo) — o
    // card volta pra Chegadas, mesmo racional de "stay"/"checkout" (undo do
    // checkin.done), só que aqui a linha nunca tinha status "done" pra
    // começo de conversa: era "no_show".
    // "skip_stay" desfaz o "Limpeza não será realizada" acionado a partir de
    // "Em Estadia": remove a linha de checkout criada pelo atalho e devolve o
    // card para a estadia em curso.
    from: z.enum(["checkout", "stay", "cleaning", "done", "no_show", "skip_stay"]),
  })
  .refine((v) => !!v.logId || !!v.reservationId, {
    message: "Informe a reserva ou o registro do hóspede.",
  });

export const parseRevertArrival = (i: unknown) => RevertInput.parse(i);
export const revertArrival = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRevertArrival)
  .handler(async ({ data, context }) => runRevertArrival(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRevertArrival = createServerOnlyFn(async (data: ReturnType<typeof parseRevertArrival>, context: ScreenContext) => {
    {
      const { requireOperationEditForProperty, propertyOfStay } = await import("./operation-authz.server");
      const pid = await propertyOfStay(context.supabase as never, data);
      await requireOperationEditForProperty(context.supabase as never, context.userId, pid);
    }
    async function findId(kind: "checkin" | "checkout"): Promise<string | undefined> {
      if (data.reservationId) {
        const { data: r } = await context.supabase
          .from("guest_arrival_status")
          .select("id")
          .eq("reservation_id", data.reservationId)
          .eq("kind", kind)
          .limit(1);
        const id = (r?.[0] as { id: string } | undefined)?.id;
        if (id) return id;
      }
      if (data.logId) {
        const { data: r } = await context.supabase
          .from("guest_arrival_status")
          .select("id")
          .eq("log_id", data.logId)
          .eq("kind", kind)
          .limit(1);
        return (r?.[0] as { id: string } | undefined)?.id;
      }
      return undefined;
    }

    if (data.from === "stay" || data.from === "checkout" || data.from === "no_show") {
      // Back to Chegadas: undo checkin.done (ou checkin.no_show).
      const id = await findId("checkin");
      if (id) {
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .update({ status: "pending", done_at: null, concluded_at: null })
          .eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        // Sem status persistido (o card foi promovido virtualmente a "Em Estadia"
        // porque a estadia já estava em andamento na importação). Grava uma
        // linha pending para que o "voltar" fique efetivo e não seja
        // sobrescrito pela auto-promoção na próxima leitura.
        let propertyId: string | null = null;
        if (data.reservationId) {
          const { data: res } = await context.supabase
            .from("property_reservations")
            .select("property_id")
            .eq("id", data.reservationId)
            .maybeSingle();
          propertyId = (res as { property_id: string } | null)?.property_id ?? null;
        }
        if (!propertyId && data.logId) {
          const { data: log } = await context.supabase
            .from("guide_access_logs")
            .select("property_id")
            .eq("id", data.logId)
            .maybeSingle();
          propertyId = (log as { property_id: string } | null)?.property_id ?? null;
        }
        if (propertyId) {
          const body: {
            property_id: string;
            kind: "checkin";
            status: "pending";
            log_id?: string;
            reservation_id?: string;
          } = { property_id: propertyId, kind: "checkin", status: "pending" };
          if (data.logId) body.log_id = data.logId;
          if (data.reservationId) body.reservation_id = data.reservationId;
          const { error } = await context.supabase.from("guest_arrival_status").upsert(body, {
            onConflict: data.reservationId ? "reservation_id,kind" : "log_id,kind",
          });
          if (error) throw new Error(error.message);
        }
      }
    } else if (data.from === "cleaning") {
      // Back to Saídas: undo checkout.done and un-conclude the checkin row
      // (which had been hidden when the checkout was marked).
      const coId = await findId("checkout");
      if (coId) {
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .update({ status: "pending", done_at: null, concluded_at: null, note: null })
          .eq("id", coId);
        if (error) throw new Error(error.message);
      }
      const ciId = await findId("checkin");
      if (ciId) {
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .update({ concluded_at: null })
          .eq("id", ciId);
        if (error) throw new Error(error.message);
      }
    } else if (data.from === "skip_stay") {
      // Desfaz o "Limpeza não será realizada" disparado de "Em Estadia": a
      // linha de checkout foi criada só pelo atalho, então some; o check-in
      // volta a ser uma estadia em curso (done, sem conclusão).
      const coId = await findId("checkout");
      if (coId) {
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .delete()
          .eq("id", coId);
        if (error) throw new Error(error.message);
      }
      const ciId = await findId("checkin");
      if (ciId) {
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .update({ status: "done", concluded_at: null })
          .eq("id", ciId);
        if (error) throw new Error(error.message);
      }
    } else if (data.from === "done") {
      // Concluído → volta para Em Limpeza: mantém o check-out como feito,
      // apenas remove a conclusão da esteira.
      for (const kind of ["checkout", "checkin"] as const) {
        const id = await findId(kind);
        if (!id) continue;
        const { error } = await context.supabase
          .from("guest_arrival_status")
          .update({ concluded_at: null })
          .eq("id", id);
        if (error) throw new Error(error.message);
      }
    }
    return { ok: true };
  });


// ----- "Não Compareceu" (no-show) -----
// Pedido explícito, 05/09/2026: um card de Check-ins pode ser marcado como
// "Não Compareceu" pelo menu "⋮". Ele sai da esteira normal (nunca mais
// aparece em Check-ins/Estadia/Checkouts/Limpeza) e passa a viver numa
// coluna própria (ver listNoShowArrivals). Importante: como isso NUNCA cria
// uma linha kind="checkout", a trava operacional de advanceArrival (que só
// enxerga checkout aberto do mesmo imóvel) não tem o que bloquear — o imóvel
// já fica liberado pro próximo check-in imediatamente, sem precisar de
// nenhuma lógica extra de "pular limpeza".
const NoShowInput = z
  .object({
    logId: z.string().uuid().optional(),
    reservationId: z.string().uuid().optional(),
  })
  .refine((v) => !!v.logId || !!v.reservationId, {
    message: "Informe a reserva ou o registro do hóspede.",
  });

export const parseMarkNoShow = (i: unknown) => NoShowInput.parse(i);
export const markNoShow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseMarkNoShow)
  .handler(async ({ data, context }) => runMarkNoShow(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runMarkNoShow = createServerOnlyFn(async (data: ReturnType<typeof parseMarkNoShow>, context: ScreenContext) => {
    let propertyId: string | null = null;
    // A ESTADIA (imóvel + data de entrada) é resolvida junto: é ela que
    // permite completar o identificador que faltar, logo abaixo.
    let checkinDate: string | null = null;
    if (data.logId) {
      const { data: log } = await context.supabase
        .from("guide_access_logs")
        .select("property_id, checkin_date")
        .eq("id", data.logId)
        .maybeSingle();
      const row = log as { property_id: string; checkin_date: string | null } | null;
      propertyId = row?.property_id ?? null;
      checkinDate = row?.checkin_date ?? null;
    }
    if (data.reservationId) {
      const { data: res } = await context.supabase
        .from("property_reservations")
        .select("property_id, checkin_date, status")
        .eq("id", data.reservationId)
        .maybeSingle();
      const row = res as {
        property_id: string;
        checkin_date: string | null;
        status: string | null;
      } | null;
      // Registro e reserva precisam ser do MESMO imóvel: senão a permissão
      // conferida para um imóvel alteraria a chegada de outro.
      if (propertyId && row?.property_id && row.property_id !== propertyId) {
        throw new Error("Registro e reserva pertencem a imóveis diferentes.");
      }
      if (data.reservationId && !row) throw new Error("Registro não encontrado.");
      // M7.1 Op F3 (parecer de 15/12): a reserva escolhida explicitamente também precisa estar viva.
      if (row && isDeadReservationStatus(row.status)) throw new Error(MSG_NO_SHOW_NOT_LIVE);
      propertyId = propertyId ?? row?.property_id ?? null;
      checkinDate = checkinDate ?? row?.checkin_date ?? null;
    }
    if (!propertyId) throw new Error("Registro não encontrado.");
    {
      const { requireOperationEditForProperty } = await import("./operation-authz.server");
      await requireOperationEditForProperty(context.supabase as never, context.userId, propertyId);
    }

    /**
     * Completa o identificador que faltou (pedido explícito, 08/09/2026: o
     * card marcado como "não compareceu" continuava espelhado na Fila de
     * Limpeza).
     *
     * O card de chegada e o de saída da MESMA estadia nem sempre carregam o
     * mesmo identificador — o casamento formulário↔reserva é mais exigente
     * do lado da chegada (ver `findLogsForReservation`). Gravando só o que o
     * card clicado tinha, o outro lado ficava sem chave em comum e escapava
     * do filtro. Aqui procuramos o par pela estadia e gravamos os DOIS, de
     * modo que qualquer consumidor — não só o quadro — reconheça o
     * não comparecimento por qualquer um dos lados.
     */
    if (checkinDate) {
      if (!data.reservationId) {
        // M7.1 Op F3: só reserva viva e só se for a única do dia (cancelada/duplicada nunca recebe o no-show).
        const { data: res } = await context.supabase
          .from("property_reservations")
          .select("id, status")
          .eq("property_id", propertyId)
          .eq("checkin_date", checkinDate)
          .in("status", [...NO_SHOW_PAIR_STATUSES])
          .limit(NO_SHOW_PAIR_PROBE);
        const found = uniqueLiveReservationId(res as never);
        if (found) data = { ...data, reservationId: found };
      }
      if (!data.logId) {
        const { data: logs } = await context.supabase
          .from("guide_access_logs")
          .select("id")
          .eq("property_id", propertyId)
          .eq("checkin_date", checkinDate)
          .order("created_at", { ascending: true })
          .limit(1);
        const found = (logs?.[0] as { id: string } | undefined)?.id;
        if (found) data = { ...data, logId: found };
      }
    }

    // Já marcado como "Não compareceu": repetir a ação dá certo, mas nunca troca quem marcou nem quando.
    // Só completa o identificador que faltava, para o card não reaparecer pelo outro lado.
    const keys = [data.logId && `log_id.eq.${data.logId}`, data.reservationId && `reservation_id.eq.${data.reservationId}`].filter(Boolean);
    const { data: marked, error: markedErr } = await context.supabase
      .from("guest_arrival_status")
      .select("id, log_id, reservation_id")
      .eq("kind", "checkin")
      .eq("status", "no_show")
      .or(keys.join(","))
      .limit(1);
    if (markedErr) throw new Error(markedErr.message);
    const already = marked?.[0];
    if (already) {
      const missing = {
        ...(!already.log_id && data.logId ? { log_id: data.logId } : {}),
        ...(!already.reservation_id && data.reservationId ? { reservation_id: data.reservationId } : {}),
      };
      if (Object.keys(missing).length) {
        const { error } = await context.supabase.from("guest_arrival_status").update(missing).eq("id", already.id);
        // 23505: o outro lado da estadia já tem a própria linha; a marca original continua valendo.
        if (error && error.code !== "23505") throw new Error(error.message);
      }
      return { ok: true };
    }

    const nowIso = new Date().toISOString();
    // IMPORTANTE: NÃO gravar done_at aqui. Vários lugares do sistema tratam
    // "done_at preenchido" como sinônimo de "check-in de verdade aconteceu"
    // (ex.: src/lib/access-pin-window.server.ts e a checagem que o próprio hóspede
    // usa no guia, em guide-access.functions.ts — ambos fazem
    // `status === "done" || !!done_at`). Se gravássemos done_at aqui, um
    // hóspede que nunca chegou passaria a aparecer como "check-in
    // confirmado" pro assistente de IA e até pro próprio guia do hóspede —
    // exatamente o oposto do que "Não Compareceu" significa. concluded_at
    // sozinho já basta pra ordenar a lista (ver listNoShowArrivals) e pra
    // tirar o card de qualquer lista "em aberto".
    const body: {
      property_id: string;
      kind: "checkin";
      log_id?: string;
      reservation_id?: string;
      status: string;
      concluded_at: string;
      manual_created_by: string;
    } = {
      property_id: propertyId,
      kind: "checkin",
      status: "no_show",
      concluded_at: nowIso,
      // Quem marcou o "Não compareceu" — o Histórico da Reserva mostra o autor.
      manual_created_by: context.userId,
    };
    if (data.logId) body.log_id = data.logId;
    if (data.reservationId) body.reservation_id = data.reservationId;

    // Mesmo racional de upsertStatus (advanceArrival, mais acima): quando os
    // DOIS identificadores coexistem, busca por QUALQUER um dos dois antes de
    // decidir insert/update — um onConflict só não é seguro nesse caso (ver
    // comentário completo lá em cima).
    if (data.logId && data.reservationId) {
      const { data: existing, error: findErr } = await context.supabase
        .from("guest_arrival_status")
        .select("id")
        .eq("kind", "checkin")
        .or(`log_id.eq.${data.logId},reservation_id.eq.${data.reservationId}`)
        .limit(1);
      if (findErr) throw new Error(findErr.message);
      const existingId = (existing?.[0] as { id: string } | undefined)?.id;
      const { error } = existingId
        ? await context.supabase.from("guest_arrival_status").update(body).eq("id", existingId)
        : await context.supabase.from("guest_arrival_status").insert(body);
      if (error) throw new Error(error.message);
    } else {
      const { error } = data.reservationId
        ? await context.supabase
            .from("guest_arrival_status")
            .upsert(body, { onConflict: "reservation_id,kind" })
        : await context.supabase
            .from("guest_arrival_status")
            .upsert(body, { onConflict: "log_id,kind" });
      if (error) throw new Error(error.message);
    }

    return { ok: true };
  });


// ----- Agenda macro de ocupação (visão de todos os imóveis) -----

/** Teto de dias do calendário de ocupação (3 anos) — só trava dado absurdo. */
const OCCUPANCY_MAX_DAYS = 1095;

type OccupancyStay = {
  /** Id da reserva (iCal/Channex): abre o histórico ao clicar na barra. Logs sem reserva não têm. */
  reservationId?: string | null;
  /** Líquido total da reserva, anfitrião + coanfitrião (`property_reservations.net_total`), e a moeda dele. */
  amount?: number | null;
  currency?: string | null;
  propertyId: string;
  checkin: string;
  checkout: string | null;
  guest: string | null;
  // Check-in já confirmado (guest_arrival_status kind="checkin" status="done")?
  // Usado só pra colorir a agenda: pendente = azul claro, confirmado = verde.
  checkinDone: boolean;
  // Mesma ideia para o checkout (guest_arrival_status kind="checkout" status="done").
  checkoutDone: boolean;
  // Bloqueio manual do ConciergeIA (fecha o anúncio e os gêmeos via API).
  blocked?: boolean;
  /** Id do bloqueio manual (`property_reservations.id`), para liberar ao tocar na barra. */
  blockId?: string | null;
  /** Anúncio (room type / listing da Channex) em que a reserva foi de fato realizada — vem do payload da reserva. */
  roomTypeId?: string | null;
  listingId?: string | null;
  /** Bloqueio que decorre de reserva ativa no anúncio gêmeo (não é manual: não pode ser liberado). */
  twinBlock?: boolean;
  /** Canal/origem da reserva para o balão do calendário ("Airbnb", "Channex", "Direta"). */
  channel?: string | null;
  /** Observação do bloqueio manual (motivo), quando houver. */
  note?: string | null;
};

export const parseGetOccupancyBoard = (i: unknown) =>
      z
        .object({
          ownerId: z.string().uuid().nullable().optional(),
          days: z.number().int().min(3).max(OCCUPANCY_MAX_DAYS).optional(),
          start: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          /** Calendário COMPLETO: da primeira reserva (passado) à última (futuro). */
          fullRange: z.boolean().optional(),
        })
        .optional()
        .parse(i) ?? {};
export const getOccupancyBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetOccupancyBoard)
  .handler(async ({ data, context }) => runGetOccupancyBoard(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetOccupancyBoard = createServerOnlyFn(async (data: ReturnType<typeof parseGetOccupancyBoard>, context: ScreenContext) => {
    let days = data.days ?? 14;
    let start = data.start ?? todayISO();
    // "Hoje" do indicador de imóveis livres: ancorado na data pedida, mesmo
    // quando o calendário (`fullRange`) começa lá atrás, na primeira reserva.
    const anchorDay = start;
    let end = addDaysISO(start, days - 1);
    const propIds = await accessiblePropertyIds(
      context.supabase as never,
      data.ownerId ?? null,
      context.userId,
    );
    if (propIds.length === 0) {
      return {
        start,
        days,
        properties: [],
        stays: [] as OccupancyStay[],
        freeToday: [] as FreeProperty[],
        twinRows: [] as Array<{
          id: string;
          name: string;
          city: string | null;
          ownerName: string | null;
          providerName: string | null;
          twinOf: string;
          twinListingId?: string;
          twinRoomTypeId?: string | null;
        }>,
      };
    }

    // CALENDÁRIO COMPLETO (pedido explícito, 15–16/10/2026: "o usuário precisa
    // ver TODO o calendário, passado também, da primeira reserva à última").
    // O intervalo vai da reserva mais antiga à última saída reservada de
    // qualquer imóvel visível — sempre incluindo hoje. O teto
    // (`OCCUPANCY_MAX_DAYS`, 3 anos) só protege contra dado corrompido.
    if (data.fullRange) {
      const bounds = async (col: "checkin_date" | "checkout_date", asc: boolean) => {
        const { data: rows } = await context.supabase
          .from("property_reservations")
          .select(col)
          .in("property_id", propIds)
          .in("source", ["airbnb", "channex", "manual"])
          .order(col, { ascending: asc })
          .limit(1);
        return (rows?.[0] as Record<string, string | null> | undefined)?.[col] ?? null;
      };
      const [first, last] = await Promise.all([bounds("checkin_date", true), bounds("checkout_date", false)]);
      const from = first && first < start ? first : start;
      const to = last && last > addDaysISO(start, days - 1) ? last : addDaysISO(start, days - 1);
      const span =
        Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      days = Math.min(OCCUPANCY_MAX_DAYS, Math.max(days, span));
      // Se estourar o teto, mantém o futuro: recua o começo, nunca corta o fim.
      start = days === span ? from : addDaysISO(to, -(days - 1));
      end = addDaysISO(start, days - 1);
    }

    const [
      { data: props },
      { data: reservations },
      { data: logs },
      { data: checkinStatuses },
      { data: checkoutStatuses },
    ] = await Promise.all([
      // A foto de capa NÃO viaja neste leitor (H5.2, Onda 1, PR 1D): a prévia do nome no calendário pede as
      // capas à consulta própria (`getPropertyCovers`), com autorização por imóvel e URL só em memória.
      context.supabase
        .from("properties")
        .select(
          "id, name, city, owner_contact_id, address, maps_url, garage_maps_url",
        )
        .in("id", propIds)
        .order("name"),
      context.supabase
        .from("property_reservations")
        .select(
          `id, property_id, checkin_date, checkout_date, guest_hint, status, raw_summary, source, guest_contacts, net_total, currency, raw_payload`,
        )
        .in("property_id", propIds)
        .in("source", ["airbnb", "channex", "manual"])
        .lte("checkin_date", end)
        .gte("checkout_date", start)
        .limit(5000),
      context.supabase
        .from("guide_access_logs")
        .select("id, property_id, checkin_date, checkout_date, guest_name, reservation_code")
        .in("property_id", propIds)
        .lte("checkin_date", end)
        .gte("checkout_date", start)
        .limit(5000),
      // Status de check-in (pendente/confirmado) — usado só pra colorir a
      // agenda (azul claro = pendente, verde = confirmado), mesma lógica do
      // Kanban.
      context.supabase
        .from("guest_arrival_status")
        .select("log_id, reservation_id, status")
        .eq("kind", "checkin")
        .in("property_id", propIds)
        .limit(5000),
      // Status de checkout (pendente/confirmado) — mesma ideia, agora também
      // usado pra colorir a agenda com os 3 estados de checkout.
      context.supabase
        .from("guest_arrival_status")
        .select("log_id, reservation_id, status")
        .eq("kind", "checkout")
        .in("property_id", propIds)
        .limit(5000),
    ]);

    const doneCheckinRes = new Set<string>();
    const doneCheckinLog = new Set<string>();
    for (const s of (checkinStatuses ?? []) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      status: string;
    }>) {
      if (s.status !== "done") continue;
      if (s.reservation_id) doneCheckinRes.add(s.reservation_id);
      if (s.log_id) doneCheckinLog.add(s.log_id);
    }

    const doneCheckoutRes = new Set<string>();
    const doneCheckoutLog = new Set<string>();
    for (const s of (checkoutStatuses ?? []) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      status: string;
    }>) {
      if (s.status !== "done") continue;
      if (s.reservation_id) doneCheckoutRes.add(s.reservation_id);
      if (s.log_id) doneCheckoutLog.add(s.log_id);
    }

    const normalizeCode = (s: string | null | undefined): string | null => {
      if (!s) return null;
      const m = String(s).match(/HM[A-Z0-9]{6,}/i);
      return m ? m[0].toUpperCase() : null;
    };

    const logRows = (
      (logs ?? []) as Array<{
        id: string;
        property_id: string;
        checkin_date: string;
        checkout_date: string | null;
        guest_name: string | null;
        reservation_code: string | null;
      }>
    ).filter((l) => (l.guest_name ?? "").trim().toLowerCase() !== "hóspede pendente");

    const stays: OccupancyStay[] = [];
    const reservationRows = (reservations ?? []) as Array<{
      id: string;
      property_id: string;
      checkin_date: string;
      checkout_date: string | null;
      guest_hint: string | null;
      status: string | null;
      raw_summary: string | null;
      source?: string | null;
      guest_contacts?: unknown;
      net_total?: number | null;
      currency?: string | null;
      raw_payload?: unknown;
    }>;
    /** Anúncio em que a reserva foi realizada (payload da Channex: rooms[0].room_type_id / meta.listing_id). */
    const originOf = (raw: unknown): { roomTypeId: string | null; listingId: string | null } => {
      const root = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
      const a = (root.attributes && typeof root.attributes === "object" ? root.attributes : root) as Record<string, any>;
      const rt = a?.rooms?.[0]?.room_type_id ?? a?.room_type_id ?? null;
      const li = a?.meta?.listing_id ?? a?.ota_listing_id ?? null;
      return { roomTypeId: rt ? String(rt) : null, listingId: li ? String(li) : null };
    };
    for (const b of reservationRows) {
      if (b.source !== "manual" || b.status !== "blocked") continue;
      stays.push({
        propertyId: b.property_id,
        checkin: b.checkin_date,
        checkout: b.checkout_date,
        guest: b.raw_summary?.trim() ? `Bloqueado: ${b.raw_summary.trim()}` : "Bloqueado",
        checkinDone: false,
        checkoutDone: false,
        blocked: true,
        blockId: b.id,
        note: b.raw_summary?.trim() || null,
      });
    }
    const { dedupeStays } = await import("@/lib/arrival-board.server");
    const realRows = dedupeStays(
      reservationRows.filter((r) => r.source !== "manual" && isRealReservation(r)),
      (id) => doneCheckinRes.has(id) || doneCheckoutRes.has(id),
    );
    reservationRows.length = 0;
    reservationRows.push(...realRows);

    const consumedLogs = new Set<(typeof logRows)[number]>();
    for (const r of reservationRows) {
      const resCode = normalizeCode(resolveReservationIdentity(r).reservationCode ?? r.guest_hint);
      // A reserva manda nas DATAS; o log só contribui com o nome do hóspede.
      const match =
        logRows.find(
          (l) =>
            l.property_id === r.property_id &&
            !!resCode &&
            normalizeCode(l.reservation_code) === resCode,
        ) ??
        logRows.find(
          (l) =>
            l.property_id === r.property_id &&
            l.checkin_date === r.checkin_date &&
            l.checkout_date === r.checkout_date,
        ) ??
        logRows.find((l) => l.property_id === r.property_id && l.checkin_date === r.checkin_date);
      if (match) consumedLogs.add(match);
      stays.push({
        reservationId: r.id,
        amount: r.net_total ?? null,
        currency: r.currency ?? null,
        ...originOf(r.raw_payload),
        channel: resolveReservationIdentity(r).channel ?? (r.source === "airbnb" ? "Airbnb" : r.source === "channex" ? "Channex" : r.source === "manual" ? "Direta" : null),
        propertyId: r.property_id,
        checkin: r.checkin_date,
        checkout: r.checkout_date,
        // Channex manda no nome (16/10/2026): o registro do guia só preenche quando a reserva não traz hóspede.
        guest:
          r.source === "channex"
            ? (resolveReservationIdentity(r).guestName ?? r.guest_hint ?? match?.guest_name ?? null)
            : (match?.guest_name ?? resolveReservationIdentity(r).guestName ?? r.guest_hint),
        checkinDone: doneCheckinRes.has(r.id) || (!!match && doneCheckinLog.has(match.id)),
        checkoutDone: doneCheckoutRes.has(r.id) || (!!match && doneCheckoutLog.has(match.id)),
      });
    }

    for (const l of logRows) {
      if (consumedLogs.has(l)) continue;
      // Ignora logs cujo período se sobrepõe a uma reserva já mapeada — a
      // reserva (iCal) é sempre a versão atual do período.
      const overlaps = reservationRows.some(
        (r) =>
          r.property_id === l.property_id &&
          r.checkin_date < (l.checkout_date ?? l.checkin_date) &&
          (r.checkout_date ?? r.checkin_date) > l.checkin_date,
      );
      if (overlaps) continue;
      stays.push({
        propertyId: l.property_id,
        checkin: l.checkin_date,
        checkout: l.checkout_date,
        guest: l.guest_name,
        checkinDone: doneCheckinLog.has(l.id),
        checkoutDone: doneCheckoutLog.has(l.id),
      });
    }

    const propsRaw = (props ?? []) as Array<{
      id: string;
      name: string | null;
      city: string | null;
      owner_contact_id?: string | null;
      address?: string | null;
      maps_url?: string | null;
      garage_maps_url?: string | null;
    }>;
    const occOwnerIds = Array.from(
      new Set(propsRaw.map((p) => p.owner_contact_id).filter((v): v is string => !!v)),
    );
    const occOwnerName = new Map<string, string>();
    // Telefone do proprietário: o ícone de mensagem da janela "Imóveis livres"
    // (09/10/2026) usa o mesmo botão padrão dos cards.
    const occOwnerPhone = new Map<string, { phone: string | null; country: string | null }>();
    if (occOwnerIds.length > 0) {
      const { data: owners } = await context.supabase
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", occOwnerIds);
      for (const o of (owners ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) occOwnerName.set(o.id, label);
        occOwnerPhone.set(o.id, { phone: o.phone ?? null, country: o.phone_country ?? null });
      }
    }

    // Prestador VINCULADO ao imóvel (filtro "Prestador" das limpezas
    // PREVISTAS — pedido explícito, 23/09/2026: diferente das realizadas,
    // que contam por quem concluiu; ver `NO_PROVIDER_LABEL`/`providerNames`
    // em `getCleaningStats`). Mesmo padrão em 2 buscas do `ownerName` acima:
    // `property_providers` (vínculo) → `service_providers` (nome).
    const { data: propProviders } = await context.supabase
      .from("property_providers")
      .select("property_id, provider_id")
      .in("property_id", propIds);
    const providerIdByProperty = new Map<string, string>();
    for (const pp of (propProviders ?? []) as Array<{ property_id: string; provider_id: string }>) {
      // Um imóvel só deveria ter 1 prestador vinculado na prática — se houver
      // mais de um, fica o primeiro encontrado (nunca sobrescreve).
      if (!providerIdByProperty.has(pp.property_id))
        providerIdByProperty.set(pp.property_id, pp.provider_id);
    }
    const occProviderIds = Array.from(new Set(providerIdByProperty.values()));
    const occProviderName = new Map<string, string>();
    if (occProviderIds.length > 0) {
      const { data: providers } = await context.supabase
        .from("service_providers")
        .select("id, name, trade_name")
        .in("id", occProviderIds);
      for (const pr of (providers ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
      }>) {
        const label = (pr.trade_name || pr.name || "").trim();
        if (label) occProviderName.set(pr.id, label);
      }
    }

    const properties = propsRaw.map((p) => {
      const providerId = providerIdByProperty.get(p.id);
      return {
        id: p.id,
        name: p.name ?? "Sem nome",
        city: p.city ?? null,
        ownerName: p.owner_contact_id ? (occOwnerName.get(p.owner_contact_id) ?? null) : null,
        ownerPhone: p.owner_contact_id ? (occOwnerPhone.get(p.owner_contact_id)?.phone ?? null) : null,
        ownerPhoneCountry: p.owner_contact_id ? (occOwnerPhone.get(p.owner_contact_id)?.country ?? null) : null,
        providerName: providerId ? (occProviderName.get(providerId) ?? null) : null,
      };
    });

    /**
     * IMÓVEIS LIVRES DO DIA ABERTO (pedido explícito, 08/09/2026):
     * "ao abrir o dia, esse indicador já precisa mostrar QUANTOS imóveis não
     * têm reserva com entrada (ou estadia) naquele dia".
     *
     * A conta é do DIA, e só do dia: um imóvel está ocupado quando alguma
     * estadia ENTRA nele naquele dia ou ATRAVESSA aquele dia. O dia da saída
     * não conta como ocupado — o imóvel fica disponível para receber alguém.
     * Se de fato entra alguém nesse mesmo dia (giro), a própria estadia nova
     * já marca o imóvel como ocupado pela primeira condição.
     *
     * O que saiu daqui, e por quê: havia um relógio de parede fixo em 11h
     * (America/Sao_Paulo) que segurava o imóvel como "ocupado" até aquela
     * hora no dia do checkout. Isso amarrava um indicador de DIA ao HORÁRIO
     * dos checkouts pendentes — abrir um dia e ver o número mudar sozinho às
     * 11h, ou ver um imóvel como ocupado depois de o hóspede já ter saído às
     * 9h. Um número por dia não pode depender de que horas são.
     */
    const occupiedOnDay = new Set(
      stays
        .filter((s) => {
          const out = s.checkout ?? s.checkin;
          // Entrada nesse dia, ou estadia em curso atravessando o dia.
          return s.checkin <= anchorDay && out > anchorDay;
        })
        .map((s) => s.propertyId),
    );
    // IMÓVEIS LIVRES COM PROPRIETÁRIO E MAPS (pedido explícito, 09/10/2026,
    // mockup C aprovado): a janela mostra só o nome do proprietário e o
    // botão do Maps em cada imóvel (regra de todo lugar que cita um anúncio).
    const rawById = new Map(propsRaw.map((r) => [r.id, r]));
    const freeToday: FreeProperty[] = properties
      .filter((p) => !occupiedOnDay.has(p.id))
      .map((p) => {
        const raw = rawById.get(p.id);
        const ownerId = raw?.owner_contact_id ?? null;
        return {
          id: p.id,
          name: p.name,
          ownerName: p.ownerName,
          ownerPhone: ownerId ? (occOwnerPhone.get(ownerId)?.phone ?? null) : null,
          ownerPhoneCountry: ownerId ? (occOwnerPhone.get(ownerId)?.country ?? null) : null,
          propertyAddress: raw?.address ?? null,
          mapsUrl: raw?.maps_url ?? null,
          garageMapsUrl: raw?.garage_maps_url ?? null,
        };
      });

    // ANÚNCIOS GÊMEOS (mesma casa, anúncios distintos — como o PriceLabs):
    // cada anúncio gêmeo ganha a própria linha no calendário, logo abaixo do
    // principal, com as mesmas estadias (os calendários são travados juntos).
    const { data: twinLinks } = await (context.supabase as any)
      .from("channex_twin_links")
      .select("property_id, twin_listing_id, twin_room_type_id, twin_title")
      .eq("status", "active")
      .in("property_id", propIds);
    const twinRows = (
      (twinLinks ?? []) as Array<{
        property_id: string;
        twin_listing_id: string;
        twin_room_type_id: string | null;
        twin_title: string | null;
      }>
    )
      .map((l) => {
        const base = properties.find((p) => p.id === l.property_id);
        if (!base) return null;
        return {
          ...base,
          id: `${l.property_id}__twin__${l.twin_listing_id}`,
          name: l.twin_title || `${base.name} (anúncio 2)`,
          twinOf: l.property_id,
          twinListingId: l.twin_listing_id,
          twinRoomTypeId: l.twin_room_type_id ?? null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => !!r);

    // Fase 52: o valor da reserva no calendário segue a mesma regra dos cards.
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(context.supabase as never, context.userId, data.ownerId ?? null);
    const { canSeeReservationMoney } = await import("@/lib/provider-boundary.server");
    if (!(await canSeeReservationMoney(context, accountId))) for (const s of stays) if (s.amount != null) s.amount = null;

    return { start, days, properties, stays, freeToday, twinRows };
  });

// ----- Concluídos: cards que já percorreram toda a esteira -----

// Igual ao ScopeInput, só que com um campo de busca a mais: por padrão a
// lista de Concluídos só traz os 200 mais recentes (evita carregar a conta
// inteira sempre que a tela abre) — só que, numa operação com muitas
// limpezas por dia, um card concluído há mais tempo simplesmente some da
// lista sem nenhum aviso, mesmo estando lá no banco. Quando `q` vem
// preenchido, soltamos esse limite (até um teto bem mais folgado) e
// filtramos por hóspede/imóvel/proprietário/código da reserva, pra sempre
// ser possível achar um card específico e usar o "Desfazer".
const ConcludedInput = z
  .object({
    ownerId: z.string().uuid().nullable().optional(),
    q: z.string().trim().max(120).optional(),
  })
  .optional();

export const parseListConcludedArrivals = (i: unknown) => ConcludedInput.parse(i);
export const listConcludedArrivals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListConcludedArrivals)
  .handler(async ({ data, context }) => runListConcludedArrivals(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListConcludedArrivals = createServerOnlyFn(async (data: ReturnType<typeof parseListConcludedArrivals>, context: ScreenContext): Promise<{ rows: ArrivalRow[] }> => {
    const propIds = await accessiblePropertyIds(
      context.supabase as never,
      data?.ownerId ?? null,
      context.userId,
    );
    if (propIds.length === 0) return { rows: [] };

    const searching = !!data?.q && data.q.trim().length > 0;

    const { data: statuses } = await context.supabase
      .from("guest_arrival_status")
      .select(
        "log_id, reservation_id, property_id, note, arrival_time_override, done_at, concluded_at",
      )
      .in("property_id", propIds)
      .eq("kind", "checkout")
      .not("concluded_at", "is", null)
      .order("concluded_at", { ascending: false })
      .limit(searching ? 3000 : 200);

    const rowsIn = (statuses ?? []) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      property_id: string;
      note: string | null;
      arrival_time_override: string | null;
      done_at: string | null;
      concluded_at: string | null;
    }>;
    if (rowsIn.length === 0) return { rows: [] };

    const logIds = rowsIn.map((r) => r.log_id).filter((v): v is string => !!v);
    const resIds = rowsIn.map((r) => r.reservation_id).filter((v): v is string => !!v);

    const [{ data: props }, logsRes, resRes] = await Promise.all([
      context.supabase
        .from("properties")
        .select("id, name, address, owner_contact_id, maps_url, garage_maps_url, lat, lng")
        .in("id", propIds),
      logIds.length
        ? context.supabase
            .from("guide_access_logs")
            .select(
              "id, property_id, guest_name, guest_phone, guest_phone_country, guest_arrival_time, checkin_date, checkout_date, reservation_code, created_at",
            )
            .in("id", logIds)
        : Promise.resolve({ data: [] as never[] }),
      resIds.length
        ? context.supabase
            .from("property_reservations")
            .select(`id, property_id, checkin_date, checkout_date, guest_hint, created_at, ${RESERVATION_IDENTITY_COLUMNS}`)
            .in("id", resIds)
        : Promise.resolve({ data: [] as never[] }),
    ]);

    const propArr = (props ?? []) as Array<{
      id: string;
      name: string | null;
      address: string | null;
      owner_contact_id: string | null;
      maps_url: string | null;
      garage_maps_url: string | null;
      lat: number | null;
      lng: number | null;
    }>;
    const ownerIds = Array.from(
      new Set(propArr.map((p) => p.owner_contact_id).filter((v): v is string => !!v)),
    );
    const ownerNameById = new Map<string, string>();
    const ownerPhoneById = new Map<string, { phone: string | null; country: string | null }>();
    if (ownerIds.length > 0) {
      const { data: owners } = await context.supabase
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", ownerIds);
      for (const o of (owners ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerNameById.set(o.id, label);
        ownerPhoneById.set(o.id, { phone: o.phone ?? null, country: o.phone_country ?? null });
      }
    }
    const propById = new Map(propArr.map((p) => [p.id, p]));
    const logById = new Map(
      ((logsRes.data ?? []) as Array<Record<string, unknown>>).map((l) => [l["id"] as string, l]),
    );
    const resById = new Map(
      ((resRes.data ?? []) as Array<Record<string, unknown>>).map((r) => [r["id"] as string, r]),
    );

    const out: ArrivalRow[] = [];
    const seen = new Set<string>();
    for (const s of rowsIn) {
      const log = s.log_id ? logById.get(s.log_id) : undefined;
      const res = s.reservation_id ? resById.get(s.reservation_id) : undefined;
      if (!log && !res) continue;
      const p = propById.get(s.property_id);
      const checkin = (log?.["checkin_date"] as string) ?? (res?.["checkin_date"] as string) ?? "";
      const checkout =
        (log?.["checkout_date"] as string) ?? (res?.["checkout_date"] as string) ?? null;
      const key = `${s.property_id}|${checkin}|${checkout ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        logId: (log?.["id"] as string) ?? `ical:${s.reservation_id}`,
        reservationId: s.reservation_id,
        mutedUntil: null,
        propertyId: s.property_id,
        propertyName: p?.name ?? null,
        ownerName: p?.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
        ownerPhone: p?.owner_contact_id
          ? (ownerPhoneById.get(p.owner_contact_id)?.phone ?? null)
          : null,
        ownerPhoneCountry: p?.owner_contact_id
          ? (ownerPhoneById.get(p.owner_contact_id)?.country ?? null)
          : null,
        propertyAddress: p?.address ?? null,
        mapsUrl: p?.maps_url ?? null,
        garageMapsUrl: p?.garage_maps_url ?? null,
        lat: p?.lat ?? null,
        lng: p?.lng ?? null,
        hasPasswords: false,
        openedCheckin: true,
        openedGuide: true,
        readInstructions: true,
        viewedPasswords: true,
        guestName:
          (log?.["guest_name"] as string) ?? resolveReservationIdentity((res ?? {}) as never).guestName ?? "Reserva Airbnb",
        guestPhone: (log?.["guest_phone"] as string) ?? resolveReservationIdentity((res ?? {}) as never).guestPhone,
        guestPhoneCountry: (log?.["guest_phone_country"] as string) ?? null,
        guestArrivalTime: (log?.["guest_arrival_time"] as string) ?? null,
        standardTime: null,
        standardTimeMax: null,
        // Concluídos/Não compareceu não exibem janela — os horários padrão do
        // imóvel não são consultados aqui.
        propertyCheckinTime: null,
        propertyCheckoutTime: null,
        cleaningPriceNormalCents: null,
        cleaningPriceFullCents: null,
        date: checkout ?? checkin,
        guestCheckin: checkin,
        guestCheckout: checkout,
        reservationCode:
          resolveReservationIdentity((res ?? {}) as never).reservationCode ?? (log?.["reservation_code"] as string) ?? null,
        createdAt:
          (log?.["created_at"] as string) ??
          (res?.["created_at"] as string) ??
          new Date().toISOString(),
        status: "done",
        note: s.note,
        arrivalTimeOverride: s.arrival_time_override,
        arrivalDateOverride: null,
        doneAt: s.done_at,
        pendingFill: false,
        ical: { hasIcal: !!res, matched: !!res, icalCheckin: null, icalCheckout: null },
        additionalGuests: [],
        concludedAt: s.concluded_at,
      });
    }

    // Limpezas manuais finalizadas também entram em "Concluídos" (21/10/2026).
    {
      const { buildManualCleaningRows } = await import("@/lib/manual-cleaning.server");
      const manual = await buildManualCleaningRows(context.supabase, propIds, todayISO(), {
        concluded: true,
      });
      if (manual.length > 0) {
        out.push(...manual);
        out.sort((a, b) => (b.concludedAt ?? "").localeCompare(a.concludedAt ?? ""));
      }
    }

    if (!searching) return { rows: await stripArrivalFinancials(context, data?.ownerId, out) };

    // Busca (sem acento, sem caixa) por hóspede, imóvel, proprietário ou
    // código da reserva — só entra em ação quando `q` vem preenchido, então
    // não muda em nada o comportamento padrão da tela.
    const { normalize } = await import("@/lib/clicksign.server");
    const term = normalize(data!.q);
    const filtered = out.filter((r) =>
      [r.guestName, r.propertyName, r.ownerName, r.reservationCode].some(
        (v) => v && normalize(v).includes(term),
      ),
    );
    return { rows: await stripArrivalFinancials(context, data?.ownerId, filtered) };
  });

// ----- Não Compareceu: cards marcados como no-show (coluna própria, depois
// de "Concluídos") -----
// Espelha listConcludedArrivals quase linha por linha (mesmo racional: busca
// por padrão só os 200 mais recentes, solta o limite quando `q` vem
// preenchido) — só troca o filtro (kind="checkin" + status="no_show") e a
// ordenação (concluded_at, o timestamp gravado por markNoShow — NUNCA
// done_at: ver comentário em markNoShow sobre por que done_at fica de fora).
export const parseListNoShowArrivals = (i: unknown) => ConcludedInput.parse(i);
export const listNoShowArrivals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListNoShowArrivals)
  .handler(async ({ data, context }) => runListNoShowArrivals(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListNoShowArrivals = createServerOnlyFn(async (data: ReturnType<typeof parseListNoShowArrivals>, context: ScreenContext): Promise<{ rows: ArrivalRow[] }> => {
    const propIds = await accessiblePropertyIds(
      context.supabase as never,
      data?.ownerId ?? null,
      context.userId,
    );
    if (propIds.length === 0) return { rows: [] };

    const searching = !!data?.q && data.q.trim().length > 0;

    const { data: statuses } = await context.supabase
      .from("guest_arrival_status")
      .select("log_id, reservation_id, property_id, note, arrival_time_override, concluded_at")
      .in("property_id", propIds)
      .eq("kind", "checkin")
      .eq("status", "no_show")
      .order("concluded_at", { ascending: false })
      .limit(searching ? 3000 : 200);

    const rowsIn = (statuses ?? []) as Array<{
      log_id: string | null;
      reservation_id: string | null;
      property_id: string;
      note: string | null;
      arrival_time_override: string | null;
      concluded_at: string | null;
    }>;
    if (rowsIn.length === 0) return { rows: [] };

    const logIds = rowsIn.map((r) => r.log_id).filter((v): v is string => !!v);
    const resIds = rowsIn.map((r) => r.reservation_id).filter((v): v is string => !!v);

    const [{ data: props }, logsRes, resRes] = await Promise.all([
      context.supabase
        .from("properties")
        .select("id, name, address, owner_contact_id, maps_url, garage_maps_url, lat, lng")
        .in("id", propIds),
      logIds.length
        ? context.supabase
            .from("guide_access_logs")
            .select(
              "id, property_id, guest_name, guest_phone, guest_phone_country, guest_arrival_time, checkin_date, checkout_date, reservation_code, created_at",
            )
            .in("id", logIds)
        : Promise.resolve({ data: [] as never[] }),
      resIds.length
        ? context.supabase
            .from("property_reservations")
            .select(`id, property_id, checkin_date, checkout_date, guest_hint, created_at, ${RESERVATION_IDENTITY_COLUMNS}`)
            .in("id", resIds)
        : Promise.resolve({ data: [] as never[] }),
    ]);

    const propArr = (props ?? []) as Array<{
      id: string;
      name: string | null;
      address: string | null;
      owner_contact_id: string | null;
      maps_url: string | null;
      garage_maps_url: string | null;
      lat: number | null;
      lng: number | null;
    }>;
    const ownerIds = Array.from(
      new Set(propArr.map((p) => p.owner_contact_id).filter((v): v is string => !!v)),
    );
    const ownerNameById = new Map<string, string>();
    const ownerPhoneById = new Map<string, { phone: string | null; country: string | null }>();
    if (ownerIds.length > 0) {
      const { data: owners } = await context.supabase
        .from("property_owners")
        .select("id, name, trade_name, phone, phone_country")
        .in("id", ownerIds);
      for (const o of (owners ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerNameById.set(o.id, label);
        ownerPhoneById.set(o.id, { phone: o.phone ?? null, country: o.phone_country ?? null });
      }
    }
    const propById = new Map(propArr.map((p) => [p.id, p]));
    const logById = new Map(
      ((logsRes.data ?? []) as Array<Record<string, unknown>>).map((l) => [l["id"] as string, l]),
    );
    const resById = new Map(
      ((resRes.data ?? []) as Array<Record<string, unknown>>).map((r) => [r["id"] as string, r]),
    );

    const out: ArrivalRow[] = [];
    const seen = new Set<string>();
    for (const s of rowsIn) {
      const log = s.log_id ? logById.get(s.log_id) : undefined;
      const res = s.reservation_id ? resById.get(s.reservation_id) : undefined;
      if (!log && !res) continue;
      const p = propById.get(s.property_id);
      const checkin = (log?.["checkin_date"] as string) ?? (res?.["checkin_date"] as string) ?? "";
      const checkout =
        (log?.["checkout_date"] as string) ?? (res?.["checkout_date"] as string) ?? null;
      const key = `${s.property_id}|${checkin}|${checkout ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        logId: (log?.["id"] as string) ?? `ical:${s.reservation_id}`,
        reservationId: s.reservation_id,
        mutedUntil: null,
        propertyId: s.property_id,
        propertyName: p?.name ?? null,
        ownerName: p?.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
        ownerPhone: p?.owner_contact_id
          ? (ownerPhoneById.get(p.owner_contact_id)?.phone ?? null)
          : null,
        ownerPhoneCountry: p?.owner_contact_id
          ? (ownerPhoneById.get(p.owner_contact_id)?.country ?? null)
          : null,
        propertyAddress: p?.address ?? null,
        mapsUrl: p?.maps_url ?? null,
        garageMapsUrl: p?.garage_maps_url ?? null,
        lat: p?.lat ?? null,
        lng: p?.lng ?? null,
        hasPasswords: false,
        openedCheckin: true,
        openedGuide: true,
        readInstructions: true,
        viewedPasswords: true,
        guestName:
          (log?.["guest_name"] as string) ?? resolveReservationIdentity((res ?? {}) as never).guestName ?? "Reserva Airbnb",
        guestPhone: (log?.["guest_phone"] as string) ?? resolveReservationIdentity((res ?? {}) as never).guestPhone,
        guestPhoneCountry: (log?.["guest_phone_country"] as string) ?? null,
        guestArrivalTime: (log?.["guest_arrival_time"] as string) ?? null,
        standardTime: null,
        standardTimeMax: null,
        // Concluídos/Não compareceu não exibem janela — os horários padrão do
        // imóvel não são consultados aqui.
        propertyCheckinTime: null,
        propertyCheckoutTime: null,
        cleaningPriceNormalCents: null,
        cleaningPriceFullCents: null,
        date: checkin,
        guestCheckin: checkin,
        guestCheckout: checkout,
        reservationCode:
          resolveReservationIdentity((res ?? {}) as never).reservationCode ?? (log?.["reservation_code"] as string) ?? null,
        createdAt:
          (log?.["created_at"] as string) ??
          (res?.["created_at"] as string) ??
          new Date().toISOString(),
        // Não existe um status "no_show" no tipo ArrivalRow (de propósito —
        // ver comentário no topo deste bloco): igual a "Concluídos", esta
        // lista já é dedicada e não compete com os filtros "pending" das
        // outras colunas, então "done" aqui só serve pra a UI (ArrivalCard)
        // tratar o card como um card "fechado" (mostra o selo, esconde o
        // botão de ação) — o valor real gravado no banco é "no_show".
        status: "done",
        note: s.note,
        arrivalTimeOverride: s.arrival_time_override,
        arrivalDateOverride: null,
        // doneAt fica null de propósito: o check-in nunca aconteceu de
        // verdade (ver comentário em markNoShow) — concludedAt é o único
        // timestamp real gravado por essa marcação.
        doneAt: null,
        pendingFill: false,
        ical: { hasIcal: !!res, matched: !!res, icalCheckin: null, icalCheckout: null },
        additionalGuests: [],
        concludedAt: s.concluded_at,
      });
    }

    if (!searching) return { rows: await stripArrivalFinancials(context, data?.ownerId, out) };

    const { normalize } = await import("@/lib/clicksign.server");
    const term = normalize(data!.q);
    const filtered = out.filter((r) =>
      [r.guestName, r.propertyName, r.ownerName, r.reservationCode].some(
        (v) => v && normalize(v).includes(term),
      ),
    );
    return { rows: await stripArrivalFinancials(context, data?.ownerId, filtered) };
  });
