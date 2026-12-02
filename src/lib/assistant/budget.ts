// ORÇAMENTO DO ASSISTENTE DO PAINEL (decisão do titular, 02/12/2026). Parte PURA: sem rede, sem banco.
// Teto diário base por conta, elástico até 3x para absorver pico (fechamento de mês, auditoria pesada, crise).
// Esgotado o teto elástico o turno não chama o modelo e a pessoa recebe a situação, sem erro.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export const ASSISTANT_DEFAULT_DAILY_LIMIT_USD = 2.5;
export const ASSISTANT_ELASTIC_FACTOR = 3;

export type AssistantBudgetState = { limitUsd: number; elasticCapUsd: number; spentUsd: number };
export type AssistantBudgetStatus = "ok" | "elastic" | "blocked";

export function assistantBudgetStatus(s: AssistantBudgetState): AssistantBudgetStatus {
  if (s.spentUsd >= s.elasticCapUsd) return "blocked";
  if (s.spentUsd >= s.limitUsd) return "elastic";
  return "ok";
}

const usd = (n: number) => `US$ ${n.toFixed(2).replace(".", ",")}`;

// Texto que a pessoa lê quando o teto elástico acabou: claro, sem código, sem culpa.
export function budgetExhaustedMessage(s: AssistantBudgetState): string {
  return [
    `Hoje o Assistente já usou o orçamento diário da sua conta (**${usd(s.spentUsd)}** de **${usd(s.elasticCapUsd)}**, contando a margem extra de até ${ASSISTANT_ELASTIC_FACTOR}x sobre o teto base de ${usd(s.limitUsd)}).`,
    "Por isso não vou consultar o modelo agora, e nada foi feito ou alterado. O painel segue funcionando normalmente.",
    "O orçamento zera à meia-noite (UTC), ou o titular da conta pode ajustar o teto diário.",
  ].join("\n\n");
}

// Aviso curto quando o turno está usando a margem elástica (acima do teto base, abaixo do teto elástico).
export function budgetElasticNotice(s: AssistantBudgetState): string {
  return `Uso da margem extra do Assistente hoje: ${usd(s.spentUsd)} de ${usd(s.elasticCapUsd)}.`;
}

// Código de pessoa de uma tela de imóvel (`/admin/properties/<uuid>`), só se o imóvel está no alcance da pessoa.
export function propertyFromPath(
  path: string | null | undefined,
  visible: string[],
): string | null {
  const m =
    /^\/admin\/properties\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(
      path ?? "",
    );
  return m && visible.includes(m[1]!) ? m[1]! : null;
}
