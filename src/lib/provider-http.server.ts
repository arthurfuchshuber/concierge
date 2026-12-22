/**
 * CHAMADA DE ESCRITA A FORNECEDOR EXTERNO (Fase 59, 22/12/2026).
 *
 * Toda ação que cria, cancela, cobra ou paga fora do sistema precisa saber UMA coisa quando algo dá errado: o
 * fornecedor recusou (nada aconteceu) ou ficou sem resposta (pode ter acontecido)? Repetir às cegas no segundo caso
 * duplica cobrança, transferência ou contrato. Por isso o erro carrega `kind`, e o texto do fornecedor nunca vai para
 * a tela nem para o log: só o código.
 */
export type ProviderErrorKind =
  /** Recusado pelo fornecedor: nada foi feito. */
  | "rejected"
  /** Chave sem permissão ou vencida: nada foi feito. */
  | "auth"
  | "not_found"
  /** Limite de chamadas: nada foi feito. */
  | "limited"
  /** Sem resposta confiável: PODE ter sido feito. Nunca repetir sem conferir. */
  | "unknown";

export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly kind: ProviderErrorKind,
    readonly status: number | null,
  ) {
    super(`${provider}: ${kind}${status ? ` (${status})` : ""}`);
    this.name = "ProviderError";
  }
  /** A ação certamente não aconteceu no fornecedor. */
  get nothingHappened() {
    return this.kind !== "unknown";
  }
}

export function kindOfStatus(status: number): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not_found";
  if (status === 429) return "limited";
  // 408/409/425 e 5xx não provam que nada aconteceu.
  if (status >= 500 || status === 408 || status === 409 || status === 425) return "unknown";
  return "rejected";
}

export async function providerJson(
  provider: string,
  url: string,
  init: { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; headers?: Record<string, string>; body?: unknown },
  timeoutMs = 20_000,
): Promise<Record<string, unknown>> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method: init.method,
      headers: {
        Accept: "application/json",
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(init.headers ?? {}),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await res.text();
  } catch {
    throw new ProviderError(provider, "unknown", null);
  }
  if (!res.ok) throw new ProviderError(provider, kindOfStatus(res.status), res.status);
  if (!text) return {};
  try {
    const data: unknown = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : { data };
  } catch {
    // Resposta de sucesso ilegível: o fornecedor aceitou, mas não sabemos o quê.
    throw new ProviderError(provider, "unknown", res.status);
  }
}

/** Frase simples para a tela, por tipo de falha. `what` completa "não foi possível …". */
export function providerMessage(e: unknown, name: string, what: string): string {
  if (!(e instanceof ProviderError)) return `Não foi possível ${what}. Tente novamente.`;
  switch (e.kind) {
    case "auth":
      return `O ${name} não autorizou esta ação. Confira a chave de acesso em Integrações.`;
    case "not_found":
      return `O ${name} não encontrou este registro. Atualize os dados e tente novamente.`;
    case "limited":
      return `O ${name} está recebendo muitos pedidos agora. Espere um minuto e tente novamente.`;
    case "unknown":
      return `O ${name} demorou a responder. Confira se a ação já aparece na lista antes de tentar de novo.`;
    default:
      return `O ${name} não aceitou o pedido para ${what}. Confira os dados e tente novamente.`;
  }
}
