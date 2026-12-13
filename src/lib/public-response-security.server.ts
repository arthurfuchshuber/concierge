/**
 * BLINDAGEM DAS RESPOSTAS DAS ROTAS PÚBLICAS (Fase 47, 13/12/2026).
 *
 * Toda resposta de rota pública do guia/IA (`ia.turno`, `guest-push`, `guide-chat`, `guide-transcribe`,
 * `place-photo`, `guide-chat-upload`, `guest-doc-upload`) sai com:
 *  - `Cache-Control: no-store, no-cache, must-revalidate`: nenhum proxy, CDN ou navegador guarda resposta de
 *    hóspede (conversa, inscrição de push, erro de acesso);
 *  - `X-Content-Type-Options: nosniff`: o navegador nunca "adivinha" o tipo e executa um corpo como script.
 *
 * Exceção explícita: `cacheableSuccess` mantém o `Cache-Control` de uma resposta 2xx que já declara cache próprio
 * (fotos de lugares em `place-photo`: são públicas, imutáveis e cada cópia a menos no cache gasta cota paga do
 * Google). Erros dessas rotas continuam `no-store`.
 *
 * Respostas de acesso negado ao guia são padronizadas (anti-enumeração): guia inexistente, despublicado ou
 * bloqueado por PIN devolvem o MESMO status e a MESMA frase, para que uma varredura não descubra quais slugs
 * existem.
 */

export const PUBLIC_NO_STORE = "no-store, no-cache, must-revalidate";

export const PUBLIC_SECURITY_HEADERS = {
  "Cache-Control": PUBLIC_NO_STORE,
  "X-Content-Type-Options": "nosniff",
} as const;

export interface PublicHeaderOptions {
  /** Mantém o cache declarado por uma resposta 2xx (só fotos públicas e imutáveis). */
  cacheableSuccess?: boolean;
}

/** Devolve a mesma resposta (corpo, status, cabeçalhos) com os cabeçalhos defensivos aplicados. */
export function withPublicSecurityHeaders(res: Response, opts: PublicHeaderOptions = {}): Response {
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  const keepCache = opts.cacheableSuccess === true && res.ok && headers.has("Cache-Control");
  if (!keepCache) {
    // SSE declara `no-transform` para o proxy não segurar os pedaços: preservado junto do no-store.
    const prev = headers.get("Cache-Control") ?? "";
    headers.set("Cache-Control", /no-transform/i.test(prev) ? `${PUBLIC_NO_STORE}, no-transform` : PUBLIC_NO_STORE);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** Frase única de recusa de acesso ao guia (inexistente, despublicado ou bloqueado). */
export const GUIDE_ACCESS_DENIED_MESSAGE = "Não foi possível acessar este guia. Confira o link ou fale com o anfitrião.";
export const GUIDE_ACCESS_DENIED_STATUS = 403;

export function guideAccessDeniedResponse(): Response {
  return new Response(JSON.stringify({ error: GUIDE_ACCESS_DENIED_MESSAGE }), {
    status: GUIDE_ACCESS_DENIED_STATUS,
    headers: { "Content-Type": "application/json", ...PUBLIC_SECURITY_HEADERS },
  });
}

/** Falha inesperada no manipulador: nada de pilha ou mensagem técnica para o visitante. */
export const PUBLIC_UNEXPECTED_ERROR_MESSAGE = "Não foi possível concluir agora. Tente novamente em instantes.";

/**
 * Envolve o manipulador de uma rota pública: toda resposta (inclusive a de exceção não tratada) sai com os
 * cabeçalhos defensivos.
 */
export function securePublicHandler<A>(
  tag: string,
  handler: (args: A) => Response | Promise<Response>,
  opts: PublicHeaderOptions = {},
): (args: A) => Promise<Response> {
  return async (args: A) => {
    try {
      return withPublicSecurityHeaders(await handler(args), opts);
    } catch (e) {
      console.error(`[${tag}] falha inesperada`, e instanceof Error ? e.message : "erro desconhecido");
      return new Response(JSON.stringify({ error: PUBLIC_UNEXPECTED_ERROR_MESSAGE }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...PUBLIC_SECURITY_HEADERS },
      });
    }
  };
}
