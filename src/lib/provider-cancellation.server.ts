// Prestador cancelado perde o acesso à conta (decisão do titular, 27/12/2026). Vale no momento em que o cancelamento passa a
// valer: na hora, pela confirmação da janela, pela edição da ficha ou quando o dia marcado termina.
// - O acesso sai ANTES de a ficha virar "cancelada". Se a retirada falhar, a ficha não muda e basta repetir.
// - A ficha só é gravada se ainda estiver na situação lida. Se alguém a mudou nesse meio tempo (ou a gravação falhou), o acesso
//   que ESTA passagem retirou é devolvido. Histórico, auditoria e e-mail só depois de a ficha confirmar o cancelamento.
// - Quem mantém o acesso por outra ficha é reconferido DEPOIS de esta ficha ser gravada: com duas fichas canceladas ao mesmo
//   tempo, as duas gravam antes de reconferir e a última enxerga as duas canceladas.
// - Só na passagem para "cancelada". Se a equipe devolver o acesso depois, salvar a ficha de novo não o retira.
// - Voltar a ficha para ativa não devolve o acesso sozinho: quem cuida da equipe reativa a pessoa.
// - Convite ainda não aceito fica como está: o convite não guarda a qual ficha pertence, e o e-mail sozinho não prova o vínculo.
// Usa a chave de serviço porque quem pode cancelar um prestador nem sempre é o titular; quem chama já conferiu a permissão.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any; auth: { admin: { getUserById: (id: string) => Promise<any> } } };
type Result = { data?: unknown; error: unknown };

export const ACCESS_REMOVAL_FAILED =
  "Não foi possível retirar o acesso deste prestador ao sistema, e por isso o cancelamento não foi salvo. Tente de novo em instantes.";
export const CANCELLATION_NOT_SAVED =
  "O cancelamento não foi salvo e o acesso do prestador continua como estava. A situação dele pode ter mudado agora há pouco: atualize a tela e confira.";
export const ACCESS_NOT_RESTORED =
  "O cancelamento não foi salvo, mas o prestador ficou sem acesso ao sistema. Peça ao titular da conta para reativar essa pessoa na equipe.";

const admin = async (): Promise<Db> =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;

/** Início do dia de hoje em São Paulo: o dia marcado para o cancelamento vale por inteiro. */
export function cancellationCutoff(now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  return new Date(`${day}T00:00:00-03:00`).toISOString();
}

export const ACCESS_STILL_ACTIVE =
  "O cancelamento foi salvo, mas não foi possível confirmar que o prestador perdeu o acesso ao sistema. Peça ao titular da conta para conferir essa pessoa na equipe.";

/** Login que perde o acesso com o cancelamento desta ficha, ou `null` quando ninguém perde. */
async function loginToRemove(db: Db, accountId: string, providerId: string, memberUserId: string | null): Promise<string | null> {
  if (!memberUserId || memberUserId === accountId) return null;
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
  if (others?.length) return null;

  // Proprietário é ligado ao login pelo e-mail (mesma regra do banco).
  const { data: login, error } = await db.auth.admin.getUserById(memberUserId);
  if (error) throw new Error(ACCESS_REMOVAL_FAILED);
  const email = String(login?.user?.email ?? "").trim().toLowerCase();
  if (!email) return memberUserId;
  const owners = (await read(
    db.from("property_owners").select("email").eq("account_owner_id", accountId).neq("status", "canceled").not("email", "is", null),
  )) as Array<{ email: string | null }> | null;
  return owners?.some((o) => String(o.email).trim().toLowerCase() === email) ? null : memberUserId;
}

async function read(q: PromiseLike<Result>): Promise<unknown> {
  const { data, error } = await q;
  if (error) throw new Error(ACCESS_REMOVAL_FAILED);
  return data;
}

type CancelInput = {
  accountId: string;
  providerId: string;
  /** Quem cancelou; `null` quando foi o sistema, na data marcada. */
  actorId: string | null;
  /** Situação que a ficha precisa ter; sem isso, vale a que ela tiver agora (menos "cancelada", que só é regravada). */
  expected?: string;
  /** Grava a ficha SÓ se ela ainda estiver em `status` e devolve as linhas gravadas (`.eq("status", status).select("id")`). */
  write: (status: string) => PromiseLike<Result>;
};

/**
 * Cancela a ficha do prestador e retira da conta o login dele, como uma coisa só. Mantém o acesso do titular, de co-titular e de
 * quem segue na conta por outra ficha (prestador ou proprietário). Lança erro, em português, quando o cancelamento não valeu.
 */
export async function cancelProviderWithAccess(input: CancelInput): Promise<void> {
  const { accountId, providerId, actorId, expected, write } = input;
  const db = await admin();
  const ficha = async () =>
    (await read(
      db.from("service_providers").select("member_user_id, status").eq("id", providerId).eq("account_owner_id", accountId).maybeSingle(),
    )) as { member_user_id: string | null; status: string } | null;

  const first = await ficha();
  if (!first || (expected && first.status !== expected)) throw new Error(CANCELLATION_NOT_SAVED);
  const target = first.status === "canceled" ? null : await loginToRemove(db, accountId, providerId, first.member_user_id);

  let removed: Member | null = null;
  if (target) {
    // Relê logo antes de retirar: alguém pode ter reativado a ficha durante as conferências acima.
    if ((await ficha())?.status !== first.status) throw new Error(CANCELLATION_NOT_SAVED);
    removed = await revoke(db, accountId, target);
  }

  let saved = false;
  try {
    const { data, error } = await write(first.status);
    saved = !error && Array.isArray(data) && data.length > 0;
  } catch {
    saved = false; /* sem resposta do banco: a releitura abaixo decide */
  }
  // Sem confirmação, a ficha pode ter sido cancelada mesmo assim (resposta perdida, ou outra pessoa cancelou junto).
  if (!saved && first.status !== "canceled") saved = (await ficha().catch(() => null))?.status === "canceled";

  if (!saved) {
    if (removed) await restoreAccess(db, input, removed);
    throw new Error(CANCELLATION_NOT_SAVED);
  }
  if (removed && target) return recordRemoval(db, input, target, removed.id);
  if (!target && first.status !== "canceled" && first.member_user_id) await removeLate(db, input, first.member_user_id, ficha);
}

type Member = { id: string; updated_at: string };

async function revoke(db: Db, accountId: string, memberUserId: string): Promise<Member | null> {
  const rows = (await read(
    db
      .from("account_members")
      .update({ status: "revoked" })
      .eq("owner_id", accountId)
      .eq("member_user_id", memberUserId)
      .eq("status", "active")
      .neq("role", "owner")
      .select("id, updated_at"),
  )) as Member[] | null;
  return rows?.[0] ?? null;
}

/** O acesso tinha ficado por outra ficha: reconfere agora que esta já está cancelada. Falhar aqui não desfaz o cancelamento. */
async function removeLate(db: Db, input: CancelInput, memberUserId: string, ficha: () => Promise<{ status: string } | null>): Promise<void> {
  let removed: Member | null = null;
  try {
    const target = await loginToRemove(db, input.accountId, input.providerId, memberUserId);
    if (!target || (await ficha())?.status !== "canceled") return;
    removed = await revoke(db, input.accountId, target);
  } catch {
    console.error("[prestador-cancelado] acesso não retirado depois do cancelamento", { provider: input.providerId });
    await note(db, input, "Cancelamento salvo, mas não foi possível confirmar a retirada do acesso ao sistema. Confira a pessoa na equipe.", "access_still_active");
    throw new Error(ACCESS_STILL_ACTIVE);
  }
  // Duas passagens podem chegar aqui juntas: só registra quem de fato alterou a linha.
  if (removed) await recordRemoval(db, input, memberUserId, removed.id);
}

/** Devolve o acesso retirado nesta passagem, só se ele ainda estiver exatamente como ela o deixou. */
async function restoreAccess(db: Db, input: CancelInput, member: Member): Promise<void> {
  let ok = false;
  try {
    const { data, error } = await db
      .from("account_members")
      .update({ status: "active" })
      .eq("id", member.id)
      .eq("status", "revoked")
      .eq("updated_at", member.updated_at)
      .select("id");
    // Zero linhas sem erro: outra pessoa mexeu no acesso depois; vale o que ela fez.
    if (!error && (data?.length || (await changedSince(db, member)))) ok = true;
  } catch {
    ok = false; /* o aviso abaixo diz o que ficou pendente */
  }
  if (ok) return;
  console.error("[prestador-cancelado] acesso não devolvido", { member: member.id });
  await note(db, input, "O cancelamento não foi salvo, mas o acesso ao sistema ficou retirado. Reative a pessoa na equipe.", "access_not_restored");
  throw new Error(ACCESS_NOT_RESTORED);
}

async function changedSince(db: Db, member: Member): Promise<boolean> {
  const { data, error } = await db.from("account_members").select("status, updated_at").eq("id", member.id).maybeSingle();
  return !error && (!data || data.updated_at !== member.updated_at);
}

async function note(db: Db, input: CancelInput, message: string, source: string): Promise<void> {
  try {
    const { error } = await db.from("stakeholder_events").insert({
      account_owner_id: input.accountId,
      stakeholder_type: "provider",
      stakeholder_id: input.providerId,
      kind: "update",
      message,
      metadata: { source },
      created_by: input.actorId,
    });
    if (error) throw new Error("recusado");
  } catch {
    console.warn("[prestador-cancelado] histórico não gravado");
  }
}

async function recordRemoval(db: Db, input: CancelInput, memberUserId: string, memberId: string): Promise<void> {
  await note(db, input, "Acesso ao sistema retirado por causa do cancelamento.", "access_removed");
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("prestador-cancelado", {
    user_id: input.actorId,
    action: "provider_access_removed",
    table_name: "account_members",
    record_id: memberId,
    metadata: { account_owner_id: input.accountId, provider_id: input.providerId, scheduled: input.actorId === null },
  });
  const { sendAccessRemovedNotice } = await import("@/lib/access-notice.server");
  await sendAccessRemovedNotice({ accountId: input.accountId, memberUserId, key: memberId });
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
      await cancelProviderWithAccess({
        accountId: row.account_owner_id,
        providerId: row.id,
        actorId: null,
        expected: "canceling",
        write: (status) =>
          db
            .from("service_providers")
            .update({ status: "canceled" })
            .eq("id", row.id)
            .eq("status", status)
            .lt("status_changed_at", cutoff)
            .select("id"),
      });
      canceled++;
    } catch (e) {
      failed++;
      console.error("[prestador-cancelado] fica para a próxima tentativa", e instanceof Error ? e.message : e);
    }
  }
  return { canceled, failed };
}
