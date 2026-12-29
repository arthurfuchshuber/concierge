/**
 * Regras puras de quando a abertura da página ou um aviso de login deve reler os dados (29/12/2026).
 *
 * Medido no app publicado: cada chamada da abertura do painel saía duas vezes, e toda volta da aba ao primeiro
 * plano relia o sistema inteiro, porque o cliente de login repete `SIGNED_IN` para a MESMA pessoa nesses
 * momentos e a restauração da última visão invalidava também o que a tela acabara de pedir.
 */

/**
 * `SIGNED_IN` vale como login novo só quando a pessoa conhecida era OUTRA (ou ninguém, depois de sair).
 * `undefined` = ainda não se sabe quem estava (abertura da página): não é login novo, a tela já está lendo.
 */
export function mudouDePessoa(
  conhecida: string | null | undefined,
  event: string,
  pessoa: string | null,
): boolean {
  if (event !== "SIGNED_IN") return false;
  if (conhecida === undefined) return false;
  return conhecida !== pessoa;
}

/** Ao abrir, só revalida o que já tem dado guardado e não está sendo lido agora. */
export function precisaRevalidarAoAbrir(q: { state: { dataUpdatedAt: number; fetchStatus: string } }): boolean {
  return q.state.dataUpdatedAt > 0 && q.state.fetchStatus !== "fetching";
}
