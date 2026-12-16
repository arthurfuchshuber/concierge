/**
 * 7.2.10-A3 — política ÚNICA de reserva entre modelos do agente de ferramentas (Operational AI, caminho `ai-core`).
 *
 * Matriz aprovada pelo GPT (16/12/2026): só falha RECUPERÁVEL DO PROVEDOR troca de modelo.
 *  - rede (`network`), sobrecarga (`rate_limited`, 429) e erro do servidor (`provider_unavailable`, 5xx): troca;
 *  - prazo da chamada estourado: troca, se ainda houver orçamento no turno (decidido pelo laço, não aqui);
 *  - créditos (402), pedido inválido (400/422), autenticação do provedor (401/403), modelo indisponível (404),
 *    resposta inválida ou truncada, cancelamento e orçamento esgotado: NÃO troca.
 *  - erro de negócio ou de autorização (sem permissão, fora do alcance, RLS, tenant, regra, dado inválido) nunca é
 *    falha do provedor: chega ao modelo como RESULTADO de ferramenta e jamais passa por aqui.
 *
 * Por que não reaproveitar `isTransient`/`retryable` (`errors.ts`): eles respondem outra pergunta. `isTransient` =
 * vale repetir NO MESMO modelo dentro do prazo (429 não: o mesmo modelo continua limitado); `retryable` = vale tentar
 * mais tarde. A pergunta aqui é "outro modelo resolve agora?", e a resposta para 429 é sim. Os dois predicados da
 * Guest AI ficam como estão (A3 não muda a Guest AI); este é o único usado pelo agente de ferramentas.
 */
import type { LlmErrorCode } from "./contracts";
import type { ModelSpec } from "./catalog";

export type ReserveReason = "network" | "rate_limited" | "provider_unavailable" | "timeout" | "breaker_open";

export const RESERVE_ON: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>(["network", "rate_limited", "provider_unavailable"]);

/** O código de falha do provedor autoriza trocar para o modelo reserva? */
export function reserveReasonFor(code: LlmErrorCode): ReserveReason | null {
  return RESERVE_ON.has(code) ? (code as ReserveReason) : null;
}

/** Registro de uma troca (vai ao rastro do turno e ao livro de custos pela chamada do reserva). */
export interface ReserveSwitch {
  from: ModelSpec["id"];
  to: ModelSpec["id"];
  reason: ReserveReason;
  step: number;
}
