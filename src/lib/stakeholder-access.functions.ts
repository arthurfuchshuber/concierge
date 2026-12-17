import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Acesso ao sistema para stakeholders (proprietários e prestadores).
 *
 * Reaproveita exatamente o fluxo de "membros da equipe": convite pendente,
 * aceite no primeiro acesso e o mesmo painel de permissões por área.
 */

const EmailInput = z.object({
  accountOwnerId: z.string().uuid().nullish(),
  email: z.string().trim().toLowerCase().email().max(200),
});

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const found = await (await import("@/lib/admin-users.server")).findAuthUserByEmail(email);
  return found?.id ?? null;
}

/** Situação de acesso do e-mail dentro da conta atual. */
export const parseGetStakeholderAccess = (i: unknown) => EmailInput.parse(i);
export const getStakeholderAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetStakeholderAccess)
  .handler(async ({ data, context }) => runGetStakeholderAccess(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetStakeholderAccess = createServerOnlyFn(async (data: ReturnType<typeof parseGetStakeholderAccess>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const ownerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data.accountOwnerId);

    const { data: invite } = await supabase
      .from("account_member_invites")
      .select("id, status")
      .eq("owner_id", ownerId)
      .eq("email", data.email)
      .eq("status", "pending")
      .maybeSingle();

    const memberUserId = await findUserIdByEmail(data.email);
    let member: { id: string; status: string } | null = null;
    if (memberUserId) {
      const { data: m } = await supabase
        .from("account_members")
        .select("id, status")
        .eq("owner_id", ownerId)
        .eq("member_user_id", memberUserId)
        .maybeSingle();
      if (m && (m.status as string) !== "revoked") {
        member = { id: m.id as string, status: m.status as string };
      }
    }

    return {
      status: member ? ("active" as const) : invite ? ("pending" as const) : ("none" as const),
      userId: member ? memberUserId : null,
      memberId: member?.id ?? null,
      inviteId: (invite?.id as string) ?? null,
    };
  });

