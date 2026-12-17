/**
 * H5.2 Onda 1 — PR 1B: continuidade da capa.
 *
 * A foto de capa é enfeite da tela operacional. Ela nunca pode bloquear, atrasar o resultado nem
 * mudar a autorização de uma operação (finalizar limpeza, checklist, reserva, credenciais).
 *
 * Regras:
 * - a OPERAÇÃO é autorizada primeiro; só depois a capa é resolvida (a ordem é estrutural: a função de
 *   capa só é chamada depois que `authorize` e `load` terminaram);
 * - erro de autorização ou de leitura da operação continua propagando como antes;
 * - qualquer falha da capa (lançamento, resposta inválida) vira `null` (ausência de capa); nunca a URL crua;
 * - a capa não altera o que a operação já devolveu: só entra no passo final de montagem.
 *
 * Só servidor. Nenhum leitor usa este módulo ainda.
 */
import type { ResolvedImage } from "./property-image-resolver.server";

/** Aceita só o que o resolvedor devolve: imagem com url não vazia, ou null. Qualquer outra coisa vira null. */
function sanitizeCover(value: unknown): ResolvedImage | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<ResolvedImage>;
  if (typeof v.url !== "string" || v.url.length === 0) return null;
  if (v.kind !== "signed" && v.kind !== "external" && v.kind !== "app_route") return null;
  return v as ResolvedImage;
}

/** Resolve a capa sem nunca lançar. */
export async function safeCover(resolve: () => Promise<unknown>): Promise<ResolvedImage | null> {
  try {
    return sanitizeCover(await resolve());
  } catch {
    return null;
  }
}

/** Versão em lote: uma falha geral devolve `count` ausências; item inválido vira null. */
export async function safeCovers(
  count: number,
  resolve: () => Promise<readonly unknown[]>,
): Promise<(ResolvedImage | null)[]> {
  try {
    const out = await resolve();
    if (!Array.isArray(out)) return Array.from({ length: count }, () => null);
    return Array.from({ length: count }, (_, i) => sanitizeCover(out[i]));
  } catch {
    return Array.from({ length: count }, () => null);
  }
}

/**
 * Executa uma operação de leitura com capa opcional.
 * `authorize` e `load` propagam seus erros (a operação continua falhando como antes);
 * `cover` roda depois deles e nunca derruba a resposta.
 */
export async function runWithCover<Auth, Base, Result>(steps: {
  authorize: () => Promise<Auth>;
  load: (auth: Auth) => Promise<Base>;
  cover: (auth: Auth, base: Base) => Promise<unknown>;
  assemble: (base: Base, cover: ResolvedImage | null) => Result;
}): Promise<Result> {
  const auth = await steps.authorize();
  const base = await steps.load(auth);
  const cover = await safeCover(() => steps.cover(auth, base));
  return steps.assemble(base, cover);
}
