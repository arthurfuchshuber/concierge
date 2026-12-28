import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { PlanFeatures } from "@/lib/billing/plan";
import { resolveMemberPermissionMap } from "@/lib/member-permission-resolver";

export const MEMBER_PERMISSIONS = [
  "library_view",
  "library_edit",
  "ai_view",
  "ai_train",
  "chat_view",
  "chat_respond",
  "operation_view",
  "operation_edit",
  "guests_view",
  "guests_edit",
  "clients_manage",
  "trial_manage",
  "pricing_override",
  "financial_view",
] as const;
export type MemberPermission = (typeof MEMBER_PERMISSIONS)[number];

// Base "nenhuma permissão" (pessoa sem vínculo ativo). A regra de quem recebe o quê NÃO mora mais aqui:
// desde a Fase 53 (18/12/2026) ela está em `member-permission-resolver.ts`, espelho da função SQL
// `has_member_permission` (titular e co-titular: tudo; operador: tudo que não foi revogado, inclusive
// permissão nova; leitor: só ver; prestador de serviço: só ver a operação).
const DEFAULTS: Record<MemberPermission, boolean> = {
  library_view: false,
  library_edit: false,
  ai_view: false,
  ai_train: false,
  chat_view: false,
  chat_respond: false,
  operation_view: false,
  operation_edit: false,
  guests_view: false,
  guests_edit: false,
  clients_manage: false,
  trial_manage: false,
  pricing_override: false,
  financial_view: false,
};

export type PermissionArea = "library" | "ai" | "chat" | "operation" | "guests";

export const PERMISSION_AREAS: {
  area: PermissionArea;
  label: string;
  description: string;
  view: MemberPermission;
  edit: MemberPermission;
  editLabel: string;
}[] = [
  {
    area: "library",
    label: "Biblioteca & Guias",
    description: "Imóveis, manual da casa, recomendações, FAQs e checkout.",
    view: "library_view",
    edit: "library_edit",
    editLabel: "Criar e editar",
  },
  {
    area: "ai",
    label: "IA",
    description: "Comportamento, base de conhecimento e feedback de mensagens.",
    view: "ai_view",
    edit: "ai_train",
    editLabel: "Treinar e editar",
  },
  {
    area: "chat",
    label: "Atendimento",
    description: "Conversas com hóspedes no atendimento humano.",
    view: "chat_view",
    edit: "chat_respond",
    editLabel: "Assumir e responder",
  },
  {
    area: "operation",
    label: "Operação (Kanban)",
    description: "Dashboard, KPIs e cards de check-in, check-out e limpeza.",
    view: "operation_view",
    edit: "operation_edit",
    editLabel: "Marcar checks e editar horários",
  },
  {
    area: "guests",
    label: "Hóspedes",
    description: "Lista de hóspedes e dados coletados no primeiro acesso.",
    view: "guests_view",
    edit: "guests_edit",
    editLabel: "Editar e exportar",
  },
];

export const PERMISSION_META: Record<
  MemberPermission,
  { label: string; description: string; group: "operational" | "admin" }
> = {
  library_view: {
    label: "Ver biblioteca",
    description: "Ver guias, manual, recomendações, FAQs.",
    group: "operational",
  },
  library_edit: { label: "Editar biblioteca", description: "Criar/editar guias e conteúdo.", group: "operational" },
  ai_view: { label: "Ver IA", description: "Consultar base de conhecimento e comportamento.", group: "operational" },
  ai_train: { label: "Treinar IA", description: "Editar base, FAQs e comportamento.", group: "operational" },
  chat_view: { label: "Ver chat", description: "Ver conversas e histórico.", group: "operational" },
  chat_respond: {
    label: "Responder no chat",
    description: "Assumir e responder no atendimento humano.",
    group: "operational",
  },
  operation_view: { label: "Ver operação", description: "Ver dashboard, KPIs e Kanban.", group: "operational" },
  operation_edit: {
    label: "Agir na operação",
    description: "Marcar check-in/out/limpeza e editar horários.",
    group: "operational",
  },
  guests_view: { label: "Ver hóspedes", description: "Ver lista de hóspedes e captação.", group: "operational" },
  guests_edit: { label: "Editar hóspedes", description: "Editar e exportar dados de captação.", group: "operational" },
  clients_manage: {
    label: "Gerenciar clientes",
    description: "Alterar planos e informações de clientes.",
    group: "admin",
  },
  trial_manage: {
    label: "Alterar trial",
    description: "Alterar o período de trial free dos clientes.",
    group: "admin",
  },
  pricing_override: {
    label: "Personalizar recorrência",
    description: "Personalizar o valor da recorrência.",
    group: "admin",
  },
  // Fase 48 (13/12/2026): ver CPF/CNPJ, Pix e dados bancários inteiros de proprietários e prestadores.
  // Sem concessão (e enquanto o banco não conhecer o valor) o servidor sempre devolve mascarado.
  financial_view: {
    label: "Ver dados financeiros",
    description: "Ver CPF/CNPJ, chave Pix e dados bancários completos de proprietários e prestadores.",
    group: "admin",
  },
};

/**
 * Mapa permissão → feature do plano. Quando a feature não está presente no
 * plano do dono, o toggle é ocultado/desabilitado e o servidor recusa gravar.
 * Permissões sem mapeamento (null) são liberadas em qualquer plano.
 */
export const PERMISSION_FEATURE: Record<MemberPermission, keyof PlanFeatures | null> = {
  library_view: null,
  library_edit: null,
  ai_view: "ai",
  ai_train: "ai",
  chat_view: "humanHandoff",
  chat_respond: "humanHandoff",
  operation_view: null,
  operation_edit: null,
  guests_view: null,
  guests_edit: null,
  clients_manage: null,
  trial_manage: null,
  pricing_override: null,
  financial_view: null,
};

// Owner lists team members + full permission matrix
const ScopeInput = z.object({ accountOwnerId: z.string().uuid().optional() }).optional();

export const parseListMemberPermissions = (i: unknown) => ScopeInput.parse(i) ?? {};
export const listMemberPermissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListMemberPermissions)
  .handler(async ({ data, context }) => runListMemberPermissions(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListMemberPermissions = createServerOnlyFn(async (data: ReturnType<typeof parseListMemberPermissions>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { data: members } = await supabase
      .from("account_members")
      .select("id, member_user_id, role, status, created_at")
      .eq("owner_id", ownerId)
      .eq("status", "active")
      .order("created_at", { ascending: true });

    const { data: rows } = await supabase
      .from("account_member_permissions")
      .select("member_user_id, permission, granted")
      .eq("owner_id", ownerId);

    const ids = (members ?? []).map((m) => m.member_user_id as string);
    let profiles: Record<string, { email: string | null; full_name: string | null }> = {};
    if (ids.length) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: profs } = await supabaseAdmin.from("profiles").select("id, full_name, trade_name").in("id", ids);
      for (const p of profs ?? [])
        profiles[p.id as string] = { email: null, full_name: ((p.trade_name as string) || (p.full_name as string)) ?? null };
      const users = { users: await (await import("@/lib/admin-users.server")).listAllAuthUsers() };
      for (const u of users?.users ?? []) {
        if (ids.includes(u.id))
          profiles[u.id] = { email: u.email ?? null, full_name: profiles[u.id]?.full_name ?? null };
      }
    }

    // FASE 53: a matriz mostra o que o banco de fato concede (mesma regra de `has_member_permission`):
    // co-titular e operador ativos ficam com tudo que não foi revogado, inclusive permissão nova do catálogo;
    // prestador de serviço só vê a operação, mesmo que haja linha gravada para ele.
    const providerIds = await loadServiceProviderUserIds(ids);
    const explicitByMember: Record<string, Record<string, boolean>> = {};
    for (const r of rows ?? []) {
      const mid = r.member_user_id as string;
      (explicitByMember[mid] ??= {})[r.permission as string] = !!r.granted;
    }
    const matrix: Record<string, Record<MemberPermission, boolean>> = {};
    for (const m of members ?? []) {
      const mid = m.member_user_id as string;
      matrix[mid] = resolveMemberPermissionMap(
        MEMBER_PERMISSIONS,
        { isAccountOwner: mid === ownerId, memberRole: (m.role as string) ?? null, isServiceProvider: providerIds.has(mid) },
        explicitByMember[mid] ?? {},
      );
    }

    return { members: members ?? [], profiles, matrix, defaults: DEFAULTS, serviceProviderIds: [...providerIds] };
  });


const UpdateInput = z.object({
  accountOwnerId: z.string().uuid().optional(),
  memberUserId: z.string().uuid(),
  permission: z.enum(MEMBER_PERMISSIONS),
  granted: z.boolean(),
});

export const parseUpdateMemberPermission = (i: unknown) => UpdateInput.parse(i);
export const updateMemberPermission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpdateMemberPermission)
  .handler(async ({ data, context }) => runUpdateMemberPermission(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpdateMemberPermission = createServerOnlyFn(async (data: ReturnType<typeof parseUpdateMemberPermission>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.permissoes", { });
    // Ensure the target is actually a member of this account
    const { data: m } = await supabase
      .from("account_members")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("member_user_id", data.memberUserId)
      .eq("status", "active")
      .maybeSingle();
    if (!m) throw new Error("Membro não encontrado nesta conta.");

    // Trava por plano: só permite ligar a permissão se a feature correspondente
    // estiver liberada no plano do dono. Desligar é sempre permitido.
    const requiredFeature = PERMISSION_FEATURE[data.permission];
    if (data.granted && requiredFeature) {
      const { resolveUserPlan } = await import("@/lib/plan-guard.server");
      const plan = await resolveUserPlan(supabase, ownerId);
      if (!plan.features[requiredFeature]) {
        throw new Error("Esta permissão exige uma assinatura ativa.");
      }
    }

    // Cascata view↔edit: ligar EDIT liga o VIEW correspondente;
    // desligar VIEW desliga o EDIT correspondente. Mantém coerência.
    const area = PERMISSION_AREAS.find((a) => a.view === data.permission || a.edit === data.permission);
    const rowsToUpsert: {
      owner_id: string;
      member_user_id: string;
      permission: MemberPermission;
      granted: boolean;
      updated_by: string;
      updated_at: string;
    }[] = [
      {
        owner_id: ownerId,
        member_user_id: data.memberUserId,
        permission: data.permission,
        granted: data.granted,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
    ];
    if (area) {
      if (data.permission === area.edit && data.granted) {
        rowsToUpsert.push({
          owner_id: ownerId,
          member_user_id: data.memberUserId,
          permission: area.view,
          granted: true,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        });
      } else if (data.permission === area.view && !data.granted) {
        rowsToUpsert.push({
          owner_id: ownerId,
          member_user_id: data.memberUserId,
          permission: area.edit,
          granted: false,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        });
      }
    }

    // Gravação só pelo servidor, depois das conferências acima (membro ativo da conta, trava do plano):
    // a escrita direta na tabela pulava a trava do plano. Continua valendo só para o titular.
    if (userId !== ownerId) throw new Error("Somente o titular da conta pode alterar permissões da equipe.");
    const { supabaseAdmin: permDb } = await import("@/integrations/supabase/client.server");
    const { error } = await permDb
      .from("account_member_permissions")
      .upsert(rowsToUpsert as never, { onConflict: "owner_id,member_user_id,permission" });
    if (error) throw new Error(error.message);

    // Audit Trail: quem alterou, qual permissão, quem foi afetado, antes/depois.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { logSystemEvent } = await import("@/lib/audit/events.server");
      await logSystemEvent(supabaseAdmin, {
        tenantId: ownerId,
        userId,
        actorType: "OWNER",
        actorId: userId,
        actorRole: "owner",
        permissionSnapshot: { changed: rowsToUpsert.map((r) => ({ permission: r.permission, granted: r.granted })) },
        eventType: "permission_changed",
        eventCategory: "PERMISSIONS",
        entityType: "account_member_permissions",
        entityId: data.memberUserId,
        description: `Permissão ${data.permission} ${data.granted ? "concedida" : "removida"}`,
        reason: "Alteração manual de permissão de membro da equipe",
        source: "admin_panel",
        severity: "notice",
        metadata: { member_user_id: data.memberUserId, permission: data.permission, granted: data.granted },
      });
    } catch (e) {
      /* silent — audit failure never blocks permission change */
      console.warn("[permissions] Falha ao gravar auditoria de alteração de permissão:", e);
    }

    return { ok: true };
  });


// Any signed-in user: what can I do inside a given account?
const MyPermsInput = z.object({ ownerId: z.string().uuid() });

export const getMyPermissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => MyPermsInput.parse(i))
  .handler(async ({ data, context }) => {
    return runGetMyPermissions(data, context);
  });

/**
 * FASE 53: o que a pessoa logada pode fazer na conta `ownerId`, pela MESMA regra da função SQL.
 * Lê só as linhas da própria pessoa (filtro por owner + userId). Qualquer falha de leitura = nada concedido
 * (falha fechada), para que um erro nunca vire "tudo liberado" pela regra de permissão nova.
 */
export const runGetMyPermissions = createServerOnlyFn(
  async (data: { ownerId: string }, context: Pick<ScreenContext, "userId">) => {
    const { userId } = context;
    if (data.ownerId === userId) {
      const all = resolveMemberPermissionMap(
        MEMBER_PERMISSIONS,
        { isAccountOwner: true, memberRole: null, isServiceProvider: false },
        {},
      );
      return { isOwner: true, isPartner: false, permissions: all };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [member, rows, providers] = await Promise.all([
      supabaseAdmin
        .from("account_members")
        .select("role")
        .eq("owner_id", data.ownerId)
        .eq("member_user_id", userId)
        .eq("status", "active")
        .maybeSingle(),
      supabaseAdmin
        .from("account_member_permissions")
        .select("permission, granted")
        .eq("owner_id", data.ownerId)
        .eq("member_user_id", userId),
      supabaseAdmin.from("service_providers").select("id").eq("member_user_id", userId).limit(1),
    ]);
    if (member.error || rows.error || providers.error) return { isOwner: false, isPartner: false, permissions: { ...DEFAULTS } };
    const explicit: Record<string, boolean> = {};
    for (const r of rows.data ?? []) explicit[r.permission as string] = !!r.granted;
    const perms = resolveMemberPermissionMap(
      MEMBER_PERMISSIONS,
      {
        isAccountOwner: false,
        memberRole: (member.data?.role as string | undefined) ?? null,
        isServiceProvider: (providers.data ?? []).length > 0,
      },
      explicit,
    );
    // Sócio = co-titular ativo que não é prestador: altera o que é da empresa junto com o titular.
    const isPartner = member.data?.role === "owner" && (providers.data ?? []).length === 0;
    return { isOwner: false, isPartner, permissions: perms };
  },
);

/** Quem, entre `userIds`, é prestador de serviço (em qualquer conta, igual à função SQL). Falha = todos tratados como prestador (fechado). */
async function loadServiceProviderUserIds(userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("service_providers")
    .select("member_user_id")
    .in("member_user_id", userIds);
  if (error) return new Set(userIds);
  return new Set((data ?? []).map((r) => r.member_user_id as string).filter(Boolean));
}
