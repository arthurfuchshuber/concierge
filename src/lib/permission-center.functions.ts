import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Permission Center (FASE 4.2) — ponte frontend → backend.
 *
 * Somente leitura. Toda validação de acesso acontece no servidor, através do
 * Authorization Runtime existente (`permission.guard.server.ts`).
 */

const TargetInput = z.object({ targetUserId: z.string().uuid(), ownerId: z.string().uuid().nullish() });
const OptionalTargetInput = z.object({
  targetUserId: z.string().uuid().nullish(),
  ownerId: z.string().uuid().nullish(),
});

/** Lista de usuários do contexto com resumo de acesso. */
export const parseGetPermissionCenterOverview = (i: unknown) => z.object({ ownerId: z.string().uuid().nullish() }).parse(i ?? {});
export const getPermissionCenterOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPermissionCenterOverview)
  .handler(async ({ data, context }) => runGetPermissionCenterOverview(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionCenterOverview = createServerOnlyFn(async (data: ReturnType<typeof parseGetPermissionCenterOverview>, context: ScreenContext) => {
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    const { loadCenterOverview } = await import("@/lib/permissions/permission.center.server");
    return loadCenterOverview(context.supabase, context.userId, ownerId);
  });


/** Detalhe de um usuário: roles → permissions → scopes → imóveis. */
export const parseGetPermissionCenterUser = (i: unknown) => TargetInput.parse(i);
export const getPermissionCenterUser = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPermissionCenterUser)
  .handler(async ({ data, context }) => runGetPermissionCenterUser(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionCenterUser = createServerOnlyFn(async (data: ReturnType<typeof parseGetPermissionCenterUser>, context: ScreenContext) => {
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    const { loadCenterUserDetail } = await import("@/lib/permissions/permission.center.server");
    return loadCenterUserDetail(context.supabase, context.userId, data.targetUserId, ownerId);
  });


/** Catálogo do Permission Registry (namespace, descrição, domínio, status). */
export const getPermissionCenterRegistry = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runGetPermissionCenterRegistry(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionCenterRegistry = createServerOnlyFn(async (_data: undefined, context: ScreenContext) => {
    const { loadCenterRegistry } = await import("@/lib/permissions/permission.center.server");
    return loadCenterRegistry(context.userId);
  });


/** Escopos disponíveis e imóveis vinculados. */
export const parseGetPermissionCenterScopes = (i: unknown) => OptionalTargetInput.parse(i ?? {});
export const getPermissionCenterScopes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPermissionCenterScopes)
  .handler(async ({ data, context }) => runGetPermissionCenterScopes(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionCenterScopes = createServerOnlyFn(async (data: ReturnType<typeof parseGetPermissionCenterScopes>, context: ScreenContext) => {
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    const { loadCenterScopes } = await import("@/lib/permissions/permission.center.server");
    return loadCenterScopes(context.supabase, context.userId, data.targetUserId ?? null, ownerId);
  });


/** Histórico de alterações de permissões do tenant. */
export const getPermissionCenterAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runGetPermissionCenterAudit(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionCenterAudit = createServerOnlyFn(async (_data: undefined, context: ScreenContext) => {
    const { loadCenterAudit } = await import("@/lib/permissions/permission.center.server");
    return loadCenterAudit(context.supabase, context.userId);
  });


/* ------------------------------------------------------------------------
 * FASE 4.3 — mutações (gestão de atribuições).
 * Toda validação administrativa acontece em permission.enforce.server.ts.
 * ---------------------------------------------------------------------- */

const RoleEnum = z.enum(["owner", "agent", "viewer"]);
const ScopeEnum = z.enum(["GLOBAL", "TENANT", "CLIENT", "PROPERTY", "RECORD"]);

/** Cria o acesso de um novo usuário (convite pendente). */
export const parseCreatePermissionCenterUser = (i: unknown) =>
    z.object({ email: z.string().trim().toLowerCase().email().max(200), role: RoleEnum }).parse(i);
export const createPermissionCenterUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCreatePermissionCenterUser)
  .handler(async ({ data, context }) => runCreatePermissionCenterUser(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runCreatePermissionCenterUser = createServerOnlyFn(async (data: ReturnType<typeof parseCreatePermissionCenterUser>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.createCenterUser(context.userId, data);
  });


/** Atribui um papel ao usuário. */
export const parseAssignPermissionCenterRole = (i: unknown) =>
    z.object({ targetUserId: z.string().uuid(), role: RoleEnum }).parse(i);
export const assignPermissionCenterRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAssignPermissionCenterRole)
  .handler(async ({ data, context }) => runAssignPermissionCenterRole(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runAssignPermissionCenterRole = createServerOnlyFn(async (data: ReturnType<typeof parseAssignPermissionCenterRole>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.updateCenterUserRole(context.userId, data);
  });


/** Remove o papel do usuário (rebaixa para Visualizador). */
export const parseRemovePermissionCenterRole = (i: unknown) => TargetInput.parse(i);
export const removePermissionCenterRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRemovePermissionCenterRole)
  .handler(async ({ data, context }) => runRemovePermissionCenterRole(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRemovePermissionCenterRole = createServerOnlyFn(async (data: ReturnType<typeof parseRemovePermissionCenterRole>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.removeCenterUserRole(context.userId, data);
  });


/** Ativa ou inativa o usuário. */
export const parseSetPermissionCenterUserStatus = (i: unknown) =>
    z.object({ targetUserId: z.string().uuid(), status: z.enum(["active", "revoked"]) }).parse(i);
export const setPermissionCenterUserStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetPermissionCenterUserStatus)
  .handler(async ({ data, context }) => runSetPermissionCenterUserStatus(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetPermissionCenterUserStatus = createServerOnlyFn(async (data: ReturnType<typeof parseSetPermissionCenterUserStatus>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.setCenterUserStatus(context.userId, data);
  });


/** Remove por completo o acesso do usuário. */
export const parseRemovePermissionCenterUser = (i: unknown) => TargetInput.parse(i);
export const removePermissionCenterUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRemovePermissionCenterUser)
  .handler(async ({ data, context }) => runRemovePermissionCenterUser(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRemovePermissionCenterUser = createServerOnlyFn(async (data: ReturnType<typeof parseRemovePermissionCenterUser>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.removeCenterUser(context.userId, data);
  });


/** Concede permissão direta. */
export const parseGrantPermissionCenterPermission = (i: unknown) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        namespace: z.string().min(1).max(200),
        level: z.enum(["NONE", "READ", "WRITE"]),
        scopeType: ScopeEnum.default("TENANT"),
        scopeId: z.string().nullish(),
      })
      .parse(i);
export const grantPermissionCenterPermission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGrantPermissionCenterPermission)
  .handler(async ({ data, context }) => runGrantPermissionCenterPermission(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGrantPermissionCenterPermission = createServerOnlyFn(async (data: ReturnType<typeof parseGrantPermissionCenterPermission>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.grantCenterPermission(context.userId, data);
  });


/** Remove permissão direta. */
export const parseRevokePermissionCenterPermission = (i: unknown) =>
    z.object({ targetUserId: z.string().uuid(), assignmentId: z.string().uuid() }).parse(i);
export const revokePermissionCenterPermission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRevokePermissionCenterPermission)
  .handler(async ({ data, context }) => runRevokePermissionCenterPermission(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRevokePermissionCenterPermission = createServerOnlyFn(async (data: ReturnType<typeof parseRevokePermissionCenterPermission>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.revokeCenterPermission(context.userId, data);
  });


/** Liga/desliga o modo "atende todas as residências". */
export const parseSetPermissionCenterAllProperties = (i: unknown) =>
    z.object({ targetUserId: z.string().uuid(), all: z.boolean() }).parse(i);
export const setPermissionCenterAllProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetPermissionCenterAllProperties)
  .handler(async ({ data, context }) => runSetPermissionCenterAllProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetPermissionCenterAllProperties = createServerOnlyFn(async (data: ReturnType<typeof parseSetPermissionCenterAllProperties>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.setCenterAllProperties(context.userId, data);
  });


/** Vincula/desvincula uma residência (escopo PROPERTY). */
export const parseSetPermissionCenterPropertyScope = (i: unknown) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        propertyId: z.string().uuid(),
        assigned: z.boolean(),
      })
      .parse(i);
export const setPermissionCenterPropertyScope = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetPermissionCenterPropertyScope)
  .handler(async ({ data, context }) => runSetPermissionCenterPropertyScope(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetPermissionCenterPropertyScope = createServerOnlyFn(async (data: ReturnType<typeof parseSetPermissionCenterPropertyScope>, context: ScreenContext) => {
    const m = await import("@/lib/permissions/permission.center.mutations.server");
    return m.setCenterPropertyScope(context.userId, data);
  });

