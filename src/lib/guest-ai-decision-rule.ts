// CONSOLIDAÇÃO DA DECISÃO HUMANA (02/12/2026, parte PURA): depois do clique, a equipe escolhe entre deixar a decisão
// "Pontual para esta reserva" (nada é aprendido) ou "Salvar como Regra da IA" com um escopo. Aqui só o texto da regra e
// o rótulo dos escopos; a gravação fica em `guest-ai-decision-rule.functions.ts`.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import type { DecisionOption, HumanDecisionRow } from "@/lib/guest-ai-decision";

export type RuleScope = "property" | "multiple" | "city" | "account";

export const RULE_SCOPE_LABEL: Record<RuleScope, string> = {
  property: "Apenas neste imóvel",
  multiple: "Escolher imóveis",
  city: "Todos da cidade",
  account: "Global da Conta",
};

const plain = (t: string) => t.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

// Decisão que vale como regra: houve escolha da equipe e a IA respondeu ao hóspede (ou ficou em silêncio de propósito).
// "Eu assumo a conversa" não ensina nada.
export function decisionOptionChosen(d: Pick<HumanDecisionRow, "options" | "decided_option_id" | "status">): DecisionOption | null {
  if (d.status !== "decided") return null;
  const o = d.options.find((x) => x.id === d.decided_option_id);
  return o && o.ai_intent !== "assume" ? o : null;
}

// Texto da regra: o pedido e a conduta escolhida, sem dado da reserva (nome, datas, valores da estadia).
export function decisionRuleStatement(d: Pick<HumanDecisionRow, "question_text" | "options" | "decided_option_id" | "status">): string | null {
  const o = decisionOptionChosen(d);
  if (!o) return null;
  const pedido = plain(d.question_text).slice(0, 400);
  return `Situação: ${pedido} Conduta definida pela equipe: ${plain(o.label)}.`.slice(0, 900);
}

// Linha fixa da consolidação na conversa (estado 5 do mockup de 02/12/2026).
export function consolidationLine(choice: string | null | undefined, scope: string | null | undefined, city?: string | null): string | null {
  if (choice === "once") return "Pontual para esta reserva";
  if (choice !== "rule") return null;
  const s = (scope ?? "property") as RuleScope;
  const label = s === "city" && city?.trim() ? `Todos de ${city.trim()}` : (RULE_SCOPE_LABEL[s] ?? RULE_SCOPE_LABEL.property);
  return `Salvo como regra da IA · ${label}`;
}
