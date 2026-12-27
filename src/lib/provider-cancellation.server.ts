// Prestador cancelado perde o acesso à conta (decisão do titular, 27/12/2026). Vale no momento em que o cancelamento passa a
// valer: na hora, pela confirmação da janela ou quando o dia marcado termina.
// - O acesso sai ANTES de a ficha virar "cancelada": se a retirada falhar, a ficha não muda e basta repetir.
// - Só na passagem para "cancelada". Se a equipe devolver o acesso depois, salvar a ficha de novo não o retira.
// - Voltar a ficha para ativa não devolve o acesso sozinho: quem cuida da equipe reativa a pessoa.
// Usa a chave de serviço porque quem pode cancelar um prestador nem sempre é o titular; quem chama já conferiu a permissão.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any; auth: { admin: { getUserById: (id: string) => Promise<any> } } };

export const ACCESS_REMOVAL_FAILED =
  "Não foi possível retirar o acesso deste prestador ao sistema, e por isso o cancelamento não foi salvo. Tente de novo em instantes.";

const admin = async (): Promise<Db> =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;

/** Início do dia de hoje em São Paulo: o dia marcado para o cancelamento vale por inteiro. */
export function cancellationCutoff(now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  return new Date(`${day}T00:00:00-03:00`).toISOString();
}

/**
 * Retira da conta o login do prestador que está sendo cancelado. Devolve `true` quando retirou e `false` quando não havia o que
 * retirar. Mantém o acesso do titular, de co-titular e de quem segue na conta por outra ficha (prestador ou proprietário).
 */
export async function removeCanceledProviderAccess(input: {
  accountId: string;
  providerId: string;
  /** Quem cancelou; `null` quando foi o sistema, na data marcada. */
  actorId: string | null;
}): Promise<boolean> {
  const { accountId, providerId, actorId } = input;
  const db = await admin();
  const read = async (q: PromiseLike<{ data: unknown; error: unknown }>) => {
    const { data, error } = await q;
    if (error) throw new Error(ACCESS_REMOVAL_FAILED);
    return data;
  };

  const provider = (await read(
    db.from("service_providers").select("member_user_id, status").eq("id", providerId).eq("account_owner_id", accountId).maybeSingle(),
  )) as { member_user_id: string | null; status: string } | null;
  const memberUserId = provider?.member_user_id;
  if (!memberUserId || provider.status === "canceled" || memberUserId === accountId) return false;

  const others = (await read(
    db
      .from("service_providers")
      .select("id")
      .eq("account_owner_id", accountId)
      .eq("member_user_id", memberUserId)
      .neq("id", providerId)
      .neq("status", "canceled")
      .limit(1),
  )) as unknown[] | null;
  if (others?.length) return false;

  // Proprietário é ligado ao login pelo e-mail (mesma regra do banco).
  const { data: login, error: loginError } = await db.auth.admin.getUserById(memberUserId);
  if (loginError) throw new Error(ACCESS_REMOVAL_FAILED);
  const email = String(login?.user?.email ?? "").trim().toLowerCase();
  if (email) {
    const owners = (await read(
      db.from("property_owners").select("email").eq("account_owner_id", accountId).neq("status", "canceled").not("email", "is", null),
    )) as Array<{ email: string | null }> | null;
    if (owners?.some((o) => String(o.email).trim().toLowerCase() === email)) return false;
  }

  const removed = (await read(
    db
      .from("account_members")
      .update({ status: "revoked" })
      .eq("owner_id", accountId)
      .eq("member_user_id", memberUserId)
      .eq("status", "active")
      .neq("role", "owner")
      .select("id"),
  )) as Array<{ id: string }> | null;
  if (!removed?.length) return false;

  const { error: eventError } = await db.from("stakeholder_events").insert({
    account_owner_id: accountId,
    stakeholder_type: "provider",
    stakeholder_id: providerId,
    kind: "update",
    message: "Acesso ao sistema retirado por causa do cancelamento.",
    metadata: { source: "access_removed" },
    created_by: actorId,
  });
  if (eventError) console.warn("[prestador-cancelado] histórico não gravado");
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("prestador-cancelado", {
    user_id: actorId,
    action: "provider_access_removed",
    table_name: "account_members",
    record_id: removed[0].id,
    metadata: { account_owner_id: accountId, provider_id: providerId, scheduled: actorId === null },
  });
  const { sendAccessRemovedNotice } = await import("@/lib/access-notice.server");
  await sendAccessRemovedNotice({ accountId, memberUserId, key: removed[0].id });
  return true;
}

/**
 * Torna definitivos os cancelamentos de prestador cujo dia marcado terminou. Sem `accountId`, percorre todas as contas (rotina
 * diária). Um prestador que falhar segue "Cancelando" e é tentado de novo na próxima vez, sem parar os outros.
 */
export async function promoteDueProviderCancellations(accountId?: string): Promise<{ canceled: number; failed: number }> {
  const db = await admin();
  const cutoff = cancellationCutoff();
  let query = db.from("service_providers").select("id, account_owner_id").eq("status", "canceling").lt("status_changed_at", cutoff);
  if (accountId) query = query.eq("account_owner_id", accountId);
  const { data, error } = await query;
  if (error) {
    console.error("[prestador-cancelado] não leu os cancelamentos do dia");
    return { canceled: 0, failed: 1 };
  }
  let canceled = 0;
  let failed = 0;
  for (const row of (data ?? []) as Array<{ id: string; account_owner_id: string }>) {
    try {
      await removeCanceledProviderAccess({ accountId: row.account_owner_id, providerId: row.id, actorId: null });
      const { error: statusError } = await db
        .from("service_providers")
        .update({ status: "canceled" })
        .eq("id", row.id)
        .eq("status", "canceling")
        .lt("status_changed_at", cutoff);
      if (statusError) throw new Error("status");
      canceled++;
    } catch (e) {
      failed++;
      console.error("[prestador-cancelado] fica para a próxima tentativa", e instanceof Error ? e.message : e);
    }
  }
  return { canceled, failed };
}
