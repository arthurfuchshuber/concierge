// Server functions de Tarefas/Pendências — botão "PENDÊNCIAS" do Kanban
// (agrupado por proprietário/imóvel/imóvel+hóspede) e checklist do card de
// Limpeza. Mesmos padrões já usados em dashboard.functions.ts:
// createServerFn + requireSupabaseAuth + zod, com o cliente Supabase
// "solto" (AnyClient) pras tabelas que ainda não estão no types.ts gerado —
// igual arrival-board.server.ts já faz.
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { defaultShowInCleaning } from "@/lib/tasks-types";
import type {
  TaskCategory,
  TaskCompletion,
  TaskLinkOwner,
  TaskLinkProperty,
  TaskLinkProvider,
  TaskParty,
  TaskPriority,
  TaskRow,
  TaskStatus,
} from "@/lib/tasks-types";

type AnyClient = { from: (t: string) => any };

function todayISO(): string {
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

/**
 * ESCOPO MULTI-TENANT (Fase 47, 13/12/2026): antes de qualquer escrita, as tarefas (e os vínculos de uma tarefa
 * nova) são conferidas contra a conta autorizada, em código, além do RLS. UUID de outro anfitrião ⇒
 * "Acesso negado: recurso não pertence à sua conta." e nada é gravado.
 */
async function tenantScope(context: { supabase: unknown; userId: string }) {
  const mod = await import("@/lib/tenant-scope.server");
  return { mod, deps: await mod.tenantScopeFromContext(context) };
}

const ScopeInput = z.object({ ownerId: z.string().uuid().nullable().optional() }).optional();

// ----- Opções pra vincular uma pendência (imóveis + proprietários) -----

export const parseListTaskLinkOptions = (i: unknown) => ScopeInput.parse(i) ?? {};
export const listTaskLinkOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListTaskLinkOptions)
  .handler(async ({ data, context }) => runListTaskLinkOptions(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListTaskLinkOptions = createServerOnlyFn(async (data: ReturnType<typeof parseListTaskLinkOptions>, context: ScreenContext): Promise<{
      properties: TaskLinkProperty[];
      owners: TaskLinkOwner[];
      providers: TaskLinkProvider[];
      /** Nome da empresa (anfitrião) cadastrada na conta — aparece no lugar
       * de "Anfitrião" nas janelas de despesa (23/10/2026). */
      companyName: string | null;
    }> => {
      const { accessiblePropertyIds } = await import("@/lib/dashboard.functions");
      const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
      const db = context.supabase as unknown as AnyClient;

      const [propIds, accountOwnerId] = await Promise.all([
        accessiblePropertyIds(context.supabase as never, data.ownerId ?? null, context.userId),
        resolveAuthorizedAccountOwnerId(
          context.supabase as never,
          context.userId,
          data.ownerId ?? null,
        ),
      ]);

      const [{ data: props }, { data: ownerRows }, { data: providerRows }, { data: companyRow }] =
        await Promise.all([
        propIds.length > 0
          ? db
              .from("properties")
              .select("id, name, owner_contact_id")
              .in("id", propIds)
              .order("name")
          : Promise.resolve({ data: [] }),
        db
          .from("property_owners")
          .select("id, name, trade_name")
          .eq("account_owner_id", accountOwnerId)
          .neq("status", "canceled")
          .order("name"),
        // Prestadores ativos — alimentam "quem resolveu" ao concluir uma
        // pendência. Vêm junto nesta mesma função (em vez de uma busca à
        // parte) porque a tela de Pendências já consome ela.
        db
          .from("service_providers")
          .select("id, name, trade_name, category, categories, city, status")
          .eq("account_owner_id", accountOwnerId)
          .eq("status", "active")
          .order("name"),
          // Nome fantasia da empresa da conta (o "Anfitrião Sigma" das telas).
          db.from("profiles").select("trade_name").eq("id", accountOwnerId).maybeSingle(),
      ]);

      const ownerNameById = new Map<string, string>();
      for (const o of (ownerRows ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerNameById.set(o.id, label);
      }

      const properties: TaskLinkProperty[] = (
        (props ?? []) as Array<{
          id: string;
          name: string | null;
          owner_contact_id: string | null;
        }>
      ).map((p) => ({
        id: p.id,
        name: p.name ?? "Sem nome",
        ownerContactId: p.owner_contact_id,
        ownerName: p.owner_contact_id ? (ownerNameById.get(p.owner_contact_id) ?? null) : null,
      }));

      const owners: TaskLinkOwner[] = Array.from(ownerNameById.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

      const providers: TaskLinkProvider[] = (
        (providerRows ?? []) as Array<{
          id: string;
          name: string | null;
          trade_name: string | null;
          category: string | null;
          categories: string[] | null;
          city: string | null;
        }>
      )
        .map((p) => ({
          id: p.id,
          name: (p.trade_name || p.name || "").trim() || "Sem nome",
          city: (p.city ?? "").trim() || null,
          // `categories` (lista) é o campo atual; `category` (texto) é o
          // legado de quando havia só uma — vale como reserva.
          categories: (p.categories ?? (p.category ? [p.category] : [])).filter(Boolean),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

      const companyName =
        ((companyRow as { trade_name: string | null } | null)?.trade_name ?? "").trim() || null;

      return { properties, owners, providers, companyName };
    });


// ----- Listagem (dialog "PENDÊNCIAS" + checklist da Limpeza) -----

const ListTasksInput = z
  .object({
    ownerId: z.string().uuid().nullable().optional(),
    /** true = só as marcadas "aparece na limpeza" (usado pelo checklist do
     * card de Limpeza); omitido = todas (usado pelo dialog "PENDÊNCIAS"). */
    onlyCleaning: z.boolean().optional(),
  })
  .optional();

export const parseListTasks = (i: unknown) => ListTasksInput.parse(i) ?? {};
export const listTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListTasks)
  .handler(async ({ data, context }) => runListTasks(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListTasks = createServerOnlyFn(async (data: ReturnType<typeof parseListTasks>, context: ScreenContext): Promise<{ tasks: TaskRow[]; completions: TaskCompletion[]; viewerIsProvider: boolean }> => {
      const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
      const accountOwnerId = await resolveAuthorizedAccountOwnerId(
        context.supabase as never,
        context.userId,
        data.ownerId ?? null,
      );
      const db = context.supabase as unknown as AnyClient;
      // O checklist da limpeza lê pendências ligadas ao checkout: religa as avulsas antes (agenda mudou).
      if (data.onlyCleaning) {
        const { relinkAutoCheckout } = await import("@/lib/recurrences.functions");
        await relinkAutoCheckout(db);
      }

      let query = db
        .from("tasks")
        .select(
          "id, title, description, category, priority, due_date, show_in_cleaning, status, completed_at, created_at, property_id, owner_contact_id, log_id, reservation_id, amount_spent_cents, recurrence_days, resolved_by_provider_id, resolution_note, amount_due_cents, resolution_received, cost_payer, cost_payer_id, paid_by, paid_by_id, amount_paid_cents, difference_cents, difference_to, difference_to_id, recurrence_id, provider_report_status, provider_report_amount_cents, provider_report_note, provider_report_by_name, provider_report_at",
        )
        .eq("account_owner_id", accountOwnerId)
        .in("status", ["pending", "done"])
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false });
      if (data.onlyCleaning) query = query.eq("show_in_cleaning", true);

      const { retryDbResult, safeDbError } = await import("@/lib/db-errors.server");
      const { data: rows, error } = await retryDbResult<{ data: unknown[] | null; error: { code?: string; message?: string } | null }>(() => query);
      if (error) throw safeDbError("listTasks", error);
      const raw = (rows ?? []) as Array<{
        id: string;
        title: string;
        description: string | null;
        category: string;
        priority: string;
        due_date: string | null;
        show_in_cleaning: boolean;
        status: string;
        completed_at: string | null;
        created_at: string;
        property_id: string | null;
        owner_contact_id: string | null;
        log_id: string | null;
        reservation_id: string | null;
        amount_spent_cents: number | null;
        recurrence_days: number | null;
        resolved_by_provider_id: string | null;
        resolution_note: string | null;
        amount_due_cents: number | null;
        resolution_received: boolean | null;
        cost_payer: string | null;
        cost_payer_id: string | null;
        paid_by: string | null;
        paid_by_id: string | null;
        amount_paid_cents: number | null;
        difference_cents: number | null;
        difference_to: string | null;
        difference_to_id: string | null;
        recurrence_id: string | null;
        provider_report_status: string | null;
        provider_report_amount_cents: number | null;
        provider_report_note: string | null;
        provider_report_by_name: string | null;
        provider_report_at: string | null;
      }>;

      // Nomes de imóvel/proprietário em 2 buscas em lote (mesma técnica do
      // getOccupancyBoard) — evita N+1. O "proprietário" de uma pendência
      // vinculada só ao imóvel é herdado do dono cadastrado do imóvel.
      const propIdsUsed = Array.from(
        new Set(raw.map((r) => r.property_id).filter((v): v is string => !!v)),
      );
      const { data: propRows } =
        propIdsUsed.length > 0
          ? await db.from("properties").select("id, name, owner_contact_id").in("id", propIdsUsed)
          : { data: [] };
      const propById = new Map(
        (
          (propRows ?? []) as Array<{
            id: string;
            name: string | null;
            owner_contact_id: string | null;
          }>
        ).map((p) => [p.id, p]),
      );
      const ownerIdsUsed = Array.from(
        new Set([
          ...raw.map((r) => r.owner_contact_id).filter((v): v is string => !!v),
          ...Array.from(propById.values())
            .map((p) => p.owner_contact_id)
            .filter((v): v is string => !!v),
        ]),
      );
      const { data: ownerRows } =
        ownerIdsUsed.length > 0
          ? await db
              .from("property_owners")
              .select("id, name, trade_name, phone, phone_country")
              .in("id", ownerIdsUsed)
          : { data: [] };
      const ownerNameById = new Map<string, string>();
      // Contato do proprietário — alimenta o ícone de mensagem da janela
      // "Concluir pendência" (23/10/2026, mockup 0i).
      const ownerContactById = new Map<string, { phone: string | null; country: string | null }>();
      for (const o of (ownerRows ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
        phone: string | null;
        phone_country: string | null;
      }>) {
        const label = (o.trade_name || o.name || "").trim();
        if (label) ownerNameById.set(o.id, label);
        ownerContactById.set(o.id, { phone: o.phone, country: o.phone_country });
      }

      // Nome de quem resolveu — mesma técnica em lote das duas buscas acima.
      const providerIdsUsed = Array.from(
        new Set(raw.map((r) => r.resolved_by_provider_id).filter((v): v is string => !!v)),
      );
      const { data: providerRows } =
        providerIdsUsed.length > 0
          ? await db
              .from("service_providers")
              .select("id, name, trade_name")
              .in("id", providerIdsUsed)
          : { data: [] };
      const providerNameById = new Map<string, string>();
      for (const p of (providerRows ?? []) as Array<{
        id: string;
        name: string | null;
        trade_name: string | null;
      }>) {
        const label = (p.trade_name || p.name || "").trim();
        if (label) providerNameById.set(p.id, label);
      }

      const tasks: TaskRow[] = raw.map((r) => {
        const prop = r.property_id ? propById.get(r.property_id) : undefined;
        const effectiveOwnerId = r.owner_contact_id ?? prop?.owner_contact_id ?? null;
        return {
          id: r.id,
          title: r.title,
          description: r.description,
          category: r.category as TaskCategory,
          priority: r.priority as TaskPriority,
          dueDate: r.due_date,
          showInCleaning: r.show_in_cleaning,
          recurrenceId: r.recurrence_id,
          status: r.status as TaskStatus,
          completedAt: r.completed_at,
          createdAt: r.created_at,
          propertyId: r.property_id,
          propertyName: prop?.name ?? null,
          ownerContactId: r.owner_contact_id,
          ownerName: effectiveOwnerId ? (ownerNameById.get(effectiveOwnerId) ?? null) : null,
          ownerPhone: effectiveOwnerId ? (ownerContactById.get(effectiveOwnerId)?.phone ?? null) : null,
          ownerPhoneCountry: effectiveOwnerId
            ? (ownerContactById.get(effectiveOwnerId)?.country ?? null)
            : null,
          logId: r.log_id,
          reservationId: r.reservation_id,
          amountSpentCents: r.amount_spent_cents,
          recurrenceDays: r.recurrence_days,
          resolvedByProviderId: r.resolved_by_provider_id,
          resolvedByProviderName: r.resolved_by_provider_id
            ? (providerNameById.get(r.resolved_by_provider_id) ?? null)
            : null,
          resolutionNote: r.resolution_note,
          amountDueCents: r.amount_due_cents,
          resolutionReceived: !!r.resolution_received,
          costPayer: (r.cost_payer as TaskParty | null) ?? null,
          costPayerId: r.cost_payer_id,
          paidBy: (r.paid_by as TaskParty | null) ?? null,
          paidById: r.paid_by_id,
          amountPaidCents: r.amount_paid_cents,
          differenceCents: r.difference_cents,
          differenceTo: (r.difference_to as TaskParty | null) ?? null,
          differenceToId: r.difference_to_id,
          providerReport:
            r.provider_report_status === "resolved" || r.provider_report_status === "failed"
              ? {
                  status: r.provider_report_status,
                  amountCents: r.provider_report_amount_cents,
                  note: r.provider_report_note,
                  byName: r.provider_report_by_name,
                  at: r.provider_report_at,
                }
              : null,
        };
      });

      // Conclusões recentes das pendências RECORRENTES (sem log/reservation na
      // própria linha) — só últimos 7 dias, suficiente pra saber o que já foi
      // feito nas limpezas em andamento sem carregar histórico velho.
      const recurringIds = raw.filter((r) => !r.log_id && !r.reservation_id).map((r) => r.id);
      let completions: TaskCompletion[] = [];
      if (recurringIds.length > 0) {
        const since = `${addDaysISO(todayISO(), -7)}T00:00:00.000Z`;
        const { data: compRows } = await db
          .from("task_completions")
          .select("task_id, log_id, reservation_id, amount_spent_cents")
          .in("task_id", recurringIds)
          .gte("completed_at", since);
        completions = (
          (compRows ?? []) as Array<{
            task_id: string;
            log_id: string | null;
            reservation_id: string | null;
            amount_spent_cents: number | null;
          }>
        ).map((c) => ({
          taskId: c.task_id,
          logId: c.log_id,
          reservationId: c.reservation_id,
          amountSpentCents: c.amount_spent_cents,
        }));
      }

      // Quem está vendo é prestador desta conta? Decide qual janela "Concluir pendência" abre
      // (mockups DECIDIR · C1: prestador relata, anfitrião aprova).
      const { data: provRow } = await db
        .from("service_providers")
        .select("id")
        .eq("account_owner_id", accountOwnerId)
        .eq("member_user_id", context.userId)
        .limit(1)
        .maybeSingle();
      const viewerIsProvider = !!provRow;

      return { tasks, completions, viewerIsProvider };
    },
  );

// ----- Relato do prestador (14/11/2026, mockups DECIDIR · C1) -----

const ReportInput = z.object({
  taskId: z.string().uuid(),
  outcome: z.enum(["resolved", "failed"]),
  amountCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

/**
 * O PRESTADOR conclui pela janela dele. Nada fecha aqui: "Resolvido" deixa a pendência "Aguardando
 * aprovação" (o anfitrião aprova na janela financeira); "Não consegui" (motivo obrigatório) mantém a
 * pendência aberta no checklist do próximo checkout, com o motivo visível para o anfitrião.
 */
export const parseReportTaskAsProvider = (i: unknown) => ReportInput.parse(i);
export const reportTaskAsProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseReportTaskAsProvider)
  .handler(async ({ data, context }) => runReportTaskAsProvider(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (01/01/2027) chamar a MESMA rotina da tela. */
export const runReportTaskAsProvider = createServerOnlyFn(async (data: ReturnType<typeof parseReportTaskAsProvider>, context: ScreenContext) => {
    const db = context.supabase as unknown as AnyClient;
    const note = (data.note ?? "").trim() || null;
    if (data.outcome === "failed" && !note) throw new Error("Conte por que não deu para resolver.");
    const { data: task, error: e1 } = await db
      .from("tasks")
      .select("id, status, account_owner_id")
      .eq("id", data.taskId)
      .maybeSingle();
    if (e1) throw new Error(e1.message);
    const t = task as { id: string; status: string; account_owner_id: string } | null;
    if (!t) throw new Error("Pendência não encontrada.");
    if (t.status !== "pending") throw new Error("Esta pendência já foi concluída.");
    const { data: prov } = await db
      .from("service_providers")
      .select("name, trade_name")
      .eq("account_owner_id", t.account_owner_id)
      .eq("member_user_id", context.userId)
      .limit(1)
      .maybeSingle();
    const p = prov as { name: string | null; trade_name: string | null } | null;
    const byName = (p?.trade_name || p?.name || "").trim() || null;
    const { error } = await db
      .from("tasks")
      .update({
        provider_report_status: data.outcome,
        provider_report_amount_cents: data.outcome === "resolved" ? (data.amountCents ?? null) : null,
        provider_report_note: note,
        provider_report_by: context.userId,
        provider_report_by_name: byName,
        provider_report_at: new Date().toISOString(),
      })
      .eq("id", data.taskId);
    if (error) throw new Error(error.message);
    return { ok: true };
});

/** O ANFITRIÃO devolve ao prestador: o relato sai e a pendência volta a ficar só aberta. */
export const parseReturnTaskToProvider = (i: unknown) => z.object({ taskId: z.string().uuid() }).parse(i);
export const returnTaskToProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseReturnTaskToProvider)
  .handler(async ({ data, context }) => runReturnTaskToProvider(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runReturnTaskToProvider = createServerOnlyFn(async (data: ReturnType<typeof parseReturnTaskToProvider>, context: ScreenContext) => {
    const db = context.supabase as unknown as AnyClient;
    // Só o ANFITRIÃO devolve (15/12/2026): titular, membro com "Agir na operação" ou admin SaaS.
    // Um prestador da conta nunca apaga o relato de outro. Falha fechada.
    const { data: task, error: e1 } = await db
      .from("tasks")
      .select("account_owner_id")
      .eq("id", data.taskId)
      .maybeSingle();
    if (e1) throw new Error("Não foi possível validar as permissões.");
    const tenant = (task as { account_owner_id?: string | null } | null)?.account_owner_id;
    if (!tenant) throw new Error("Pendência não encontrada.");
    if (tenant !== context.userId) {
      const [perm, admin] = await Promise.all([
        context.supabase.rpc("has_member_permission", { _user_id: context.userId, _owner_id: tenant, _permission: "operation_edit" }),
        context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      ]);
      if (perm.error || admin.error) throw new Error("Não foi possível validar as permissões.");
      if (perm.data !== true && admin.data !== true) throw new Error("Sem permissão para esta ação.");
    }
    const { error } = await db
      .from("tasks")
      .update({ provider_report_status: null, provider_report_amount_cents: null, provider_report_at: null })
      .eq("id", data.taskId)
      .eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// ----- Criar -----

const CreateTaskInput = z
  .object({
    ownerId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1, "Título obrigatório.").max(200),
    description: z.string().trim().max(1000).nullable().optional(),
    category: z
      .enum([
        "maintenance",
        "financial",
        "guest_request",
        "purchase",
        "inspection",
        "cleaning",
        "other",
      ])
      .default("other"),
    priority: z.enum(["low", "medium", "high"]).default("medium"),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    /** Omitido = usa o padrão da categoria (ver defaultShowInCleaning):
     * manutenção nasce visível para a limpeza, o resto nasce oculto. */
    showInCleaning: z.boolean().optional(),
    propertyId: z.string().uuid().nullable().optional(),
    ownerContactId: z.string().uuid().nullable().optional(),
    logId: z.string().uuid().nullable().optional(),
    reservationId: z.string().uuid().nullable().optional(),
    amountSpentCents: z.number().int().min(0).nullable().optional(),
    recurrenceDays: z.number().int().min(1).nullable().optional(),
  })
  .refine((v) => !!v.propertyId || !!v.ownerContactId, {
    message: "Vincule a pendência a um imóvel ou a um proprietário.",
  });

export const parseCreateTask = (i: unknown) => CreateTaskInput.parse(i);
export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCreateTask)
  .handler(async ({ data, context }): Promise<{ id: string }> => runCreateTask(data, context));

/**
 * Corpo de `createTask`, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela.
 * `context.supabase` é a sessão de quem está logado (tela) ou o cliente de serviço com o titular da chave (API,
 * que confere a conta e o imóvel antes de chegar aqui). Nenhuma regra muda entre os dois caminhos.
 */
export const runCreateTask = createServerOnlyFn(async (data: z.infer<typeof CreateTaskInput>,
  context: { supabase: unknown; userId: string }): Promise<{ id: string }> => {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountOwnerId = await resolveAuthorizedAccountOwnerId(
    context.supabase as never,
    context.userId,
    data.ownerId ?? null,
  );
  {
    const { mod, deps } = await tenantScope(context);
    await mod.assertTaskLinksInScope(deps, {
      accountOwnerId,
      propertyId: data.propertyId ?? null,
      ownerContactId: data.ownerContactId ?? null,
      reservationId: data.reservationId ?? null,
      logId: data.logId ?? null,
    });
  }
  const db = context.supabase as unknown as AnyClient;
  const showInCleaning = data.showInCleaning ?? defaultShowInCleaning(data.category);
  // Toda pendência que entra no checklist precisa estar presa a um card de checkout (13/11/2026):
  // sem reserva escolhida, vale o checkout mais próximo (mesma regra das recorrências).
  const autoLink = showInCleaning && !!data.propertyId && !data.reservationId && !data.logId;
  const autoReservationId = autoLink
    ? await (await import("@/lib/recurrences.functions")).autoLinkReservationId(
        db,
        data.propertyId as string,
        data.dueDate ?? null,
      )
    : null;
  const { data: inserted, error } = await db
    .from("tasks")
    .insert({
      account_owner_id: accountOwnerId,
      property_id: data.propertyId ?? null,
      owner_contact_id: data.ownerContactId ?? null,
      log_id: data.logId ?? null,
      reservation_id: data.reservationId ?? autoReservationId,
      auto_link_checkout: autoLink,
      title: data.title,
      description: data.description ?? null,
      category: data.category,
      // Situação (aba Serviços): manutenção→Manutenção, limpeza→Limpeza, resto→Outro.
      situation:
        data.category === "maintenance"
          ? "maintenance"
          : data.category === "cleaning"
            ? "cleaning"
            : "other",
      priority: data.priority,
      due_date: data.dueDate ?? null,
      show_in_cleaning: showInCleaning,
      amount_spent_cents: data.amountSpentCents ?? null,
      recurrence_days: data.recurrenceDays ?? null,
      created_by: context.userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: (inserted as { id: string }).id };
});

// ----- Concluir / reabrir / arquivar (pendências pontuais e gestão geral) -----

const PartyEnum = z.enum(["company", "owner", "provider", "guest"]);

const SetTaskStatusInput = z.object({
  taskId: z.string().uuid(),
  status: z.enum(["pending", "done", "canceled"]),
  /** Só relevante ao concluir ("done") uma pendência que ainda não tinha
   * valor — ver diálogo de conclusão na UI. É o "Valor da resolução". */
  amountSpentCents: z.number().int().min(0).nullable().optional(),
  /** Prestação de contas da conclusão (pedido explícito, 07/09/2026) — os
   * dois OPCIONAIS: dá pra concluir sem informar nada, como antes. */
  resolvedByProviderId: z.string().uuid().nullable().optional(),
  resolutionNote: z.string().trim().max(2000).nullable().optional(),
  /**
   * RESPONSÁVEL PELA DESPESA (pedido explícito, 10/09/2026, renomeado de
   * "quem paga" em 24/09/2026) — não é a mesma pergunta que "quem resolveu":
   * um dano pode ser consertado pelo prestador e cobrado do proprietário, ou
   * absorvido pela empresa. "Hóspede" (pedido explícito, 24/09/2026) também
   * pode ser o responsável — ex.: dano causado por ele.
   *
   * 23/10/2026 (mockup 0k): o servidor agora IMPÕE as regras do seletor —
   * proprietário = o dono do imóvel da pendência (não se escolhe outro),
   * hóspede = o da reserva vinculada (sem reserva, não existe), anfitrião =
   * a própria conta, prestador = o único escolhido de uma lista.
   */
  costPayer: PartyEnum.nullable().optional(),
  costPayerId: z.string().uuid().nullable().optional(),
  /**
   * QUEM PAGOU DE FATO (pedido explícito, 24/09/2026) — pergunta nova,
   * separada do responsável: a empresa pode adiantar o pagamento e cobrar
   * depois do proprietário, por exemplo. `amountPaidCents` é o valor
   * efetivamente pago, que pode ser menor que `amountSpentCents` (o "Valor
   * da Resolução") em caso de pagamento parcial.
   */
  paidBy: PartyEnum.nullable().optional(),
  paidById: z.string().uuid().nullable().optional(),
  amountPaidCents: z.number().int().min(0).nullable().optional(),
  /** 23/10/2026 (mockups 0i/0j) — "Valor a pagar", botão "Já recebeu" e a
   * DIFERENÇA entre o valor a pagar e o valor da resolução, com o destino
   * escolhido na janela "Há uma diferença de valores". */
  amountDueCents: z.number().int().min(0).nullable().optional(),
  resolutionReceived: z.boolean().optional(),
  differenceCents: z.number().int().nullable().optional(),
  differenceTo: PartyEnum.nullable().optional(),
  differenceToId: z.string().uuid().nullable().optional(),
});

/**
 * Resolve QUEM é uma parte (anfitrião/proprietário/prestador/hóspede) de uma
 * pendência, aplicando as regras do mockup 0k:
 *  - proprietário → o dono do imóvel/pendência. Nunca o que o cliente mandou;
 *  - hóspede      → só existe se a pendência tem estadia (reserva ou acesso);
 *  - anfitrião    → sem id (é a conta);
 *  - prestador    → id obrigatório e precisa ser um prestador da conta.
 */
async function resolveParty(
  db: AnyClient,
  party: TaskParty | null | undefined,
  sentId: string | null | undefined,
  ctx: { ownerId: string | null; hasStay: boolean },
  label: string,
): Promise<string | null> {
  if (!party) return null;
  if (party === "company") return null;
  if (party === "guest") {
    if (!ctx.hasStay) throw new Error(`${label}: esta pendência não tem hóspede vinculado.`);
    return null;
  }
  if (party === "owner") {
    if (!ctx.ownerId) throw new Error(`${label}: esta pendência não tem proprietário vinculado.`);
    return ctx.ownerId;
  }
  // provider
  if (!sentId) throw new Error(`${label}: escolha o prestador.`);
  const { data: prov } = await db
    .from("service_providers")
    .select("id")
    .eq("id", sentId)
    .maybeSingle();
  if (!prov) throw new Error(`${label}: prestador inválido.`);
  return sentId;
}

/** Dono efetivo (da pendência ou, na falta, do imóvel) e se há estadia
 * vinculada — o que as regras do seletor "Quem deve pagar" precisam saber. */
async function loadPartyContext(
  db: AnyClient,
  taskId: string,
): Promise<{ ownerId: string | null; hasStay: boolean }> {
  const { data: t } = await db
    .from("tasks")
    .select("owner_contact_id, property_id, reservation_id, log_id")
    .eq("id", taskId)
    .single();
  const row = t as {
    owner_contact_id: string | null;
    property_id: string | null;
    reservation_id: string | null;
    log_id: string | null;
  } | null;
  let ownerId = row?.owner_contact_id ?? null;
  if (!ownerId && row?.property_id) {
    const { data: p } = await db
      .from("properties")
      .select("owner_contact_id")
      .eq("id", row.property_id)
      .maybeSingle();
    ownerId = (p as { owner_contact_id: string | null } | null)?.owner_contact_id ?? null;
  }
  return { ownerId, hasStay: !!(row?.reservation_id || row?.log_id) };
}

export const parseSetTaskStatus = (i: unknown) => SetTaskStatusInput.parse(i);
export const setTaskStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetTaskStatus)
  .handler(async ({ data, context }) => runSetTaskStatus(data, context));

/**
 * Corpo de `setTaskStatus`, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela.
 * `context.supabase` é a sessão de quem está logado (tela) ou o cliente de serviço com o titular da chave (API,
 * que confere a conta e o imóvel antes de chegar aqui). Nenhuma regra muda entre os dois caminhos.
 */
export const runSetTaskStatus = createServerOnlyFn(async (data: z.infer<typeof SetTaskStatusInput>,
  context: { supabase: unknown; userId: string }) => {
  {
    const { mod, deps } = await tenantScope(context);
    await mod.assertTasksWritable(deps, [data.taskId]);
  }
  const db = context.supabase as unknown as AnyClient;
  // Foto de antes, para o "Desfazer" (17/09/2026) devolver exatamente o
  // que havia — inclusive o prazo de uma recorrente que andou sozinho.
  const before = await readTaskSnapshot(db, data.taskId);
  const patch: Record<string, unknown> = {
    status: data.status,
    completed_at: data.status === "done" ? new Date().toISOString() : null,
  };
  if (data.amountSpentCents !== undefined) patch.amount_spent_cents = data.amountSpentCents;
  if (data.resolvedByProviderId !== undefined)
    patch.resolved_by_provider_id = data.resolvedByProviderId;
  if (data.resolutionNote !== undefined) patch.resolution_note = data.resolutionNote || null;

  // Contexto para validar as partes: dono efetivo e se há estadia.
  const needsParties =
    data.status === "done" &&
    (data.costPayer !== undefined || data.paidBy !== undefined || data.differenceTo !== undefined);
  if (needsParties) {
    const ctx = await loadPartyContext(db, data.taskId);
    if (data.costPayer !== undefined) {
      patch.cost_payer = data.costPayer;
      patch.cost_payer_id = await resolveParty(db, data.costPayer, data.costPayerId, ctx, "Quem deve pagar");
    }
    if (data.paidBy !== undefined) {
      patch.paid_by = data.paidBy;
      patch.paid_by_id = await resolveParty(db, data.paidBy, data.paidById, ctx, "Quem pagou");
    }
    if (data.differenceTo !== undefined) {
      patch.difference_to = data.differenceTo;
      patch.difference_to_id = await resolveParty(
        db,
        data.differenceTo,
        data.differenceToId,
        ctx,
        "Destino da diferença",
      );
    }
  } else {
    // Fluxos antigos (sem as novas regras) seguem exatamente como antes.
  if (data.costPayer !== undefined) patch.cost_payer = data.costPayer;
  if (data.costPayerId !== undefined) patch.cost_payer_id = data.costPayerId;
  // "A empresa"/"Hóspede" não têm id pra guardar — só proprietário e
  // prestador (cadastros próprios) têm um id pra selecionar.
  if (data.costPayer === "company" || data.costPayer === "guest") patch.cost_payer_id = null;
  if (data.paidBy !== undefined) patch.paid_by = data.paidBy;
  if (data.paidById !== undefined) patch.paid_by_id = data.paidById;
  if (data.paidBy === "company" || data.paidBy === "guest") patch.paid_by_id = null;
  }
  if (data.amountPaidCents !== undefined) patch.amount_paid_cents = data.amountPaidCents;
  if (data.amountDueCents !== undefined) patch.amount_due_cents = data.amountDueCents;
  if (data.resolutionReceived !== undefined) patch.resolution_received = data.resolutionReceived;
  if (data.differenceCents !== undefined) {
    // A diferença é SEMPRE derivada: valor a pagar − valor da resolução.
    // O que o cliente manda só vale se bater com a conta (evita número
    // inventado), e sem diferença não há destino.
    const spent = data.amountSpentCents ?? 0;
    const due = data.amountDueCents ?? 0;
    const expected = due - spent;
    if (data.differenceCents !== null && data.differenceCents !== expected) {
      throw new Error("A diferença informada não confere com os valores.");
    }
    patch.difference_cents = data.differenceCents === 0 ? null : data.differenceCents;
    if (!data.differenceCents) {
      patch.difference_to = null;
      patch.difference_to_id = null;
    }
  }
  // Reabrir limpa a prestação de contas da conclusão anterior — senão a
  // pendência volta pendente ainda exibindo "resolvida por Fulano".
  if (data.status === "pending") {
    patch.resolved_by_provider_id = null;
    patch.resolution_note = null;
    patch.cost_payer = null;
    patch.cost_payer_id = null;
    patch.paid_by = null;
    patch.paid_by_id = null;
    patch.amount_paid_cents = null;
    patch.amount_due_cents = null;
    patch.resolution_received = false;
    patch.difference_cents = null;
    patch.difference_to = null;
    patch.difference_to_id = null;
  }

  if (data.status === "done") {
    // Pendência com recorrência em dias: o ciclo não "fecha pra sempre" —
    // volta pendente sozinha com um novo prazo N dias à frente (pedido
    // explícito, ex.: "trocar filtro a cada 90 dias").
    const { data: row, error: readErr } = await db
      .from("tasks")
      .select("recurrence_days")
      .eq("id", data.taskId)
      .single();
    if (readErr) throw new Error("Pendência não encontrada ou sem acesso.");
    const recurrenceDays =
      (row as { recurrence_days: number | null } | null)?.recurrence_days ?? null;
    if (recurrenceDays) {
      const next = new Date();
      next.setDate(next.getDate() + recurrenceDays);
      patch.status = "pending";
      patch.due_date = next.toISOString().slice(0, 10);
      // completed_at continua marcado (registra a última conclusão), só o
      // status/prazo é que avançam pro próximo ciclo automaticamente.
    }
  }

  // GRAVAÇÃO CONFIRMADA: sem `.select()` um UPDATE bloqueado (0 linhas)
  // voltava "ok" e a tela revertia depois, sem aviso. Agora confere a linha
  // gravada e falha alto se o status não persistiu.
  const { data: saved, error } = await db
    .from("tasks")
    .update(patch)
    .eq("id", data.taskId)
    .select("id, status")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!saved || (saved as { status: string }).status !== patch.status) {
    throw new Error("A alteração não foi salva (sem permissão ou pendência indisponível). Tente novamente.");
  }
  return { ok: true, before };
});

// ----- Checklist da Limpeza: marcar/desmarcar uma pendência RECORRENTE só
// para esta ocorrência (não fecha a pendência — ela volta pendente na
// próxima limpeza) -----

const ToggleCleaningInput = z
  .object({
    taskId: z.string().uuid(),
    logId: z.string().uuid().nullable().optional(),
    reservationId: z.string().uuid().nullable().optional(),
    /** Só usado ao MARCAR (nunca ao desmarcar) — gasto desta ocorrência
     * específica, quando a pendência não tinha valor padrão definido. */
    amountSpentCents: z.number().int().min(0).nullable().optional(),
    /** Prestação de contas desta ocorrência: a tela de conclusão pergunta
     * quem resolveu e como — antes esses campos eram descartados aqui. */
    resolvedByProviderId: z.string().uuid().nullable().optional(),
    resolutionNote: z.string().max(2000).nullable().optional(),
    /** Mesma prestação de contas da conclusão pontual (23/10/2026) — cabe na
     * baixa da ocorrência para a despesa também ser contabilizada. */
    amountDueCents: z.number().int().min(0).nullable().optional(),
    resolutionReceived: z.boolean().optional(),
    costPayer: PartyEnum.nullable().optional(),
    costPayerId: z.string().uuid().nullable().optional(),
    paidBy: PartyEnum.nullable().optional(),
    paidById: z.string().uuid().nullable().optional(),
    amountPaidCents: z.number().int().min(0).nullable().optional(),
    differenceCents: z.number().int().nullable().optional(),
    differenceTo: PartyEnum.nullable().optional(),
    differenceToId: z.string().uuid().nullable().optional(),
  })
  .refine((v) => !!v.logId || !!v.reservationId, {
    message: "Informe a estadia (log ou reserva).",
  });

export const parseToggleCleaningCompletion = (i: unknown) => ToggleCleaningInput.parse(i);
export const toggleCleaningCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseToggleCleaningCompletion)
  .handler(async ({ data, context }) => runToggleCleaningCompletion(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runToggleCleaningCompletion = createServerOnlyFn(async (data: ReturnType<typeof parseToggleCleaningCompletion>, context: ScreenContext): Promise<{ checked: boolean; removed: CompletionSnapshot | null }> => {
      {
        const { mod, deps } = await tenantScope(context);
        await mod.assertTasksWritable(deps, [data.taskId]);
        await mod.assertStayMatchesTask(deps, data.taskId, {
          reservationId: data.reservationId ?? null,
          logId: data.logId ?? null,
        });
      }
      const db = context.supabase as unknown as AnyClient;
      const orParts: string[] = [];
      if (data.logId) orParts.push(`log_id.eq.${data.logId}`);
      if (data.reservationId) orParts.push(`reservation_id.eq.${data.reservationId}`);
      const { data: existing, error: findErr } = await db
        .from("task_completions")
        .select(COMPLETION_COLUMNS)
        .eq("task_id", data.taskId)
        .or(orParts.join(","))
        .limit(1);
      if (findErr) throw new Error(findErr.message);
      const found = (existing?.[0] as CompletionSnapshot | undefined) ?? null;
      if (found) {
        const { error } = await db.from("task_completions").delete().eq("id", found.id);
        if (error) throw new Error(error.message);
        // A linha apagada volta para o cliente: é com ela que o "Desfazer"
        // recoloca a marca exatamente como estava (quem, quando, quanto).
        return { checked: false, removed: found };
      }
      const ctx = await loadPartyContext(db, data.taskId);
      const costPayerId = await resolveParty(db, data.costPayer, data.costPayerId, ctx, "Quem deve pagar");
      const paidById = await resolveParty(db, data.paidBy, data.paidById, ctx, "Quem pagou");
      const differenceToId = await resolveParty(
        db,
        data.differenceTo,
        data.differenceToId,
        ctx,
        "Destino da diferença",
      );
      const expectedDiff = (data.amountDueCents ?? 0) - (data.amountSpentCents ?? 0);
      if (data.differenceCents != null && data.differenceCents !== expectedDiff) {
        throw new Error("A diferença informada não confere com os valores.");
      }
      const { error } = await db.from("task_completions").insert({
        task_id: data.taskId,
        log_id: data.logId ?? null,
        reservation_id: data.reservationId ?? null,
        amount_spent_cents: data.amountSpentCents ?? null,
        resolved_by_provider_id: data.resolvedByProviderId ?? null,
        resolution_note: data.resolutionNote?.trim() || null,
        completed_by: context.userId,
        amount_due_cents: data.amountDueCents ?? null,
        resolution_received: data.resolutionReceived ?? false,
        cost_payer: data.costPayer ?? null,
        cost_payer_id: costPayerId,
        paid_by: data.paidBy ?? null,
        paid_by_id: paidById,
        amount_paid_cents: data.amountPaidCents ?? null,
        difference_cents: data.differenceCents ? data.differenceCents : null,
        difference_to: data.differenceCents ? (data.differenceTo ?? null) : null,
        difference_to_id: data.differenceCents ? differenceToId : null,
      });
      if (error) throw new Error(error.message);
      return { checked: true, removed: null };
    });


// ----- Excluir UMA ocorrência de uma pendência recorrente -----
//
// Pedido explícito (09/09/2026): "ao clicar no botão excluir, se houver mais
// de uma task vinculada, então o sistema deve perguntar se é para excluir só
// aquela recorrência ou se todas as recorrências futuras — tipo quando vai
// excluir uma agenda do Google".
//
// Vale dizer como o dado é, porque isso decide o que cada opção faz. Uma
// pendência recorrente NÃO é uma fileira de linhas no banco: é UMA linha só,
// com `recurrence_days`, que volta a ficar pendente com um prazo novo toda
// vez que é concluída. Então:
//
//   • "todas as recorrências futuras" = arquivar a linha (setTaskStatus
//     "canceled") — a que a tela já sabia fazer, e a única que existia;
//   • "somente esta ocorrência"       = PULAR o ciclo atual: o prazo anda
//     `recurrence_days` pra frente e a pendência continua viva. É esta.
//
// O prazo novo é contado a partir do prazo atual (não de hoje), pra a série
// não escorregar um pouquinho a cada vez que alguém pula uma ocorrência. Sem
// prazo registrado, hoje é o ponto de partida — é o melhor palpite disponível.
const SkipTaskOccurrenceInput = z.object({ taskId: z.string().uuid() });

export const parseSkipTaskOccurrence = (i: unknown) => SkipTaskOccurrenceInput.parse(i);
export const skipTaskOccurrence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSkipTaskOccurrence)
  .handler(async ({ data, context }) => runSkipTaskOccurrence(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSkipTaskOccurrence = createServerOnlyFn(async (data: ReturnType<typeof parseSkipTaskOccurrence>, context: ScreenContext): Promise<{ dueDate: string; before: TaskSnapshot }> => {
    {
      const { mod, deps } = await tenantScope(context);
      await mod.assertTasksWritable(deps, [data.taskId]);
    }
    const db = context.supabase as unknown as AnyClient;
    const { data: row, error: readErr } = await db
      .from("tasks")
      .select("recurrence_days, due_date")
      .eq("id", data.taskId)
      .single();
    if (readErr) throw new Error("Pendência não encontrada ou sem acesso.");
    const before = await readTaskSnapshot(db, data.taskId);
    const task = row as { recurrence_days: number | null; due_date: string | null } | null;
    const recurrenceDays = task?.recurrence_days ?? null;
    if (!recurrenceDays) throw new Error("Esta pendência não é recorrente.");
    const base = task?.due_date ?? todayISO();
    let next = addDaysISO(base, recurrenceDays);
    // Se o prazo estava atrasado, um único salto pode cair no passado. Anda
    // até sair na frente de hoje — pular uma ocorrência nunca pode devolver
    // uma pendência que já nasce vencida.
    const hoje = todayISO();
    while (next <= hoje) next = addDaysISO(next, recurrenceDays);
    const { error } = await db
      .from("tasks")
      .update({ status: "pending", due_date: next })
      .eq("id", data.taskId);
    if (error) throw new Error(error.message);
    return { dueDate: next, before };
  });


// ----- Excluir DEFINITIVAMENTE (não é arquivar) -----
//
// Pedido explícito (09/09/2026): "quero que você exclua definitivamente de
// tudo, não quero arquivar, quero que você exclua 100%".
//
// Arquivar (`status = "canceled"`) some da tela mas a linha continua no banco,
// e essa distinção importa: quando alguém cria por engano uma rotina em quinze
// imóveis, arquivar deixa quinze lixos permanentes atrás de um filtro. O que
// se quer ali é desfazer, não encerrar.
//
// As duas chaves estrangeiras já resolvem o que fica para trás — verificado no
// banco antes de escrever isto: `task_completions.task_id` é ON DELETE CASCADE
// (as marcas de "feito nesta limpeza" morrem com a pendência, que é o certo:
// sozinhas não significam nada) e `reservation_records.task_id` é ON DELETE
// SET NULL (o registro/comprovante da reserva SOBREVIVE, só deixa de apontar
// para a pendência — apagar o comprovante junto seria apagar histórico).
//
// A permissão é a mesma de sempre: a policy "Account can manage tasks" cobre
// ALL, então quem não pode gerir aquela pendência simplesmente não apaga
// nenhuma linha.
const DeleteTasksInput = z.object({ taskIds: z.array(z.string().uuid()).min(1).max(200) });

export const parseDeleteTasks = (i: unknown) => DeleteTasksInput.parse(i);
export const deleteTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDeleteTasks)
  .handler(async ({ data, context }) => runDeleteTasks(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDeleteTasks = createServerOnlyFn(async (data: ReturnType<typeof parseDeleteTasks>, context: ScreenContext): Promise<{ deleted: number }> => {
    // Lote inteiro recusado se UM id for de outra conta (antes, o RLS só pulava a linha em silêncio).
    {
      const { mod, deps } = await tenantScope(context);
      await mod.assertTasksWritable(deps, data.taskIds);
    }
    const db = context.supabase as unknown as AnyClient;
    const { data: rows, error } = await db
      .from("tasks")
      .delete()
      .in("id", data.taskIds)
      .select("id");
    if (error) throw new Error(error.message);
    return { deleted: (rows ?? []).length };
  });


// ----- Arquivar VÁRIAS de uma vez -----
//
// Mesmo raciocínio da criação em lote: "arquive todas as pendências que você
// criou agora" é UM pedido, e virava N cartões de confirmação. Uma chamada,
// uma confirmação, a lista inteira.
const SetTasksStatusInput = z.object({
  taskIds: z.array(z.string().uuid()).min(1).max(200),
  status: z.enum(["pending", "canceled"]),
});

export const parseSetTasksStatusBulk = (i: unknown) => SetTasksStatusInput.parse(i);
export const setTasksStatusBulk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetTasksStatusBulk)
  .handler(async ({ data, context }) => runSetTasksStatusBulk(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetTasksStatusBulk = createServerOnlyFn(async (data: ReturnType<typeof parseSetTasksStatusBulk>, context: ScreenContext): Promise<{ updated: number }> => {
    {
      const { mod, deps } = await tenantScope(context);
      await mod.assertTasksWritable(deps, data.taskIds);
    }
    const db = context.supabase as unknown as AnyClient;
    const { data: rows, error } = await db
      .from("tasks")
      .update({ status: data.status, completed_at: null })
      .in("id", data.taskIds)
      .select("id");
    if (error) throw new Error(error.message);
    return { updated: (rows ?? []).length };
  });


/* ------------------------------------------------------------------------ *
 * DESFAZER (pedido explícito, 17/09/2026: "mostrar o botão 'Desfazer' sobre
 * QUALQUER AÇÃO realizada, por 5 segundos").
 *
 * As ações de pendência devolvem a foto de ANTES; o desfazer grava essa foto
 * de volta. Só as colunas que as ações mexem entram na foto — título,
 * vínculos e criador nunca mudam por aqui. A política "Account can manage
 * tasks" continua valendo: ninguém restaura pendência de outra conta.
 *
 * 23/10/2026: a foto passou a incluir as colunas novas da despesa (valor a
 * pagar, recebido, diferença e destino). São OPCIONAIS no schema para que uma
 * foto tirada por uma versão anterior da tela (cache) ainda restaure.
 * ------------------------------------------------------------------------ */

const TASK_SNAPSHOT_COLUMNS =
  "id, status, completed_at, due_date, amount_spent_cents, resolved_by_provider_id, resolution_note, cost_payer, cost_payer_id, paid_by, paid_by_id, amount_paid_cents, amount_due_cents, resolution_received, difference_cents, difference_to, difference_to_id";

export type TaskSnapshot = z.infer<typeof TaskSnapshotSchema>;

async function readTaskSnapshot(db: AnyClient, taskId: string): Promise<TaskSnapshot> {
  const { data, error } = await db
    .from("tasks")
    .select(TASK_SNAPSHOT_COLUMNS)
    .eq("id", taskId)
    .single();
  if (error || !data) throw new Error("Pendência não encontrada ou sem acesso.");
  return data as TaskSnapshot;
}

const TaskSnapshotSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "done", "canceled"]),
  completed_at: z.string().nullable(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  amount_spent_cents: z.number().int().min(0).nullable(),
  resolved_by_provider_id: z.string().uuid().nullable(),
  resolution_note: z.string().max(2000).nullable(),
  cost_payer: PartyEnum.nullable(),
  cost_payer_id: z.string().uuid().nullable(),
  paid_by: PartyEnum.nullable(),
  paid_by_id: z.string().uuid().nullable(),
  amount_paid_cents: z.number().int().min(0).nullable(),
  amount_due_cents: z.number().int().min(0).nullable().optional(),
  resolution_received: z.boolean().optional(),
  difference_cents: z.number().int().nullable().optional(),
  difference_to: PartyEnum.nullable().optional(),
  difference_to_id: z.string().uuid().nullable().optional(),
});

export const parseRestoreTask = (i: unknown) => z.object({ before: TaskSnapshotSchema }).parse(i);
export const restoreTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRestoreTask)
  .handler(async ({ data, context }) => runRestoreTask(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRestoreTask = createServerOnlyFn(async (data: ReturnType<typeof parseRestoreTask>, context: ScreenContext) => {
    const db = context.supabase as unknown as AnyClient;
    const b = data.before;
    // Confere acesso à pendência e valida referências antes de restaurar.
    await readTaskSnapshot(db, b.id);
    for (const pid of [b.resolved_by_provider_id]) {
      if (!pid) continue;
      const { data: prov } = await db.from("service_providers").select("id").eq("id", pid).maybeSingle();
      if (!prov) throw new Error("Prestador inválido.");
    }
    if (b.completed_at && Number.isNaN(new Date(b.completed_at).getTime())) throw new Error("Data inválida.");
    // Apenas os campos permitidos (allowlist explícita), nunca o objeto do cliente.
    const cols: Record<string, unknown> = {
      status: b.status,
      completed_at: b.completed_at ? new Date(b.completed_at).toISOString() : null,
      due_date: b.due_date,
      amount_spent_cents: b.amount_spent_cents,
      resolved_by_provider_id: b.resolved_by_provider_id,
      resolution_note: b.resolution_note,
      cost_payer: b.cost_payer,
      cost_payer_id: b.cost_payer_id,
      paid_by: b.paid_by,
      paid_by_id: b.paid_by_id,
      amount_paid_cents: b.amount_paid_cents,
    };
    if (b.amount_due_cents !== undefined) cols.amount_due_cents = b.amount_due_cents;
    if (b.resolution_received !== undefined) cols.resolution_received = b.resolution_received;
    if (b.difference_cents !== undefined) cols.difference_cents = b.difference_cents;
    if (b.difference_to !== undefined) cols.difference_to = b.difference_to;
    if (b.difference_to_id !== undefined) cols.difference_to_id = b.difference_to_id;
    const { data: updated, error } = await db.from("tasks").update(cols).eq("id", b.id).select("id");
    if (error) throw new Error("Não foi possível desfazer.");
    if (!updated || (updated as unknown[]).length === 0) throw new Error("Sem permissão para editar esta pendência.");
    return { ok: true };
  });


const COMPLETION_COLUMNS =
  "id, task_id, log_id, reservation_id, amount_spent_cents, completed_by, completed_at, resolved_by_provider_id, resolution_note, amount_due_cents, resolution_received, cost_payer, cost_payer_id, paid_by, paid_by_id, amount_paid_cents, difference_cents, difference_to, difference_to_id";

export type CompletionSnapshot = {
  id: string;
  task_id: string;
  log_id: string | null;
  reservation_id: string | null;
  amount_spent_cents: number | null;
  completed_by: string | null;
  completed_at: string;
  resolved_by_provider_id: string | null;
  resolution_note: string | null;
  // 23/10/2026 — prestação de contas da despesa (opcionais: baixa antiga não tem).
  amount_due_cents?: number | null;
  resolution_received?: boolean;
  cost_payer?: TaskParty | null;
  cost_payer_id?: string | null;
  paid_by?: TaskParty | null;
  paid_by_id?: string | null;
  amount_paid_cents?: number | null;
  difference_cents?: number | null;
  difference_to?: TaskParty | null;
  difference_to_id?: string | null;
};

export const parseRestoreTaskCompletion = (i: unknown) =>
    z
      .object({
        removed: z.object({
          id: z.string().uuid(),
          task_id: z.string().uuid(),
          log_id: z.string().uuid().nullable(),
          reservation_id: z.string().uuid().nullable(),
          amount_spent_cents: z.number().int().min(0).nullable(),
          completed_by: z.string().uuid().nullable(),
          completed_at: z.string(),
          resolved_by_provider_id: z.string().uuid().nullable(),
          resolution_note: z.string().max(2000).nullable(),
          amount_due_cents: z.number().int().min(0).nullable().optional(),
          resolution_received: z.boolean().optional(),
          cost_payer: PartyEnum.nullable().optional(),
          cost_payer_id: z.string().uuid().nullable().optional(),
          paid_by: PartyEnum.nullable().optional(),
          paid_by_id: z.string().uuid().nullable().optional(),
          amount_paid_cents: z.number().int().min(0).nullable().optional(),
          difference_cents: z.number().int().nullable().optional(),
          difference_to: PartyEnum.nullable().optional(),
          difference_to_id: z.string().uuid().nullable().optional(),
        }),
      })
      .parse(i);
export const restoreTaskCompletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRestoreTaskCompletion)
  .handler(async ({ data, context }) => runRestoreTaskCompletion(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRestoreTaskCompletion = createServerOnlyFn(async (data: ReturnType<typeof parseRestoreTaskCompletion>, context: ScreenContext) => {
    const db = context.supabase as unknown as AnyClient;
    const r = data.removed;
    // A pendência precisa ser visível ao usuário (RLS) e a baixa não pode já existir:
    // desfazer só recria uma baixa apagada, nunca sobrescreve outra.
    const { data: task } = await db.from("tasks").select("id, property_id").eq("id", r.task_id).maybeSingle();
    if (!task) throw new Error("Pendência não encontrada ou sem acesso.");
    const { data: existing } = await db.from("task_completions").select("id").eq("id", r.id).maybeSingle();
    if (existing) throw new Error("Esta baixa já existe.");
    if (r.resolved_by_provider_id) {
      const { data: prov } = await db.from("service_providers").select("id").eq("id", r.resolved_by_provider_id).maybeSingle();
      if (!prov) throw new Error("Prestador inválido.");
    }
    if (r.reservation_id) {
      const { data: res } = await db
        .from("property_reservations").select("id").eq("id", r.reservation_id)
        .eq("property_id", (task as { property_id: string }).property_id).maybeSingle();
      if (!res) throw new Error("Reserva inválida.");
    }
    if (r.log_id) {
      const { data: log } = await db
        .from("guide_access_logs").select("id").eq("id", r.log_id)
        .eq("property_id", (task as { property_id: string }).property_id).maybeSingle();
      if (!log) throw new Error("Acesso inválido.");
    }
    const completedAt = new Date(r.completed_at);
    if (Number.isNaN(completedAt.getTime())) throw new Error("Data inválida.");
    const { error } = await db.from("task_completions").insert({
      id: r.id,
      task_id: r.task_id,
      log_id: r.log_id,
      reservation_id: r.reservation_id,
      amount_spent_cents: r.amount_spent_cents,
      completed_by: r.completed_by ?? context.userId,
      completed_at: completedAt.toISOString(),
      resolved_by_provider_id: r.resolved_by_provider_id,
      resolution_note: r.resolution_note,
      amount_due_cents: r.amount_due_cents ?? null,
      resolution_received: r.resolution_received ?? false,
      cost_payer: r.cost_payer ?? null,
      cost_payer_id: r.cost_payer_id ?? null,
      paid_by: r.paid_by ?? null,
      paid_by_id: r.paid_by_id ?? null,
      amount_paid_cents: r.amount_paid_cents ?? null,
      difference_cents: r.difference_cents ?? null,
      difference_to: r.difference_to ?? null,
      difference_to_id: r.difference_to_id ?? null,
    });
    if (error) throw new Error("Não foi possível desfazer.");
    return { ok: true };
  });

