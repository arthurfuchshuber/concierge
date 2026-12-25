/**
 * Fotos de perfil vivem no bucket privado `avatars`. O banco guarda a URL
 * da gravação SEM o token (linhas antigas ainda têm um, já vencido), e quem lê o perfil recebe SEMPRE uma assinatura nova
 * e curta: um link repassado deixa de funcionar em pouco tempo, inclusive
 * depois que o acesso da pessoa é revogado.
 */
export const AVATAR_LINK_TTL_S = 15 * 60; // 15 minutos

type StorageAdmin = {
  storage: { from: (b: string) => { createSignedUrl: (p: string, s: number) => Promise<{ data: { signedUrl: string } | null; error: unknown }> } };
};

export function avatarPathFromUrl(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const m = /\/object\/(?:sign|public)\/avatars\/([^?#]+)/.exec(stored);
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}

/** O que vai para o banco: o endereço do arquivo sem o token de acesso. `avatarPathFromUrl` lê essa forma. */
export function storedAvatarUrl(signedUrl: string): string {
  return signedUrl.split(/[?#]/, 1)[0]!;
}

/**
 * `ownerId` = dono do perfil. A coluna `avatar_url` é gravável pela própria pessoa, então só se
 * assina arquivo da pasta DELA (`<ownerId>/…`); caminho de outra pasta devolve `null`.
 */
export async function freshAvatarUrl(
  admin: StorageAdmin,
  stored: string | null | undefined,
  ownerId: string,
): Promise<string | null> {
  const path = avatarPathFromUrl(stored);
  if (!path) return stored ?? null;
  if (!ownerId || path.includes("..") || !path.startsWith(`${ownerId}/`)) return null;
  const { data, error } = await admin.storage.from("avatars").createSignedUrl(path, AVATAR_LINK_TTL_S);
  return error || !data ? null : data.signedUrl;
}
