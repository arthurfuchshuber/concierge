import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { INVITE_QUOTA_MESSAGE, inviteResendDue, inviteSendsLeft } from "@/lib/invite-resend";


/**
 * E-mails de convite enviados pela conta na última hora (Fase 49). Cada convite manda no máximo um e-mail por hora,
 * e o envio (criação ou reenvio) grava `created_at`/`updated_at`; por isso, contar os convites criados OU tocados na
 * última hora dá o número de envios (revogar/aceitar também tocam `updated_at`: a conta erra para o lado seguro).
 * Lido com o cliente do servidor para não depender da RLS de quem chama.
 */
async function invitesSentLastHour(ownerId: string): Promise<number | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(Date.now() - 60 * 60_000).toISOString();
  const { count, error } = await supabaseAdmin
    .from("account_member_invites")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .or(`created_at.gte.${since},updated_at.gte.${since}`);
  return error ? null : (count ?? null);
}

async function assertInviteSendQuota(ownerId: string): Promise<number> {
  const left = inviteSendsLeft(await invitesSentLastHour(ownerId));
  if (left <= 0) throw new Error(INVITE_QUOTA_MESSAGE);
  return left;
}

// Members of my account (I'm the owner)
const ScopeInput = z.object({ accountOwnerId: z.string().uuid().optional() }).optional();

export const parseListMyTeam = (i: unknown) => ScopeInput.parse(i) ?? {};
export const listMyTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListMyTeam)
  .handler(async ({ data, context }) => runListMyTeam(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListMyTeam = createServerOnlyFn(async (data: ReturnType<typeof parseListMyTeam>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const [{ data: members }, { data: invites }] = await Promise.all([
      supabase
        .from("account_members")
        .select("id, member_user_id, role, status, created_at")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: true }),
      supabase
        .from("account_member_invites")
        .select("id, email, role, status, expires_at, created_at")
        .eq("owner_id", ownerId)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);
    // Enrich member emails via admin (RLS blocks reading auth.users)
    const ids = (members ?? []).map((m) => m.member_user_id as string);
    let emails: Record<string, { email: string | null; full_name: string | null }> = {};
    if (ids.length) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, trade_name")
        .in("id", ids);
      for (const p of profs ?? []) emails[p.id as string] = { email: null, full_name: ((p.trade_name as string) || (p.full_name as string)) ?? null };
      // Fetch emails
      const users = { users: await (await import("@/lib/admin-users.server")).listAllAuthUsers() };
      for (const u of users?.users ?? []) {
        if (ids.includes(u.id)) emails[u.id] = { email: u.email ?? null, full_name: emails[u.id]?.full_name ?? null };
      }
    }
    return { members: members ?? [], invites: invites ?? [], profiles: emails };
  });


const InviteInput = z.object({
  accountOwnerId: z.string().uuid().optional(),
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(["owner", "agent", "viewer"]).default("agent"),
});

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // getUserByEmail via listUsers filter (admin API doesn't expose direct lookup)
  const found = await (await import("@/lib/admin-users.server")).findAuthUserByEmail(email);
  return found?.id ?? null;
}

async function sendAccountInviteEmail(
  email: string,
  inviterName: string | null,
  opts?: { existingUser?: boolean; expiresAt?: string | null; inviteId?: string | null },
) {
  const { sendBrandedAccountInvite } = await import("@/lib/team-invite-email.server");
  await sendBrandedAccountInvite({
    email,
    inviterName,
    existingUser: !!opts?.existingUser,
    expiresAt: opts?.expiresAt ?? null,
    inviteId: opts?.inviteId ?? null,
  });
  return { sent: true, via: "app-email" as const };
}






export const parseInviteTeamMember = (i: unknown) => InviteInput.parse(i);
export const inviteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseInviteTeamMember)
  .handler(async ({ data, context }) => runInviteTeamMember(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runInviteTeamMember = createServerOnlyFn(async (data: ReturnType<typeof parseInviteTeamMember>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.write", { tenantId: ownerId });
    const { requireOutboundEmailAuthority } = await import("@/lib/outbound-email-guard.server");
    await requireOutboundEmailAuthority(supabase, userId, ownerId);
    /* SÓ O TITULAR CRIA OUTRO TITULAR (23/09/2026).
       Quem administra a equipe podia convidar alguém já como "titular" e, com
       isso, entregar o controle da conta inteira. O papel de titular agora só
       pode ser dado por quem é o titular da conta. */
    if (data.role === "owner" && userId !== ownerId) {
      throw new Error("Somente o titular da conta pode conceder o papel de titular.");
    }

    // Check plan limit
    const { resolveUserPlan } = await import("@/lib/plan-guard.server");
    const plan = await resolveUserPlan(supabase, ownerId);
    if (!plan.hasAccess) {
      throw new Error("Convidar atendentes requer uma assinatura ativa.");
    }
    /* TETO DE CONVITES (26/11/2026): no máximo 20 convites por conta em 24h,
       para que o convite não vire canal de envio em massa de e-mails. */
    const desde = new Date(Date.now() - 86_400_000).toISOString();
    const { count: recentes } = await supabase
      .from("account_member_invites")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gte("created_at", desde);
    if (recentes == null) throw new Error("Não foi possível validar o limite de convites.");
    if (recentes >= 20) {
      throw new Error("Limite de 20 convites em 24 horas atingido. Tente novamente amanhã.");
    }
    await assertInviteSendQuota(ownerId);
    // Assinatura ativa: atendentes ilimitados.
    // FASE 53: convite como co-titular (`owner`) ou operador (`agent`) nasce com TODAS as permissões. O convite
    // ainda não tem usuário; as linhas são gravadas quando a pessoa aceita (`acceptMyInvite` →
    // `seedAllPermissionsForMember`) e, até lá ou se a gravação falhar, a função SQL `has_member_permission`
    // já concede por padrão. Prestador de serviço nunca recebe (salvaguarda da Fase 52).
    const { data: inserted, error } = await supabase
      .from("account_member_invites")
      .insert({ owner_id: ownerId, email: data.email, role: data.role, invited_by: userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Look up inviter's name for a nicer email
    const { data: inviter } = await supabase
      .from("profiles")
      .select("full_name, trade_name")
      .eq("id", ownerId)
      .maybeSingle();

    // Invites always stay pending until the recipient explicitly accepts via
    // the PendingInviteDialog — even when the e-mail already belongs to a
    // Sigma user. Previously we auto-accepted for existing users, which
    // silently added them to the account without their consent.
    const existingUserId = await findUserIdByEmail(data.email);
    const inviterName = ((inviter?.trade_name as string) || (inviter?.full_name as string)) ?? null;
    try {
      await sendAccountInviteEmail(data.email, inviterName, {
        existingUser: !!existingUserId,
        inviteId: inserted.id as string,
      });
      return {
        ok: true,
        id: inserted.id,
        emailSent: true,
        autoAccepted: false,
      };

    } catch (e) {
      /* silent — email dispatch failure preserves recorded invite; owner can resend from pending list */
      return {
        ok: true,
        id: inserted.id,
        emailSent: false,
        autoAccepted: false,
        emailError: (e as Error).message,
      };
    }

  });



const RevokeInput = z.object({ accountOwnerId: z.string().uuid().optional(), inviteId: z.string().uuid() });

export const parseRevokeTeamInvite = (i: unknown) => RevokeInput.parse(i);
export const revokeTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRevokeTeamInvite)
  .handler(async ({ data, context }) => runRevokeTeamInvite(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRevokeTeamInvite = createServerOnlyFn(async (data: ReturnType<typeof parseRevokeTeamInvite>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { error } = await supabase
      .from("account_member_invites")
      .update({ status: "revoked" })
      .eq("id", data.inviteId)
      .eq("owner_id", ownerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });


export const parseResendTeamInvite = (i: unknown) => RevokeInput.parse(i);
export const resendTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseResendTeamInvite)
  .handler(async ({ data, context }) => runResendTeamInvite(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runResendTeamInvite = createServerOnlyFn(async (data: ReturnType<typeof parseResendTeamInvite>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    // Reenviar e-mail em nome da conta: só titular/co-titular ou admin.
    const { requireOutboundEmailAuthority } = await import("@/lib/outbound-email-guard.server");
    await requireOutboundEmailAuthority(supabase, userId, ownerId);
    const { data: inv, error } = await supabase
      .from("account_member_invites")
      .select("id, email, status, expires_at, invited_by, updated_at")
      .eq("id", data.inviteId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!inv) throw new Error("Convite não encontrado.");
    if (inv.invited_by && inv.invited_by !== ownerId && inv.invited_by !== userId) {
      throw new Error("Somente quem criou o convite ou o titular pode reenviá-lo.");
    }
    if (inv.status !== "pending") throw new Error("Este convite não está mais pendente.");
    // Claim atomically: simultaneous requests cannot both dispatch the invitation.
    if (!inviteResendDue(inv.updated_at, Date.now())) {
      throw new Error("Aguarde uma hora antes de reenviar este convite.");
    }
    await assertInviteSendQuota(ownerId);

    // Refresh expiration to give the recipient another 7 days
    const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: claimed, error: claimError } = await supabase
      .from("account_member_invites")
      .update({ expires_at: newExpiry, updated_at: new Date().toISOString() })
      .eq("id", inv.id)
      .eq("owner_id", ownerId)
      .eq("status", "pending")
      .eq("updated_at", inv.updated_at)
      .select("id")
      .maybeSingle();
    if (claimError || !claimed) throw new Error("Este convite já foi reenviado. Tente mais tarde.");
    const { data: inviter } = await supabase
      .from("profiles")
      .select("full_name, trade_name")
      .eq("id", ownerId)
      .maybeSingle();
    // Recipient must accept explicitly via the PendingInviteDialog — even if
    // they already have a Sigma account. We simply refresh the expiration and
    // (optionally) resend the branded invite e-mail.
    const existingUserId = await findUserIdByEmail(inv.email as string);
    const inviterName = ((inviter?.trade_name as string) || (inviter?.full_name as string)) ?? null;
    await sendAccountInviteEmail(inv.email as string, inviterName, {
      existingUser: !!existingUserId,
      expiresAt: newExpiry,
      inviteId: inv.id as string,
    });
    return { ok: true, autoAccepted: false, emailSent: true };




  });


/**
 * Gera um link direto de acesso para o convidado — usado quando o e-mail não
 * chega (filtro de spam do provedor do destinatário). O titular copia e envia
 * pelo canal que preferir (WhatsApp, etc).
 */
export const parseGetTeamInviteLink = (i: unknown) => RevokeInput.parse(i);
export const getTeamInviteLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetTeamInviteLink)
  .handler(async ({ data, context }) => runGetTeamInviteLink(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetTeamInviteLink = createServerOnlyFn(async (data: ReturnType<typeof parseGetTeamInviteLink>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.write", {});
    const { requireOutboundEmailAuthority } = await import("@/lib/outbound-email-guard.server");
    await requireOutboundEmailAuthority(supabase, userId, ownerId);
    const { data: inv, error } = await supabase
      .from("account_member_invites")
      .select("id, email, status")
      .eq("id", data.inviteId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!inv) throw new Error("Convite não encontrado.");
    if (inv.status !== "pending") throw new Error("Este convite não está mais pendente.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveSiteUrl } = await import("@/lib/team-invite-email.server");
    const email = inv.email as string;
    const existingUserId = await findUserIdByEmail(email);
    // Quem já tem conta entra com a própria senha: nunca geramos link de login
    // (magic link) em nome de outra pessoa.
    if (existingUserId) {
      return { ok: true, url: `${resolveSiteUrl()}/auth`, email };
    }
    const redirectTo = `${resolveSiteUrl()}/definir-senha`;
    const { data: link, error: linkErr } = await supabaseAdmin.auth.admin.generateLink(
      { type: "invite", email, options: { redirectTo } },
    );
    if (linkErr) throw new Error(linkErr.message);
    const url = link?.properties?.action_link;
    if (!url) throw new Error("Não foi possível gerar o link de acesso.");
    return { ok: true, url, email };
  });


/**
 * Reenvia o e-mail de convite para TODOS os convites pendentes da conta,
 * renovando a validade de cada um.
 */
/** Intervalo mínimo entre dois e-mails do mesmo convite no reenvio em massa. */
const RESEND_COOLDOWN_MS = 60 * 60_000;
/** Teto de e-mails por rodada do reenvio em massa. */
const RESEND_ALL_MAX = 50;

export const parseResendAllPendingInvites = (i: unknown) => ScopeInput.parse(i) ?? {};
export const resendAllPendingInvites = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseResendAllPendingInvites)
  .handler(async ({ data, context }) => runResendAllPendingInvites(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runResendAllPendingInvites = createServerOnlyFn(async (data: ReturnType<typeof parseResendAllPendingInvites>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.write", {});
    const { requireOutboundEmailAuthority } = await import("@/lib/outbound-email-guard.server");
    await requireOutboundEmailAuthority(supabase, userId, ownerId);

    const { data: allInvites, error } = await supabase
      .from("account_member_invites")
      .select("id, email, expires_at, invited_by, updated_at")
      .eq("owner_id", ownerId)
      .eq("status", "pending");
    if (error) throw new Error(error.message);
    // Só reenvia convites criados por quem responde pela conta (titular ou quem reenvia).
    const eligible = (allInvites ?? []).filter(
      (inv) => !inv.invited_by || inv.invited_by === ownerId || inv.invited_by === userId,
    );
    // FREIO DE REENVIO EM MASSA (16/12/2026, segurança): cada convite recebe no máximo
    // um e-mail por hora (o envio e a criação atualizam `updated_at`) e uma rodada
    // envia no máximo RESEND_ALL_MAX; o remetente da conta não vira disparador em laço.
    const cutoff = Date.now() - RESEND_COOLDOWN_MS;
    const due = eligible.filter((inv) => inviteResendDue(inv.updated_at, cutoff + RESEND_COOLDOWN_MS));
    // Fase 49: a rodada também respeita o teto de e-mails de convite por hora da conta.
    const left = due.length ? await assertInviteSendQuota(ownerId) : 0;
    const invites = due.slice(0, Math.min(RESEND_ALL_MAX, left));
    const skipped = eligible.length - invites.length;

    const { data: inviter } = await supabase
      .from("profiles")
      .select("full_name, trade_name")
      .eq("id", ownerId)
      .maybeSingle();
    const inviterName =
      ((inviter?.trade_name as string) || (inviter?.full_name as string)) ?? null;

    const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    let sent = 0;
    const failed: Array<{ email: string; error: string }> = [];

    for (const inv of invites ?? []) {
      const email = inv.email as string;
      try {
        const { data: claimed, error: claimError } = await supabase
          .from("account_member_invites")
          .update({ expires_at: newExpiry, updated_at: new Date().toISOString() })
          .eq("id", inv.id as string)
          .eq("owner_id", ownerId)
          .eq("status", "pending")
          .eq("updated_at", inv.updated_at)
          .select("id")
          .maybeSingle();
        if (claimError) throw new Error("Não foi possível reservar o reenvio.");
        if (!claimed) continue;
        const existingUserId = await findUserIdByEmail(email);
        await sendAccountInviteEmail(email, inviterName, {
          existingUser: !!existingUserId,
          expiresAt: newExpiry,
          inviteId: inv.id as string,
        });
        sent += 1;
      } catch (e) {
        failed.push({ email, error: (e as Error).message });
      }
    }

    return { ok: true, total: eligible.length, sent, failed, skipped };
  });




const MemberOpInput = z.object({ accountOwnerId: z.string().uuid().optional(), memberId: z.string().uuid() });

export const parseRemoveTeamMember = (i: unknown) => MemberOpInput.parse(i);
export const removeTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseRemoveTeamMember)
  .handler(async ({ data, context }) => runRemoveTeamMember(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runRemoveTeamMember = createServerOnlyFn(async (data: ReturnType<typeof parseRemoveTeamMember>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.write", { });
    const { data: removed, error } = await supabase
      .from("account_members")
      .update({ status: "revoked" })
      .eq("id", data.memberId)
      .eq("owner_id", ownerId)
      .select("member_user_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    // Achado de segurança (24/12/2026): quem sai da conta não deixa convite pendente para trás.
    if (removed?.member_user_id) {
      const { revokePendingInvitesIssuedBy } = await import("@/lib/permissions/permission.center.mutations.server");
      await revokePendingInvitesIssuedBy(ownerId, removed.member_user_id as string);
    }
    // REGRA: toda alteração de acesso é avisada por e-mail ao destinatário.
    try {
      const memberId = removed?.member_user_id as string | undefined;
      if (memberId) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const [{ data: u }, { data: prof }] = await Promise.all([
          supabaseAdmin.auth.admin.getUserById(memberId),
          supabaseAdmin.from("profiles").select("full_name, trade_name").eq("id", ownerId).maybeSingle(),
        ]);
        const email = u?.user?.email;
        if (email) {
          const { sendAppEmail } = await import("@/lib/email/send-app-email.server");
          await sendAppEmail({
            templateName: "access-notice",
            recipientEmail: email,
            idempotencyKey: `access-removed-${data.memberId}-${Date.now()}`,
            templateData: {
              kind: "removed",
              accountName: ((prof?.trade_name as string) || (prof?.full_name as string)) ?? null,
            },
          });
        }
      }
    } catch (e) {
      console.error("[access-notice] falha no envio", e instanceof Error ? e.message : e);
    }
    return { ok: true };
  });


const UpdateRoleInput = z.object({ accountOwnerId: z.string().uuid().optional(), memberId: z.string().uuid(), role: z.enum(["owner", "agent", "viewer"]) });

export const parseUpdateTeamMemberRole = (i: unknown) => UpdateRoleInput.parse(i);
export const updateTeamMemberRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpdateTeamMemberRole)
  .handler(async ({ data, context }) => runUpdateTeamMemberRole(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpdateTeamMemberRole = createServerOnlyFn(async (data: ReturnType<typeof parseUpdateTeamMemberRole>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data?.accountOwnerId ?? null);
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "equipe.write", { });
    // Mesma regra do convite: promover alguém a titular só o titular faz.
    if (data.role === "owner" && userId !== ownerId) {
      throw new Error("Somente o titular da conta pode conceder o papel de titular.");
    }

    const { error } = await supabase
      .from("account_members")
      .update({ role: data.role })
      .eq("id", data.memberId)
      .eq("owner_id", ownerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

