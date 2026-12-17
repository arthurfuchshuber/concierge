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
 * - a capa não altera o que a operação já devolveu: só entra no passo final de montagem;
 * - a capa tem PRAZO: se o resolvedor demorar mais que `timeoutMs`, a operação segue sem capa
 *   (a resposta nunca fica condicionada à latência do resolvedor de imagens).
 *
 * Só servidor. Nenhum leitor usa este módulo ainda.
 */
import type { ResolvedImage } from "./property-image-resolver.server";

const APP_PHOTO_ROUTE = "/api/public/place-photo";
const SIGNED_PREFIX = "/storage/v1/object/sign/property-images/";

/** Prazo padrão para a capa. Depois dele a operação segue sem capa. */
export const COVER_DEADLINE_MS = 2000;

export type CoverOptions = {
  /** Origem exata de SUPABASE_URL: uma capa "assinada" só vale se vier dela. */
  supabaseOrigin: string;
  /** Prazo da capa em ms (padrão COVER_DEADLINE_MS). */
  timeoutMs?: number;
};

function parseHttps(value: string): URL | null {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username !== "" || u.password !== "") return null;
    return u;
  } catch {
    return null;
  }
}

/**
 * Aceita só o que o resolvedor devolve, com a URL compatível com o tipo declarado:
 * - signed: https, origem do Supabase, caminho de URL assinada do bucket de imagens e token não vazio;
 * - external: https, sem credenciais, e nunca endereço do storage (nem do nosso, nem imitação);
 * - app_route: só a rota interna de foto de lugar, nunca endereço externo.
 * Qualquer inconsistência vira null; a URL original nunca é recuperada.
 */
export function sanitizeCover(value: unknown, supabaseOrigin: string): ResolvedImage | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<ResolvedImage>;
  if (typeof v.url !== "string" || v.url.length === 0) return null;
  if (v.expiresAt !== null && typeof v.expiresAt !== "string") return null;
  if (v.kind === "signed") {
    const u = parseHttps(v.url);
    if (!u || u.origin !== supabaseOrigin) return null;
    if (!u.pathname.startsWith(SIGNED_PREFIX) || u.pathname.length === SIGNED_PREFIX.length)
      return null;
    if (!u.searchParams.get("token")) return null;
    return v as ResolvedImage;
  }
  if (v.kind === "external") {
    const u = parseHttps(v.url);
    if (!u) return null;
    if (u.pathname.includes("/storage/v1/object/")) return null;
    return v as ResolvedImage;
  }
  if (v.kind === "app_route") {
    if (v.url !== APP_PHOTO_ROUTE && !v.url.startsWith(APP_PHOTO_ROUTE + "?")) return null;
    return v as ResolvedImage;
  }
  return null;
}

/** Espera `work` por no máximo `ms`; depois disso devolve null e ignora o resultado tardio (sem rejeição solta). */
async function withDeadline<T>(work: () => Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  const run = Promise.resolve()
    .then(work)
    .catch(() => null);
  try {
    return await Promise.race([run, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Falha GLOBAL do lote de capas (prazo estourado, resolvedor ou assinatura fora do ar): chega ao cliente como erro. */
export class CoverBatchFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoverBatchFailure";
  }
}

/**
 * Versão ESTRITA do lote, para a consulta própria de capas: falha global ou prazo estourado LANÇA
 * (para o cliente aplicar contador, 30 s e teto de tentativas); só item inválido vira null.
 */
export async function strictCovers(
  count: number,
  resolve: () => Promise<readonly unknown[]>,
  opts: CoverOptions,
): Promise<(ResolvedImage | null)[]> {
  const ms = opts.timeoutMs ?? COVER_DEADLINE_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CoverBatchFailure("prazo das capas estourado")), ms);
  });
  const run = Promise.resolve().then(resolve);
  run.catch(() => undefined); // resultado tardio depois do prazo não vira rejeição solta
  try {
    const out = await Promise.race([run, deadline]);
    if (!Array.isArray(out)) throw new CoverBatchFailure("resposta de capas inválida");
    return Array.from({ length: count }, (_, i) => sanitizeCover(out[i], opts.supabaseOrigin));
  } finally {
    clearTimeout(timer);
  }
}

/** Resolve a capa sem nunca lançar e sem passar do prazo. */
export async function safeCover(
  resolve: () => Promise<unknown>,
  opts: CoverOptions,
): Promise<ResolvedImage | null> {
  const raw = await withDeadline(resolve, opts.timeoutMs ?? COVER_DEADLINE_MS);
  return sanitizeCover(raw, opts.supabaseOrigin);
}

/** Versão em lote: falha geral ou prazo vencido devolve `count` ausências; item inválido vira null. */
export async function safeCovers(
  count: number,
  resolve: () => Promise<readonly unknown[]>,
  opts: CoverOptions,
): Promise<(ResolvedImage | null)[]> {
  const out = await withDeadline(resolve, opts.timeoutMs ?? COVER_DEADLINE_MS);
  const list: readonly unknown[] = Array.isArray(out) ? out : [];
  return Array.from({ length: count }, (_, i) => sanitizeCover(list[i], opts.supabaseOrigin));
}

/**
 * Executa uma operação de leitura com capa opcional.
 * `authorize` e `load` propagam seus erros (a operação continua falhando como antes);
 * `cover` roda depois deles, tem prazo e nunca derruba nem atrasa a resposta além dele.
 */
export async function runWithCover<Auth, Base, Result>(
  steps: {
    authorize: () => Promise<Auth>;
    load: (auth: Auth) => Promise<Base>;
    cover: (auth: Auth, base: Base) => Promise<unknown>;
    assemble: (base: Base, cover: ResolvedImage | null) => Result;
  },
  opts: CoverOptions,
): Promise<Result> {
  const auth = await steps.authorize();
  const base = await steps.load(auth);
  const cover = await safeCover(() => steps.cover(auth, base), opts);
  return steps.assemble(base, cover);
}
