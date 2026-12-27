/**
 * M7.5.76 (26/12/2026) · GRAVAÇÃO CONFERIDA do cadastro do imóvel.
 *
 * A regra de acesso do banco (RLS) não devolve erro quando barra um UPDATE ou DELETE: só altera zero linhas. Sem conferir,
 * a tela dizia "salvo" a quem não pode alterar o imóvel. Quem grava com a sessão da pessoa pede as linhas de volta
 * (`.select("id")`) e passa o resultado por aqui. Nada neste arquivo muda quem pode editar.
 */
export const NO_EDIT_PERMISSION =
  "Não foi possível salvar: você não tem permissão para alterar este imóvel.";
/** Zero linhas numa pergunta frequente também acontece quando outra pessoa já a excluiu. */
export const FAQ_NOT_CHANGED =
  "Não foi possível salvar: esta pergunta não existe mais ou você não tem permissão para alterar este imóvel.";

/** Lança se a gravação não alterou `expected` linhas. O erro do banco é tratado antes, por quem chama. */
export function assertRowsChanged(
  rows: unknown,
  message: string = NO_EDIT_PERMISSION,
  expected = 1,
): void {
  if (!Array.isArray(rows) || rows.length < expected) throw new Error(message);
}

/**
 * Mesma condição da regra de `properties` e das listas do imóvel (titular da conta ou administrador), para o que a
 * contagem de linhas não responde: esvaziar uma lista já vazia, ou gravar outra coisa ANTES da linha principal.
 */
export async function assertCanEditProperties(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  userId: string,
  propertyIds: readonly string[],
): Promise<void> {
  const { data, error } = await sb
    .from("properties")
    .select("id, owner_id")
    .in("id", [...propertyIds]);
  if (error) throw new Error("Não conseguimos conferir seu acesso a este imóvel. Tente de novo.");
  const rows = (data ?? []) as Array<{ id: string; owner_id: string | null }>;
  const own = new Set(rows.filter((r) => r.owner_id === userId).map((r) => r.id));
  if (propertyIds.every((id) => own.has(id))) return;
  const admin = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (admin.error)
    throw new Error("Não conseguimos conferir seu acesso a este imóvel. Tente de novo.");
  if (admin.data !== true) throw new Error(NO_EDIT_PERMISSION);
}
