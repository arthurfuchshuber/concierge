/**
 * PRAZO POR FERRAMENTA DO ASSISTENTE (14/12/2026).
 *
 * Uma ferramenta presa em I/O morto segurava o turno inteiro, e o turno estourava a janela de segundo plano do
 * Worker. Agora cada chamada tem prazo; vencido, o modelo recebe um resultado estruturado dizendo que aquela
 * consulta não respondeu a tempo e segue com o que já tem (a IA continua conduzindo, nunca trava).
 *
 * O prazo padrão é 15 s. Ferramentas que legitimamente demoram mais têm prazo próprio, para o limite não
 * tirar delas uma capacidade (invariante de autonomia): gerar imagem e montar arquivo de exportação.
 */
export const DEFAULT_TOOL_TIMEOUT_MS = 15_000;

const TOOL_TIMEOUT_OVERRIDES: Record<string, number> = {
  gerar_imagem: 90_000,
  exportar_relatorio_excel: 45_000,
  exportar_relatorio_pdf: 45_000,
};

export function toolTimeoutMs(name: string): number {
  return TOOL_TIMEOUT_OVERRIDES[name] ?? DEFAULT_TOOL_TIMEOUT_MS;
}

/** O que o modelo recebe quando a ferramenta não responde no prazo. */
export type ToolTimeoutResult = {
  erro: "tempo_esgotado";
  ferramenta: string;
  orientacao: string;
};

/** Ferramenta que nem começou porque o turno não tinha mais tempo útil (M7.2 · 7.2.2). */
export function toolSkippedForTime(name: string): ToolTimeoutResult {
  return {
    erro: "tempo_esgotado",
    ferramenta: name,
    orientacao:
      "Não deu tempo de fazer esta consulta nesta resposta. Responda com os dados que você já tem e diga, em linguagem simples, o que ficou pendente.",
  };
}

export class ToolTimeoutError extends Error {
  constructor(readonly tool: string) {
    super(`tempo esgotado: ${tool}`);
  }
}

/**
 * Roda `task` com prazo. Vencido o prazo, devolve `ToolTimeoutResult` (nunca rejeita por causa do prazo; erros da
 * própria ferramenta continuam saindo como antes). O resultado tardio da ferramenta é descartado.
 */
export async function runToolWithTimeout<T>(
  name: string,
  task: () => Promise<T>,
  ms: number = toolTimeoutMs(name),
): Promise<{ timedOut: false; value: T } | { timedOut: true; value: ToolTimeoutResult }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ToolTimeoutError(name)), ms);
  });
  try {
    const value = await Promise.race([task(), timeout]);
    return { timedOut: false, value };
  } catch (err) {
    if (err instanceof ToolTimeoutError) {
      return {
        timedOut: true,
        value: {
          erro: "tempo_esgotado",
          ferramenta: name,
          orientacao:
            "Esta consulta não respondeu a tempo. Responda com os dados que você já tem e diga, em linguagem simples, o que não deu para confirmar agora.",
        },
      };
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
