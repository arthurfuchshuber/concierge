// Acesso do prestador COM LOGIN ao imóvel, gravado depois do vínculo (27/12/2026).
// O vínculo já está salvo quando esta rotina roda. São duas gravações à parte, e nenhuma delas é desfeita nem impede o
// vínculo: o que falhou vira um aviso que diz o que foi gravado e o que falta. Repetir é seguro (upsert e delete).
// Com a sessão de quem não é o titular, o banco pode recusar alterando zero linhas SEM devolver erro. Por isso, para essa
// pessoa, zero linhas quer dizer "não confirmado"; para o titular, quer dizer que não havia o que mudar.

type WriteResult = { data?: unknown; error: unknown };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

export type ProviderAccessInput = {
  accountId: string;
  /** Quem está fazendo a mudança. */
  userId: string;
  propertyId: string;
  propertyLabel: string;
  /** Login do prestador; `null` = prestador sem login, nada a gravar. */
  memberUserId: string | null;
  link: boolean;
};

function confirmed(r: WriteResult, isOwner: boolean): boolean {
  if (r.error) return false;
  return isOwner || (Array.isArray(r.data) && r.data.length > 0);
}

/** `null` = tudo confirmado. Texto = aviso pronto para a pessoa. */
export async function syncProviderPropertyAccess(db: Db, input: ProviderAccessInput): Promise<string | null> {
  const { accountId, userId, propertyId, memberUserId, link } = input;
  if (!memberUserId) return null;
  const isOwner = userId === accountId;

  // Prestador com login atende só as residências vinculadas a ele, nunca o modo "todas as residências" da equipe interna.
  const limited = confirmed(
    await db
      .from("account_members")
      .update({ all_properties: false })
      .eq("owner_id", accountId)
      .eq("member_user_id", memberUserId)
      .select("id"),
    isOwner,
  );

  const access = confirmed(
    link
      ? await db
          .from("property_assignments")
          .upsert(
            {
              tenant_id: accountId,
              property_id: propertyId,
              user_id: memberUserId,
              status: "active",
              created_by: userId,
            },
            { onConflict: "tenant_id,property_id,user_id" },
          )
          .select("id")
      : await db
          .from("property_assignments")
          .delete()
          .eq("tenant_id", accountId)
          .eq("property_id", propertyId)
          .eq("user_id", memberUserId)
          .select("id"),
    isOwner,
  );

  if (limited && access) return null;
  return providerAccessWarning({ propertyLabel: input.propertyLabel, link, isOwner, access });
}

export function providerAccessWarning(p: {
  propertyLabel: string;
  link: boolean;
  isOwner: boolean;
  /** O acesso a este imóvel foi confirmado; o que faltou foi limitar o prestador às residências dele. */
  access: boolean;
}): string {
  const saved = `${p.propertyLabel} ${p.link ? "vinculada ao" : "desvinculada do"} prestador`;
  const missing = p.access
    ? "não foi possível confirmar que ele atende só as residências vinculadas a ele"
    : p.link
      ? "não foi possível confirmar que ele já vê este imóvel no painel"
      : "não foi possível confirmar que ele deixou de ver este imóvel no painel";
  const steps = p.link ? "desvincular e vincular de novo" : "vincular e desvincular de novo";
  const next = p.isOwner ? `Tente ${steps}.` : `Peça ao titular da conta para ${steps}.`;
  return `${saved}, mas ${missing}. ${next}`;
}
