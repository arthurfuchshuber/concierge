// CORREÇÃO NA RAJADA (26/12/2026): a pessoa manda "cria no 104" e, antes de tocar no cartão, "ops, é no 105". Quem entende
// que o segundo pedido corrige o primeiro é o modelo, pelo sentido; ele declara o id da ação substituída e ela é
// INVALIDADA: some da tela e não executa nem por um toque dado no mesmo instante. Nenhuma lista de palavras.
// O id só vale se estiver entre as ações que a tela diz estarem à espera E gravadas nesta conversa desta pessoa.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import type { PendingAction } from "@/lib/assistant-types";
import type { AgentTool } from "@/lib/llm/gateway.server";
import { toolError } from "./tool-errors";

export const SUPERSEDE_TOOL = "definir_acoes_substituidas";

export interface OpenAction {
  id: string;
  acao: string;
  resumo: string;
}

/** As ações à espera do toque, lidas do que o servidor gravou: a tela só informa os ids. */
export function openActions(
  rows: ReadonlyArray<{ role: string; meta: Record<string, unknown> | null }>,
  ids: readonly string[],
): OpenAction[] {
  const wanted = new Set(ids);
  return rows.flatMap((r) => {
    const a = r.role === "assistant" ? (r.meta?.["pendingAction"] as PendingAction | null) : null;
    if (!a?.actionId || !wanted.delete(a.actionId)) return [];
    const resumo = (a.preview ?? []).map((l) => `${l.label}: ${l.value}`).join("; ");
    return [{ id: a.actionId, acao: a.confirmLabel, resumo: resumo.slice(0, 400) }];
  });
}

export const openActionsLine = (open: readonly OpenAction[]): string =>
  `Ações já preparadas, à espera do toque da pessoa: ${JSON.stringify(open)}`;

export function buildSupersedeTool(
  open: readonly OpenAction[],
  superseded: Set<string>,
): AgentTool {
  return {
    name: SUPERSEDE_TOOL,
    description:
      "Invalida ações já preparadas que ainda esperam o toque (a lista está no contexto), quando você entende que a mensagem de agora corrige, troca ou desiste delas. Chame antes de preparar a versão corrigida. Pedido novo e independente não invalida nada: as duas ações continuam valendo. Não desfaz o que já foi gravado.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        acao_ids: { type: "array", items: { type: "string", enum: open.map((a) => a.id) } },
      },
      required: ["acao_ids"],
    },
    execute: async (args) => {
      const ids = Array.isArray(args.acao_ids) ? args.acao_ids.map(String) : [];
      if (!ids.length || ids.some((id) => !open.some((a) => a.id === id)))
        return toolError(
          "dados_invalidos",
          "Use só os ids das ações à espera que estão no contexto.",
        );
      ids.forEach((id) => superseded.add(id));
      return { ok: true, invalidadas: open.filter((a) => superseded.has(a.id)).map((a) => a.acao) };
    },
  };
}
