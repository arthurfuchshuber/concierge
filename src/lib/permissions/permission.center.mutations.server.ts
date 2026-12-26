/**
 * Permission Center (FASE 4.3) — camada de MUTAÇÃO.
 *
 * REGRAS DESTA FASE:
 *  - Nada do Registry, Guardian, Enforcement, escopos ou roles é alterado.
 *  - Apenas ATRIBUIÇÕES são criadas/removidas (usuários, roles, grants diretos,
 *    escopos e vínculos de imóvel).
 *  - Toda mutação passa obrigatoriamente por `permission.enforce.server.ts`
 *    (validação estrita: executor, tenant, escopo e permissão administrativa).
 *  - Toda mutação é auditada (usuário alterado, alteração, executor, data/hora).
 */
import { PERMISSION_CENTER_SLUG } from "./permission.center.server";
import { permissionRepository } from "./permission.repository.server";
import { resolveSubjectSnapshot, resolveTenantOf } from "./permission.resolve.server";
import { SCOPE_TYPES, type AccessLevel, type ScopeType } from "./permission.types";

export type MutationResult = { ok: true; message: string };

const ACCOUNT_ROLES = ["owner", "agent", "viewer"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

const ROLE_LABEL: Record<string, string> = {
  owner: "Titular da conta",
  agent: "Atendente",
  viewer: "Visualizador",
};

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/* ---------------------------------------------------------------- guarda */

type CenterWriteContext = {
  actorId: string;
  actorName: string | null;
  tenantId: string;
};

/**
 * Validação administrativa obrigatória para QUALQUER mutação do centro.
 * Diferente da leitura, aqui a decisão é aplicada de forma estrita: mesmo em
 * modo progressivo, uma negação do guard bloqueia a operação.
 */
async function assertCenterWrite(
  actorId: string,
  scope: { scopeType?: ScopeType; scopeId?: string | null } = {},
): Promise<CenterWriteContext> {
  const { requireAccess, PermissionEnforcementError } = await import("./permission.enforce.server");
  const snapshot = await resolveSubjectSnapshot(actorId);

  const decision = await requireAccess(actorId, PERMISSION_CENTER_SLUG, {
    snapshot,
    required: "WRITE",
    operation: "permission-center:write",
    ...(scope.scopeType === "PROPERTY" && scope.scopeId ? { propertyId: scope.scopeId } : {}),
    ...(scope.scopeType === "RECORD" && scope.scopeId ? { recordId: scope.scopeId } : {}),
  });

  if (!decision.allowed) throw new PermissionEnforcementError(decision);

  const client = await db();
  const { data: profile } = await client
    .from("profiles")
    .select("full_name, trade_name")
    .eq("id", actorId)
    .maybeSingle();

  return {
    actorId,
    actorName: ((profile?.trade_name as string) || (profile?.full_name as string)) ?? null,
    tenantId: snapshot.subject.tenantId,
  };
}

export const SELF_PERMISSION_MESSAGE = "Você não pode alterar as suas próprias permissões. Peça ao titular da conta.";

/** Ninguém muda o próprio acesso (papel, permissão, imóveis, situação); o titular já tem tudo. */
function assertNotSelf(ctx: CenterWriteContext, targetUserId: string) {
  if (targetUserId === ctx.actorId && ctx.actorId !== ctx.tenantId) throw new Error(SELF_PERMISSION_MESSAGE);
}

/** O alvo precisa pertencer ao mesmo tenant do executor. */
async function assertSameTenant(tenantId: string, targetUserId: string) {
  if (targetUserId === tenantId) return "owner";
  const client = await db();
  const { data } = await client
    .from("account_members")
    .select("role")
    .eq("owner_id", tenantId)
    .eq("member_user_id", targetUserId)
    .maybeSingle();
  if (!data) throw new Error("Usuário não pertence a esta conta.");
  return (data.role as string) ?? "agent";
}

async function audit(
  ctx: CenterWriteContext,
  input: {
    targetUserId?: string | null;
    action: string;
    permissionNodeId?: string | null;
    previous?: AccessLevel | null;
    next?: AccessLevel | null;
    scopeType?: ScopeType | null;
    scopeId?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  await permissionRepository.recordAudit({
    tenantId: ctx.tenantId,
    actorId: ctx.actorId,
    actorName: ctx.actorName,
    targetUserId: input.targetUserId ?? null,
    permissionNodeId: input.permissionNodeId ?? null,
    previousAccessLevel: input.previous ?? null,
    newAccessLevel: input.next ?? null,
    scopeType: input.scopeType ?? null,
    scopeId: input.scopeId ?? null,
    action: input.action,
    metadata: { ...(input.metadata ?? {}), at: new Date().toISOString() },
  });
}

/* ------------------------------------------------------------- usuários */

/** Cria o acesso de um novo usuário (convite pendente na conta). */
export async function createCenterUser(
  actorId: string,
  input: { email: string; role: AccountRole },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  /* SÓ O TITULAR CRIA OUTRO TITULAR (23/09/2026). Sem isto, quem administra
     permissões podia convidar alguém já como titular e perder o controle da
     conta para essa pessoa. */
  if (input.role === "owner" && ctx.actorId !== ctx.tenantId) {
    throw new Error("Somente o titular da conta pode conceder o papel de titular.");
  }
  const email = input.email.trim().toLowerCase();
  const client = await db();


  const { data: existing } = await client
    .from("account_member_invites")
    .select("id")
    .eq("owner_id", ctx.tenantId)
    .eq("email", email)
    .eq("status", "pending")
    .maybeSingle();

  if (!existing) {
    const { error } = await client.from("account_member_invites").insert({
      owner_id: ctx.tenantId,
      email,
      role: input.role,
      invited_by: ctx.actorId,
    } as never);
    if (error) throw new Error(error.message);
  }

  await audit(ctx, {
    action: "user.create",
    metadata: { email, role: input.role, roleLabel: ROLE_LABEL[input.role] },
  });
  return { ok: true, message: `Convite de acesso criado para ${email}.` };
}

/** Atualiza o papel do usuário dentro da conta. */
export async function updateCenterUserRole(
  actorId: string,
  input: { targetUserId: string; role: AccountRole },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  if (input.targetUserId === ctx.tenantId) throw new Error("O papel do titular da conta não pode ser alterado.");
  // Promover alguém a titular só o titular faz (mesma regra do convite).
  if (input.role === "owner" && ctx.actorId !== ctx.tenantId) {
    throw new Error("Somente o titular da conta pode conceder o papel de titular.");
  }
  assertNotSelf(ctx, input.targetUserId);
  const previousRole = await assertSameTenant(ctx.tenantId, input.targetUserId);


  const client = await db();
  const { error } = await client
    .from("account_members")
    .update({ role: input.role } as never)
    .eq("owner_id", ctx.tenantId)
    .eq("member_user_id", input.targetUserId);
  if (error) throw new Error(error.message);

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: "role.assign",
    metadata: { previousRole, role: input.role, roleLabel: ROLE_LABEL[input.role] },
  });
  return { ok: true, message: `Papel atualizado para ${ROLE_LABEL[input.role] ?? input.role}.` };
}

/** Remove o papel atual, rebaixando o usuário para o papel mínimo (viewer). */
export async function removeCenterUserRole(
  actorId: string,
  input: { targetUserId: string },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  if (input.targetUserId === ctx.tenantId) throw new Error("O papel do titular da conta não pode ser removido.");
  assertNotSelf(ctx, input.targetUserId);
  const previousRole = await assertSameTenant(ctx.tenantId, input.targetUserId);

  const client = await db();
  const { error } = await client
    .from("account_members")
    .update({ role: "viewer" } as never)
    .eq("owner_id", ctx.tenantId)
    .eq("member_user_id", input.targetUserId);
  if (error) throw new Error(error.message);

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: "role.remove",
    metadata: { previousRole },
  });
  return { ok: true, message: "Papel removido. O usuário ficou como Visualizador." };
}

/** Ativa ou inativa o usuário. Usuário inativo não recebe nenhum acesso. */
export async function setCenterUserStatus(
  actorId: string,
  input: { targetUserId: string; status: "active" | "revoked" },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  if (input.targetUserId === ctx.tenantId) throw new Error("O titular da conta não pode ser inativado.");
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);

  const client = await db();
  if (input.status === "active") {
    // Reativar exige plano vigente (a gravação abaixo usa a chave de serviço, que o gatilho do banco não confere).
    const { planAllowsTeamAccess, MSG_REACTIVATE_NEEDS_PLAN } = await import("./team-plan");
    const { data: plans, error: planError } = await client
      .from("subscriptions")
      .select("status, current_period_end, trial_ends_at, created_at")
      .eq("user_id", ctx.tenantId);
    if (planError) throw new Error(ACCESS_CHANGE_FAILED);
    if (!((plans ?? []) as never[]).some((p) => planAllowsTeamAccess(p))) throw new Error(MSG_REACTIVATE_NEEDS_PLAN);
  }
  const { error } = await client
    .from("account_members")
    .update({ status: input.status } as never)
    .eq("owner_id", ctx.tenantId)
    .eq("member_user_id", input.targetUserId);
  if (error) throw new Error(error.message);

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: input.status === "active" ? "user.activate" : "user.deactivate",
    metadata: { status: input.status },
  });
  return {
    ok: true,
    message: input.status === "active" ? "Usuário ativado." : "Usuário inativado — acesso suspenso.",
  };
}

const ACCESS_CHANGE_FAILED = "Não conseguimos concluir esta mudança de acesso agora. Tente de novo.";

/** Remove por completo o acesso do usuário à conta (membro + atribuições). */
export async function removeCenterUser(
  actorId: string,
  input: { targetUserId: string },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  if (input.targetUserId === ctx.tenantId) throw new Error("O titular da conta não pode ser removido.");
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);

  const client = await db();
  // M5.6: cada etapa confere a recusa do banco. Falhou no meio, a pessoa segue na lista e basta repetir a remoção.
  const { error: permsError } = await client
    .from("permission_assignments")
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq("user_id", input.targetUserId);
  if (permsError) throw new Error(ACCESS_CHANGE_FAILED);
  const { error: propsError } = await client
    .from("property_assignments")
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq("user_id", input.targetUserId);
  if (propsError) throw new Error(ACCESS_CHANGE_FAILED);
  const { error } = await client
    .from("account_members")
    .delete()
    .eq("owner_id", ctx.tenantId)
    .eq("member_user_id", input.targetUserId);
  if (error) throw new Error(error.message);

  await audit(ctx, { targetUserId: input.targetUserId, action: "user.remove" });
  return { ok: true, message: "Acesso removido da conta." };
}

/* -------------------------------------------------- permissões diretas */

async function nodeIdOf(namespace: string): Promise<string> {
  const map = await permissionRepository.nodeIdBySlug();
  const id = map[namespace];
  if (!id) throw new Error(`Permissão desconhecida: ${namespace}`);
  return id;
}

/**
 * Concede (ou nega explicitamente) uma permissão diretamente ao usuário.
 * Nível `NONE` grava uma negação explícita, que vence a herança do papel.
 */
export async function grantCenterPermission(
  actorId: string,
  input: {
    targetUserId: string;
    namespace: string;
    level: AccessLevel;
    scopeType?: ScopeType;
    scopeId?: string | null;
  },
): Promise<MutationResult> {
  const scopeType = input.scopeType ?? "TENANT";
  if (!SCOPE_TYPES.includes(scopeType)) throw new Error("Escopo inválido.");
  const ctx = await assertCenterWrite(actorId, { scopeType, scopeId: input.scopeId ?? null });
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);

  const nodeId = await nodeIdOf(input.namespace);
  const before = (await permissionRepository.listAssignments(ctx.tenantId, input.targetUserId)).find(
    (a) => a.permission_node_id === nodeId && a.scope_type === scopeType,
  );

  await permissionRepository.upsertAssignment({
    tenantId: ctx.tenantId,
    userId: input.targetUserId,
    permissionNodeId: nodeId,
    accessLevel: input.level,
    scopeType,
    scopeId: input.scopeId ?? null,
    createdBy: ctx.actorId,
  });

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: input.level === "NONE" ? "permission.deny" : "permission.grant",
    permissionNodeId: nodeId,
    previous: before?.access_level ?? "NONE",
    next: input.level,
    scopeType,
    scopeId: input.scopeId ?? null,
    metadata: { namespace: input.namespace },
  });
  return {
    ok: true,
    message:
      input.level === "NONE"
        ? "Acesso removido para esta área."
        : `Permissão ${input.namespace} concedida (${input.level}).`,
  };
}


/** Remove uma permissão direta. A herança por papel permanece intacta. */
export async function revokeCenterPermission(
  actorId: string,
  input: { targetUserId: string; assignmentId: string },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);

  const assignments = await permissionRepository.listAssignments(ctx.tenantId, input.targetUserId);
  const target = assignments.find((a) => a.id === input.assignmentId);
  if (!target) throw new Error("Atribuição não encontrada nesta conta.");

  await permissionRepository.deleteAssignment(ctx.tenantId, input.assignmentId);

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: "permission.revoke",
    permissionNodeId: target.permission_node_id,
    previous: target.access_level,
    next: "NONE",
    scopeType: target.scope_type,
    scopeId: target.scope_id,
  });
  return { ok: true, message: "Permissão direta removida." };
}

/* ------------------------------------------------------------- escopos */

/**
 * Vincula ou desvincula um imóvel do usuário.
 * O imóvel é SEMPRE escopo — nenhuma permissão é criada por imóvel.
 */
/**
 * Sai do modo "atende todas as residências": grava um vínculo explícito para
 * cada imóvel da conta (exceto os excluídos) e desliga a flag.
 */
async function materializeAllProperties(
  tenantId: string,
  targetUserId: string,
  actorId: string,
  except: string[] = [],
) {
  const client = await db();
  const { data: props, error: propsError } = await client
    .from("properties")
    .select("id")
    .eq("owner_id", tenantId);
  // Sem a lista, desligar "todas as residências" deixaria a pessoa sem nenhuma: nada muda.
  if (propsError) throw new Error(ACCESS_CHANGE_FAILED);
  const ids = ((props ?? []) as Array<{ id: string }>)
    .map((p) => p.id)
    .filter((id) => !except.includes(id));
  for (const id of ids) {
    await permissionRepository.upsertPropertyAssignment({
      tenantId,
      propertyId: id,
      userId: targetUserId,
      createdBy: actorId,
    });
  }
  const { error: flagError } = await client
    .from("account_members")
    .update({ all_properties: false } as never)
    .eq("owner_id", tenantId)
    .eq("member_user_id", targetUserId);
  if (flagError) throw new Error(ACCESS_CHANGE_FAILED);
}

/** Liga/desliga o modo "atende todas as residências" de um usuário da equipe. */
export async function setCenterAllProperties(
  actorId: string,
  input: { targetUserId: string; all: boolean },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId);
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);
  if (input.targetUserId === ctx.tenantId) {
    return { ok: true, message: "O titular da conta já atende todas as residências." };
  }
  if (input.targetUserId === ctx.actorId) {
    throw new Error("Você não pode alterar o próprio alcance de residências.");
  }

  const client = await db();
  if (input.all) {
    const { error } = await client
      .from("account_members")
      .update({ all_properties: true } as never)
      .eq("owner_id", ctx.tenantId)
      .eq("member_user_id", input.targetUserId);
    if (error) throw new Error(ACCESS_CHANGE_FAILED);
  } else {
    await materializeAllProperties(ctx.tenantId, input.targetUserId, ctx.actorId);
  }

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: input.all ? "scope.property.all.on" : "scope.property.all.off",
    scopeType: "PROPERTY",
    metadata: { all: input.all },
  });
  return {
    ok: true,
    message: input.all
      ? "Agora esta pessoa atende todas as residências, inclusive as futuras."
      : "Agora você escolhe quais residências esta pessoa atende.",
  };
}

export async function setCenterPropertyScope(
  actorId: string,
  input: { targetUserId: string; propertyId: string; assigned: boolean },
): Promise<MutationResult> {
  const ctx = await assertCenterWrite(actorId, { scopeType: "PROPERTY", scopeId: input.propertyId });
  assertNotSelf(ctx, input.targetUserId);
  await assertSameTenant(ctx.tenantId, input.targetUserId);

  const client = await db();
  const { data: property } = await client
    .from("properties")
    .select("id, name")
    .eq("id", input.propertyId)
    .eq("owner_id", ctx.tenantId)
    .maybeSingle();
  if (!property) throw new Error("Residência não pertence a esta conta.");

  // Se a pessoa está no modo "todas as residências" e alguém desmarca uma,
  // materializamos a lista atual (todas menos essa) e saímos do modo "todas".
  const { data: member } = await client
    .from("account_members")
    .select("all_properties")
    .eq("owner_id", ctx.tenantId)
    .eq("member_user_id", input.targetUserId)
    .maybeSingle();
  const isAll = (member as { all_properties?: boolean | null } | null)?.all_properties !== false;
  if (isAll && input.targetUserId !== ctx.tenantId) {
    if (input.assigned) {
      return { ok: true, message: "Esta pessoa já atende todas as residências." };
    }
    await materializeAllProperties(ctx.tenantId, input.targetUserId, ctx.actorId, [
      input.propertyId,
    ]);
  }

  if (input.assigned) {
    await permissionRepository.upsertPropertyAssignment({
      tenantId: ctx.tenantId,
      propertyId: input.propertyId,
      userId: input.targetUserId,
      createdBy: ctx.actorId,
    });
  } else {
    await permissionRepository.deletePropertyAssignment(
      ctx.tenantId,
      input.propertyId,
      input.targetUserId,
    );
  }

  await audit(ctx, {
    targetUserId: input.targetUserId,
    action: input.assigned ? "scope.property.assign" : "scope.property.remove",
    scopeType: "PROPERTY",
    scopeId: input.propertyId,
    metadata: { propertyName: (property.name as string) ?? null },
  });
  return {
    ok: true,
    message: input.assigned ? "Residência vinculada ao usuário." : "Vínculo com a residência removido.",
  };
}
