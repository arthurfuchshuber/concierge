import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { AccessLevel } from "@/lib/permissions/permission.types";

const ContextInput = z.object({
  context: z.enum(["account", "saas"]).default("account"),
});

const SubjectInput = ContextInput.extend({
  targetUserId: z.string().uuid(),
});

const SetInput = SubjectInput.extend({
  slug: z.string().min(1).max(200),
  level: z.enum(["NONE", "READ", "WRITE"]),
});

const CompareInput = ContextInput.extend({
  userA: z.string().uuid(),
  userB: z.string().uuid(),
});

/** Workspace completo: árvore dinâmica + usuários gerenciáveis + plano. */
export const parseGetPermissionWorkspace = (i: unknown) => ContextInput.parse(i ?? {});
export const getPermissionWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetPermissionWorkspace)
  .handler(async ({ data, context }) => runGetPermissionWorkspace(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetPermissionWorkspace = createServerOnlyFn(async (data: ReturnType<typeof parseGetPermissionWorkspace>, context: ScreenContext) => {
    const { resolvePermissionWorkspace } = await import("@/lib/permissions/permission.ui.server");
    return resolvePermissionWorkspace({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
    });
  });


/** Permissões gravadas para um usuário na nova estrutura. */
export const parseGetSubjectPermissions = (i: unknown) => SubjectInput.parse(i);
export const getSubjectPermissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetSubjectPermissions)
  .handler(async ({ data, context }) => runGetSubjectPermissions(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetSubjectPermissions = createServerOnlyFn(async (data: ReturnType<typeof parseGetSubjectPermissions>, context: ScreenContext) => {
    const { loadSubjectPermissions } = await import("@/lib/permissions/permission.ui.server");
    return loadSubjectPermissions({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      targetUserId: data.targetUserId,
    });
  });


/** Prévia da remoção em cascata antes de rebaixar um nó para "Sem acesso". */
export const parsePreviewPermissionCascade = (i: unknown) => SubjectInput.extend({ slug: z.string().min(1) }).parse(i);
export const previewPermissionCascade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parsePreviewPermissionCascade)
  .handler(async ({ data, context }) => runPreviewPermissionCascade(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runPreviewPermissionCascade = createServerOnlyFn(async (data: ReturnType<typeof parsePreviewPermissionCascade>, context: ScreenContext) => {
    const { previewSubjectCascade } = await import("@/lib/permissions/permission.ui.server");
    return previewSubjectCascade({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      targetUserId: data.targetUserId,
      slug: data.slug,
    });
  });


/** Grava um nível de acesso (com herança, cascata e auditoria). */
export const parseSetSubjectPermissionLevel = (i: unknown) => SetInput.parse(i);
export const setSubjectPermissionLevel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetSubjectPermissionLevel)
  .handler(async ({ data, context }) => runSetSubjectPermissionLevel(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetSubjectPermissionLevel = createServerOnlyFn(async (data: ReturnType<typeof parseSetSubjectPermissionLevel>, context: ScreenContext) => {
    const { writeSubjectPermission } = await import("@/lib/permissions/permission.ui.server");
    return writeSubjectPermission({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      targetUserId: data.targetUserId,
      slug: data.slug,
      level: data.level as AccessLevel,
    });
  });


/** Comparação de permissões entre dois usuários (somente leitura). */
export const parseComparePermissionSubjects = (i: unknown) => CompareInput.parse(i);
export const comparePermissionSubjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseComparePermissionSubjects)
  .handler(async ({ data, context }) => runComparePermissionSubjects(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runComparePermissionSubjects = createServerOnlyFn(async (data: ReturnType<typeof parseComparePermissionSubjects>, context: ScreenContext) => {
    const { compareSubjects } = await import("@/lib/permissions/permission.ui.server");
    return compareSubjects({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      userA: data.userA,
      userB: data.userB,
    });
  });


/** Auditoria das alterações realizadas na nova estrutura. */
export const parseListPermissionAudit = (i: unknown) => ContextInput.parse(i ?? {});
export const listPermissionAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListPermissionAudit)
  .handler(async ({ data, context }) => runListPermissionAudit(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListPermissionAudit = createServerOnlyFn(async (data: ReturnType<typeof parseListPermissionAudit>, context: ScreenContext) => {
    const { loadAudit } = await import("@/lib/permissions/permission.ui.server");
    return loadAudit({ kind: data.context, supabase: context.supabase, userId: context.userId });
  });


/* --------------------------------------------------- FASE 3.5: sync/escopos */

/** Dispara a sincronização oficial do Registry (Admin do SaaS). */
export const runPermissionRegistrySync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ContextInput.parse(i ?? {}))
  .handler(async ({ data, context }) => {
    const { runRegistrySync } = await import("@/lib/permissions/permission.ui.server");
    return runRegistrySync({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
    });
  });

/** Diagnóstico da árvore: consistência, Guardian e execuções recentes. */
export const getPermissionDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ContextInput.parse(i ?? {}))
  .handler(async ({ data, context }) => {
    const { loadRegistryDiagnostics } = await import("@/lib/permissions/permission.ui.server");
    return loadRegistryDiagnostics({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
    });
  });

/** Imóveis vinculados a um membro (escopo PROPERTY). */
export const parseGetSubjectProperties = (i: unknown) => SubjectInput.parse(i);
export const getSubjectProperties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetSubjectProperties)
  .handler(async ({ data, context }) => runGetSubjectProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetSubjectProperties = createServerOnlyFn(async (data: ReturnType<typeof parseGetSubjectProperties>, context: ScreenContext) => {
    const { loadUserProperties } = await import("@/lib/permissions/permission.ui.server");
    return loadUserProperties({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      targetUserId: data.targetUserId,
    });
  });


/** Vincula/desvincula um imóvel de um membro da equipe. */
export const parseSetSubjectProperty = (i: unknown) =>
    SubjectInput.extend({ propertyId: z.string().uuid(), assigned: z.boolean() }).parse(i);
export const setSubjectProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSetSubjectProperty)
  .handler(async ({ data, context }) => runSetSubjectProperty(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSetSubjectProperty = createServerOnlyFn(async (data: ReturnType<typeof parseSetSubjectProperty>, context: ScreenContext) => {
    const { writeUserProperty } = await import("@/lib/permissions/permission.ui.server");
    return writeUserProperty({
      kind: data.context,
      supabase: context.supabase,
      userId: context.userId,
      targetUserId: data.targetUserId,
      propertyId: data.propertyId,
      assigned: data.assigned,
    });
  });

