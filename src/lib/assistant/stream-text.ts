/**
 * Texto ao vivo do Assistente do Painel. Cada chamada ao modelo escreve com o seu índice (`step`), e só vale o texto da
 * chamada mais recente: o que foi escrito antes de uma consulta ou de uma passagem ao outro modelo é descartado.
 */
export function streamTextBuffer(): (
  payload: { text?: unknown; step?: number } | null | undefined,
) => string {
  let currentStep = 0;
  let partial = "";
  return (payload) => {
    if (payload?.step !== currentStep) {
      currentStep = payload?.step ?? currentStep;
      partial = "";
    }
    partial += String(payload?.text ?? "");
    return partial;
  };
}
