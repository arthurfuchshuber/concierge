/**
 * Volta ao irmão da mesma família quando o PROVEDOR recusa o modelo novo (400, 404 ou 422), antes de gerar qualquer
 * coisa. A recusa é do modelo, não da conversa: o mesmo pedido, com as mesmas ferramentas e resultados, segue no Gemini
 * 3.8 e a IA não fica sem resposta. Falha de rede, 5xx, 429 e prazo continuam com as reservas de sempre.
 * Recusado uma vez, o modelo não é tentado de novo por este transporte (um por turno). Cada tentativa passa pelo mesmo transporte medido, então o livro de custos registra as duas.
 */
import { catalogSpec, familyFallbackModel } from "../catalog";
import type { LlmErrorCode } from "../contracts";
import type { AgentLlmProvider } from "./types";

export const MODEL_REFUSED: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>([
  "bad_request",
  "model_unavailable",
]);

export function withFamilyFallback(
  inner: AgentLlmProvider,
  onFallback?: (from: string, to: string, code: LlmErrorCode) => void,
): AgentLlmProvider {
  let refused: string | null = null;
  return {
    id: inner.id,
    async complete(req, signal) {
      const id = familyFallbackModel(req.spec.id);
      const spec = id ? catalogSpec(id) : null;
      if (!spec) return inner.complete(req, signal);
      if (refused === req.spec.id) return inner.complete({ ...req, spec }, signal);
      const first = await inner.complete(req, signal);
      if (first.kind !== "error" || !MODEL_REFUSED.has(first.error.code) || signal.aborted)
        return first;
      refused = req.spec.id;
      onFallback?.(req.spec.id, spec.id, first.error.code);
      return inner.complete({ ...req, spec }, signal);
    },
  };
}
