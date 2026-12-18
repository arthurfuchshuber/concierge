/**
 * TELA "ATIVIDADE DA EQUIPE" E ENTRADA/SAÍDA (Fase 51, 18/12/2026).
 *
 * - `listAccountActivitiesFn`: linha do tempo da conta (mais recente primeiro), com filtros e busca.
 * - `getAccountActivitiesSummaryFn`: métricas do período por pessoa (dias ativos, total, áreas, último acesso e
 *   participação na equipe humana; IA e automação ficam fora do denominador).
 * - `recordSessionActivityFn`: registra a entrada (uma vez por sessão de login) e a saída do sistema.
 *
 * Quem vê: o titular da conta, um co-titular (papel "Titular" na equipe) ou o administrador da plataforma. Não
 * existe hoje uma permissão "ver equipe" para membros; criar uma é decisão do titular (pede valor novo no banco).
 * A leitura usa o cliente de serviço SÓ depois dessa conferência, sempre filtrando pela conta no código.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACTIVITY_AREAS, summarizeActivities, type ActivityMetricRow } from "./activity-log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any };

const UuidOpt = z.string().uuid().optional().nullable();
const IsoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ListInput = z.object({
  accountOwnerId: UuidOpt,
  userId: UuidOpt,
  area: z.enum(ACTIVITY_AREAS).optional().nullable(),
  propertyId: UuidOpt,
  from: IsoDay,
  to: IsoDay,
  search: z.string().trim().max(120).optional().nullable(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).max(100_000).default(0),
});

const SummaryInput = z.object({
  accountOwnerId: UuidOpt,
  userId: UuidOpt,
  area: z.enum(ACTIVITY_AREAS).optional().nullable(),
  propertyId: UuidOpt,
  from: IsoDay,
  to: IsoDay,
});

export const parseListAccountActivities = (i: unknown) => ListInput.parse(i);
export const parseAccountActivitiesSummary = (i: unknown) => SummaryInput.parse(i);

/** Colunas que a tela e a API mostram (sem IP e sem navegador). */
export const ACTIVITY_PUBLIC_COLUMNS =
  "id, created_at, user_id, user_name, user_email, event_type, area, action, property_id, entity_type, entity_id, summary, diff, origin";

const MAX_SUMMARY_ROWS = 20_000;
const PAGE = 1000;

/** Início e fim do período em Brasília (dias inteiros, `to` inclusivo). */
export function periodBounds(from: string, to: string): { startIso: string; endIso: string } {
  const startIso = new Date(`${from}T00:00:00-03:00`).toISOString();
  const end = new Date(`${to}T00:00:00-03:00`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { startIso, endIso: end.toISOString() };
}

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

/**
 * Conta que a pessoa pode auditar. Titular, co-titular (`account_members.role = 'owner'`, ativo) ou administrador
 * da plataforma. Qualquer outro caso: recusa com frase simples.
 */
export async function resolveActivityViewerAccount(
  supabase: Db,
  userId: string,
  requested: string | null | undefined,
): Promise<string> {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountId = await resolveAuthorizedAccountOwnerId(supabase as never, userId, requested ?? null);
  if (accountId === userId) return accountId;
  const db = await admin();
  const [{ data: member }, { data: isAdmin }] = await Promise.all([
    db
      .from("account_members")
      .select("role")
      .eq("owner_id", accountId)
      .eq("member_user_id", userId)
      .eq("status", "active")
      .maybeSingle(),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
  ]);
  if ((member as { role?: string } | null)?.role === "owner" || isAdmin === true) return accountId;
  throw new Error("Só o titular da conta pode ver a atividade da equipe.");
}

/** Texto da busca sem caracteres que mudam o filtro do banco. */
export function safeSearchTerm(raw: string | null | undefined): string | null {
  const s = String(raw ?? "")
    .replace(/[%_,()*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.length >= 2 ? s.slice(0, 80) : null;
}

type Filters = {
  accountOwnerId: string;
  userId?: string | null;
  area?: string | null;
  propertyId?: string | null;
  propertyIds?: string[] | null;
  startIso: string;
  endIso: string;
  search?: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyActivityFilters(q: any, f: Filters): any {
  let query = q.eq("account_owner_id", f.accountOwnerId).gte("created_at", f.startIso).lt("created_at", f.endIso);
  if (f.userId) query = query.eq("user_id", f.userId);
  if (f.area) query = query.eq("area", f.area);
  if (f.propertyId) query = query.eq("property_id", f.propertyId);
  if (f.propertyIds) query = query.in("property_id", f.propertyIds.length ? f.propertyIds : ["00000000-0000-0000-0000-000000000000"]);
  const term = safeSearchTerm(f.search);
  if (term) query = query.or(`summary.ilike.%${term}%,entity_type.ilike.%${term}%,entity_id.ilike.%${term}%,user_name.ilike.%${term}%`);
  return query;
}

export async function readActivityMetricRows(db: Db, f: Filters, cap = MAX_SUMMARY_ROWS): Promise<{ rows: ActivityMetricRow[]; truncated: boolean }> {
  const rows: ActivityMetricRow[] = [];
  for (let page = 0; page * PAGE < cap; page += 1) {
    const { data, error } = await applyActivityFilters(
      db.from("account_user_activities").select("user_id, user_name, user_email, created_at, area, action, summary, origin"),
      f,
    )
      .order("created_at", { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error("Não foi possível ler a atividade agora. Tente de novo em instantes.");
    const chunk = (data ?? []) as ActivityMetricRow[];
    rows.push(...chunk);
    if (chunk.length < PAGE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

export const listAccountActivitiesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListAccountActivities)
  .handler(async ({ data, context }) => {
    const accountId = await resolveActivityViewerAccount(context.supabase as unknown as Db, context.userId, data.accountOwnerId);
    const db = await admin();
    const { startIso, endIso } = periodBounds(data.from, data.to);
    const { data: rows, error, count } = await applyActivityFilters(
      db.from("account_user_activities").select(ACTIVITY_PUBLIC_COLUMNS, { count: "exact" }),
      { accountOwnerId: accountId, userId: data.userId, area: data.area, propertyId: data.propertyId, startIso, endIso, search: data.search },
    )
      .order("created_at", { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    if (error) throw new Error("Não foi possível ler a atividade agora. Tente de novo em instantes.");
    const list = (rows ?? []) as Array<{ property_id: string | null }>;
    const propIds = Array.from(new Set(list.map((r) => r.property_id).filter((v): v is string => !!v)));
    const names: Record<string, string> = {};
    if (propIds.length) {
      const { data: props } = await db.from("properties").select("id, name").eq("owner_id", accountId).in("id", propIds);
      for (const p of (props ?? []) as Array<{ id: string; name: string | null }>) names[p.id] = p.name ?? "";
    }
    return {
      accountOwnerId: accountId,
      total: count ?? list.length,
      items: list.map((r) => ({ ...r, property_name: r.property_id ? (names[r.property_id] ?? null) : null })),
    };
  });

export const getAccountActivitiesSummaryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAccountActivitiesSummary)
  .handler(async ({ data, context }) => {
    const accountId = await resolveActivityViewerAccount(context.supabase as unknown as Db, context.userId, data.accountOwnerId);
    const db = await admin();
    const { startIso, endIso } = periodBounds(data.from, data.to);
    // O denominador da participação é SEMPRE a equipe inteira no período (o filtro de pessoa só escolhe quem
    // aparece). Área e imóvel recortam os dois lados igualmente.
    const { rows, truncated } = await readActivityMetricRows(db, {
      accountOwnerId: accountId,
      area: data.area,
      propertyId: data.propertyId,
      startIso,
      endIso,
    });
    const summary = summarizeActivities(rows);
    const users = data.userId ? summary.users.filter((u) => u.user_id === data.userId) : summary.users;
    return { accountOwnerId: accountId, from: data.from, to: data.to, truncated, ...summary, users };
  });

/** Pessoas da conta (seletor de operador: titular e equipe ativa) e imóveis ativos (seletor de imóvel). */
export const listActivityOperatorsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ accountOwnerId: UuidOpt }).parse(i))
  .handler(async ({ data, context }) => {
    const accountId = await resolveActivityViewerAccount(context.supabase as unknown as Db, context.userId, data.accountOwnerId);
    const db = await admin();
    const { data: members } = await db.from("account_members").select("member_user_id").eq("owner_id", accountId).eq("status", "active");
    const ids = Array.from(new Set([accountId, ...((members ?? []) as Array<{ member_user_id: string }>).map((m) => m.member_user_id)]));
    const { data: profiles } = await db.from("profiles").select("id, full_name").in("id", ids);
    const nameOf = new Map(((profiles ?? []) as Array<{ id: string; full_name: string | null }>).map((p) => [p.id, (p.full_name ?? "").trim()]));
    const { actorIdentity } = await import("./activity-log.server");
    const out: Array<{ id: string; name: string; email: string | null; owner: boolean }> = [];
    for (const id of ids) {
      const who = await actorIdentity(db as never, id, { name: nameOf.get(id) || null });
      out.push({ id, name: who.name || who.email || "Pessoa da equipe", email: who.email, owner: id === accountId });
    }
    out.sort((a, b) => Number(b.owner) - Number(a.owner) || a.name.localeCompare(b.name, "pt-BR"));
    const { data: props } = await db.from("properties").select("id, name").eq("owner_id", accountId).is("archived_at", null).order("name");
    const properties = ((props ?? []) as Array<{ id: string; name: string | null }>).map((p) => ({ id: p.id, name: p.name || "Imóvel sem nome" }));
    return { accountOwnerId: accountId, operators: out, properties };
  });

const SessionInput = z.object({ event: z.enum(["login", "logout"]) });

/**
 * Entrada e saída. A entrada é registrada UMA vez por sessão de login (`session_id` do token), mesmo que o
 * navegador avise "SIGNED_IN" várias vezes; vai para cada conta da pessoa (a própria, se tiver imóveis, e as
 * equipes em que está ativa). Nunca falha para a tela.
 */
export const recordSessionActivityFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SessionInput.parse(i))
  .handler(async ({ data, context }) => {
    try {
      const claims = (context.claims ?? {}) as Record<string, unknown>;
      const sessionId = typeof claims["session_id"] === "string" ? (claims["session_id"] as string) : null;
      const email = typeof claims["email"] === "string" ? (claims["email"] as string) : null;
      const db = await admin();
      if (data.event === "login" && sessionId) {
        const { data: seen } = await db
          .from("account_user_activities")
          .select("id")
          .eq("user_id", context.userId)
          .eq("event_type", "login")
          .eq("entity_id", sessionId)
          .limit(1);
        if ((seen ?? []).length > 0) return { ok: true, recorded: 0 };
      }
      const [{ data: own }, { data: memberships }] = await Promise.all([
        db.from("properties").select("id").eq("owner_id", context.userId).limit(1),
        db.from("account_members").select("owner_id").eq("member_user_id", context.userId).eq("status", "active"),
      ]);
      const accounts = new Set<string>(((memberships ?? []) as Array<{ owner_id: string }>).map((m) => m.owner_id));
      if ((own ?? []).length > 0 || accounts.size === 0) accounts.add(context.userId);
      const { getRequestHeader, getRequestIP } = await import("@tanstack/react-start/server");
      let ip: string | null = null;
      try {
        ip = getRequestIP({ xForwardedFor: true }) ?? null;
      } catch {
        ip = null;
      }
      const origin = getRequestHeader("x-concierge-origin") === "pwa" ? "pwa" : "web";
      const userAgent = getRequestHeader("user-agent") ?? null;
      const { recordUserActivity } = await import("./activity-log.server");
      let recorded = 0;
      for (const accountOwnerId of accounts) {
        const ok = await recordUserActivity(
          {
            accountOwnerId,
            userId: context.userId,
            userEmail: email,
            eventType: data.event,
            area: "auth",
            action: data.event === "login" ? "entrou_no_sistema" : "saiu_do_sistema",
            entityType: "auth_session",
            entityId: sessionId,
            summary: data.event === "login" ? "Entrou no sistema" : "Saiu do sistema",
            origin,
            ip,
            userAgent,
          },
          db as never,
        );
        if (ok) recorded += 1;
      }
      return { ok: true, recorded };
    } catch (e) {
      /* silent — entering or leaving the system must never fail because of the activity log */
      console.warn("[activity-log] falha ao registrar entrada/saída", e instanceof Error ? e.message.slice(0, 120) : "erro");
      return { ok: false, recorded: 0 };
    }
  });
